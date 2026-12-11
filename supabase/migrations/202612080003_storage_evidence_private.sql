-- Migration 0003: Private Evidence Storage Bucket & Object-Level Ownership Policies
-- Object path convention enforced strictly:
--   {user_id}/{case_id}/{evidence_id}/{sanitized_filename}

INSERT INTO storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
VALUES (
  'evidence-private',
  'evidence-private',
  FALSE,
  10485760, -- 10 MB per evidence file
  ARRAY[
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'application/pdf',
    'message/rfc822',
    'text/plain'
  ]
)
ON CONFLICT (id) DO UPDATE
SET public = FALSE,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Ensure Storage objects cannot be read or modified without matching ownership in both path & DB metadata
DROP POLICY IF EXISTS evidence_private_select_own ON storage.objects;
CREATE POLICY evidence_private_select_own ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'evidence-private'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND EXISTS (
      SELECT 1
      FROM public.evidence_files ef
      JOIN public.cases c
        ON c.id = ef.case_id AND c.user_id = ef.user_id
      WHERE ef.storage_path = name
        AND ef.user_id = (SELECT auth.uid())
        AND c.id::text = (storage.foldername(name))[2]
        AND ef.id::text = (storage.foldername(name))[3]
    )
  );

DROP POLICY IF EXISTS evidence_private_insert_own ON storage.objects;
CREATE POLICY evidence_private_insert_own ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'evidence-private'
    AND pg_catalog.array_length(storage.foldername(name), 1) = 3
    AND name ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[^/]+$'
    AND pg_catalog.strpos(name, pg_catalog.chr(92)) = 0
    AND pg_catalog.strpos(name, '..') = 0
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND EXISTS (
      SELECT 1
      FROM public.evidence_files ef
      JOIN public.cases c
        ON c.id = ef.case_id AND c.user_id = ef.user_id
      WHERE ef.storage_path = name
        AND ef.user_id = (SELECT auth.uid())
        AND c.id::text = (storage.foldername(name))[2]
        AND ef.id::text = (storage.foldername(name))[3]
        AND ef.upload_status IN ('pending_upload', 'uploaded')
    )
  );

-- Disallow in-place object overwrites; replacements require delete + new registered evidence row
DROP POLICY IF EXISTS evidence_private_no_update ON storage.objects;
CREATE POLICY evidence_private_no_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'evidence-private' AND FALSE
  )
  WITH CHECK (
    bucket_id = 'evidence-private' AND FALSE
  );

DROP POLICY IF EXISTS evidence_private_delete_own ON storage.objects;
CREATE POLICY evidence_private_delete_own ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'evidence-private'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND EXISTS (
      SELECT 1
      FROM public.cases c
      WHERE c.id::text = (storage.foldername(name))[2]
        AND c.user_id = (SELECT auth.uid())
    )
  );
