-- Rollback 0001: Tear down CyberX triggers, tables (reverse FK order), and namespaced functions.

DROP TRIGGER IF EXISTS trg_cyberx_auth_user_email_updated ON auth.users;
DROP TRIGGER IF EXISTS trg_cyberx_auth_user_created ON auth.users;

DROP TABLE IF EXISTS public.follow_ups CASCADE;
DROP TABLE IF EXISTS public.saved_support CASCADE;
DROP TABLE IF EXISTS public.protection_progress CASCADE;
DROP TABLE IF EXISTS public.evidence_files CASCADE;
DROP TABLE IF EXISTS public.complaint_drafts CASCADE;
DROP TABLE IF EXISTS public.intelligence_assessments CASCADE;
DROP TABLE IF EXISTS public.case_messages CASCADE;
DROP TABLE IF EXISTS public.cases CASCADE;
DROP TABLE IF EXISTS public.profiles CASCADE;

DROP FUNCTION IF EXISTS public.cyberx_handle_user_email_updated();
DROP FUNCTION IF EXISTS public.cyberx_handle_new_user();
DROP FUNCTION IF EXISTS public.cyberx_prevent_profile_identity_tampering();
DROP FUNCTION IF EXISTS public.cyberx_prevent_owner_mutation();
DROP FUNCTION IF EXISTS public.cyberx_touch_updated_at();
