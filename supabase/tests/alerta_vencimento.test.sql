BEGIN;
SELECT no_plan();

-- 01 dono (3 dias, 2 aparelhos), 02 sem aparelho, 03 desligado, 04 dias=0, 05 dias=7, 06 obra arquivada
INSERT INTO auth.users (id, email) VALUES
  ('14000000-0000-4000-8000-000000000001', 'dono@alerta.test'),
  ('14000000-0000-4000-8000-000000000002', 'outro@alerta.test'),
  ('14000000-0000-4000-8000-000000000003', 'desligado@alerta.test'),
  ('14000000-0000-4000-8000-000000000004', 'zero@alerta.test'),
  ('14000000-0000-4000-8000-000000000005', 'sete@alerta.test'),
  ('14000000-0000-4000-8000-000000000006', 'arquivada@alerta.test');
INSERT INTO public.works (id, owner_id, name) VALUES
  ('24000000-0000-4000-8000-000000000001', '14000000-0000-4000-8000-000000000001', 'Casa'),
  ('24000000-0000-4000-8000-000000000002', '14000000-0000-4000-8000-000000000002', 'Sem aparelho'),
  ('24000000-0000-4000-8000-000000000003', '14000000-0000-4000-8000-000000000003', 'Desligado'),
  ('24000000-0000-4000-8000-000000000004', '14000000-0000-4000-8000-000000000004', 'Zero'),
  ('24000000-0000-4000-8000-000000000005', '14000000-0000-4000-8000-000000000005', 'Sete'),
  ('24000000-0000-4000-8000-000000000006', '14000000-0000-4000-8000-000000000006', 'Arquivada');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('34000000-0000-4000-8000-000000000001', '14000000-0000-4000-8000-000000000001', '24000000-0000-4000-8000-000000000001', 'M', 'material', 0),
  ('34000000-0000-4000-8000-000000000002', '14000000-0000-4000-8000-000000000002', '24000000-0000-4000-8000-000000000002', 'M', 'material', 0),
  ('34000000-0000-4000-8000-000000000003', '14000000-0000-4000-8000-000000000003', '24000000-0000-4000-8000-000000000003', 'M', 'material', 0),
  ('34000000-0000-4000-8000-000000000004', '14000000-0000-4000-8000-000000000004', '24000000-0000-4000-8000-000000000004', 'M', 'material', 0),
  ('34000000-0000-4000-8000-000000000005', '14000000-0000-4000-8000-000000000005', '24000000-0000-4000-8000-000000000005', 'M', 'material', 0),
  ('34000000-0000-4000-8000-000000000006', '14000000-0000-4000-8000-000000000006', '24000000-0000-4000-8000-000000000006', 'M', 'material', 0);
INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth) VALUES
  ('14000000-0000-4000-8000-000000000001', 'https://fcm.googleapis.com/fcm/send/aparelho-1', repeat('a', 30), repeat('b', 12)),
  ('14000000-0000-4000-8000-000000000001', 'https://fcm.googleapis.com/fcm/send/aparelho-2', repeat('c', 30), repeat('d', 12)),
  ('14000000-0000-4000-8000-000000000003', 'https://fcm.googleapis.com/fcm/send/desligado', repeat('a', 30), repeat('b', 12)),
  ('14000000-0000-4000-8000-000000000004', 'https://fcm.googleapis.com/fcm/send/zero', repeat('a', 30), repeat('b', 12)),
  ('14000000-0000-4000-8000-000000000005', 'https://fcm.googleapis.com/fcm/send/sete', repeat('a', 30), repeat('b', 12)),
  ('14000000-0000-4000-8000-000000000006', 'https://fcm.googleapis.com/fcm/send/arquivada', repeat('a', 30), repeat('b', 12));
INSERT INTO public.notification_prefs (user_id, enabled, days_before) VALUES
  ('14000000-0000-4000-8000-000000000003', false, 3),
  ('14000000-0000-4000-8000-000000000004', true, 0),
  ('14000000-0000-4000-8000-000000000005', true, 7);

