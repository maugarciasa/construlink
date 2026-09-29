BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('16000000-0000-4000-8000-000000000001', 'library-a@construlink.test'),
  ('16000000-0000-4000-8000-000000000002', 'library-b@construlink.test');
INSERT INTO public.works (id, owner_id, name, timezone, created_by) VALUES
  ('26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001', 'Library work A', 'America/Sao_Paulo', '16000000-0000-4000-8000-000000000001'),
  ('26000000-0000-4000-8000-000000000002', '16000000-0000-4000-8000-000000000002', 'Library work B', 'America/Sao_Paulo', '16000000-0000-4000-8000-000000000002');
INSERT INTO public.documents (id, work_id, storage_path, original_filename, mime_type, file_size_bytes, sha256, status, created_by) VALUES
  ('36000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001/26000000-0000-4000-8000-000000000001/36000000-0000-4000-8000-000000000001/46000000-0000-4000-8000-000000000001', 'garantia.pdf', 'application/pdf', 20, decode(repeat('a', 64), 'hex'), 'ready', '16000000-0000-4000-8000-000000000001'),
  ('36000000-0000-4000-8000-000000000002', '26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001/26000000-0000-4000-8000-000000000001/36000000-0000-4000-8000-000000000002/46000000-0000-4000-8000-000000000002', 'garantia-revisada.pdf', 'application/pdf', 22, decode(repeat('b', 64), 'hex'), 'ready', '16000000-0000-4000-8000-000000000001'),
  ('36000000-0000-4000-8000-000000000003', '26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001/26000000-0000-4000-8000-000000000001/36000000-0000-4000-8000-000000000003/46000000-0000-4000-8000-000000000003', 'other.pdf', 'application/pdf', 20, decode(repeat('c', 64), 'hex'), 'ready', '16000000-0000-4000-8000-000000000001');

SELECT ok(has_function_privilege('authenticated', 'public.document_library_snapshot(uuid)', 'EXECUTE'), 'authenticated owner can read the safe library snapshot');
SELECT ok(NOT has_table_privilege('authenticated', 'public.document_library_items', 'DELETE'), 'owners cannot delete library history');
SELECT ok(NOT has_table_privilege('authenticated', 'public.document_library_versions', 'UPDATE'), 'owners cannot rewrite version history');
SELECT ok(NOT has_table_privilege('authenticated', 'public.document_library_versions', 'DELETE'), 'owners cannot delete version history');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '16000000-0000-4000-8000-000000000001';
SELECT set_config('test.library_item_id', public.create_document_library_item(
  '26000000-0000-4000-8000-000000000001',
  '36000000-0000-4000-8000-000000000001',
  'Garantia dos metais', 'warranty', 'Documento do fabricante', 'Fornecedor exemplo', 'GAR-123',
  '2026-01-01', '2028-01-01', 'Versão original'
)::text, true);
SELECT is(
  public.append_document_library_version('26000000-0000-4000-8000-000000000001', current_setting('test.library_item_id')::uuid, '36000000-0000-4000-8000-000000000002', 'Revisão do fabricante'),
  2,
  'a replacement file creates the next immutable version'
);
SELECT is(
  public.create_document_library_item(
    '26000000-0000-4000-8000-000000000001', '36000000-0000-4000-8000-000000000001',
    'Garantia dos metais', 'warranty', 'Documento do fabricante', 'Fornecedor exemplo', 'GAR-123',
    '2026-01-01', '2028-01-01', 'Versão original'
  )::text,
  current_setting('test.library_item_id'),
  'retrying an identical create returns the existing item'
);
SELECT is(
  public.append_document_library_version('26000000-0000-4000-8000-000000000001', current_setting('test.library_item_id')::uuid, '36000000-0000-4000-8000-000000000002', 'Revisão do fabricante'),
  2,
  'retrying an identical version append returns its existing number'
);
SELECT throws_ok(
  $$SELECT public.append_document_library_version('26000000-0000-4000-8000-000000000001', current_setting('test.library_item_id')::uuid, '36000000-0000-4000-8000-000000000002', 'nota diferente')$$,
  '23505', NULL, 'a stored file cannot be attached twice as another version'
);
SELECT throws_ok(
  $$SELECT public.create_document_library_item('26000000-0000-4000-8000-000000000001', '36000000-0000-4000-8000-000000000003', 'Projeto inválido', 'project', NULL, 'Fabricante', NULL, NULL, NULL, NULL)$$,
  '22023', NULL, 'warranty fields cannot be attached to another category'
);
SELECT throws_ok(
  $$SELECT public.update_document_library_item('26000000-0000-4000-8000-000000000001', current_setting('test.library_item_id')::uuid, 'Garantia dos metais', 'warranty', NULL, 'Fornecedor', NULL, '2028-01-01', '2027-01-01')$$,
  '22023', NULL, 'warranty expiration cannot precede its start'
);
SELECT throws_ok(
  $$SELECT public.append_document_library_version('26000000-0000-4000-8000-000000000002', current_setting('test.library_item_id')::uuid, '36000000-0000-4000-8000-000000000003', NULL)$$,
  '42501', NULL, 'owner cannot attach a document across works'
);
SELECT ok(
  jsonb_array_length(public.document_library_snapshot('26000000-0000-4000-8000-000000000001') -> 0 -> 'versions') = 2
  and public.document_library_snapshot('26000000-0000-4000-8000-000000000001') -> 0 -> 'versions' -> 0 ->> 'versionNumber' = '2'
  and public.document_library_snapshot('26000000-0000-4000-8000-000000000001') -> 0 -> 'versions' -> 1 ->> 'versionNumber' = '1',
  'snapshot returns versions in descending order'
);
SELECT ok(
  not (public.document_library_snapshot('26000000-0000-4000-8000-000000000001')::text ilike '%storage_path%')
  and not (public.document_library_snapshot('26000000-0000-4000-8000-000000000001')::text ilike '%sha256%'),
  'snapshot never exposes object paths or file hashes'
);
SELECT throws_ok(
  $$UPDATE public.document_library_items SET title = 'Burlado' WHERE id = current_setting('test.library_item_id')::uuid$$,
  '42501', NULL, 'owner cannot bypass the metadata update command'
);
SELECT throws_ok(
  $$UPDATE public.document_library_versions SET version_note = 'Burlado' WHERE library_item_id = current_setting('test.library_item_id')::uuid$$,
  '42501', NULL, 'owner cannot rewrite an immutable version'
);
SELECT throws_ok(
  $$DELETE FROM public.document_library_versions WHERE library_item_id = current_setting('test.library_item_id')::uuid$$,
  '42501', NULL, 'owner cannot delete an immutable version'
);

SET LOCAL "request.jwt.claim.sub" = '16000000-0000-4000-8000-000000000002';
SELECT is(
  public.document_library_snapshot('26000000-0000-4000-8000-000000000002'),
  '[]'::jsonb,
  'another owner sees no library entries from this work'
);
SELECT throws_ok(
  $$SELECT public.document_library_snapshot('26000000-0000-4000-8000-000000000001')$$,
  '42501', NULL, 'another owner cannot read a work library snapshot'
);

SELECT * FROM finish();
ROLLBACK;
