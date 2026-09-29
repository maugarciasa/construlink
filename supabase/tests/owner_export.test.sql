begin;
select no_plan();

insert into auth.users (id, email) values
  ('15000000-0000-4000-8000-000000000001', 'export-owner@construlink.test'),
  ('15000000-0000-4000-8000-000000000002', 'export-other@construlink.test');
insert into public.works (id, owner_id, name, created_by) values
  ('25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000001', 'Exportação A', '15000000-0000-4000-8000-000000000001'),
  ('25000000-0000-4000-8000-000000000002', '15000000-0000-4000-8000-000000000002', 'Exportação B', '15000000-0000-4000-8000-000000000002');
insert into public.stages (id, work_id, name, sort_order, created_by) values
  ('35000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', 'Etapa A', 7, '15000000-0000-4000-8000-000000000001'),
  ('35000000-0000-4000-8000-000000000002', '25000000-0000-4000-8000-000000000002', 'Etapa B', 9, '15000000-0000-4000-8000-000000000002');
insert into public.documents (id, work_id, storage_path, original_filename, mime_type, file_size_bytes, status, sha256, created_by) values
  ('45000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001',
   '15000000-0000-4000-8000-000000000001/25000000-0000-4000-8000-000000000001/45000000-0000-4000-8000-000000000001/private.pdf',
   'private.pdf', 'application/pdf', 20, 'ready', decode(repeat('a', 64), 'hex'), '15000000-0000-4000-8000-000000000001');
insert into public.cost_reference_datasets (id, work_id, kind, name, created_by) values
  ('55000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', 'sinapi', 'Base de referência', '15000000-0000-4000-8000-000000000001');
insert into public.cost_reference_versions (
  id, work_id, dataset_id, kind, version_label, source_title, source_publisher, license_evidence,
  competence, region_code, desonerated, source_filename, source_storage_path,
  source_size_bytes, source_sha256, item_count, imported_by
) values (
  '56000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001',
  '55000000-0000-4000-8000-000000000001', 'sinapi', '2026-09', 'Base SINAPI', 'CAIXA', 'Arquivo autorizado para teste',
  '2026-09-01', 'SP', true, 'base.csv',
  '15000000-0000-4000-8000-000000000001/25000000-0000-4000-8000-000000000001/56000000-0000-4000-8000-000000000001.csv',
  20, decode(repeat('b', 64), 'hex'), 1, '15000000-0000-4000-8000-000000000001'
);
insert into public.cost_reference_items (id, work_id, version_id, code, description, unit, unit_price_cents, created_by) values
  ('57000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001',
   '56000000-0000-4000-8000-000000000001', 'MAT-01', 'Material de referência', 'un', 5000,
   '15000000-0000-4000-8000-000000000001');

set local role authenticated;
set local "request.jwt.claim.sub" = '15000000-0000-4000-8000-000000000001';
select is(
  public.work_export_payload('25000000-0000-4000-8000-000000000001')->'tables'->'works'->'rows'->0->>'id',
  '25000000-0000-4000-8000-000000000001',
  'owner receives their work in the export snapshot'
);
select is(
  public.work_export_payload('25000000-0000-4000-8000-000000000001')->'tables'->'stages'->'rows'->0->>'sort_order',
  '7',
  'integer values remain exact text in portable JSON'
);
select ok(
  (public.work_export_payload('25000000-0000-4000-8000-000000000001')->'tables'->'documents'->'columns') ? 'original_filename'
  and not ((public.work_export_payload('25000000-0000-4000-8000-000000000001')->'tables'->'documents'->'columns') ? 'storage_path'),
  'document export includes permitted metadata without exposing private storage paths'
);
select ok(
  (public.work_export_payload('25000000-0000-4000-8000-000000000001')->'tables'->'cost_reference_versions'->'columns') ? 'source_filename'
  and not ((public.work_export_payload('25000000-0000-4000-8000-000000000001')->'tables'->'cost_reference_versions'->'columns') ? 'source_storage_path'),
  'reference exports honor column grants and omit private source paths'
);
select is(
  app_private.export_jsonb_preserve_numbers('{"amount":9007199254740993}'::jsonb)->>'amount',
  '9007199254740993',
  'JSON numeric values above JavaScript safe integer stay exact'
);
select throws_ok(
  $$select public.work_export_payload('25000000-0000-4000-8000-000000000002')$$,
  '42501', null,
  'owner cannot export another owner work'
);
reset role;

select * from finish();
rollback;