-- hoje = data de São Paulo, igual à função
CREATE TEMP TABLE hoje AS SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date AS d;
INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description, paid, due_on)
SELECT '14000000-0000-4000-8000-000000000001', '24000000-0000-4000-8000-000000000001', '34000000-0000-4000-8000-000000000001', v.cents, v.descr, false, (SELECT d FROM hoje) + v.offs
FROM (VALUES (1000, 'em 3 dias', 3), (2000, 'hoje', 0), (4000, 'atrasada 2', -2), (8000, 'atrasada 9', -9), (16000, 'em 10 dias', 10)) AS v(cents, descr, offs);
INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description, paid, due_on)
VALUES ('14000000-0000-4000-8000-000000000001', '24000000-0000-4000-8000-000000000001', '34000000-0000-4000-8000-000000000001', 500, 'paga', true, (SELECT d FROM hoje));
-- usuário sem inscrição: não entra
INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description, paid, due_on)
VALUES ('14000000-0000-4000-8000-000000000002', '24000000-0000-4000-8000-000000000002', '34000000-0000-4000-8000-000000000002', 700, 'sem aparelho', false, (SELECT d FROM hoje));
-- desligado: nada
INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description, paid, due_on)
VALUES ('14000000-0000-4000-8000-000000000003', '24000000-0000-4000-8000-000000000003', '34000000-0000-4000-8000-000000000003', 900, 'desligado', false, (SELECT d FROM hoje));
-- days_before = 0: hoje entra, "em 3 dias" não
INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description, paid, due_on)
SELECT '14000000-0000-4000-8000-000000000004', '24000000-0000-4000-8000-000000000004', '34000000-0000-4000-8000-000000000004', v.cents, v.descr, false, (SELECT d FROM hoje) + v.offs
FROM (VALUES (100, 'zero hoje', 0), (200, 'zero em 3', 3)) AS v(cents, descr, offs);
-- days_before = 7
INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description, paid, due_on)
VALUES ('14000000-0000-4000-8000-000000000005', '24000000-0000-4000-8000-000000000005', '34000000-0000-4000-8000-000000000005', 300, 'sete', false, (SELECT d FROM hoje) + 7);
-- obra arquivada (depois de lançar a despesa: o trigger bloqueia lançar em obra arquivada)
INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description, paid, due_on)
VALUES ('14000000-0000-4000-8000-000000000006', '24000000-0000-4000-8000-000000000006', '34000000-0000-4000-8000-000000000006', 400, 'arquivada', false, (SELECT d FROM hoje));
UPDATE public.works SET status = 'archived' WHERE id = '24000000-0000-4000-8000-000000000006';

-- destino dos resultados (criado como superusuário; anon só insere nele)
CREATE TEMP TABLE primeira (o_user_id uuid, o_work_id uuid, o_work_name text, o_kind text, o_count integer, o_total_cents bigint, o_endpoints jsonb, o_days_before smallint, o_expense_ids uuid[]);
GRANT ALL ON primeira TO anon;

SELECT ok(has_function_privilege('anon', 'public.claim_due_alerts(text)', 'execute'), 'anon can call claim_due_alerts');
SELECT ok(NOT has_function_privilege('anon', 'app_private.assert_job_secret(text, text)', 'execute'), 'anon cannot call the private assert');
SELECT ok(NOT has_function_privilege('authenticated', 'app_private.assert_job_secret(text, text)', 'execute'), 'authenticated cannot call the private assert');
SELECT is((SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname IN ('public', 'app_private') AND c.relname IN ('push_subscriptions','notification_prefs','notification_log','job_secrets') AND c.relrowsecurity), 4, 'all four new tables have RLS');

SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT * FROM public.claim_due_alerts('segredo-qualquer-123456')$$, '42501', 'Forbidden', 'no secret row: forbidden');
SELECT throws_ok($$SELECT public.drop_dead_subscriptions('segredo-qualquer-123456', ARRAY['https://fcm.googleapis.com/fcm/send/aparelho-1'])$$, '42501', 'Forbidden', 'no secret row: drop forbidden');
RESET ROLE;

INSERT INTO app_private.job_secrets (name, secret_sha256) VALUES ('vencimentos', encode(sha256(convert_to('segredo-de-teste-123456', 'UTF8')), 'hex'));

SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT * FROM public.claim_due_alerts('segredo-errado-1234567')$$, '42501', 'Forbidden', 'wrong secret: forbidden');
SELECT throws_ok($$SELECT * FROM public.claim_due_alerts('curto')$$, '42501', 'Forbidden', 'short secret: forbidden');
SELECT throws_ok($$SELECT * FROM public.claim_due_alerts(NULL)$$, '42501', 'Forbidden', 'null secret: forbidden');
SELECT throws_ok($$SELECT public.drop_dead_subscriptions('segredo-errado-1234567', ARRAY['https://fcm.googleapis.com/fcm/send/aparelho-1'])$$, '42501', 'Forbidden', 'wrong secret: drop forbidden');
INSERT INTO primeira SELECT * FROM public.claim_due_alerts('segredo-de-teste-123456');
RESET ROLE;

