-- Rollback 0003: Remove CyberX private evidence Storage policies.
-- Does not forcefully delete non-empty storage buckets/objects to prevent accidental data loss;
-- empty the bucket via Supabase Storage API before deleting the bucket record if desired.

DROP POLICY IF EXISTS evidence_private_delete_own ON storage.objects;
DROP POLICY IF EXISTS evidence_private_no_update ON storage.objects;
DROP POLICY IF EXISTS evidence_private_insert_own ON storage.objects;
DROP POLICY IF EXISTS evidence_private_select_own ON storage.objects;

DELETE FROM storage.buckets
WHERE id = 'evidence-private'
  AND NOT EXISTS (
    SELECT 1 FROM storage.objects WHERE bucket_id = 'evidence-private'
  );
