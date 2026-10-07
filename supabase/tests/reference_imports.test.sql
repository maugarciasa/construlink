BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('17000000-0000-4000-8000-000000000001', 'reference-a@construlink.test'),
  ('17000000-0000-4000-8000-000000000002', 'reference-b@construlink.test');
INSERT INTO public.works (id, owner_id, name, timezone, created_by) VALUES
  ('27000000-0000-4000-8000-000000000001', '17000000-0000-4000-8000-000000000001', 'Obra referência A', 'America/Sao_Paulo', '17000000-0000-4000-8000-000000000001'),
  ('27000000-0000-4000-8000-000000000002', '17000000-0000-4000-8000-000000000002', 'Obra referência B', 'America/Sao_Paulo', '17000000-0000-4000-8000-000000000002');
INSERT INTO app_private.document_verifier_config (singleton, secret_hash)
VALUES (true, extensions.digest(convert_to(repeat('b', 64), 'UTF8'), 'sha256'))
ON CONFLICT (singleton) DO UPDATE SET secret_hash = EXCLUDED.secret_hash;

SELECT is((SELECT public FROM storage.buckets WHERE id = 'cost-reference-files'), false, 'reference source bucket is private');
SELECT is((SELECT file_size_limit FROM storage.buckets WHERE id = 'cost-reference-files'), 15728640::bigint, 'reference source bucket caps files at 15 MiB');
SELECT ok(
  (SELECT allowed_mime_types = array['text/csv','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']::text[]
   FROM storage.buckets WHERE id = 'cost-reference-files'),
  'reference source bucket allows only CSV and XLSX'
);
SELECT ok(NOT has_table_privilege('authenticated', 'public.cost_reference_versions', 'INSERT'), 'clients cannot create reference versions directly');
SELECT ok(NOT has_table_privilege('authenticated', 'public.cost_reference_versions', 'UPDATE'), 'reference versions cannot be rewritten directly');
SELECT ok(NOT has_table_privilege('authenticated', 'public.cost_reference_versions', 'DELETE'), 'reference versions cannot be deleted directly');
SELECT ok(NOT has_column_privilege('authenticated', 'public.cost_reference_versions', 'source_storage_path', 'SELECT'), 'private storage paths are hidden from table reads');
SELECT ok(has_column_privilege('authenticated', 'public.cost_reference_versions', 'source_worksheet_name', 'SELECT'), 'the selected worksheet name is available to the owning UI');
SELECT ok(NOT has_table_privilege('authenticated', 'public.cost_reference_items', 'INSERT'), 'clients cannot bypass validated item imports');
SELECT ok(NOT has_function_privilege('anon', 'public.import_cost_reference_version(uuid,uuid,jsonb)', 'EXECUTE'), 'anonymous clients cannot import reference data');
SELECT ok((SELECT prosecdef FROM pg_proc WHERE oid = 'public.import_cost_reference_version(uuid,uuid,jsonb)'::regprocedure), 'the narrow import RPC uses a definer role');
SELECT is(
  (SELECT r.rolname FROM pg_proc p JOIN pg_roles r ON r.oid = p.proowner
   WHERE p.oid = 'public.import_cost_reference_version(uuid,uuid,jsonb)'::regprocedure),
  'construlink_finance_executor',
  'the import RPC runs as the restricted finance executor'
);
SELECT ok(EXISTS (
  SELECT 1 FROM pg_attribute
  WHERE attrelid = 'public.cost_reference_versions'::regclass
    AND attname = 'source_worksheet_name' AND attnotnull
), 'reference versions persist a non-null worksheet identity');
SELECT ok(EXISTS (
  SELECT 1 FROM pg_constraint
  WHERE conrelid = 'public.cost_reference_versions'::regclass
    AND conname = 'cost_reference_versions_source_sheet_identity_key'
    AND pg_get_constraintdef(oid) ILIKE '%source_worksheet_name%'
), 'file identity uniqueness includes the selected worksheet');
SELECT ok(EXISTS (
  SELECT 1 FROM pg_constraint
  WHERE conrelid = 'public.cost_reference_versions'::regclass
    AND conname = 'cost_reference_versions_label_sheet_identity_key'
    AND pg_get_constraintdef(oid) ILIKE '%source_worksheet_name%'
), 'version-label uniqueness permits distinct selected worksheets');
SELECT ok(EXISTS (
  SELECT 1 FROM pg_proc
  WHERE oid = 'public.list_cost_reference_items(uuid,uuid,text,integer)'::regprocedure
    AND NOT prosecdef
    AND has_function_privilege('authenticated', oid, 'EXECUTE')
    AND NOT has_function_privilege('anon', oid, 'EXECUTE')
), 'item search runs as invoker and is callable only by authenticated users');
SELECT ok(EXISTS (
  SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
    AND policyname = 'cost_reference_source_delete_orphan' AND cmd = 'DELETE'
    AND qual ILIKE '%can_delete_unlinked_cost_reference_source%'
    AND qual NOT ILIKE '%cost_reference_versions%'
), 'Storage deletion is limited to unlinked orphan source objects');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
    AND policyname LIKE 'cost_reference_source_%' AND cmd IN ('UPDATE', 'ALL')
), 'reference source objects cannot be replaced');
SELECT ok(EXISTS (
  SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
    AND policyname = 'cost_reference_source_owner_insert'
    AND with_check LIKE '%storage.foldername(objects.name)%'
    AND with_check NOT LIKE '%storage.foldername(w.name)%'
    AND with_check ILIKE '%contentlength%'
), 'reference upload policy uses the object path and the preflight content length');
SELECT ok(EXISTS (
  SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
    AND policyname = 'cost_reference_source_owner_select'
    AND qual LIKE '%storage.foldername(objects.name)%'
    AND qual NOT LIKE '%storage.foldername(w.name)%'
), 'reference source reads check the storage object path');
SELECT ok(EXISTS (
  SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
    AND policyname = 'cost_reference_source_executor_select'
    AND qual LIKE '%storage.foldername(objects.name)%'
    AND qual NOT LIKE '%storage.foldername(w.name)%'
), 'reference import executor reads the requested object path');
SELECT ok(EXISTS (
  SELECT 1 FROM pg_proc p JOIN pg_roles r ON r.oid = p.proowner
  WHERE p.oid = 'app_private.can_delete_unlinked_cost_reference_source(text)'::regprocedure
    AND p.prosecdef AND r.rolname = 'construlink_finance_executor'
    AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
    AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
), 'hidden linkage check runs as the restricted executor and is callable only by authenticated users');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '17000000-0000-4000-8000-000000000001';
SET LOCAL "request.headers" = '{}';
SELECT is((SELECT count(*) FROM public.cost_reference_versions), 0::bigint, 'an owner starts with no imported versions');
SELECT throws_ok($$SELECT public.import_cost_reference_version(
  '27000000-0000-4000-8000-000000000001', NULL,
  '{"kind":"sinapi","datasetName":"SINAPI local test","versionLabel":"2026-09","sourceTitle":"Fixture","sourcePublisher":"Teste","licenseEvidence":"Fixture sintética apenas para teste","sourceUrl":null,"competence":"2026-09","regionCode":"SP","desonerated":false,"filename":"fixture.csv","sha256Hex":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","sourceStoragePath":"17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/37000000-0000-4000-8000-000000000001.csv","sourceSizeBytes":"20","items":[{"code":"TEST-001","description":"Fixture local sem preço real","unit":"M2","unitPriceCents":"1200"}]}'::jsonb
)$$, '42501', NULL, 'direct RPC calls cannot forge an import without the server-only credential');
SELECT throws_ok($$SELECT public.cost_reference_source_record(
  '27000000-0000-4000-8000-000000000001', '47000000-0000-4000-8000-000000000001'
)$$, '42501', NULL, 'direct RPC calls cannot retrieve the private file path without the credential');
SET LOCAL "request.headers" = '{"x-document-verifier":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"}';
SELECT throws_ok($$SELECT public.cost_reference_source_record(
  '27000000-0000-4000-8000-000000000001', '47000000-0000-4000-8000-000000000001'
)$$, '42501', NULL, 'an invalid verifier cannot retrieve the private source path');
SELECT throws_ok($$SELECT public.import_cost_reference_version(
  '27000000-0000-4000-8000-000000000001', NULL,
  '{"kind":"sinapi","datasetName":"SINAPI local test","versionLabel":"2026-09","sourceTitle":"Fixture","sourcePublisher":"Teste","licenseEvidence":"Fixture sintética apenas para teste","sourceUrl":null,"competence":"2026-09","regionCode":"SP","desonerated":false,"filename":"fixture.csv","sha256Hex":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","sourceStoragePath":"17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/37000000-0000-4000-8000-000000000001.csv","sourceSizeBytes":"20","items":[{"code":"TEST-001","description":"Fixture local sem preço real","unit":"M2","unitPriceCents":"1200"}]}'::jsonb
)$$, '42501', NULL, 'an invalid verifier secret is rejected');

