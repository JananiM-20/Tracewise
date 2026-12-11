-- Migration 0001: Initial CyberX PostgreSQL Schema (Supabase Auth aligned)
-- Enforces parent-child case ownership via composite foreign keys (case_id, user_id) -> cases(id, user_id)
-- and avoids unsafe SECURITY DEFINER functions without fixed empty search_path.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- Trigger helper functions (hardened search_path)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.cyberx_touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.cyberx_prevent_owner_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Ownership reassignment (user_id mutation) is not permitted';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.cyberx_prevent_profile_identity_tampering()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Profile id cannot be modified';
  END IF;

  IF NEW.email IS DISTINCT FROM OLD.email
     AND COALESCE(pg_catalog.current_setting('cyberx.allow_auth_sync', true), '') <> 'true' THEN
    RAISE EXCEPTION 'Profile email can only be synchronized from auth.users';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.cyberx_handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    NULLIF(pg_catalog.btrim(COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')), '')
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.cyberx_handle_user_email_updated()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.email IS DISTINCT FROM OLD.email THEN
    PERFORM pg_catalog.set_config('cyberx.allow_auth_sync', 'true', true);
    UPDATE public.profiles
    SET email = COALESCE(NEW.email, ''),
        updated_at = pg_catalog.now()
    WHERE id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

-- Prevent direct RPC/client execution of SECURITY DEFINER trigger functions
REVOKE ALL ON FUNCTION public.cyberx_handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cyberx_handle_user_email_updated() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  privacy_settings JSONB NOT NULL DEFAULT '{
    "showPrivacyReminders": true,
    "includeNotesAndEvidenceInExport": true,
    "includeComplaintDraftsInExport": true,
    "showStorageDiagnostics": false
  }'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT chk_profiles_privacy_json CHECK (pg_catalog.jsonb_typeof(privacy_settings) = 'object')
);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.cyberx_touch_updated_at();

DROP TRIGGER IF EXISTS trg_profiles_identity_guard ON public.profiles;
CREATE TRIGGER trg_profiles_identity_guard
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.cyberx_prevent_profile_identity_tampering();

DROP TRIGGER IF EXISTS trg_cyberx_auth_user_created ON auth.users;
CREATE TRIGGER trg_cyberx_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.cyberx_handle_new_user();

DROP TRIGGER IF EXISTS trg_cyberx_auth_user_email_updated ON auth.users;
CREATE TRIGGER trg_cyberx_auth_user_email_updated
  AFTER UPDATE OF email ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.cyberx_handle_user_email_updated();