SELECT is((SELECT count(*)::int FROM public.push_subscriptions), 6, 'forbidden drops removed nothing');
SELECT is((SELECT count(*)::int FROM primeira WHERE o_user_id = '14000000-0000-4000-8000-000000000001'), 3, 'three groups: antes, hoje, vencida');
SELECT is((SELECT o_total_cents FROM primeira WHERE o_kind = 'antes' AND o_user_id = '14000000-0000-4000-8000-000000000001'), 1000::bigint, 'antes: only the expense due in 3 days');
SELECT is((SELECT o_total_cents FROM primeira WHERE o_kind = 'hoje' AND o_user_id = '14000000-0000-4000-8000-000000000001'), 2000::bigint, 'hoje: unpaid only (paid one excluded)');
SELECT is((SELECT o_total_cents FROM primeira WHERE o_kind = 'vencida' AND o_user_id = '14000000-0000-4000-8000-000000000001'), 4000::bigint, 'vencida: 2 days late yes, 9 days late no');
SELECT is((SELECT jsonb_array_length(o_endpoints) FROM primeira WHERE o_kind = 'hoje' AND o_user_id = '14000000-0000-4000-8000-000000000001'), 2, 'both devices returned');
SELECT is((SELECT o_days_before FROM primeira WHERE o_kind = 'hoje' AND o_user_id = '14000000-0000-4000-8000-000000000001'), 3::smallint, 'default days_before returned');
SELECT is((SELECT count(*)::int FROM primeira WHERE o_user_id = '14000000-0000-4000-8000-000000000002'), 0, 'user without subscription gets nothing');
SELECT is((SELECT count(*)::int FROM primeira WHERE o_user_id = '14000000-0000-4000-8000-000000000003'), 0, 'disabled user gets nothing');
SELECT is((SELECT count(*)::int FROM primeira WHERE o_user_id = '14000000-0000-4000-8000-000000000006'), 0, 'archived work excluded');
SELECT is((SELECT array_agg(o_kind) FROM primeira WHERE o_user_id = '14000000-0000-4000-8000-000000000004'), ARRAY['hoje'], 'days_before=0 gets only hoje');
SELECT is((SELECT o_total_cents FROM primeira WHERE o_user_id = '14000000-0000-4000-8000-000000000004'), 100::bigint, 'days_before=0: only the due-today expense');
SELECT is((SELECT o_days_before FROM primeira WHERE o_user_id = '14000000-0000-4000-8000-000000000005'), 7::smallint, 'configured days_before returned');
SELECT is((SELECT o_kind FROM primeira WHERE o_user_id = '14000000-0000-4000-8000-000000000005'), 'antes', 'days_before=7 hits expense due in 7 days');
SELECT is((SELECT count(*)::int FROM app_private.notification_log), 5, 'log has one row per claimed expense');

SET LOCAL ROLE anon;
SELECT is((SELECT count(*)::int FROM public.claim_due_alerts('segredo-de-teste-123456')), 0, 'second call the same day returns nothing');
SELECT is(public.drop_dead_subscriptions('segredo-de-teste-123456', ARRAY['https://fcm.googleapis.com/fcm/send/aparelho-2']), 1, 'dead endpoint removed');
SELECT is(public.drop_dead_subscriptions('segredo-de-teste-123456', ARRAY[]::text[]), 0, 'empty list removes nothing');
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT public.release_due_alerts('segredo-errado-1234567', ARRAY[gen_random_uuid()], 'hoje')$$, '42501', 'Forbidden', 'wrong secret: release forbidden');
SELECT is(public.release_due_alerts('segredo-de-teste-123456', (SELECT o_expense_ids FROM primeira WHERE o_kind = 'hoje' AND o_user_id = '14000000-0000-4000-8000-000000000001'), 'hoje'), (SELECT cardinality(o_expense_ids) FROM primeira WHERE o_kind = 'hoje' AND o_user_id = '14000000-0000-4000-8000-000000000001'), 'release desmarca o aviso do dia');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.push_subscriptions WHERE user_id = '14000000-0000-4000-8000-000000000001'), 1, 'other device kept');
SELECT is((SELECT count(*)::int FROM public.push_subscriptions), 5, 'only the listed endpoint was removed');

-- anon não lê nenhuma das quatro tabelas
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT * FROM public.push_subscriptions$$, '42501', NULL, 'anon cannot read push_subscriptions');
SELECT throws_ok($$SELECT * FROM public.notification_prefs$$, '42501', NULL, 'anon cannot read notification_prefs');
SELECT throws_ok($$SELECT * FROM app_private.notification_log$$, '42501', NULL, 'anon cannot read notification_log');
SELECT throws_ok($$SELECT * FROM app_private.job_secrets$$, '42501', NULL, 'anon cannot read job_secrets');
RESET ROLE;

-- RLS das inscrições
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"14000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.push_subscriptions), 0, 'another user does not see subscriptions');
SELECT throws_ok($$SELECT * FROM app_private.notification_log$$, '42501', NULL, 'log is not readable through the API');
SELECT throws_ok($$SELECT * FROM app_private.job_secrets$$, '42501', NULL, 'job_secrets is not readable through the API');

SELECT * FROM finish();
ROLLBACK;
