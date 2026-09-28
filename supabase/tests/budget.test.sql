BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('13000000-0000-4000-8000-000000000001', 'budget-owner@minha-obra.test');
INSERT INTO public.works (id, owner_id, name, created_by) VALUES
  ('23000000-0000-4000-8000-000000000001', '13000000-0000-4000-8000-000000000001', 'Budget test', '13000000-0000-4000-8000-000000000001');
INSERT INTO public.categories (id, work_id, name, created_by) VALUES
  ('33000000-0000-4000-8000-000000000001', '23000000-0000-4000-8000-000000000001', 'Categoria de obra', '13000000-0000-4000-8000-000000000001');
INSERT INTO public.scope_items (id, work_id, name, item_type, category_id, unit, created_by) VALUES
  ('43000000-0000-4000-8000-000000000001', '23000000-0000-4000-8000-000000000001', 'Alvenaria', 'material', '33000000-0000-4000-8000-000000000001', 'm2', '13000000-0000-4000-8000-000000000001');
INSERT INTO public.budget_versions (id, work_id, version_number, reason, created_by) VALUES
  ('53000000-0000-4000-8000-000000000001', '23000000-0000-4000-8000-000000000001', 1, 'Orçamento inicial', '13000000-0000-4000-8000-000000000001');
INSERT INTO public.budget_lines (id, work_id, budget_version_id, scope_item_id, quantity, unit, unit_price, created_by) VALUES
  ('63000000-0000-4000-8000-000000000001', '23000000-0000-4000-8000-000000000001', '53000000-0000-4000-8000-000000000001', '43000000-0000-4000-8000-000000000001', 2, 'm2', 125.50, '13000000-0000-4000-8000-000000000001');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '13000000-0000-4000-8000-000000000001';
SELECT lives_ok(
  $$SELECT public.publish_budget_version('23000000-0000-4000-8000-000000000001', '53000000-0000-4000-8000-000000000001', true)$$,
  'owner can atomically publish the initial budget'
);
SELECT is((SELECT line_total_cents FROM public.budget_lines WHERE id = '63000000-0000-4000-8000-000000000001'), 25100::bigint, 'budget line stores exact integer cents');
SELECT is((SELECT status FROM public.budget_versions WHERE id = '53000000-0000-4000-8000-000000000001'), 'approved', 'published version is approved');
SELECT ok((SELECT is_initial and is_current FROM public.budget_versions WHERE id = '53000000-0000-4000-8000-000000000001'), 'initial budget is marked current');
SELECT throws_ok($$UPDATE public.budget_versions SET reason = 'tampered' WHERE id = '53000000-0000-4000-8000-000000000001'$$, '23514', NULL, 'approved budget metadata is immutable');
SELECT throws_ok($$UPDATE public.budget_versions SET version_number = 2 WHERE id = '53000000-0000-4000-8000-000000000001'$$, '23514', NULL, 'budget version identity is immutable');
SELECT throws_ok($$UPDATE public.budget_lines SET notes = 'tampered' WHERE id = '63000000-0000-4000-8000-000000000001'$$, '23514', NULL, 'approved budget lines are immutable');
RESET ROLE;

INSERT INTO public.budget_versions (id, work_id, version_number, reason, created_by) VALUES
  ('53000000-0000-4000-8000-000000000002', '23000000-0000-4000-8000-000000000001', 2, 'Revisão', '13000000-0000-4000-8000-000000000001');
INSERT INTO public.budget_lines (id, work_id, budget_version_id, scope_item_id, quantity, unit, unit_price, created_by) VALUES
  ('63000000-0000-4000-8000-000000000002', '23000000-0000-4000-8000-000000000001', '53000000-0000-4000-8000-000000000002', '43000000-0000-4000-8000-000000000001', 2, 'm2', 140, '13000000-0000-4000-8000-000000000001');
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '13000000-0000-4000-8000-000000000001';
SELECT lives_ok(
  $$SELECT public.publish_budget_version('23000000-0000-4000-8000-000000000001', '53000000-0000-4000-8000-000000000002', false)$$,
  'owner can atomically publish a revised budget'
);
SELECT is((SELECT status FROM public.budget_versions WHERE id = '53000000-0000-4000-8000-000000000001'), 'superseded', 'prior budget remains as a superseded snapshot');
SELECT is((SELECT count(*) FROM public.budget_versions WHERE work_id = '23000000-0000-4000-8000-000000000001' AND is_current), 1::bigint, 'only one budget version remains current');

RESET ROLE;
INSERT INTO public.forecast_versions (id, work_id, version_number, reason, created_by) VALUES
  ('73000000-0000-4000-8000-000000000001', '23000000-0000-4000-8000-000000000001', 1, 'Projeção inicial', '13000000-0000-4000-8000-000000000001');
INSERT INTO public.forecast_lines (id, work_id, forecast_version_id, scope_item_id, remaining_cost_cents, created_by) VALUES
  ('83000000-0000-4000-8000-000000000001', '23000000-0000-4000-8000-000000000001', '73000000-0000-4000-8000-000000000001', '43000000-0000-4000-8000-000000000001', 25000, '13000000-0000-4000-8000-000000000001');
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '13000000-0000-4000-8000-000000000001';
SELECT lives_ok(
  $$SELECT public.publish_forecast_version('23000000-0000-4000-8000-000000000001', '73000000-0000-4000-8000-000000000001')$$,
  'owner can atomically publish a forecast snapshot'
);
SELECT is((SELECT status FROM public.forecast_versions WHERE id = '73000000-0000-4000-8000-000000000001'), 'published', 'forecast is published');
SELECT throws_ok($$UPDATE public.forecast_versions SET version_number = 2 WHERE id = '73000000-0000-4000-8000-000000000001'$$, '23514', NULL, 'forecast version identity is immutable');
SELECT throws_ok($$UPDATE public.forecast_lines SET remaining_cost_cents = 1 WHERE id = '83000000-0000-4000-8000-000000000001'$$, '23514', NULL, 'published forecast lines are immutable');

SELECT * FROM finish();
ROLLBACK;
