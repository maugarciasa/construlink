BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('12000000-0000-4000-8000-0000000000a1', 'conta-a@construlink.test'),
  ('12000000-0000-4000-8000-0000000000b1', 'conta-b@construlink.test'),
  ('12000000-0000-4000-8000-0000000000c1', 'conta-c@construlink.test');

-- GoTrue sessions and signed password evidence required by account deletion.
INSERT INTO auth.sessions (id, user_id, created_at)
SELECT id, id, now() FROM auth.users WHERE id IN (
 '12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-0000000000b1', '12000000-0000-4000-8000-0000000000c1');
CREATE FUNCTION pg_temp.account_claims(user_id text) RETURNS text LANGUAGE sql AS $$
 SELECT jsonb_build_object('sub', user_id, 'role', 'authenticated', 'session_id', user_id,
 'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', floor(extract(epoch from now())))))::text
$$;

-- A tem obra com categoria e despesa; B tem obra própria e é convidado na obra de A.
INSERT INTO public.works (id, owner_id, name) VALUES
  ('12000000-0000-4000-8000-00000000a0a1', '12000000-0000-4000-8000-0000000000a1', 'Obra A'),
  ('12000000-0000-4000-8000-00000000b0b1', '12000000-0000-4000-8000-0000000000b1', 'Obra B');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('12000000-0000-4000-8000-0000000c0a01', '12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-00000000a0a1', 'Materiais', 'material', 0);
INSERT INTO public.expenses (id, owner_id, work_id, category_id, description, amount_cents)
  VALUES ('12000000-0000-4000-8000-0000000e0a01', '12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-00000000a0a1', '12000000-0000-4000-8000-0000000c0a01', 'Cimento', 1000);
INSERT INTO public.work_members (work_id, user_id) VALUES
  ('12000000-0000-4000-8000-00000000a0a1', '12000000-0000-4000-8000-0000000000b1');
-- C é lançador na obra de A e lançou uma despesa (dona: A).
INSERT INTO public.work_members (work_id, user_id, role) VALUES
  ('12000000-0000-4000-8000-00000000a0a1', '12000000-0000-4000-8000-0000000000c1', 'launcher');
INSERT INTO public.expenses (id, owner_id, work_id, category_id, description, amount_cents, created_by)
  VALUES ('12000000-0000-4000-8000-0000000e0c01', '12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-00000000a0a1', '12000000-0000-4000-8000-0000000c0a01', 'Areia', 500, '12000000-0000-4000-8000-0000000000c1');
INSERT INTO public.work_invites (work_id, owner_id) VALUES
  ('12000000-0000-4000-8000-00000000a0a1', '12000000-0000-4000-8000-0000000000a1');
INSERT INTO app_private.ai_call_counters (scope, usage_day, calls) VALUES
  ('user:12000000-0000-4000-8000-0000000000b1', current_date, 3),
  ('user:12000000-0000-4000-8000-0000000000a1', current_date, 3);

-- A também tem dados nas demais tabelas, para a exclusão de dono completo.
INSERT INTO public.receipts (owner_id, expense_id, storage_path, mime_type, size_bytes)
  VALUES ('12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-0000000e0a01', '12000000-0000-4000-8000-0000000000a1/12000000-0000-4000-8000-0000000e0a01/r.jpg', 'image/jpeg', 1);
INSERT INTO public.budget_items (owner_id, work_id, category_id, planned_cents)
  VALUES ('12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-00000000a0a1', '12000000-0000-4000-8000-0000000c0a01', 5000);
INSERT INTO public.professional_agreements (owner_id, work_id, name, agreed_cents, kind)
  VALUES ('12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-00000000a0a1', 'Pedreiro', 10000, 'diaria');
INSERT INTO public.expense_creation_requests (owner_id, creation_key, work_id, payload, expense_id)
  VALUES ('12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-0000000f0a01', '12000000-0000-4000-8000-00000000a0a1', '{}'::jsonb, '12000000-0000-4000-8000-0000000e0a01');

-- A também tem uma linha em cada tabela do plano "Obra e pessoas"; C (lançador) escreveu uma entrada de diário.
INSERT INTO public.professional_agreements (id, owner_id, work_id, name, agreed_cents, kind)
  VALUES ('12000000-0000-4000-8000-0000000a0a02', '12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-00000000a0a1', 'Eletricista', 20000, 'empreitada');
