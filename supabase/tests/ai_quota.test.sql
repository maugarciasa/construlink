BEGIN;
SELECT no_plan();

-- Contadores de outras execuções não podem mudar o resultado: tudo é revertido no ROLLBACK.
DELETE FROM app_private.ai_call_counters;

INSERT INTO auth.users (id, email) VALUES
  ('11000000-0000-4000-8000-0000000000a1', 'quota-a@construlink.test'),
  ('11000000-0000-4000-8000-0000000000b1', 'quota-b@construlink.test');

SELECT set_config('request.jwt.claims', '{"sub":"11000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
SELECT is(public.consume_ai_call(2, 1000), true, 'primeira chamada do usuário dentro do teto');
SELECT is(public.consume_ai_call(2, 1000), true, 'segunda chamada ainda dentro do teto');
SELECT is(public.consume_ai_call(2, 1000), false, 'terceira chamada bloqueada pelo teto diário do usuário');

SELECT set_config('request.jwt.claims', '{"sub":"11000000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
SELECT is(public.consume_ai_call(5, 1000), true, 'o teto é por usuário: outro usuário ainda pode chamar');

-- Usuário A estourou o próprio teto: essas tentativas não consomem a cota global.
SELECT set_config('request.jwt.claims', '{"sub":"11000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
SELECT is(public.consume_ai_call(2, 1000), false, 'tentativas extras continuam bloqueadas');
SELECT is((SELECT calls FROM app_private.ai_call_counters WHERE scope = 'global' AND usage_day = (now() at time zone 'America/Sao_Paulo')::date),
  3, 'cota global conta só as chamadas que passaram pelo teto do usuário');

SELECT set_config('request.jwt.claims', '{"sub":"11000000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
SELECT is(public.consume_ai_call(5, 2), false, 'teto global bloqueia quando o dia já passou do limite');

-- Limites enormes passados pelo cliente valem no máximo o teto do app (40 por usuário).
INSERT INTO auth.users (id, email) VALUES ('11000000-0000-4000-8000-0000000000c1', 'quota-c@construlink.test');
SELECT set_config('request.jwt.claims', '{"sub":"11000000-0000-4000-8000-0000000000c1","role":"authenticated"}', true);
SELECT is((SELECT count(*) FROM generate_series(1, 60) n WHERE public.consume_ai_call(1000000, 1000000)), 40::bigint, 'limite enorme do cliente é cortado em 40 por usuário');

SELECT set_config('request.jwt.claims', '{}', true);
SELECT throws_ok($$SELECT public.consume_ai_call(2, 1000)$$, '42501', NULL, 'sem sessão não consome cota');

SELECT ok(NOT has_function_privilege('anon', 'public.consume_ai_call(integer,integer)', 'EXECUTE'), 'anon não executa a função');
SELECT ok(has_function_privilege('authenticated', 'public.consume_ai_call(integer,integer)', 'EXECUTE'), 'authenticated executa a função');
SELECT ok(NOT has_table_privilege('authenticated', 'app_private.ai_call_counters', 'SELECT'), 'authenticated não lê os contadores direto');

SELECT * FROM finish();
ROLLBACK;
