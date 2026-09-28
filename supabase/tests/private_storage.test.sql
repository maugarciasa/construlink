BEGIN;
SELECT no_plan();

SELECT is((SELECT public FROM storage.buckets WHERE id = 'work-documents'), false, 'work documents bucket is private');
SELECT is((SELECT file_size_limit FROM storage.buckets WHERE id = 'work-documents'), 15728640::bigint, 'bucket enforces a 15 MiB limit');
SELECT ok(
  (SELECT allowed_mime_types @> array['application/pdf','image/jpeg','image/png','image/webp']::text[]
     and cardinality(allowed_mime_types) = 4
   FROM storage.buckets WHERE id = 'work-documents'),
  'bucket allows only the four supported document MIME types'
);
SELECT ok(
  EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'work_documents_select_ready'),
  'storage reads require a ready document row'
);
SELECT ok(
  EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'work_documents_insert_pending'),
  'storage uploads require a pending document row'
);
SELECT ok(NOT has_table_privilege('authenticated', 'public.documents', 'UPDATE'), 'authenticated users cannot mark documents ready directly');
SELECT ok(has_table_privilege('authenticated', 'public.documents', 'INSERT'), 'authenticated owners can reserve pending documents');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM pg_policies
  WHERE schemaname = 'storage' AND tablename = 'objects' AND cmd in ('UPDATE', 'DELETE', 'ALL')
    AND policyname like 'work_documents_%'
), 'the work documents policies do not permit replacement or deletion');

SELECT * FROM finish();
ROLLBACK;