INSERT INTO public.work_diary_entries (id, owner_id, work_id, note, created_by) VALUES
  ('12000000-0000-4000-8000-0000000d0a01', '12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-00000000a0a1', 'Concretagem da laje', '12000000-0000-4000-8000-0000000000a1'),
  ('12000000-0000-4000-8000-0000000d0c01', '12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-00000000a0a1', 'Entrada do lançador', '12000000-0000-4000-8000-0000000000c1');
INSERT INTO public.work_files (owner_id, work_id, kind, doc_type, title, storage_path, mime_type, size_bytes, created_by)
  VALUES ('12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-00000000a0a1', 'document', 'alvara', 'Alvará', '12000000-0000-4000-8000-0000000000a1/12000000-0000-4000-8000-00000000a0a1/x.pdf', 'application/pdf', 10, '12000000-0000-4000-8000-0000000000a1');
INSERT INTO public.work_files (owner_id, work_id, kind, ref_id, title, storage_path, mime_type, size_bytes, created_by)
VALUES ('12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-00000000a0a1', 'diary', '12000000-0000-4000-8000-0000000d0c01', 'Foto do lançador', '12000000-0000-4000-8000-0000000000a1/12000000-0000-4000-8000-00000000a0a1/launcher.jpg', 'image/jpeg', 1, '12000000-0000-4000-8000-0000000000c1');
INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES ('work-files', '12000000-0000-4000-8000-0000000000a1/12000000-0000-4000-8000-00000000a0a1/launcher.jpg', '12000000-0000-4000-8000-0000000000c1');
INSERT INTO public.work_phases (owner_id, work_id, name, planned_start, planned_end)
  VALUES ('12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-00000000a0a1', 'Fundação', '2026-10-01', '2026-10-31');
INSERT INTO public.work_measurements (owner_id, work_id, agreement_id, percent_cumulative, amount_cents)
  VALUES ('12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-00000000a0a1', '12000000-0000-4000-8000-0000000a0a02', 50, 10000);
INSERT INTO public.work_quotes (id, owner_id, work_id, item)
  VALUES ('12000000-0000-4000-8000-0000000b0a01', '12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-00000000a0a1', 'Areia');
INSERT INTO public.work_quote_offers (owner_id, work_id, quote_id, supplier, total_cents)
  VALUES ('12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-00000000a0a1', '12000000-0000-4000-8000-0000000b0a01', 'Depósito', 1000);
INSERT INTO public.work_stock_items (id, owner_id, work_id, name)
  VALUES ('12000000-0000-4000-8000-0000000f0a02', '12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-00000000a0a1', 'Cimento');
INSERT INTO public.work_stock_moves (owner_id, work_id, item_id, kind, qty)
  VALUES ('12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-00000000a0a1', '12000000-0000-4000-8000-0000000f0a02', 'in', 5);

SET LOCAL ROLE authenticated;

-- Exportação de A: só as linhas de A, convite sem token.
SELECT set_config('request.jwt.claims', pg_temp.account_claims('12000000-0000-4000-8000-0000000000a1'), true);
SELECT is(jsonb_array_length(public.export_my_data() -> 'works'), 1, 'A exporta só a própria obra');
SELECT is(public.export_my_data() -> 'works' -> 0 ->> 'name', 'Obra A', 'a obra exportada é a de A');
SELECT is(jsonb_array_length(public.export_my_data() -> 'expenses'), 2, 'A exporta as despesas da própria obra, inclusive a lançada por C');
SELECT is(jsonb_array_length(public.export_my_data() -> 'work_members'), 2, 'A vê os convidados da própria obra');
SELECT is(jsonb_array_length(public.export_my_data() -> 'work_invites'), 1, 'A exporta o próprio convite');
SELECT ok(NOT (public.export_my_data() -> 'work_invites' -> 0 ? 'token'), 'convite exportado sem token');
SELECT is(jsonb_array_length(public.export_my_data() -> 'receipts'), 1, 'A exporta a própria foto');
SELECT is(
  (SELECT jsonb_object_agg(k, jsonb_array_length(public.export_my_data() -> k))
     FROM unnest(ARRAY['work_diary_entries','work_files','work_phases','work_measurements','work_quotes','work_quote_offers','work_stock_items','work_stock_moves']) k),
  '{"work_diary_entries":2,"work_files":2,"work_phases":1,"work_measurements":1,"work_quotes":1,"work_quote_offers":1,"work_stock_items":1,"work_stock_moves":1}'::jsonb,
  'A exporta as linhas do diário, arquivos, cronograma, medição, cotações e estoque da própria obra');

