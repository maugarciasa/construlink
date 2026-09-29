BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('18000000-0000-4000-8000-000000000001', 'budget-reference-a@construlink.test'),
  ('18000000-0000-4000-8000-000000000002', 'budget-reference-b@construlink.test');
INSERT INTO public.works (id, owner_id, name, created_by) VALUES
  ('28000000-0000-4000-8000-000000000001', '18000000-0000-4000-8000-000000000001', 'Obra A sintética', '18000000-0000-4000-8000-000000000001'),
  ('28000000-0000-4000-8000-000000000002', '18000000-0000-4000-8000-000000000002', 'Obra B sintética', '18000000-0000-4000-8000-000000000002');
INSERT INTO public.categories (id, work_id, name, created_by) VALUES
  ('38000000-0000-4000-8000-000000000001', '28000000-0000-4000-8000-000000000001', 'Materiais', '18000000-0000-4000-8000-000000000001');
INSERT INTO public.cost_reference_datasets (id, work_id, kind, name, created_by) VALUES
  ('48000000-0000-4000-8000-000000000001', '28000000-0000-4000-8000-000000000001', 'sinapi', 'Base sintética A', '18000000-0000-4000-8000-000000000001'),
  ('48000000-0000-4000-8000-000000000002', '28000000-0000-4000-8000-000000000002', 'sinapi', 'Base sintética B', '18000000-0000-4000-8000-000000000002');
INSERT INTO public.cost_reference_versions (
  id, work_id, dataset_id, kind, version_label, source_title, source_publisher, license_evidence,
  competence, region_code, desonerated, source_worksheet_name, source_filename, source_storage_path,
  source_size_bytes, source_sha256, item_count, imported_at, imported_by
) VALUES
  ('58000000-0000-4000-8000-000000000001', '28000000-0000-4000-8000-000000000001', '48000000-0000-4000-8000-000000000001', 'sinapi',
   'fixture-aug', 'Planilha sintética', 'Teste', 'Fixture própria', '2026-08-01', 'SP', false, 'Custos', 'a.csv',
   '18000000-0000-4000-8000-000000000001/28000000-0000-4000-8000-000000000001/68000000-0000-4000-8000-000000000001.csv',
   20, decode(repeat('a', 64), 'hex'), 1, '2026-08-01T10:00:00Z', '18000000-0000-4000-8000-000000000001'),
  ('58000000-0000-4000-8000-000000000002', '28000000-0000-4000-8000-000000000002', '48000000-0000-4000-8000-000000000002', 'sinapi',
   'fixture-b', 'Planilha sintética B', 'Teste', 'Fixture própria', '2026-08-01', 'SP', false, '', 'b.csv',
   '18000000-0000-4000-8000-000000000002/28000000-0000-4000-8000-000000000002/68000000-0000-4000-8000-000000000002.csv',
   20, decode(repeat('b', 64), 'hex'), 1, '2026-08-01T10:00:00Z', '18000000-0000-4000-8000-000000000002');
INSERT INTO public.cost_reference_items (id, work_id, version_id, code, description, unit, unit_price_cents, created_by) VALUES
  ('68000000-0000-4000-8000-000000000011', '28000000-0000-4000-8000-000000000001', '58000000-0000-4000-8000-000000000001', 'TEST-001', 'Item sintético', 'M2', 1234, '18000000-0000-4000-8000-000000000001'),
  ('68000000-0000-4000-8000-000000000012', '28000000-0000-4000-8000-000000000002', '58000000-0000-4000-8000-000000000002', 'TEST-001', 'Outro dono', 'M2', 9900, '18000000-0000-4000-8000-000000000002');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '18000000-0000-4000-8000-000000000001';
SELECT set_config('test.ref_draft', public.create_budget_draft('28000000-0000-4000-8000-000000000001', 'Inicial')::text, true);
SELECT set_config('test.ref_line', (public.save_budget_line(
  '28000000-0000-4000-8000-000000000001', current_setting('test.ref_draft')::uuid, 1,
  jsonb_build_object('scope_item_id', null, 'name', 'Revestimento', 'item_type', 'material',
    'cost_domain', 'construction', 'category_id', '38000000-0000-4000-8000-000000000001',
    'stage_id', null, 'environment_id', null, 'unit', 'M2', 'quantity', '2',
    'unit_price', '15', 'notes', null)
)->>'line_id'), true);
SELECT throws_ok($$SELECT public.set_budget_line_reference(
  '28000000-0000-4000-8000-000000000001', current_setting('test.ref_draft')::uuid,
  current_setting('test.ref_line')::uuid, 2, '68000000-0000-4000-8000-000000000012'
)$$, '23503', NULL, 'another work reference cannot attach to this line');
SELECT is(public.set_budget_line_reference(
  '28000000-0000-4000-8000-000000000001', current_setting('test.ref_draft')::uuid,
  current_setting('test.ref_line')::uuid, 2, '68000000-0000-4000-8000-000000000011'
), 3, 'owned imported item attaches to the draft');
SELECT is((SELECT reference_snapshot->>'unit_price_cents' FROM public.budget_lines
  WHERE id = current_setting('test.ref_line')::uuid), '1234', 'source price is exact integer cents');
SELECT is((SELECT reference_snapshot->>'worksheet' FROM public.budget_lines
  WHERE id = current_setting('test.ref_line')::uuid), 'Custos', 'worksheet is frozen with source identity');
SELECT is((SELECT unit_price::text FROM public.budget_lines
  WHERE id = current_setting('test.ref_line')::uuid), '15.000000', 'editable budget price remains distinct');