-- ---------------------------------------------------------------------------
-- 2. Cases (parent root with composite unique key (id, user_id))
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  legacy_client_id TEXT,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active'
    CHECK (status IN ('Active', 'Under Review', 'Resolved')),
  category TEXT CHECK (
    category IS NULL OR category IN (
      '',
      'financial_fraud',
      'phishing',
      'account_compromise',
      'identity_misuse',
      'online_harassment',
      'other'
    )
  ),
  incident_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  report_generated BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT chk_cases_title_nonempty CHECK (pg_catalog.length(pg_catalog.btrim(title)) > 0),
  CONSTRAINT chk_cases_incident_data_object CHECK (pg_catalog.jsonb_typeof(incident_data) = 'object'),
  CONSTRAINT uq_cases_id_user UNIQUE (id, user_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cases_user_legacy_client_id
  ON public.cases (user_id, legacy_client_id)
  WHERE legacy_client_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_cases_user_updated_at
  ON public.cases (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_cases_user_status
  ON public.cases (user_id, status);

DROP TRIGGER IF EXISTS trg_cases_updated_at ON public.cases;
CREATE TRIGGER trg_cases_updated_at
  BEFORE UPDATE ON public.cases
  FOR EACH ROW
  EXECUTE FUNCTION public.cyberx_touch_updated_at();

DROP TRIGGER IF EXISTS trg_cases_owner_immutable ON public.cases;
CREATE TRIGGER trg_cases_owner_immutable
  BEFORE UPDATE ON public.cases
  FOR EACH ROW
  EXECUTE FUNCTION public.cyberx_prevent_owner_mutation();

-- ---------------------------------------------------------------------------
-- 3. Case Conversations (ordered intake transcript)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.case_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  client_msg_id TEXT,
  sequence_no INTEGER NOT NULL CHECK (sequence_no >= 0),
  role TEXT NOT NULL CHECK (role IN ('assistant', 'user')),
  content TEXT NOT NULL,
  question_id TEXT,
  ui_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT chk_case_messages_metadata_object CHECK (pg_catalog.jsonb_typeof(ui_metadata) = 'object'),
  CONSTRAINT fk_case_messages_case_owner FOREIGN KEY (case_id, user_id)
    REFERENCES public.cases (id, user_id) ON DELETE CASCADE,
  CONSTRAINT uq_case_messages_case_seq UNIQUE (case_id, sequence_no)
);

CREATE INDEX IF NOT EXISTS idx_case_messages_case_user_seq
  ON public.case_messages (case_id, user_id, sequence_no ASC);

DROP TRIGGER IF EXISTS trg_case_messages_owner_immutable ON public.case_messages;
CREATE TRIGGER trg_case_messages_owner_immutable
  BEFORE UPDATE ON public.case_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.cyberx_prevent_owner_mutation();

-- ---------------------------------------------------------------------------
-- 4. Intelligence Assessments (1:1 per case)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.intelligence_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  risk_severity TEXT CHECK (
    risk_severity IS NULL OR risk_severity IN ('Low', 'Moderate', 'High', 'Critical')
  ),
  assessment_confidence TEXT CHECK (
    assessment_confidence IS NULL OR assessment_confidence IN ('Low', 'Moderate', 'High')
  ),
  recovery_outlook TEXT,
  assessment_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  executive_summary_note TEXT,
  complainant_context_note TEXT,
  reviewed_by_user BOOLEAN NOT NULL DEFAULT FALSE,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT chk_intel_snapshot_object CHECK (pg_catalog.jsonb_typeof(assessment_snapshot) = 'object'),
  CONSTRAINT fk_intel_case_owner FOREIGN KEY (case_id, user_id)
    REFERENCES public.cases (id, user_id) ON DELETE CASCADE,
  CONSTRAINT uq_intel_case UNIQUE (case_id)
);

CREATE INDEX IF NOT EXISTS idx_intel_user_case
  ON public.intelligence_assessments (user_id, case_id);

DROP TRIGGER IF EXISTS trg_intel_updated_at ON public.intelligence_assessments;
CREATE TRIGGER trg_intel_updated_at
  BEFORE UPDATE ON public.intelligence_assessments
  FOR EACH ROW
  EXECUTE FUNCTION public.cyberx_touch_updated_at();

DROP TRIGGER IF EXISTS trg_intel_owner_immutable ON public.intelligence_assessments;
CREATE TRIGGER trg_intel_owner_immutable
  BEFORE UPDATE ON public.intelligence_assessments
  FOR EACH ROW
  EXECUTE FUNCTION public.cyberx_prevent_owner_mutation();

-- ---------------------------------------------------------------------------
-- 5. Complaint Drafts (1:1 per case; formal complaint letter)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.complaint_drafts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'Draft'
    CHECK (status IN ('Draft', 'Reviewed', 'Exported')),
  sections JSONB NOT NULL,
  generated_sections JSONB NOT NULL,
  confirmed_fields TEXT[] NOT NULL DEFAULT '{}',
  edited_fields TEXT[] NOT NULL DEFAULT '{}',
  last_saved_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  exported_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT chk_complaint_sections_object CHECK (pg_catalog.jsonb_typeof(sections) = 'object'),
  CONSTRAINT chk_complaint_generated_object CHECK (pg_catalog.jsonb_typeof(generated_sections) = 'object'),
  CONSTRAINT fk_complaint_case_owner FOREIGN KEY (case_id, user_id)
    REFERENCES public.cases (id, user_id) ON DELETE CASCADE,
  CONSTRAINT uq_complaint_case UNIQUE (case_id)
);

