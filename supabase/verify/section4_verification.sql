BEGIN;

DO $$
DECLARE
  v_user_a UUID;
  v_user_b UUID;
  v_email_a TEXT;
  v_email_b TEXT;
  v_case_a UUID;
  v_case_b UUID;
  v_ev_a UUID := '33333333-3333-4333-8333-333333333331';
  v_ev_b UUID := '33333333-3333-4333-8333-333333333332';
  v_path_a TEXT;
  v_path_b TEXT;
  v_count INTEGER;
  v_blocked BOOLEAN;
  v_err_msg TEXT;
  v_has_bypass BOOLEAN;
BEGIN
  -- 4.1 Locate two existing Supabase Auth test accounts (newest 2 users)
  SELECT id, COALESCE(email, '') INTO v_user_a, v_email_a
  FROM auth.users
  ORDER BY created_at DESC
  LIMIT 1 OFFSET 0;

  SELECT id, COALESCE(email, '') INTO v_user_b, v_email_b
  FROM auth.users
  ORDER BY created_at DESC
  LIMIT 1 OFFSET 1;

  IF v_user_a IS NULL OR v_user_b IS NULL OR v_user_a = v_user_b THEN
    RAISE EXCEPTION 'PRECONDITION: Create at least two distinct test accounts in Supabase Dashboard -> Authentication -> Users before running Section 4.';
  END IF;

  -- Ensure profile rows exist for users created prior to migration 0001 (rolled back at end)
  INSERT INTO public.profiles (id, email)
  VALUES (v_user_a, v_email_a), (v_user_b, v_email_b)
  ON CONFLICT (id) DO NOTHING;

  -- 4.2 Verify `cyberx_api_user` role properties directly from pg_roles / memberships
  SELECT rolbypassrls OR rolsuper INTO v_has_bypass
  FROM pg_catalog.pg_roles WHERE rolname = 'cyberx_api_user';
  IF v_has_bypass IS DISTINCT FROM FALSE THEN
    RAISE EXCEPTION 'ROLE FAILURE: cyberx_api_user missing or has superuser/bypassrls';
  END IF;

  IF pg_has_role('cyberx_api_user', 'service_role', 'MEMBER')
     OR pg_has_role('cyberx_api_user', 'postgres', 'MEMBER') THEN
    RAISE EXCEPTION 'ROLE FAILURE: cyberx_api_user must NOT be a member of service_role or postgres';
  END IF;

  IF NOT pg_has_role('cyberx_api_user', 'authenticated', 'MEMBER') THEN
    RAISE EXCEPTION 'ROLE FAILURE: cyberx_api_user must be granted authenticated';
  END IF;

  -- 4.3 Switch to `authenticated` (NOBYPASSRLS) directly in SQL Editor
  PERFORM pg_catalog.set_config('role', 'authenticated', true);
  IF current_user <> 'authenticated' THEN
    RAISE EXCEPTION 'ROLE FAILURE: Failed to assume authenticated role';
  END IF;

  SELECT rolbypassrls OR rolsuper INTO v_has_bypass
  FROM pg_catalog.pg_roles WHERE rolname = 'authenticated';
  IF v_has_bypass IS DISTINCT FROM FALSE THEN
    RAISE EXCEPTION 'ROLE FAILURE: authenticated must not have superuser or bypassrls';
  END IF;

  PERFORM pg_catalog.set_config('request.jwt.claim.sub', v_user_a::text, true);
  PERFORM pg_catalog.set_config('request.jwt.claims', json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);

  INSERT INTO public.cases (user_id, title, status, category, incident_data, report_generated)
  VALUES (v_user_a, 'Verify Case A', 'Active', 'phishing', '{"description":"User A test"}'::jsonb, false)
  RETURNING id INTO v_case_a;

  v_path_a := v_user_a::text || '/' || v_case_a::text || '/' || v_ev_a::text || '/verify-a.png';
  INSERT INTO public.intelligence_assessments (case_id, user_id, risk_severity, assessment_confidence, executive_summary_note)
  VALUES (v_case_a, v_user_a, 'Moderate', 'Moderate', 'User A assessment note');

  INSERT INTO public.complaint_drafts (case_id, user_id, status, sections, generated_sections)
  VALUES (v_case_a, v_user_a, 'Draft', '{"subject":"User A Draft"}'::jsonb, '{"subject":"User A Draft"}'::jsonb);

  INSERT INTO public.evidence_files (id, case_id, user_id, file_name, mime_type, size_bytes, storage_path, upload_status)
  VALUES (v_ev_a, v_case_a, v_user_a, 'verify-a.png', 'image/png', 512, v_path_a, 'pending_upload');

  -- Positive User A checks (DB + Storage own path INSERT/SELECT; rolled back at end)
  SELECT count(*) INTO v_count FROM public.cases WHERE id = v_case_a;
  IF v_count <> 1 THEN RAISE EXCEPTION 'POSITIVE FAILURE: User A could not read own case'; END IF;

  INSERT INTO storage.objects (bucket_id, name) VALUES ('evidence-private', v_path_a);
  SELECT count(*) INTO v_count FROM storage.objects WHERE bucket_id = 'evidence-private' AND name = v_path_a;
  IF v_count <> 1 THEN RAISE EXCEPTION 'POSITIVE STORAGE FAILURE: User A could not read own object'; END IF;

  -- 4.4 Switch transaction identity to User B and create User B records
  PERFORM pg_catalog.set_config('request.jwt.claim.sub', v_user_b::text, true);
  PERFORM pg_catalog.set_config('request.jwt.claims', json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);

  INSERT INTO public.cases (user_id, title, status, category, incident_data, report_generated)
  VALUES (v_user_b, 'Verify Case B', 'Active', 'financial_fraud', '{"description":"User B confidential"}'::jsonb, true)
  RETURNING id INTO v_case_b;

  v_path_b := v_user_b::text || '/' || v_case_b::text || '/' || v_ev_b::text || '/secret-b.png';
  INSERT INTO public.intelligence_assessments (case_id, user_id, risk_severity, assessment_confidence, executive_summary_note)
  VALUES (v_case_b, v_user_b, 'High', 'Moderate', 'User B confidential note');

  INSERT INTO public.complaint_drafts (case_id, user_id, status, sections, generated_sections)
  VALUES (v_case_b, v_user_b, 'Draft', '{"subject":"User B Confidential Draft"}'::jsonb, '{"subject":"User B Confidential Draft"}'::jsonb);

  INSERT INTO public.evidence_files (id, case_id, user_id, file_name, mime_type, size_bytes, storage_path, upload_status)
  VALUES (v_ev_b, v_case_b, v_user_b, 'secret-b.png', 'image/png', 1024, v_path_b, 'pending_upload');

  INSERT INTO storage.objects (bucket_id, name) VALUES ('evidence-private', v_path_b);
  SELECT count(*) INTO v_count FROM storage.objects WHERE bucket_id = 'evidence-private' AND name = v_path_b;
  IF v_count <> 1 THEN RAISE EXCEPTION 'POSITIVE STORAGE FAILURE: User B could not read own object'; END IF;

  -- 4.5 Switch back to User A and assert full cross-user isolation (SELECT, UPDATE, DELETE, INSERT, Storage)
  PERFORM pg_catalog.set_config('request.jwt.claim.sub', v_user_a::text, true);
  PERFORM pg_catalog.set_config('request.jwt.claims', json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);

  -- Cross-user SELECT isolation
  SELECT count(*) INTO v_count FROM public.cases WHERE id = v_case_b;
  IF v_count <> 0 THEN RAISE EXCEPTION 'RLS FAILURE: User A read User B case'; END IF;
  SELECT count(*) INTO v_count FROM public.intelligence_assessments WHERE case_id = v_case_b;
  IF v_count <> 0 THEN RAISE EXCEPTION 'RLS FAILURE: User A read User B assessment'; END IF;
  SELECT count(*) INTO v_count FROM public.complaint_drafts WHERE case_id = v_case_b;
  IF v_count <> 0 THEN RAISE EXCEPTION 'RLS FAILURE: User A read User B complaint draft'; END IF;
  SELECT count(*) INTO v_count FROM public.evidence_files WHERE case_id = v_case_b;
  IF v_count <> 0 THEN RAISE EXCEPTION 'RLS FAILURE: User A read User B evidence'; END IF;
  SELECT count(*) INTO v_count FROM storage.objects WHERE bucket_id = 'evidence-private' AND name = v_path_b;
  IF v_count <> 0 THEN RAISE EXCEPTION 'STORAGE RLS FAILURE: User A saw User B storage object'; END IF;

  -- Cross-user UPDATE isolation (0 rows affected)
  UPDATE public.cases SET title = 'Tampered' WHERE id = v_case_b;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN RAISE EXCEPTION 'RLS FAILURE: User A updated User B case'; END IF;

  UPDATE public.intelligence_assessments SET executive_summary_note = 'Tampered' WHERE case_id = v_case_b;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN RAISE EXCEPTION 'RLS FAILURE: User A updated User B assessment'; END IF;

  UPDATE public.complaint_drafts SET status = 'Exported' WHERE case_id = v_case_b;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN RAISE EXCEPTION 'RLS FAILURE: User A updated User B complaint draft'; END IF;

  UPDATE public.evidence_files SET file_name = 'tampered.png' WHERE id = v_ev_b;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN RAISE EXCEPTION 'RLS FAILURE: User A updated User B evidence row'; END IF;

  -- Cross-user DELETE isolation on domain tables (0 rows affected; direct SQL DELETE on storage.objects is blocked by Supabase protect_delete trigger and enforced via Storage API + rollback cleanup)
  DELETE FROM public.evidence_files WHERE id = v_ev_b;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN RAISE EXCEPTION 'RLS FAILURE: User A deleted User B evidence row'; END IF;

  DELETE FROM public.complaint_drafts WHERE case_id = v_case_b;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN RAISE EXCEPTION 'RLS FAILURE: User A deleted User B complaint draft'; END IF;

  DELETE FROM public.intelligence_assessments WHERE case_id = v_case_b;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN RAISE EXCEPTION 'RLS FAILURE: User A deleted User B assessment'; END IF;

  DELETE FROM public.cases WHERE id = v_case_b;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN RAISE EXCEPTION 'RLS FAILURE: User A deleted User B case'; END IF;

  -- Cross-user INSERT attachment blocked explicitly by RLS message or composite FK (never silent missing grant)
  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.complaint_drafts (case_id, user_id, status, sections, generated_sections)
    VALUES (v_case_b, v_user_a, 'Draft', '{"subject":"Cross-tenant attach"}'::jsonb, '{}'::jsonb);
  EXCEPTION
    WHEN insufficient_privilege THEN
      GET STACKED DIAGNOSTICS v_err_msg = MESSAGE_TEXT;
      IF v_err_msg ILIKE '%row-level security%' THEN
        v_blocked := TRUE;
      ELSE
        RAISE EXCEPTION 'Unexpected permission error (not RLS): %', v_err_msg;
      END IF;
    WHEN foreign_key_violation THEN
      v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAILURE: User A attached child complaint draft to User B case';
  END IF;

  -- Cross-user Storage INSERT into User B folder blocked strictly by RLS message
  v_blocked := FALSE;
  BEGIN
    INSERT INTO storage.objects (bucket_id, name)
    VALUES ('evidence-private', v_user_b::text || '/' || v_case_b::text || '/' || v_ev_b::text || '/forged.png');
  EXCEPTION
    WHEN insufficient_privilege THEN
      GET STACKED DIAGNOSTICS v_err_msg = MESSAGE_TEXT;
      IF v_err_msg ILIKE '%row-level security%' THEN
        v_blocked := TRUE;
      ELSE
        RAISE EXCEPTION 'Unexpected Storage permission error (not RLS): %', v_err_msg;
      END IF;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'STORAGE RLS FAILURE: User A inserted object into User B path';
  END IF;

  -- Confirm User B records & object remain intact after User A's negative probes (all test rows cleaned up by ROLLBACK)
  PERFORM pg_catalog.set_config('request.jwt.claim.sub', v_user_b::text, true);
  PERFORM pg_catalog.set_config('request.jwt.claims', json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO v_count FROM public.cases WHERE id = v_case_b;
  IF v_count <> 1 THEN RAISE EXCEPTION 'INTEGRITY FAILURE: User B case missing after User A probes'; END IF;
  SELECT count(*) INTO v_count FROM storage.objects WHERE bucket_id = 'evidence-private' AND name = v_path_b;
  IF v_count <> 1 THEN RAISE EXCEPTION 'INTEGRITY FAILURE: User B storage object missing after User A probes'; END IF;

  RAISE NOTICE 'SUCCESS: Verified cyberx_api_user catalog grants, authenticated NOBYPASSRLS isolation, positive CRUD/Storage, and full User A vs User B rollback-safe isolation (direct LOGIN session check is Scope B / Section 5).';
END $$;

ROLLBACK;

SELECT
  current_user AS post_rollback_role,
  NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '') AS cleared_claim_sub,
  NULLIF(pg_catalog.current_setting('request.jwt.claims', true), '') AS cleared_claims_json;
