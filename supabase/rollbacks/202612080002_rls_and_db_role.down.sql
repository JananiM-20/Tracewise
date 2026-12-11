-- Rollback 0002: Drop all RLS policies and revoke authenticated grants on CyberX tables.

DROP POLICY IF EXISTS follow_ups_delete_own ON public.follow_ups;
DROP POLICY IF EXISTS follow_ups_update_own ON public.follow_ups;
DROP POLICY IF EXISTS follow_ups_insert_own ON public.follow_ups;
DROP POLICY IF EXISTS follow_ups_select_own ON public.follow_ups;

DROP POLICY IF EXISTS saved_support_delete_own ON public.saved_support;
DROP POLICY IF EXISTS saved_support_update_own ON public.saved_support;
DROP POLICY IF EXISTS saved_support_insert_own ON public.saved_support;
DROP POLICY IF EXISTS saved_support_select_own ON public.saved_support;

DROP POLICY IF EXISTS protection_progress_delete_own ON public.protection_progress;
DROP POLICY IF EXISTS protection_progress_update_own ON public.protection_progress;
DROP POLICY IF EXISTS protection_progress_insert_own ON public.protection_progress;
DROP POLICY IF EXISTS protection_progress_select_own ON public.protection_progress;

DROP POLICY IF EXISTS evidence_files_delete_own ON public.evidence_files;
DROP POLICY IF EXISTS evidence_files_update_own ON public.evidence_files;
DROP POLICY IF EXISTS evidence_files_insert_own ON public.evidence_files;
DROP POLICY IF EXISTS evidence_files_select_own ON public.evidence_files;

DROP POLICY IF EXISTS complaint_drafts_delete_own ON public.complaint_drafts;
DROP POLICY IF EXISTS complaint_drafts_update_own ON public.complaint_drafts;
DROP POLICY IF EXISTS complaint_drafts_insert_own ON public.complaint_drafts;
DROP POLICY IF EXISTS complaint_drafts_select_own ON public.complaint_drafts;

DROP POLICY IF EXISTS intel_delete_own ON public.intelligence_assessments;
DROP POLICY IF EXISTS intel_update_own ON public.intelligence_assessments;
DROP POLICY IF EXISTS intel_insert_own ON public.intelligence_assessments;
DROP POLICY IF EXISTS intel_select_own ON public.intelligence_assessments;

DROP POLICY IF EXISTS case_messages_delete_own ON public.case_messages;
DROP POLICY IF EXISTS case_messages_update_own ON public.case_messages;
DROP POLICY IF EXISTS case_messages_insert_own ON public.case_messages;
DROP POLICY IF EXISTS case_messages_select_own ON public.case_messages;

DROP POLICY IF EXISTS cases_delete_own ON public.cases;
DROP POLICY IF EXISTS cases_update_own ON public.cases;
DROP POLICY IF EXISTS cases_insert_own ON public.cases;
DROP POLICY IF EXISTS cases_select_own ON public.cases;

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
DROP POLICY IF EXISTS profiles_insert_own ON public.profiles;
DROP POLICY IF EXISTS profiles_select_own ON public.profiles;

REVOKE SELECT, INSERT, UPDATE ON public.profiles FROM authenticated;
REVOKE SELECT, INSERT, UPDATE, DELETE ON
  public.cases,
  public.case_messages,
  public.intelligence_assessments,
  public.complaint_drafts,
  public.evidence_files,
  public.protection_progress,
  public.saved_support,
  public.follow_ups
FROM authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'cyberx_api_user') THEN
    REVOKE authenticated FROM cyberx_api_user;
  END IF;
END $$;
-- Drop `cyberx_api_user` manually once no pooled DB sessions remain connected:
-- DROP ROLE IF EXISTS cyberx_api_user;
