BEGIN;
SELECT no_plan();
SELECT has_function('public', 'list_expenses_filtered', ARRAY['uuid', 'text', 'uuid', 'text', 'uuid', 'integer', 'text']);
SELECT hasnt_function('public', 'list_expenses_filtered', ARRAY['uuid', 'text', 'uuid', 'text', 'uuid', 'integer']);
SELECT ok(NOT p.prosecdef AND p.provolatile = 's' AND p.proconfig @> ARRAY['search_path=""'], 'stable invoker with fixed search_path') FROM pg_proc p WHERE p.oid = 'public.list_expenses_filtered(uuid,text,uuid,text,uuid,integer,text)'::regprocedure;
SELECT ok(has_function_privilege('authenticated', 'public.list_expenses_filtered(uuid,text,uuid,text,uuid,integer,text)', 'EXECUTE'), 'authenticated executes');
SELECT ok(NOT has_function_privilege('anon', 'public.list_expenses_filtered(uuid,text,uuid,text,uuid,integer,text)', 'EXECUTE'), 'anon cannot execute');
SELECT is_empty($$SELECT 1 FROM pg_proc p, aclexplode(p.proacl) a WHERE p.oid = 'public.list_expenses_filtered(uuid,text,uuid,text,uuid,integer,text)'::regprocedure AND a.grantee = 0$$, 'PUBLIC has no privileges');

INSERT INTO auth.users (id, email) VALUES
  ('a7000000-0000-4000-8000-000000000001', 'dono@busca.test'),
  ('a7000000-0000-4000-8000-000000000002', 'estranho@busca.test'),
  ('a7000000-0000-4000-8000-000000000003', 'lancador@busca.test');
INSERT INTO public.works (id, owner_id, name) VALUES ('b7000000-0000-4000-8000-000000000001', 'a7000000-0000-4000-8000-000000000001', 'Obra busca');
INSERT INTO public.work_members (work_id, user_id, role) VALUES ('b7000000-0000-4000-8000-000000000001', 'a7000000-0000-4000-8000-000000000003', 'launcher');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES ('c7000000-0000-4000-8000-000000000001', 'a7000000-0000-4000-8000-000000000001', 'b7000000-0000-4000-8000-000000000001', 'Cat', 'other', 0);
INSERT INTO public.expenses (id, owner_id, work_id, category_id, occurred_on, amount_cents, description, counterparty, notes, paid) VALUES
  ('d7000000-0000-4000-8000-000000000001', 'a7000000-0000-4000-8000-000000000001', 'b7000000-0000-4000-8000-000000000001', 'c7000000-0000-4000-8000-000000000001', '2026-10-01', 1000, 'Locação de betoneira', 'Depósito São João', NULL, true),
  ('d7000000-0000-4000-8000-000000000002', 'a7000000-0000-4000-8000-000000000001', 'b7000000-0000-4000-8000-000000000001', 'c7000000-0000-4000-8000-000000000001', '2026-10-02', 500, 'Frete', NULL, 'entrega 100% paga na obra', true),
  ('d7000000-0000-4000-8000-000000000003', 'a7000000-0000-4000-8000-000000000001', 'b7000000-0000-4000-8000-000000000001', 'c7000000-0000-4000-8000-000000000001', '2026-11-02', 300, 'Compra do mês', 'Depósito São João', NULL, true);
INSERT INTO public.work_products (id, owner_id, work_id, name, default_unit) VALUES ('e7000000-0000-4000-8000-000000000001', 'a7000000-0000-4000-8000-000000000001', 'b7000000-0000-4000-8000-000000000001', 'Argamassa AC-III', 'sc');
INSERT INTO public.expense_items (owner_id, work_id, expense_id, product_id, unit, quantity, unit_price_cents, total_cents) VALUES
  ('a7000000-0000-4000-8000-000000000001', 'b7000000-0000-4000-8000-000000000001', 'd7000000-0000-4000-8000-000000000003', 'e7000000-0000-4000-8000-000000000001', 'sc', 1, 300, 300);

CREATE FUNCTION pg_temp.busca(texto text, mes text DEFAULT NULL) RETURNS int LANGUAGE sql AS $$
  SELECT (public.list_expenses_filtered('b7000000-0000-4000-8000-000000000001', p_month => mes, p_search => texto)->>'count')::int
$$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"a7000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT is(pg_temp.busca(NULL), 3, 'sem busca vem tudo');
SELECT is(pg_temp.busca('   '), 3, 'só espaço é sem busca');
SELECT is(pg_temp.busca('LOCACAO'), 1, 'descrição sem acento e em maiúscula');
SELECT is(pg_temp.busca('sao joao'), 2, 'fornecedor');
SELECT is(pg_temp.busca('joao betoneira'), 1, 'todas as palavras, em campos diferentes');
SELECT is(pg_temp.busca('entrega'), 1, 'observações');
SELECT is(pg_temp.busca('argamassa'), 1, 'produto da nota');
SELECT is(pg_temp.busca('%'), 0, 'símbolo não vira curinga');
SELECT is(pg_temp.busca('AC-III'), 1, 'pontuação não atrapalha');
SELECT is(pg_temp.busca('sao joao', '2026-11'), 1, 'soma com o filtro de mês');
SELECT is((public.list_expenses_filtered('b7000000-0000-4000-8000-000000000001', p_search => 'sao joao')->>'totalCents')::bigint, 1300::bigint, 'total só do que foi achado');
SELECT throws_ok($$SELECT pg_temp.busca(repeat('a', 101))$$, '22023', NULL, 'texto longo demais');
SELECT set_config('request.jwt.claims', '{"sub":"a7000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT is(pg_temp.busca('sao joao'), 0, 'estranho não acha nada');
SELECT set_config('request.jwt.claims', '{"sub":"a7000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT is(pg_temp.busca('sao joao'), 0, 'lançador só busca nas próprias despesas');
SELECT * FROM finish();
ROLLBACK;