INSERT INTO public.work_public_links (owner_id, work_id, title) VALUES
  ('12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-00000000a0a1', 'Link do cliente');
INSERT INTO public.notification_prefs (user_id, days_before) VALUES ('12000000-0000-4000-8000-0000000000a1', 5);
SELECT is(public.export_my_data() -> 'work_public_links' -> 0 ->> 'title', 'Link do cliente', 'A exporta os links públicos');
SELECT ok(NOT (public.export_my_data() -> 'work_public_links' -> 0) ? 'token', 'o token do link público não sai na exportação');
SELECT is(public.export_my_data() -> 'notification_prefs' -> 0 ->> 'days_before', '5', 'A exporta as preferências de aviso');

-- Exportação de B: a obra própria e a participação na obra de A, nada de A.
SELECT set_config('request.jwt.claims', pg_temp.account_claims('12000000-0000-4000-8000-0000000000b1'), true);
SELECT is(public.export_my_data() -> 'works' -> 0 ->> 'name', 'Obra B', 'B exporta só a própria obra');
SELECT is(jsonb_array_length(public.export_my_data() -> 'expenses'), 0, 'B não exporta despesa de A');
SELECT is(public.export_my_data() -> 'receipts', '[]'::jsonb, 'tabela sem linhas vira lista vazia');
SELECT is(public.export_my_data() -> 'work_public_links', '[]'::jsonb, 'B não exporta o link público de A');
SELECT is(jsonb_array_length(public.export_my_data() -> 'work_members'), 1, 'B exporta a própria participação');
-- B é acompanhante da obra de A e lê essas linhas pela RLS, mas não as exporta
SELECT is(
  (SELECT jsonb_object_agg(k, public.export_my_data() -> k)
     FROM unnest(ARRAY['work_diary_entries','work_files','work_phases','work_measurements','work_quotes','work_quote_offers','work_stock_items','work_stock_moves']) k),
  '{"work_diary_entries":[],"work_files":[],"work_phases":[],"work_measurements":[],"work_quotes":[],"work_quote_offers":[],"work_stock_items":[],"work_stock_moves":[]}'::jsonb,
  'B não exporta nenhuma linha do plano "Obra e pessoas" da obra de A');

-- Exportação de C (lançador): só a despesa que lançou, nada mais da obra de A.
SELECT set_config('request.jwt.claims', pg_temp.account_claims('12000000-0000-4000-8000-0000000000c1'), true);
SELECT is(jsonb_array_length(public.export_my_data() -> 'expenses'), 1, 'C exporta a despesa que lançou');
SELECT is(public.export_my_data() -> 'expenses' -> 0 ->> 'description', 'Areia', 'a despesa exportada por C é a dele');
SELECT is(jsonb_array_length(public.export_my_data() -> 'works'), 0, 'C não exporta a obra de A');
SELECT is(
  (SELECT jsonb_agg(e ->> 'note') FROM jsonb_array_elements(public.export_my_data() -> 'work_diary_entries') e),
  '["Entrada do lançador"]'::jsonb, 'C exporta só a entrada de diário que escreveu');
SELECT is(public.export_my_data() -> 'work_stock_items', '[]'::jsonb, 'C não exporta o estoque de A');