CREATE INDEX IF NOT EXISTS idx_complaint_user_case
  ON public.complaint_drafts (user_id, case_id);

DROP TRIGGER IF EXISTS trg_complaint_updated_at ON public.complaint_drafts;
CREATE TRIGGER trg_complaint_updated_at
  BEFORE UPDATE ON public.complaint_drafts
  FOR EACH ROW
  EXECUTE FUNCTION public.cyberx_touch_updated_at();

DROP TRIGGER IF EXISTS trg_complaint_owner_immutable ON public.complaint_drafts;
CREATE TRIGGER trg_complaint_owner_immutable
  BEFORE UPDATE ON public.complaint_drafts
  FOR EACH ROW
  EXECUTE FUNCTION public.cyberx_prevent_owner_mutation();

-- ---------------------------------------------------------------------------
-- 6. Evidence Files Metadata & Storage References
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.evidence_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  legacy_client_id TEXT,
  file_name TEXT NOT NULL,
  mime_type TEXT,
  size_bytes BIGINT NOT NULL CHECK (size_bytes >= 0 AND size_bytes <= 10485760),
  storage_bucket TEXT NOT NULL DEFAULT 'evidence-private'
    CHECK (storage_bucket = 'evidence-private'),
  storage_path TEXT UNIQUE,
  sha256_checksum TEXT
    CHECK (sha256_checksum IS NULL OR sha256_checksum ~ '^[0-9a-f]{64}$'),
  upload_status TEXT NOT NULL DEFAULT 'pending_upload'
    CHECK (upload_status IN ('metadata_only', 'pending_upload', 'uploaded')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT chk_evidence_file_name_nonempty CHECK (pg_catalog.length(pg_catalog.btrim(file_name)) > 0),
  CONSTRAINT chk_evidence_storage_path_ownership CHECK (
    (upload_status = 'metadata_only' AND storage_path IS NULL)
    OR (
      upload_status IN ('pending_upload', 'uploaded')
      AND storage_path IS NOT NULL
      AND storage_path LIKE (user_id::text || '/' || case_id::text || '/' || id::text || '/%')
      AND pg_catalog.strpos(storage_path, '..') = 0
    )
  ),
  CONSTRAINT fk_evidence_case_owner FOREIGN KEY (case_id, user_id)
    REFERENCES public.cases (id, user_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_evidence_user_legacy_client_id
  ON public.evidence_files (user_id, legacy_client_id)
  WHERE legacy_client_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_evidence_case_user_created
  ON public.evidence_files (case_id, user_id, created_at ASC);

DROP TRIGGER IF EXISTS trg_evidence_updated_at ON public.evidence_files;
CREATE TRIGGER trg_evidence_updated_at
  BEFORE UPDATE ON public.evidence_files
  FOR EACH ROW
  EXECUTE FUNCTION public.cyberx_touch_updated_at();

DROP TRIGGER IF EXISTS trg_evidence_owner_immutable ON public.evidence_files;
CREATE TRIGGER trg_evidence_owner_immutable
  BEFORE UPDATE ON public.evidence_files
  FOR EACH ROW
  EXECUTE FUNCTION public.cyberx_prevent_owner_mutation();

-- ---------------------------------------------------------------------------
-- 7. Protection & Recovery Progress
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.protection_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recommendation_id TEXT NOT NULL,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT chk_protection_rec_nonempty CHECK (pg_catalog.length(pg_catalog.btrim(recommendation_id)) > 0),
  CONSTRAINT fk_protection_case_owner FOREIGN KEY (case_id, user_id)
    REFERENCES public.cases (id, user_id) ON DELETE CASCADE,
  CONSTRAINT uq_protection_case_rec UNIQUE (case_id, recommendation_id)
);

CREATE INDEX IF NOT EXISTS idx_protection_user_case
  ON public.protection_progress (user_id, case_id);

DROP TRIGGER IF EXISTS trg_protection_updated_at ON public.protection_progress;
CREATE TRIGGER trg_protection_updated_at
  BEFORE UPDATE ON public.protection_progress
  FOR EACH ROW
  EXECUTE FUNCTION public.cyberx_touch_updated_at();

DROP TRIGGER IF EXISTS trg_protection_owner_immutable ON public.protection_progress;
CREATE TRIGGER trg_protection_owner_immutable
  BEFORE UPDATE ON public.protection_progress
  FOR EACH ROW
  EXECUTE FUNCTION public.cyberx_prevent_owner_mutation();

-- ---------------------------------------------------------------------------
-- 8. Saved Support Marketplace Channels
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.saved_support (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  option_id TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (
    category IN (
      'financial_grievance',
      'legal_aid',
      'technical_support',
      'platform_support',
      'emotional_support'
    )
  ),
  provider_kind TEXT NOT NULL CHECK (
    provider_kind IN (
      'official_government',
      'institutional_guidance',
      'independent_category'
    )
  ),
  status TEXT NOT NULL DEFAULT 'Saved' CHECK (
    status IN ('Saved', 'Planning to Contact', 'Contacted', 'No Longer Needed')
  ),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT chk_saved_support_option_nonempty CHECK (pg_catalog.length(pg_catalog.btrim(option_id)) > 0),
  CONSTRAINT chk_saved_support_title_nonempty CHECK (pg_catalog.length(pg_catalog.btrim(title)) > 0),
  CONSTRAINT fk_saved_support_case_owner FOREIGN KEY (case_id, user_id)
    REFERENCES public.cases (id, user_id) ON DELETE CASCADE,
  CONSTRAINT uq_saved_support_case_option UNIQUE (case_id, option_id)
);

CREATE INDEX IF NOT EXISTS idx_saved_support_user_case
  ON public.saved_support (user_id, case_id, updated_at DESC);

DROP TRIGGER IF EXISTS trg_saved_support_updated_at ON public.saved_support;
CREATE TRIGGER trg_saved_support_updated_at
  BEFORE UPDATE ON public.saved_support
  FOR EACH ROW
  EXECUTE FUNCTION public.cyberx_touch_updated_at();

DROP TRIGGER IF EXISTS trg_saved_support_owner_immutable ON public.saved_support;
CREATE TRIGGER trg_saved_support_owner_immutable
  BEFORE UPDATE ON public.saved_support
  FOR EACH ROW
  EXECUTE FUNCTION public.cyberx_prevent_owner_mutation();

-- ---------------------------------------------------------------------------
-- 9. Case Follow-ups
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.follow_ups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  legacy_client_id TEXT,
  source_key TEXT,
  title TEXT NOT NULL,
  description TEXT,
  source_module TEXT NOT NULL CHECK (
    source_module IN (
      'Protection & Recovery',
      'Discovery & Intelligence',
      'My Cases & Reports',
      'Support Marketplace'
    )
  ),
  origin_note TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending'
    CHECK (status IN ('Pending', 'In Progress', 'Completed')),
  due_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT chk_follow_ups_title_nonempty CHECK (pg_catalog.length(pg_catalog.btrim(title)) > 0),
  CONSTRAINT fk_follow_ups_case_owner FOREIGN KEY (case_id, user_id)
    REFERENCES public.cases (id, user_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_follow_ups_case_source_key
  ON public.follow_ups (case_id, source_key)
  WHERE source_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_follow_ups_user_legacy_client_id
  ON public.follow_ups (user_id, legacy_client_id)
  WHERE legacy_client_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_follow_ups_user_status_created
  ON public.follow_ups (user_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_follow_ups_case_user
  ON public.follow_ups (case_id, user_id);

DROP TRIGGER IF EXISTS trg_follow_ups_updated_at ON public.follow_ups;
CREATE TRIGGER trg_follow_ups_updated_at
  BEFORE UPDATE ON public.follow_ups
  FOR EACH ROW
  EXECUTE FUNCTION public.cyberx_touch_updated_at();

DROP TRIGGER IF EXISTS trg_follow_ups_owner_immutable ON public.follow_ups;
CREATE TRIGGER trg_follow_ups_owner_immutable
  BEFORE UPDATE ON public.follow_ups
  FOR EACH ROW
  EXECUTE FUNCTION public.cyberx_prevent_owner_mutation();
