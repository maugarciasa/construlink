BEGIN;
SELECT plan(8);

SET LOCAL ROLE postgres;
INSERT INTO auth.users (id, email) VALUES
  ('92000000-0000-4000-8000-000000000001', 'perf-dono@example.com'),
  ('92000000-0000-4000-8000-000000000002', 'perf-lancador@example.com');

INSERT INTO public.works (id, owner_id, name, status) VALUES
  ('92000000-0000-4000-8000-000000000010', '92000000-0000-4000-8000-000000000001', 'Obra Perf', 'active');
INSERT INTO public.work_members (work_id, user_id, role) VALUES
  ('92000000-0000-4000-8000-000000000010', '92000000-0000-4000-8000-000000000002', 'launcher');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('92000000-0000-4000-8000-000000000020', '92000000-0000-4000-8000-000000000001', '92000000-0000-4000-8000-000000000010', 'Material', 'material', 0);
INSERT INTO public.work_products (id, owner_id, work_id, name, normalized_name, default_unit, default_category_id) VALUES
  ('92000000-0000-4000-8000-000000000030', '92000000-0000-4000-8000-000000000001', '92000000-0000-4000-8000-000000000010', 'Cimento', 'cimento', 'sc', '92000000-0000-4000-8000-000000000020');
INSERT INTO public.expenses (id, owner_id, work_id, category_id, occurred_on, amount_cents, description, paid) VALUES
  ('92000000-0000-4000-8000-0000000000e1', '92000000-0000-4000-8000-000000000001', '92000000-0000-4000-8000-000000000010', '92000000-0000-4000-8000-000000000020', '2026-10-01', 3500, 'Compra 1', true),
  ('92000000-0000-4000-8000-0000000000e2', '92000000-0000-4000-8000-000000000001', '92000000-0000-4000-8000-000000000010', '92000000-0000-4000-8000-000000000020', '2026-11-05', 4200, 'Compra 2', true);
INSERT INTO public.expense_items (owner_id, work_id, expense_id, product_id, quantity, unit, unit_price_cents, total_cents, position) VALUES
  ('92000000-0000-4000-8000-000000000001', '92000000-0000-4000-8000-000000000010', '92000000-0000-4000-8000-0000000000e1', '92000000-0000-4000-8000-000000000030', 1, 'sc', 3500, 3500, 0),
  ('92000000-0000-4000-8000-000000000001', '92000000-0000-4000-8000-000000000010', '92000000-0000-4000-8000-0000000000e2', '92000000-0000-4000-8000-000000000030', 1, 'sc', 4200, 4200, 0);

-- 1-3: índices criados existem
SELECT has_index('public', 'expenses', 'expenses_installment_group_idx', 'installment_group', 'indice parcial de parcelas existe');
SELECT has_index('public', 'receipts', 'receipts_created_id_idx', ARRAY['created_at', 'id'], 'indice de ordenacao de recibos existe');
SELECT has_index('public', 'expense_items', 'expense_items_work_product_created_idx', ARRAY['work_id', 'product_id', 'created_at'], 'indice de ultimo preco por produto existe');

-- 4-5: anon bloqueado, invoker com search_path fixo
SELECT ok(NOT has_function_privilege('anon', 'public.list_work_product_catalog(uuid,boolean)', 'EXECUTE'), 'anon bloqueado em list_work_product_catalog');
SELECT ok(NOT has_function_privilege('anon', 'public.list_work_spent_totals()', 'EXECUTE'), 'anon bloqueado em list_work_spent_totals');

-- 6: dono recebe último preço unitário
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '92000000-0000-4000-8000-000000000001', true);
SELECT is(
  (SELECT last_unit_price_cents FROM public.list_work_product_catalog('92000000-0000-4000-8000-000000000010'::uuid, true) LIMIT 1),
  4200::bigint,
  'list_work_product_catalog retorna ultimo preco para o dono'
);

-- 7: list_work_spent_totals soma todos os meses em uma linha por obra
SELECT is(
  (SELECT spent_cents FROM public.list_work_spent_totals() WHERE work_id = '92000000-0000-4000-8000-000000000010'::uuid),
  7700::bigint,
  'list_work_spent_totals agrega gastos por obra'
);

-- 8: lançador recebe catálogo sem erro 42501 e sem vazar preço
SELECT set_config('request.jwt.claim.sub', '92000000-0000-4000-8000-000000000002', true);
SELECT is(
  (SELECT last_unit_price_cents IS NULL AND name = 'Cimento' FROM public.list_work_product_catalog('92000000-0000-4000-8000-000000000010'::uuid, true) LIMIT 1),
  true,
  'list_work_product_catalog oculta preco sem lancar erro 42501 para lancador'
);

SELECT * FROM finish();
ROLLBACK;
