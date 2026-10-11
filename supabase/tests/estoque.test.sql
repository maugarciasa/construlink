BEGIN;
SELECT no_plan();

-- 1a..01 dono, 1a..02 lançador, 1a..03 acompanhante, 1a..04 estranho
-- 2a..01 obra; 3a..01-02 itens
INSERT INTO auth.users (id, email) VALUES
  ('1a000000-0000-4000-8000-000000000001', 'dono@estoque.test'),
  ('1a000000-0000-4000-8000-000000000002', 'lancador@estoque.test'),
  ('1a000000-0000-4000-8000-000000000003', 'acomp@estoque.test'),
  ('1a000000-0000-4000-8000-000000000004', 'estranho@estoque.test');
INSERT INTO public.works (id, owner_id, name) VALUES
  ('2a000000-0000-4000-8000-000000000001', '1a000000-0000-4000-8000-000000000001', 'Obra');
INSERT INTO public.work_members (work_id, user_id, role) VALUES
  ('2a000000-0000-4000-8000-000000000001', '1a000000-0000-4000-8000-000000000002', 'launcher'),
  ('2a000000-0000-4000-8000-000000000001', '1a000000-0000-4000-8000-000000000003', 'viewer');

SELECT is((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.work_stock_items'::regclass), true, 'RLS enabled on work_stock_items');
SELECT is((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.work_stock_moves'::regclass), true, 'RLS enabled on work_stock_moves');
SELECT ok((SELECT reloptions @> ARRAY['security_invoker=true'] FROM pg_class WHERE oid = 'public.work_stock_balance'::regclass), 'work_stock_balance is security_invoker');
SELECT ok(NOT has_table_privilege('anon', 'public.work_stock_balance', 'select'), 'anon cannot read the balance view');
SELECT ok(NOT has_table_privilege('authenticated', 'public.work_stock_balance', 'update'), 'the balance view is read only');

-- Dono
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"1a000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT lives_ok($$INSERT INTO public.work_stock_items (id, owner_id, work_id, name, unit, min_qty) VALUES
  ('3a000000-0000-4000-8000-000000000001', '1a000000-0000-4000-8000-000000000001', '2a000000-0000-4000-8000-000000000001', 'Cimento', 'saco', 10),
  ('3a000000-0000-4000-8000-000000000002', '1a000000-0000-4000-8000-000000000001', '2a000000-0000-4000-8000-000000000001', 'Prego', 'kg', 0)$$,
  'owner creates two items');
SELECT throws_ok($$INSERT INTO public.work_stock_items (owner_id, work_id, name) VALUES
  ('1a000000-0000-4000-8000-000000000001', '2a000000-0000-4000-8000-000000000001', 'Cimento')$$,
  '23505', NULL, 'same item name twice in a work is rejected');
SELECT lives_ok($$INSERT INTO public.work_stock_moves (owner_id, work_id, item_id, kind, qty) VALUES
  ('1a000000-0000-4000-8000-000000000001', '2a000000-0000-4000-8000-000000000001', '3a000000-0000-4000-8000-000000000001', 'in', 6),
  ('1a000000-0000-4000-8000-000000000001', '2a000000-0000-4000-8000-000000000001', '3a000000-0000-4000-8000-000000000001', 'in', 4),
  ('1a000000-0000-4000-8000-000000000001', '2a000000-0000-4000-8000-000000000001', '3a000000-0000-4000-8000-000000000001', 'out', 4),
  ('1a000000-0000-4000-8000-000000000001', '2a000000-0000-4000-8000-000000000001', '3a000000-0000-4000-8000-000000000002', 'out', 1.25)$$,
  'owner records entries and exits');
SELECT is((SELECT balance FROM public.work_stock_balance WHERE item_id = '3a000000-0000-4000-8000-000000000001'), 6.000::numeric, 'entries 6 + 4 and exit 4 give balance 6');
SELECT is((SELECT balance FROM public.work_stock_balance WHERE item_id = '3a000000-0000-4000-8000-000000000002'), -1.250::numeric, 'exit above the balance gives a negative balance');
SELECT throws_ok($$INSERT INTO public.work_stock_moves (owner_id, work_id, item_id, kind, qty) VALUES
  ('1a000000-0000-4000-8000-000000000001', '2a000000-0000-4000-8000-000000000001', '3a000000-0000-4000-8000-000000000001', 'in', 0)$$,
  '23514', NULL, 'zero quantity is rejected');
SELECT throws_ok($$INSERT INTO public.work_stock_moves (owner_id, work_id, item_id, kind, qty) VALUES
  ('1a000000-0000-4000-8000-000000000001', '2a000000-0000-4000-8000-000000000001', '3a000000-0000-4000-8000-000000000001', 'out', -1)$$,
  '23514', NULL, 'negative quantity is rejected');

-- Acompanhante: lê, não escreve
SELECT set_config('request.jwt.claims', '{"sub":"1a000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.work_stock_balance), 2, 'viewer reads the balance view');
SELECT is((SELECT count(*)::int FROM public.work_stock_moves), 4, 'viewer reads the moves');
SELECT throws_ok($$INSERT INTO public.work_stock_moves (owner_id, work_id, item_id, kind, qty) VALUES
  ('1a000000-0000-4000-8000-000000000001', '2a000000-0000-4000-8000-000000000001', '3a000000-0000-4000-8000-000000000001', 'out', 1)$$,
  '42501', NULL, 'viewer cannot record a move');
SELECT is_empty($$UPDATE public.work_stock_items SET min_qty = 0 RETURNING id$$, 'viewer cannot update an item');

-- Lançador e estranho: nada
SELECT set_config('request.jwt.claims', '{"sub":"1a000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.work_stock_balance), 0, 'launcher reads no balance row');
SELECT is((SELECT count(*)::int FROM public.work_stock_items), 0, 'launcher reads no item');
SELECT is((SELECT count(*)::int FROM public.work_stock_moves), 0, 'launcher reads no move');
SELECT throws_ok($$INSERT INTO public.work_stock_moves (owner_id, work_id, item_id, kind, qty) VALUES
  ('1a000000-0000-4000-8000-000000000001', '2a000000-0000-4000-8000-000000000001', '3a000000-0000-4000-8000-000000000001', 'out', 1)$$,
  '42501', NULL, 'launcher cannot record a move');
SELECT set_config('request.jwt.claims', '{"sub":"1a000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.work_stock_balance), 0, 'stranger reads no balance row');
SELECT is((SELECT count(*)::int FROM public.work_stock_moves), 0, 'stranger reads no move');

-- Excluir o item leva os movimentos
SELECT set_config('request.jwt.claims', '{"sub":"1a000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
DELETE FROM public.work_stock_items WHERE id = '3a000000-0000-4000-8000-000000000001';
SELECT is((SELECT count(*)::int FROM public.work_stock_moves), 1, 'deleting an item removes its moves');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
