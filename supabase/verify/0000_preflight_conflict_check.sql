-- CyberX Pre-Flight Conflict Check (Run BEFORE applying migration 0001)
-- Read-only inspection: detects any existing tables, functions, triggers, or Storage buckets/policies
-- in the target Supabase project that could conflict with CyberX schema deployment.

-- 1. Confirm target database environment before touching anything
SELECT
  pg_catalog.current_database() AS target_database,
  current_user AS connected_role,
  pg_catalog.now() AS checked_at;

-- 2. Check for existing conflicting tables in `public`
SELECT
  schemaname,
  tablename,
  tableowner
FROM pg_catalog.pg_tables
WHERE schemaname = 'public'
  AND tablename IN (
    'profiles',
    'cases',
    'case_messages',
    'intelligence_assessments',
    'complaint_drafts',
    'evidence_files',
    'protection_progress',
    'saved_support',
    'follow_ups'
  )
ORDER BY tablename;

-- 3. Check for existing functions with CyberX names in `public`
SELECT
  n.nspname AS schema_name,
  p.proname AS function_name,
  p.prosecdef AS is_security_definer,
  p.proconfig AS function_config
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'cyberx_touch_updated_at',
    'cyberx_prevent_owner_mutation',
    'cyberx_prevent_profile_identity_tampering',
    'cyberx_handle_new_user',
    'cyberx_handle_user_email_updated'
  )
ORDER BY p.proname;

-- 4. Check existing triggers on auth.users (should NOT collide with trg_cyberx_auth_*)
SELECT
  trigger_name,
  action_timing,
  event_manipulation,
  action_statement
FROM information_schema.triggers
WHERE event_object_schema = 'auth'
  AND event_object_table = 'users'
ORDER BY trigger_name;

-- 5. Check existing Storage bucket `evidence-private` and policies
SELECT id, name, public, file_size_limit
FROM storage.buckets
WHERE id = 'evidence-private';

SELECT policyname, cmd
FROM pg_catalog.pg_policies
WHERE schemaname = 'storage'
  AND tablename = 'objects'
  AND policyname LIKE 'evidence_private_%'
ORDER BY policyname;
