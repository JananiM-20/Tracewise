-- Migration 0002: Least-Privilege Grants & Enforced Row Level Security (RLS)
--
-- IMPORTANT SECURITY ARCHITECTURE NOTE:
-- In PostgreSQL / Supabase, connecting as `postgres` or `service_role` carries BYPASSRLS,
-- which silently skips every policy below.
-- FastAPI MUST execute database transactions as a NOBYPASSRLS role (`authenticated` via
-- `SET LOCAL ROLE authenticated` + `SELECT pg_catalog.set_config('request.jwt.claims', :claims_json, true)`)
-- using the dedicated least-privilege role `cyberx_api_user` created below (NOSUPERUSER, NOBYPASSRLS,
-- NOINHERIT, granted ONLY `authenticated` — no membership in `service_role`, `postgres`, or `anon`).
-- Note: After running this migration, assign a strong random password and LOGIN outside version control:
--   ALTER ROLE cyberx_api_user WITH LOGIN PASSWORD '<STRONG_SECRET>';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'cyberx_api_user') THEN
    CREATE ROLE cyberx_api_user
      NOLOGIN
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      NOBYPASSRLS;
  ELSE
    ALTER ROLE cyberx_api_user
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      NOBYPASSRLS;
  END IF;
END $$;

GRANT authenticated TO cyberx_api_user;

REVOKE ALL ON
  public.profiles,
  public.cases,
  public.case_messages,
  public.intelligence_assessments,
  public.complaint_drafts,
  public.evidence_files,
  public.protection_progress,
  public.saved_support,
  public.follow_ups
FROM PUBLIC, anon;

GRANT USAGE ON SCHEMA public TO authenticated;

-- Profiles are created by the auth.users trigger and read/updated only by owner
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;

-- Domain tables (user-scoped CRUD by authenticated role under forced RLS)
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.cases,
  public.case_messages,
  public.intelligence_assessments,
  public.complaint_drafts,
  public.evidence_files,
  public.protection_progress,
  public.saved_support,
  public.follow_ups
TO authenticated;

-- ---------------------------------------------------------------------------
-- Enable & FORCE Row Level Security on all tables
-- ---------------------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;

ALTER TABLE public.cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cases FORCE ROW LEVEL SECURITY;

ALTER TABLE public.case_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.case_messages FORCE ROW LEVEL SECURITY;

ALTER TABLE public.intelligence_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.intelligence_assessments FORCE ROW LEVEL SECURITY;

ALTER TABLE public.complaint_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaint_drafts FORCE ROW LEVEL SECURITY;

ALTER TABLE public.evidence_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evidence_files FORCE ROW LEVEL SECURITY;

ALTER TABLE public.protection_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.protection_progress FORCE ROW LEVEL SECURITY;

ALTER TABLE public.saved_support ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_support FORCE ROW LEVEL SECURITY;

ALTER TABLE public.follow_ups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follow_ups FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 1. Profiles Policies
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS profiles_insert_own ON public.profiles;
CREATE POLICY profiles_insert_own ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);

-- ---------------------------------------------------------------------------
-- 2. Cases Policies
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS cases_select_own ON public.cases;
CREATE POLICY cases_select_own ON public.cases
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS cases_insert_own ON public.cases;
CREATE POLICY cases_insert_own ON public.cases
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS cases_update_own ON public.cases;
CREATE POLICY cases_update_own ON public.cases
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS cases_delete_own ON public.cases;
CREATE POLICY cases_delete_own ON public.cases
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 3. Case Messages Policies
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS case_messages_select_own ON public.case_messages;
CREATE POLICY case_messages_select_own ON public.case_messages
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS case_messages_insert_own ON public.case_messages;
CREATE POLICY case_messages_insert_own ON public.case_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.cases c
      WHERE c.id = case_id AND c.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS case_messages_update_own ON public.case_messages;
CREATE POLICY case_messages_update_own ON public.case_messages
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS case_messages_delete_own ON public.case_messages;
CREATE POLICY case_messages_delete_own ON public.case_messages
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 4. Intelligence Assessments Policies
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS intel_select_own ON public.intelligence_assessments;
CREATE POLICY intel_select_own ON public.intelligence_assessments
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS intel_insert_own ON public.intelligence_assessments;
CREATE POLICY intel_insert_own ON public.intelligence_assessments
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.cases c
      WHERE c.id = case_id AND c.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS intel_update_own ON public.intelligence_assessments;
CREATE POLICY intel_update_own ON public.intelligence_assessments
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS intel_delete_own ON public.intelligence_assessments;
CREATE POLICY intel_delete_own ON public.intelligence_assessments
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 5. Complaint Drafts Policies
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS complaint_drafts_select_own ON public.complaint_drafts;
CREATE POLICY complaint_drafts_select_own ON public.complaint_drafts
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS complaint_drafts_insert_own ON public.complaint_drafts;
CREATE POLICY complaint_drafts_insert_own ON public.complaint_drafts
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.cases c
      WHERE c.id = case_id AND c.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS complaint_drafts_update_own ON public.complaint_drafts;
CREATE POLICY complaint_drafts_update_own ON public.complaint_drafts
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS complaint_drafts_delete_own ON public.complaint_drafts;
CREATE POLICY complaint_drafts_delete_own ON public.complaint_drafts
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 6. Evidence Files Policies
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS evidence_files_select_own ON public.evidence_files;
CREATE POLICY evidence_files_select_own ON public.evidence_files
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS evidence_files_insert_own ON public.evidence_files;
CREATE POLICY evidence_files_insert_own ON public.evidence_files
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.cases c
      WHERE c.id = case_id AND c.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS evidence_files_update_own ON public.evidence_files;
CREATE POLICY evidence_files_update_own ON public.evidence_files
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS evidence_files_delete_own ON public.evidence_files;
CREATE POLICY evidence_files_delete_own ON public.evidence_files
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 7. Protection Progress Policies
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS protection_progress_select_own ON public.protection_progress;
CREATE POLICY protection_progress_select_own ON public.protection_progress
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS protection_progress_insert_own ON public.protection_progress;
CREATE POLICY protection_progress_insert_own ON public.protection_progress
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.cases c
      WHERE c.id = case_id AND c.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS protection_progress_update_own ON public.protection_progress;
CREATE POLICY protection_progress_update_own ON public.protection_progress
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS protection_progress_delete_own ON public.protection_progress;
CREATE POLICY protection_progress_delete_own ON public.protection_progress
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 8. Saved Support Policies
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS saved_support_select_own ON public.saved_support;
CREATE POLICY saved_support_select_own ON public.saved_support
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS saved_support_insert_own ON public.saved_support;
CREATE POLICY saved_support_insert_own ON public.saved_support
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.cases c
      WHERE c.id = case_id AND c.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS saved_support_update_own ON public.saved_support;
CREATE POLICY saved_support_update_own ON public.saved_support
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS saved_support_delete_own ON public.saved_support;
CREATE POLICY saved_support_delete_own ON public.saved_support
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 9. Follow-ups Policies
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS follow_ups_select_own ON public.follow_ups;
CREATE POLICY follow_ups_select_own ON public.follow_ups
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS follow_ups_insert_own ON public.follow_ups;
CREATE POLICY follow_ups_insert_own ON public.follow_ups
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.cases c
      WHERE c.id = case_id AND c.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS follow_ups_update_own ON public.follow_ups;
CREATE POLICY follow_ups_update_own ON public.follow_ups
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS follow_ups_delete_own ON public.follow_ups;
CREATE POLICY follow_ups_delete_own ON public.follow_ups
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);
