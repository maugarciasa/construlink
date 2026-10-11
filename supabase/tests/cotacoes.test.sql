BEGIN;
SELECT no_plan();

-- 19..01 dono, 19..02 lançador, 19..03 acompanhante, 19..04 estranho
-- 29..01 obra; 39..01 cotação; 49..01-03 propostas
INSERT INTO auth.users (id, email) VALUES
  ('19000000-0000-4000-8000-000000000001', 'dono@cotacoes.test'),
  ('19000000-0000-4000-8000-000000000002', 'lancador@cotacoes.test'),
  ('19000000-0000-4000-8000-000000000003', 'acomp@cotacoes.test'),
  ('19000000-0000-4000-8000-000000000004', 'estranho@cotacoes.test');
INSERT INTO public.works (id, owner_id, name) VALUES
  ('29000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-000000000001', 'Obra');
INSERT INTO public.work_members (work_id, user_id, role) VALUES
  ('29000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-000000000002', 'launcher'),
  ('29000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-000000000003', 'viewer');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('59000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-000000000001', '29000000-0000-4000-8000-000000000001', 'Materiais', 'material', 0);
INSERT INTO public.expenses (id, owner_id, work_id, category_id, amount_cents, description) VALUES
  ('69000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-000000000001', '29000000-0000-4000-8000-000000000001', '59000000-0000-4000-8000-000000000001', 100, 'Cimento');

