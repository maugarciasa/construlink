BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('12000000-0000-4000-8000-0000000000a1', 'conta-a@construlink.test'),
  ('12000000-0000-4000-8000-0000000000b1', 'conta-b@construlink.test');

-- A tem obra com categoria e despesa; B tem obra própria e é convidado na obra de A.
INSERT INTO public.works (id, owner_id, name) VALUES
  ('12000000-0000-4000-8000-00000000a0a1', '12000000-0000-4000-8000-0000000000a1', 'Obra A'),
  ('12000000-0000-4000-8000-00000000b0b1', '12000000-0000-4000-8000-0000000000b1', 'Obra B');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('12000000-0000-4000-8000-0000000c0a01', '12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-00000000a0a1', 'Materiais', 'material', 0);
INSERT INTO public.expenses (owner_id, work_id, category_id, description, amount_cents)
  VALUES ('12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-00000000a0a1', '12000000-0000-4000-8000-0000000c0a01', 'Cimento', 1000);
INSERT INTO public.work_members (work_id, user_id) VALUES
  ('12000000-0000-4000-8000-00000000a0a1', '12000000-0000-4000-8000-0000000000b1');
INSERT INTO public.work_invites (work_id, owner_id) VALUES
  ('12000000-0000-4000-8000-00000000a0a1', '12000000-0000-4000-8000-0000000000a1');
INSERT INTO app_private.ai_call_counters (scope, usage_day, calls) VALUES
  ('user:12000000-0000-4000-8000-0000000000b1', current_date, 3),
  ('global', current_date, 3);

SET LOCAL ROLE authenticated;

-- Exportação de A: só as linhas de A, convite sem token.
SELECT set_config('request.jwt.claims', '{"sub":"12000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
SELECT is(jsonb_array_length(public.export_my_data() -> 'works'), 1, 'A exporta só a própria obra');
SELECT is(public.export_my_data() -> 'works' -> 0 ->> 'name', 'Obra A', 'a obra exportada é a de A');
SELECT is(jsonb_array_length(public.export_my_data() -> 'expenses'), 1, 'A exporta a própria despesa');
SELECT is(jsonb_array_length(public.export_my_data() -> 'work_members'), 1, 'A vê o convidado da própria obra');
SELECT is(jsonb_array_length(public.export_my_data() -> 'work_invites'), 1, 'A exporta o próprio convite');
SELECT ok(NOT (public.export_my_data() -> 'work_invites' -> 0 ? 'token'), 'convite exportado sem token');
SELECT is(public.export_my_data() -> 'receipts', '[]'::jsonb, 'tabela sem linhas vira lista vazia');

-- Exportação de B: a obra própria e a participação na obra de A, nada de A.
SELECT set_config('request.jwt.claims', '{"sub":"12000000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
SELECT is(public.export_my_data() -> 'works' -> 0 ->> 'name', 'Obra B', 'B exporta só a própria obra');
SELECT is(jsonb_array_length(public.export_my_data() -> 'expenses'), 0, 'B não exporta despesa de A');
SELECT is(jsonb_array_length(public.export_my_data() -> 'work_members'), 1, 'B exporta a própria participação');

-- B (convidado) exclui a conta: some B, a obra de A fica.
SELECT lives_ok($$SELECT public.delete_my_account()$$, 'B exclui a própria conta');
RESET ROLE;
SELECT is((SELECT count(*) FROM auth.users WHERE id = '12000000-0000-4000-8000-0000000000b1'), 0::bigint, 'usuário B apagado');
SELECT is((SELECT count(*) FROM public.works WHERE owner_id = '12000000-0000-4000-8000-0000000000b1'), 0::bigint, 'obra de B apagada em cascata');
SELECT is((SELECT count(*) FROM public.work_members WHERE user_id = '12000000-0000-4000-8000-0000000000b1'), 0::bigint, 'participação de B apagada');
SELECT is((SELECT count(*) FROM app_private.ai_call_counters WHERE scope = 'user:12000000-0000-4000-8000-0000000000b1'), 0::bigint, 'contador de IA de B apagado');
SELECT is((SELECT count(*) FROM app_private.ai_call_counters WHERE scope = 'global' AND usage_day = current_date), 1::bigint, 'contador global intacto');
SELECT is((SELECT count(*) FROM auth.users WHERE id = '12000000-0000-4000-8000-0000000000a1'), 1::bigint, 'usuário A intacto');
SELECT is((SELECT count(*) FROM public.expenses WHERE owner_id = '12000000-0000-4000-8000-0000000000a1'), 1::bigint, 'despesa de A intacta');

-- Sem sessão não apaga nada.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{}', true);
SELECT throws_ok($$SELECT public.delete_my_account()$$, '42501', NULL, 'sem sessão não exclui');
RESET ROLE;

SELECT ok(NOT has_function_privilege('anon', 'public.delete_my_account()', 'EXECUTE'), 'anon não exclui conta');
SELECT ok(NOT has_function_privilege('anon', 'public.export_my_data()', 'EXECUTE'), 'anon não exporta');
SELECT ok(has_function_privilege('authenticated', 'public.delete_my_account()', 'EXECUTE'), 'authenticated exclui a própria conta');
SELECT ok(has_function_privilege('authenticated', 'public.export_my_data()', 'EXECUTE'), 'authenticated exporta');

SELECT * FROM finish();
ROLLBACK;