SELECT is((SELECT public.budget_snapshot('28000000-0000-4000-8000-000000000001')
  #>> '{versions,0,lines,0,reference,unit_price_cents}'), '1234', 'budget snapshot exposes the frozen source');
SELECT lives_ok($$SELECT public.publish_budget(
  '28000000-0000-4000-8000-000000000001', current_setting('test.ref_draft')::uuid, 3
)$$, 'owner publishes the reviewed budget');
SELECT throws_ok($$SELECT public.set_budget_line_reference(
  '28000000-0000-4000-8000-000000000001', current_setting('test.ref_draft')::uuid,
  current_setting('test.ref_line')::uuid, 3, '68000000-0000-4000-8000-000000000011'
)$$, '40001', NULL, 'approved budget cannot be relinked');
RESET ROLE;

INSERT INTO public.cost_reference_versions (
  id, work_id, dataset_id, kind, version_label, source_title, source_publisher, license_evidence,
  competence, region_code, desonerated, source_worksheet_name, source_filename, source_storage_path,
  source_size_bytes, source_sha256, item_count, imported_at, imported_by
) VALUES ('58000000-0000-4000-8000-000000000003', '28000000-0000-4000-8000-000000000001',
  '48000000-0000-4000-8000-000000000001', 'sinapi', 'fixture-sep', 'Planilha sintética nova', 'Teste',
  'Fixture própria', '2026-09-01', 'SP', false, 'Custos', 'c.csv',
  '18000000-0000-4000-8000-000000000001/28000000-0000-4000-8000-000000000001/68000000-0000-4000-8000-000000000003.csv',
  20, decode(repeat('c', 64), 'hex'), 3, '2026-09-01T10:00:00Z', '18000000-0000-4000-8000-000000000001');
INSERT INTO public.cost_reference_items (id, work_id, version_id, code, description, unit, unit_price_cents, created_by) VALUES
  ('68000000-0000-4000-8000-000000000013', '28000000-0000-4000-8000-000000000001', '58000000-0000-4000-8000-000000000003', 'TEST-001', 'Item sintético novo', 'M2', 1500, '18000000-0000-4000-8000-000000000001'),
  ('68000000-0000-4000-8000-000000000014', '28000000-0000-4000-8000-000000000001', '58000000-0000-4000-8000-000000000003', 'TEST-002', 'Código distinto', 'M2', 1600, '18000000-0000-4000-8000-000000000001'),
  ('68000000-0000-4000-8000-000000000015', '28000000-0000-4000-8000-000000000001', '58000000-0000-4000-8000-000000000003', 'TEST-003', 'Unidade distinta', 'UN', 1700, '18000000-0000-4000-8000-000000000001');
SELECT is((SELECT count(*) FROM public.budget_versions WHERE work_id = '28000000-0000-4000-8000-000000000001' AND status = 'draft'),
  0::bigint, 'importing a later version does not silently create a budget draft');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '18000000-0000-4000-8000-000000000002';
SELECT throws_ok($$SELECT public.set_budget_line_reference(
  '28000000-0000-4000-8000-000000000001', current_setting('test.ref_draft')::uuid,
  current_setting('test.ref_line')::uuid, 3, '68000000-0000-4000-8000-000000000013', true
)$$, '42501', NULL, 'another owner cannot apply a suggestion');
RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '18000000-0000-4000-8000-000000000001';
SELECT set_config('test.ref_revision', public.create_budget_draft('28000000-0000-4000-8000-000000000001', 'Revisão manual')::text, true);
SELECT is((SELECT reference_snapshot->>'unit_price_cents' FROM public.budget_lines
  WHERE budget_version_id = current_setting('test.ref_revision')::uuid), '1234', 'new draft copies the historical source snapshot');
SELECT throws_ok($$SELECT public.set_budget_line_reference(
  '28000000-0000-4000-8000-000000000001', current_setting('test.ref_revision')::uuid,
  (SELECT id FROM public.budget_lines WHERE budget_version_id = current_setting('test.ref_revision')::uuid),
  2, '68000000-0000-4000-8000-000000000014', true
)$$, '23514', NULL, 'different code cannot be suggested');
SELECT throws_ok($$SELECT public.set_budget_line_reference(
  '28000000-0000-4000-8000-000000000001', current_setting('test.ref_revision')::uuid,
  (SELECT id FROM public.budget_lines WHERE budget_version_id = current_setting('test.ref_revision')::uuid),
  2, '68000000-0000-4000-8000-000000000015', true
)$$, '23514', NULL, 'incompatible unit cannot be suggested');
SELECT is(public.set_budget_line_reference(
  '28000000-0000-4000-8000-000000000001', current_setting('test.ref_revision')::uuid,
  (SELECT id FROM public.budget_lines WHERE budget_version_id = current_setting('test.ref_revision')::uuid),
  2, '68000000-0000-4000-8000-000000000013', true
), 3, 'explicit choice applies new source price in the draft');
SELECT is((SELECT unit_price::text FROM public.budget_lines
  WHERE budget_version_id = current_setting('test.ref_revision')::uuid), '15.000000', 'new source price is exact in editable draft');
SELECT is((SELECT reference_snapshot->>'unit_price_cents' FROM public.budget_lines
  WHERE budget_version_id = current_setting('test.ref_draft')::uuid), '1234', 'approved source snapshot remains unchanged');
SELECT is((SELECT reference_snapshot->>'version_id' FROM public.budget_lines
  WHERE budget_version_id = current_setting('test.ref_revision')::uuid), '58000000-0000-4000-8000-000000000003', 'draft tracks the newer version');
SELECT is((SELECT count(*) FROM public.budget_versions WHERE work_id = '28000000-0000-4000-8000-000000000001' AND is_current),
  1::bigint, 'suggestion does not publish the draft');

SELECT * FROM finish();
ROLLBACK;
