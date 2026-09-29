BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('17000000-0000-4000-8000-000000000001', 'metadata-a@construlink.test'),
  ('17000000-0000-4000-8000-000000000002', 'metadata-b@construlink.test');
INSERT INTO public.works (id, owner_id, name, timezone, created_by) VALUES
  ('27000000-0000-4000-8000-000000000001', '17000000-0000-4000-8000-000000000001', 'Metadata work A', 'America/Sao_Paulo', '17000000-0000-4000-8000-000000000001'),
  ('27000000-0000-4000-8000-000000000002', '17000000-0000-4000-8000-000000000002', 'Metadata work B', 'America/Sao_Paulo', '17000000-0000-4000-8000-000000000002');
INSERT INTO public.stages (id, work_id, name, created_by) VALUES
  ('37000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'Acabamentos', '17000000-0000-4000-8000-000000000001'),
  ('37000000-0000-4000-8000-000000000002', '27000000-0000-4000-8000-000000000002', 'Etapa privada', '17000000-0000-4000-8000-000000000002');
INSERT INTO public.environments (id, work_id, name, created_by) VALUES
  ('38000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'Cozinha', '17000000-0000-4000-8000-000000000001'),
  ('38000000-0000-4000-8000-000000000002', '27000000-0000-4000-8000-000000000002', 'Ambiente privado', '17000000-0000-4000-8000-000000000002');
INSERT INTO public.counterparties (id, work_id, name, created_by) VALUES
  ('39000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'Fornecedor privado', '17000000-0000-4000-8000-000000000001'),
  ('39000000-0000-4000-8000-000000000002', '27000000-0000-4000-8000-000000000002', 'Contraparte privada', '17000000-0000-4000-8000-000000000002');
INSERT INTO public.documents (id, work_id, storage_path, original_filename, mime_type, file_size_bytes, sha256, status, created_by) VALUES
  ('3a000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/3a000000-0000-4000-8000-000000000001/4a000000-0000-4000-8000-000000000001', 'manual.pdf', 'application/pdf', 20, decode(repeat('a', 64), 'hex'), 'ready', '17000000-0000-4000-8000-000000000001');

SELECT ok(NOT has_table_privilege('authenticated', 'public.document_library_settings', 'UPDATE'), 'owners cannot bypass the alert-window command');
SELECT ok(has_function_privilege('authenticated', 'public.document_library_settings_snapshot(uuid)', 'EXECUTE'), 'owners can read their alert-window configuration');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '17000000-0000-4000-8000-000000000001';

SELECT is(
  (public.document_library_settings_snapshot('27000000-0000-4000-8000-000000000001') ->> 'warrantyNoticeWindowDays')::integer,
  30,
  'new work defaults to a thirty-day warranty notice window'
);
SELECT set_config('test.library_metadata_item_id', public.create_document_library_item_with_metadata(
  '27000000-0000-4000-8000-000000000001',
  '3a000000-0000-4000-8000-000000000001',
  'Manual do aquecedor', 'warranty', 'Manual e garantia', 'Fabricante', 'GAR-1', null,
  '37000000-0000-4000-8000-000000000001',
  '38000000-0000-4000-8000-000000000001',
  '39000000-0000-4000-8000-000000000001',
  ARRAY['manual', 'garantia', 'manual'],
  '2026-01-01', '2027-01-01'
)::text, true);

SELECT is(
  public.document_library_snapshot('27000000-0000-4000-8000-000000000001') -> 0 ->> 'stageName',
  'Acabamentos',
  'snapshot resolves stage name only within the same work'
);
SELECT is(
  public.document_library_snapshot('27000000-0000-4000-8000-000000000001') -> 0 -> 'tags',
  '["garantia", "manual"]'::jsonb,
  'tags are normalized into a unique deterministic list'
);
SELECT is(
  public.document_library_snapshot('27000000-0000-4000-8000-000000000001') -> 0 ->> 'effectiveOn',
  '2026-01-01',
  'effective date is returned in the item metadata'
);
SELECT is(
  public.document_library_snapshot('27000000-0000-4000-8000-000000000001') -> 0 ->> 'expiresOn',
  '2027-01-01',
  'expiration date is returned in the item metadata'
);
SELECT throws_ok(
  $$SELECT public.update_document_library_item_with_metadata(
    '27000000-0000-4000-8000-000000000001', current_setting('test.library_metadata_item_id')::uuid,
    'Manual do aquecedor', 'warranty', NULL, NULL, NULL,
    NULL, NULL, NULL, ARRAY[]::text[], '2028-01-01', '2027-01-01')$$,
  '22023', NULL,
  'expiration before effective date is rejected'
);
SELECT throws_ok(
  $$SELECT public.update_document_library_item_with_metadata(
    '27000000-0000-4000-8000-000000000001', current_setting('test.library_metadata_item_id')::uuid,
    'Manual do aquecedor', 'warranty', NULL, NULL, NULL,
    '37000000-0000-4000-8000-000000000002', NULL, NULL, ARRAY[]::text[], NULL, NULL)$$,
  '22023', NULL,
  'a stage from another work cannot be attached'
);
SELECT throws_ok(
  $$SELECT public.update_document_library_item_with_metadata(
    '27000000-0000-4000-8000-000000000001', current_setting('test.library_metadata_item_id')::uuid,
    'Manual do aquecedor', 'warranty', NULL, NULL, NULL,
    NULL, '38000000-0000-4000-8000-000000000002', NULL, ARRAY[]::text[], NULL, NULL)$$,
  '22023', NULL,
  'an environment from another work cannot be attached'
);
SELECT throws_ok(
  $$SELECT public.update_document_library_item_with_metadata(
    '27000000-0000-4000-8000-000000000001', current_setting('test.library_metadata_item_id')::uuid,
    'Manual do aquecedor', 'warranty', NULL, NULL, NULL,
    NULL, NULL, '39000000-0000-4000-8000-000000000002', ARRAY[]::text[], NULL, NULL)$$,
  '22023', NULL,
  'a counterparty from another work cannot be attached'
);
SELECT is(
  public.set_document_library_notice_window('27000000-0000-4000-8000-000000000001', 45::smallint),
  45::smallint,
  'owner can change the notice window for their work'
);
SELECT throws_ok(
  $$SELECT public.set_document_library_notice_window('27000000-0000-4000-8000-000000000001', 366::smallint)$$,
  '22023', NULL,
  'notice window rejects values over one year'
);

SET LOCAL "request.jwt.claim.sub" = '17000000-0000-4000-8000-000000000002';
SELECT is(
  (SELECT count(*)::integer FROM public.document_library_items WHERE work_id = '27000000-0000-4000-8000-000000000001'),
  0,
  'another owner cannot read document tags or metadata'
);
SELECT throws_ok(
  $$SELECT public.document_library_settings_snapshot('27000000-0000-4000-8000-000000000001')$$,
  '42501', NULL,
  'another owner cannot read the warranty notice window'
);
SELECT throws_ok(
  $$SELECT public.set_document_library_notice_window('27000000-0000-4000-8000-000000000001', 10::smallint)$$,
  '42501', NULL,
  'another owner cannot change the warranty notice window'
);

SELECT * FROM finish();
ROLLBACK;