-- B (convidado) exclui a conta: some B, a obra de A fica.
SELECT set_config('request.jwt.claims', pg_temp.account_claims('12000000-0000-4000-8000-0000000000b1'), true);
SELECT lives_ok($$SELECT public.delete_my_account()$$, 'B exclui a própria conta');
RESET ROLE;
SELECT is((SELECT count(*) FROM auth.users WHERE id = '12000000-0000-4000-8000-0000000000b1'), 0::bigint, 'usuário B apagado');
SELECT is((SELECT count(*) FROM public.works WHERE owner_id = '12000000-0000-4000-8000-0000000000b1'), 0::bigint, 'obra de B apagada em cascata');
SELECT is((SELECT count(*) FROM public.work_members WHERE user_id = '12000000-0000-4000-8000-0000000000b1'), 0::bigint, 'participação de B apagada');
SELECT is((SELECT count(*) FROM app_private.ai_call_counters WHERE scope = 'user:12000000-0000-4000-8000-0000000000b1'), 0::bigint, 'contador de IA de B apagado');
SELECT is((SELECT count(*) FROM app_private.ai_call_counters WHERE scope = 'user:12000000-0000-4000-8000-0000000000a1' AND usage_day = current_date), 1::bigint, 'contador de IA de A intacto');
SELECT is((SELECT count(*) FROM auth.users WHERE id = '12000000-0000-4000-8000-0000000000a1'), 1::bigint, 'usuário A intacto');
SELECT is((SELECT count(*) FROM public.expenses WHERE owner_id = '12000000-0000-4000-8000-0000000000a1'), 2::bigint, 'despesas de A intactas');

-- C (lançador) exclui a conta: a despesa que lançou fica com A, sem autor.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', pg_temp.account_claims('12000000-0000-4000-8000-0000000000c1'), true);
SELECT lives_ok($$SELECT public.delete_my_account()$$, 'C (lançador) exclui a própria conta');
RESET ROLE;
SELECT is((SELECT count(*) FROM auth.users WHERE id = '12000000-0000-4000-8000-0000000000c1'), 0::bigint, 'usuário C apagado');
SELECT is((SELECT created_by FROM public.expenses WHERE id = '12000000-0000-4000-8000-0000000e0c01'), NULL::uuid, 'despesa lançada por C fica com A, sem autor');

SELECT is((SELECT created_by FROM public.work_files WHERE title = 'Foto do lançador'), NULL::uuid, 'foto do lançador fica na obra do dono sem autor');
SELECT is((SELECT count(*) FROM storage.objects WHERE bucket_id = 'work-files' AND name LIKE '12000000-0000-4000-8000-0000000000a1/%'), 1::bigint, 'exclusão do lançador preserva o arquivo no Storage da obra do dono');
-- Simulate the owner's Storage API cleanup before account deletion.
SELECT set_config('storage.allow_delete_query', 'true', true);
DELETE FROM storage.objects WHERE bucket_id = 'work-files' AND name LIKE '12000000-0000-4000-8000-0000000000a1/%';

-- A (dono com todos os dados) exclui a conta: tudo some, inclusive a despesa que
-- trava a categoria (expenses -> categories é RESTRICT dentro da cascata da obra).
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', pg_temp.account_claims('12000000-0000-4000-8000-0000000000a1'), true);
SELECT lives_ok($$SELECT public.delete_my_account()$$, 'A (dono completo) exclui a própria conta');
RESET ROLE;
SELECT is((SELECT count(*) FROM auth.users WHERE id = '12000000-0000-4000-8000-0000000000a1'), 0::bigint, 'usuário A apagado');
SELECT is((SELECT count(*) FROM public.works WHERE owner_id = '12000000-0000-4000-8000-0000000000a1'), 0::bigint, 'obra de A apagada');
SELECT is((SELECT count(*) FROM public.categories WHERE owner_id = '12000000-0000-4000-8000-0000000000a1'), 0::bigint, 'categorias de A apagadas');
SELECT is((SELECT count(*) FROM public.expenses WHERE owner_id = '12000000-0000-4000-8000-0000000000a1'), 0::bigint, 'despesas de A apagadas');
SELECT is((SELECT count(*) FROM public.receipts WHERE owner_id = '12000000-0000-4000-8000-0000000000a1'), 0::bigint, 'fotos de A apagadas');
SELECT is((SELECT count(*) FROM public.budget_items WHERE owner_id = '12000000-0000-4000-8000-0000000000a1'), 0::bigint, 'orçamento de A apagado');
SELECT is((SELECT count(*) FROM public.professional_agreements WHERE owner_id = '12000000-0000-4000-8000-0000000000a1'), 0::bigint, 'combinados de A apagados');
SELECT is((SELECT count(*) FROM public.work_invites WHERE owner_id = '12000000-0000-4000-8000-0000000000a1'), 0::bigint, 'convites de A apagados');
SELECT is((SELECT count(*) FROM public.expense_creation_requests WHERE owner_id = '12000000-0000-4000-8000-0000000000a1'), 0::bigint, 'chaves de criação de A apagadas');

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
