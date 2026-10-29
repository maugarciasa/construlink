BEGIN;
SET LOCAL timezone = 'America/Sao_Paulo';
SELECT no_plan();
SELECT has_function('public', 'list_expenses_page', ARRAY['uuid', 'text', 'uuid', 'text', 'integer']);
SELECT ok(NOT p.prosecdef AND p.provolatile = 's' AND p.proconfig @> ARRAY['search_path=""'], 'stable invoker with fixed search_path') FROM pg_proc p WHERE p.oid = 'public.list_expenses_page(uuid,text,uuid,text,integer)'::regprocedure;
SELECT ok(has_function_privilege('authenticated', 'public.list_expenses_page(uuid,text,uuid,text,integer)', 'EXECUTE'), 'authenticated executes');
SELECT ok(NOT has_function_privilege('anon', 'public.list_expenses_page(uuid,text,uuid,text,integer)', 'EXECUTE'), 'anon cannot execute');
SELECT is_empty($$SELECT 1 FROM pg_proc p, aclexplode(p.proacl) a WHERE p.oid = 'public.list_expenses_page(uuid,text,uuid,text,integer)'::regprocedure AND a.grantee = 0$$, 'PUBLIC has no privileges');
SELECT throws_ok($$SELECT public.list_expenses_page(NULL)$$, '22023', NULL, 'work is required');
SELECT throws_ok($$SELECT public.list_expenses_page(gen_random_uuid(), '2026-13')$$, '22023', NULL, 'month validated');
SELECT throws_ok($$SELECT public.list_expenses_page(gen_random_uuid(), NULL, NULL, 'other')$$, '22023', NULL, 'situation validated');
SELECT throws_ok($$SELECT public.list_expenses_page(gen_random_uuid(), NULL, NULL, NULL, NULL)$$, '22023', NULL, 'page required');
SELECT is(public.list_expenses_page(gen_random_uuid(), NULL, NULL, NULL, 0)->>'page', '1', 'lower page clamp');
INSERT INTO auth.users (id, email) VALUES ('a9000000-0000-4000-8000-0000000000e1', 'dono@page.test');
INSERT INTO public.works (id, owner_id, name) VALUES ('b9000000-0000-4000-8000-0000000000e1', 'a9000000-0000-4000-8000-0000000000e1', 'Obra total');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES ('c9000000-0000-4000-8000-0000000000e1', 'a9000000-0000-4000-8000-0000000000e1', 'b9000000-0000-4000-8000-0000000000e1', 'Cat', 'other', 0);
INSERT INTO public.expenses (id, owner_id, work_id, category_id, occurred_on, amount_cents, description, paid, due_on, partial) VALUES
  ('d9000000-0000-4000-8000-0000000000e1', 'a9000000-0000-4000-8000-0000000000e1', 'b9000000-0000-4000-8000-0000000000e1', 'c9000000-0000-4000-8000-0000000000e1', (now() at time zone 'America/Sao_Paulo')::date, 1000, 'Paga', true, NULL, false),
  ('d9000000-0000-4000-8000-0000000000e2', 'a9000000-0000-4000-8000-0000000000e1', 'b9000000-0000-4000-8000-0000000000e1', 'c9000000-0000-4000-8000-0000000000e1', (now() at time zone 'America/Sao_Paulo')::date, 500, 'Aberta', false, (now() at time zone 'America/Sao_Paulo')::date + 5, false),
  ('d9000000-0000-4000-8000-0000000000e3', 'a9000000-0000-4000-8000-0000000000e1', 'b9000000-0000-4000-8000-0000000000e1', 'c9000000-0000-4000-8000-0000000000e1', (now() at time zone 'America/Sao_Paulo')::date, 1000, 'Parcial', false, NULL, true);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"a9000000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
SELECT lives_ok($$SELECT public.register_expense_payment('d9000000-0000-4000-8000-0000000000e3', 'e9000000-0000-4000-8000-0000000000e1', 200, (now() at time zone 'America/Sao_Paulo')::date, NULL, NULL, NULL, NULL)$$, 'pagamento parcial de 200');
SELECT is((public.list_expenses_page('b9000000-0000-4000-8000-0000000000e1')->>'totalCents')::bigint, 2500::bigint, 'sem filtro: soma o valor');
SELECT is((public.list_expenses_page('b9000000-0000-4000-8000-0000000000e1', NULL, NULL, 'pagas')->>'totalCents')::bigint, 1200::bigint, 'Pagas: soma o pago (1000 + 200)');
SELECT is((public.list_expenses_page('b9000000-0000-4000-8000-0000000000e1', NULL, NULL, 'a-pagar')->>'totalCents')::bigint, 1300::bigint, 'A pagar: soma o saldo (500 + 800)');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