SELECT is((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.work_quotes'::regclass), true, 'RLS enabled on work_quotes');
SELECT is((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.work_quote_offers'::regclass), true, 'RLS enabled on work_quote_offers');
SELECT is((SELECT proconfig FROM pg_proc WHERE oid = 'public.choose_quote_offer'::regproc), ARRAY['search_path=""'], 'choose_quote_offer pins search_path');
SELECT is((SELECT prosecdef FROM pg_proc WHERE oid = 'public.choose_quote_offer'::regproc), false, 'choose_quote_offer is security invoker');
SELECT ok(NOT has_function_privilege('anon', 'public.choose_quote_offer(uuid)', 'execute'), 'anon cannot run choose_quote_offer');

-- Dono
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"19000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT lives_ok($$INSERT INTO public.work_quotes (id, owner_id, work_id, item, quantity, unit)
  VALUES ('39000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-000000000001', '29000000-0000-4000-8000-000000000001', 'Cimento', 50, 'saco')$$,
  'owner creates a quote');
SELECT lives_ok($$INSERT INTO public.work_quote_offers (id, owner_id, work_id, quote_id, supplier, total_cents, delivery_days) VALUES
  ('49000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-000000000001', '29000000-0000-4000-8000-000000000001', '39000000-0000-4000-8000-000000000001', 'Depósito A', 190000, 3),
  ('49000000-0000-4000-8000-000000000002', '19000000-0000-4000-8000-000000000001', '29000000-0000-4000-8000-000000000001', '39000000-0000-4000-8000-000000000001', 'Depósito B', 175000, 7),
  ('49000000-0000-4000-8000-000000000003', '19000000-0000-4000-8000-000000000001', '29000000-0000-4000-8000-000000000001', '39000000-0000-4000-8000-000000000001', 'Depósito C', 200000, null)$$,
  'owner adds three offers');
SELECT throws_ok($$INSERT INTO public.work_quote_offers (owner_id, work_id, quote_id, supplier, total_cents)
  VALUES ('19000000-0000-4000-8000-000000000001', '29000000-0000-4000-8000-000000000001', '39000000-0000-4000-8000-000000000001', 'Depósito A', 1)$$,
  '23505', NULL, 'same supplier twice in a quote is rejected');
SELECT throws_ok($$INSERT INTO public.work_quote_offers (owner_id, work_id, quote_id, supplier, total_cents)
  VALUES ('19000000-0000-4000-8000-000000000001', '29000000-0000-4000-8000-000000000001', '39000000-0000-4000-8000-000000000001', 'Depósito D', 0)$$,
  '23514', NULL, 'zero total is rejected');

SELECT lives_ok($$SELECT public.choose_quote_offer('49000000-0000-4000-8000-000000000002')$$, 'owner chooses offer B');
SELECT results_eq($$SELECT id FROM public.work_quote_offers WHERE chosen$$, ARRAY['49000000-0000-4000-8000-000000000002'::uuid], 'only offer B is chosen');
SELECT is((SELECT status FROM public.work_quotes WHERE id = '39000000-0000-4000-8000-000000000001'), 'decided', 'quote becomes decided');
SELECT lives_ok($$SELECT public.choose_quote_offer('49000000-0000-4000-8000-000000000001')$$, 'owner switches to offer A');
SELECT results_eq($$SELECT id FROM public.work_quote_offers WHERE chosen$$, ARRAY['49000000-0000-4000-8000-000000000001'::uuid], 'only offer A is chosen after the switch');
SELECT throws_ok($$UPDATE public.work_quote_offers SET chosen = true WHERE id = '49000000-0000-4000-8000-000000000003'$$,
  '23505', NULL, 'a second chosen offer is rejected even by a direct update');
SELECT throws_ok($$SELECT public.choose_quote_offer('00000000-0000-4000-8000-000000000000')$$, 'P0002', 'Proposta não encontrada.', 'unknown offer raises P0002');

-- Acompanhante
SELECT set_config('request.jwt.claims', '{"sub":"19000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.work_quotes), 1, 'viewer reads the quote');
SELECT is((SELECT count(*)::int FROM public.work_quote_offers), 3, 'viewer reads the offers');
SELECT throws_ok($$INSERT INTO public.work_quote_offers (owner_id, work_id, quote_id, supplier, total_cents)
  VALUES ('19000000-0000-4000-8000-000000000001', '29000000-0000-4000-8000-000000000001', '39000000-0000-4000-8000-000000000001', 'Do acompanhante', 1)$$,
  '42501', NULL, 'viewer cannot add an offer');
SELECT is_empty($$UPDATE public.work_quotes SET item = 'x' RETURNING id$$, 'viewer cannot update a quote');
SELECT throws_ok($$SELECT public.choose_quote_offer('49000000-0000-4000-8000-000000000003')$$, 'P0002', 'Proposta não encontrada.', 'viewer cannot choose an offer');

-- Lançador
SELECT set_config('request.jwt.claims', '{"sub":"19000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.work_quotes), 0, 'launcher reads no quote');
SELECT is((SELECT count(*)::int FROM public.work_quote_offers), 0, 'launcher reads no offer');
SELECT throws_ok($$SELECT public.choose_quote_offer('49000000-0000-4000-8000-000000000003')$$, 'P0002', 'Proposta não encontrada.', 'launcher cannot choose an offer');

-- Estranho
SELECT set_config('request.jwt.claims', '{"sub":"19000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.work_quotes), 0, 'stranger reads no quote');
SELECT throws_ok($$SELECT public.choose_quote_offer('49000000-0000-4000-8000-000000000003')$$, 'P0002', 'Proposta não encontrada.', 'stranger gets P0002 for an offer of someone else');

-- Lançada como despesa, a cotação não troca de proposta; apagar a despesa só desliga o vínculo
SELECT set_config('request.jwt.claims', '{"sub":"19000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT lives_ok($$UPDATE public.work_quotes SET expense_id = '69000000-0000-4000-8000-000000000001' WHERE id = '39000000-0000-4000-8000-000000000001'$$,
  'owner links the launched expense');
SELECT throws_ok($$SELECT public.choose_quote_offer('49000000-0000-4000-8000-000000000003')$$, 'P0001', 'Cotação já lançada como despesa.', 'launched quote keeps its offer');
SELECT results_eq($$SELECT id FROM public.work_quote_offers WHERE chosen$$, ARRAY['49000000-0000-4000-8000-000000000001'::uuid], 'offer A is still the chosen one');
RESET ROLE;
DELETE FROM public.expenses WHERE id = '69000000-0000-4000-8000-000000000001';
SELECT is((SELECT expense_id FROM public.work_quotes WHERE id = '39000000-0000-4000-8000-000000000001'), NULL, 'deleting the expense nulls expense_id');

SELECT * FROM finish();
ROLLBACK;
