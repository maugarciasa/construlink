BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('7b000000-0000-4000-8000-000000000001', 'um@compartilhado.test'),
  ('7b000000-0000-4000-8000-000000000002', 'dois@compartilhado.test');

-- 1) usuário 1 inscreve o endpoint
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"7b000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT lives_ok(
  $$SELECT public.save_push_subscription('https://fcm.googleapis.com/fcm/send/compartilhado', repeat('a', 30), repeat('b', 12))$$,
  'usuário 1 inscreve o aparelho'
);
-- 4) usuário 1 tem outro aparelho, que não deve ser tocado
SELECT lives_ok(
  $$SELECT public.save_push_subscription('https://fcm.googleapis.com/fcm/send/outro-aparelho', repeat('c', 30), repeat('d', 12))$$,
  'usuário 1 inscreve outro aparelho'
);

-- 2) usuário 2 inscreve o mesmo endpoint
SELECT set_config('request.jwt.claims', '{"sub":"7b000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT lives_ok(
  $$SELECT public.save_push_subscription('https://fcm.googleapis.com/fcm/send/compartilhado', repeat('a', 30), repeat('b', 12))$$,
  'usuário 2 inscreve o mesmo endpoint'
);
RESET ROLE;

-- 3) verificações com a visão do dono do banco
SELECT is(
  (SELECT count(*)::int FROM public.push_subscriptions WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/compartilhado'),
  1, 'o endpoint compartilhado fica com uma linha só'
);
SELECT is(
  (SELECT user_id FROM public.push_subscriptions WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/compartilhado'),
  '7b000000-0000-4000-8000-000000000002'::uuid, 'o dono passa a ser quem inscreveu por último'
);
SELECT is(
  (SELECT count(*)::int FROM public.push_subscriptions WHERE user_id = '7b000000-0000-4000-8000-000000000001'
     AND endpoint = 'https://fcm.googleapis.com/fcm/send/compartilhado'),
  0, 'o usuário 1 perde o endpoint compartilhado'
);
SELECT is(
  (SELECT count(*)::int FROM public.push_subscriptions WHERE user_id = '7b000000-0000-4000-8000-000000000001'
     AND endpoint = 'https://fcm.googleapis.com/fcm/send/outro-aparelho'),
  1, 'o outro aparelho do usuário 1 continua'
);

-- 5) sem sessão: recusa
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{}', true);
SELECT throws_ok(
  $$SELECT public.save_push_subscription('https://fcm.googleapis.com/fcm/send/sem-sessao', repeat('a', 30), repeat('b', 12))$$,
  '42501', NULL, 'sem sessão não inscreve'
);
RESET ROLE;

-- 6) metadados
SELECT ok((SELECT prosecdef FROM pg_proc WHERE oid = 'public.save_push_subscription(text,text,text)'::regprocedure), 'função é DEFINER');
SELECT ok(EXISTS (SELECT 1 FROM pg_proc p, unnest(p.proconfig) AS c WHERE p.oid = 'public.save_push_subscription(text,text,text)'::regprocedure AND c = 'search_path=""'), 'search_path fixo');
SELECT ok(NOT has_function_privilege('anon', 'public.save_push_subscription(text,text,text)', 'execute'), 'anon não executa');
SELECT ok(has_function_privilege('authenticated', 'public.save_push_subscription(text,text,text)', 'execute'), 'authenticated executa');

-- 7) endpoint fora da lista de serviços continua recusado
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"7b000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT throws_ok(
  $$SELECT public.save_push_subscription('https://evil.example/x', repeat('a', 30), repeat('b', 12))$$,
  '23514', NULL, 'host fora da lista continua recusado'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
