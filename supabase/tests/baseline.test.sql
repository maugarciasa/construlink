BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('11000000-0000-4000-8000-000000000001', 'a@construlink.test'),
  ('11000000-0000-4000-8000-000000000002', 'b@construlink.test');

INSERT INTO public.works (id, owner_id, name) VALUES
  ('21000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000001', 'Obra A'),
  ('21000000-0000-4000-8000-000000000002', '11000000-0000-4000-8000-000000000002', 'Obra B'),
  ('21000000-0000-4000-8000-000000000009', '11000000-0000-4000-8000-000000000001', 'Obra A2');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('31000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000001', 'Materiais', 'material', 0),
  ('31000000-0000-4000-8000-000000000002', '11000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000001', 'Outros', 'other', 1),
  ('31000000-0000-4000-8000-000000000003', '11000000-0000-4000-8000-000000000002', '21000000-0000-4000-8000-000000000002', 'Materiais', 'material', 0);
INSERT INTO public.expenses (id, owner_id, work_id, category_id, occurred_on, amount_cents, description) VALUES
  ('41000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000001', '2026-09-10', 10000, 'Cimento'),
  ('41000000-0000-4000-8000-000000000002', '11000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000001', '2026-09-20', 5000, 'Areia'),
  ('41000000-0000-4000-8000-000000000003', '11000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000002', '2026-10-01', 2500, 'Taxa');
INSERT INTO public.budget_items (owner_id, work_id, category_id, planned_cents) VALUES
  ('11000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000001', 40000);

SELECT is((SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity), 0, 'every public table has RLS enabled');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '11000000-0000-4000-8000-000000000001';

SELECT is((SELECT spent_cents FROM public.work_category_totals WHERE category_id = '31000000-0000-4000-8000-000000000001'), 15000::bigint, 'category spent sums expenses');
SELECT is((SELECT planned_cents FROM public.work_category_totals WHERE category_id = '31000000-0000-4000-8000-000000000001'), 40000::bigint, 'category planned from budget item');
SELECT is((SELECT planned_cents FROM public.work_category_totals WHERE category_id = '31000000-0000-4000-8000-000000000002'), 0::bigint, 'no budget item means planned 0');
SELECT is((SELECT spent_cents FROM public.work_month_totals WHERE month = '2026-09-01'), 15000::bigint, 'month total for September');
SELECT is((SELECT count(*)::int FROM public.work_month_totals), 2, 'one row per month with expenses');
SELECT is((SELECT count(*)::int FROM public.works WHERE id IN ('21000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000002')), 1, 'owner sees only own works');
SELECT is((SELECT count(*)::int FROM public.work_category_totals WHERE work_id = '21000000-0000-4000-8000-000000000002'), 0, 'owner does not see other totals');

SELECT throws_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, occurred_on, amount_cents, description)
  VALUES ('11000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000002', '31000000-0000-4000-8000-000000000003', '2026-10-01', 100, 'x')$$,
  '23503', NULL, 'cannot insert expense into another owner work');
SELECT throws_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, occurred_on, amount_cents, description)
  VALUES ('11000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000009', '31000000-0000-4000-8000-000000000001', '2026-10-01', 100, 'x')$$,
  '23503', NULL, 'expense category must belong to the same work');
SELECT throws_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, occurred_on, amount_cents, description)
  VALUES ('11000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000001', '2026-10-01', 0, 'x')$$,
  '23514', NULL, 'amount must be positive');
SELECT throws_ok($$INSERT INTO public.categories (owner_id, work_id, name, kind, position)
  VALUES ('11000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000001', 'Materiais', 'material', 9)$$,
  '23505', NULL, 'category name unique per work');
SELECT throws_ok($$DELETE FROM public.categories WHERE id = '31000000-0000-4000-8000-000000000001'$$,
  '23503', NULL, 'category with expenses cannot be deleted');
DELETE FROM public.works WHERE id = '21000000-0000-4000-8000-000000000002';

RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.works WHERE id = '21000000-0000-4000-8000-000000000002'), 1, 'cannot delete other owner work');

SELECT is((SELECT public FROM storage.buckets WHERE id = 'receipts'), false, 'receipts bucket is private');
SELECT is((SELECT count(*)::int FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname LIKE 'receipts_%'), 4, 'receipts has 4 policies');

DELETE FROM public.expenses WHERE work_id = '21000000-0000-4000-8000-000000000001';
DELETE FROM public.works WHERE id = '21000000-0000-4000-8000-000000000001';
SELECT is((SELECT count(*)::int FROM public.categories WHERE work_id = '21000000-0000-4000-8000-000000000001'), 0, 'work delete cascades to categories');

SELECT * FROM finish();
ROLLBACK;