SET LOCAL "request.headers" = '{"x-document-verifier":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"}';
SELECT throws_ok($$SELECT public.import_cost_reference_version(
  '27000000-0000-4000-8000-000000000001', NULL,
  '{"kind":"sinapi","datasetName":"SINAPI local test","versionLabel":"2026-09","sourceTitle":"Fixture","sourcePublisher":"Teste","licenseEvidence":"Fixture sintética apenas para teste","sourceUrl":null,"competence":"2026-09","regionCode":"SP","desonerated":false,"filename":"fixture.csv","sha256Hex":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","sourceStoragePath":"17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/37000000-0000-4000-8000-000000000001.csv","sourceSizeBytes":"20","items":[{"code":"TEST-001","description":"Fixture local sem preço real","unit":"M2","unitPriceCents":"1200"}]}'::jsonb
)$$, '23503', NULL, 'even a valid verifier cannot register a claimed source file that is absent from private Storage');
SELECT throws_ok($$SELECT public.import_cost_reference_version(
  '27000000-0000-4000-8000-000000000002', NULL,
  '{"kind":"sinapi","datasetName":"SINAPI local test","versionLabel":"2026-09","sourceTitle":"Fixture","sourcePublisher":"Teste","licenseEvidence":"Fixture sintética apenas para teste","sourceUrl":null,"competence":"2026-09","regionCode":"SP","desonerated":false,"filename":"fixture.csv","sha256Hex":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","sourceStoragePath":"17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/37000000-0000-4000-8000-000000000001.csv","sourceSizeBytes":"20","items":[{"code":"TEST-001","description":"Fixture local sem preço real","unit":"M2","unitPriceCents":"1200"}]}'::jsonb
)$$, '42501', NULL, 'an owner cannot import references into another owner work');
RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '17000000-0000-4000-8000-000000000002';
SELECT is((SELECT count(*) FROM public.cost_reference_versions), 0::bigint, 'another owner cannot read reference versions');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
