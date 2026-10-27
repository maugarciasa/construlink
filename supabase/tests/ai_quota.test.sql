BEGIN;
SELECT no_plan();

-- Contadores de outras execuções não podem mudar o resultado: tudo é revertido no ROLLBACK.
DELETE FROM app_private.ai_call_counters;

INSERT INTO auth.users (id, email) VALUES
  ('11000000-0000-4000-8000-0000000000a1', 'quota-a@construlink.test'),
  ('11000000-0000-4000-8000-0000000000b1', 'quota-b@construlink.test');
-- contas antigas (criadas há 3 dias) e com obra: são as que usam o teto normal
INSERT INTO public.works (owner_id, name) VALUES
  ('11000000-0000-4000-8000-0000000000a1', 'Obra A'),
  ('11000000-0000-4000-8000-0000000000b1', 'Obra B');
UPDATE auth.users SET created_at = now() - interval '3 days'
  WHERE id IN ('11000000-0000-4000-8000-0000000000a1', '11000000-0000-4000-8000-0000000000b1');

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
INSERT INTO public.works (owner_id, name) VALUES ('11000000-0000-4000-8000-0000000000c1', 'Obra C');
UPDATE auth.users SET created_at = now() - interval '3 days' WHERE id = '11000000-0000-4000-8000-0000000000c1';
SELECT set_config('request.jwt.claims', '{"sub":"11000000-0000-4000-8000-0000000000c1","role":"authenticated"}', true);
SELECT is((SELECT count(*) FROM generate_series(1, 60) n WHERE public.consume_ai_call(1000000, 1000000)), 40::bigint, 'limite enorme do cliente é cortado em 40 por usuário');

SELECT set_config('request.jwt.claims', '{}', true);
SELECT throws_ok($$SELECT public.consume_ai_call(2, 1000)$$, '42501', NULL, 'sem sessão não consome cota');

SELECT ok(NOT has_function_privilege('anon', 'public.consume_ai_call(integer,integer)', 'EXECUTE'), 'anon não executa a função');
SELECT ok(has_function_privilege('authenticated', 'public.consume_ai_call(integer,integer)', 'EXECUTE'), 'authenticated executa a função');
SELECT ok(NOT has_table_privilege('authenticated', 'app_private.ai_call_counters', 'SELECT'), 'authenticated não lê os contadores direto');

-- Conta nova (criada agora) com obra: teto de 10 por dia e balde 'global:new'
INSERT INTO auth.users (id, email, created_at) VALUES ('11000000-0000-4000-8000-0000000000d1', 'quota-d.novo@construlink.test', now());
INSERT INTO public.works (owner_id, name) VALUES ('11000000-0000-4000-8000-0000000000d1', 'Obra D');
CREATE TEMP TABLE global_antes AS SELECT coalesce(sum(calls), 0) AS v FROM app_private.ai_call_counters WHERE scope = 'global';
SELECT set_config('request.jwt.claims', '{"sub":"11000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
SELECT is((SELECT count(*) FROM generate_series(1, 15) n WHERE public.consume_ai_call(1000000, 1000000)), 10::bigint, 'conta nova: no máximo 10 chamadas por dia');
SELECT is((SELECT calls FROM app_private.ai_call_counters WHERE scope = 'global:new' AND usage_day = (now() at time zone 'America/Sao_Paulo')::date), 10, 'conta nova conta no balde global:new');
SELECT is((SELECT coalesce(sum(calls), 0) FROM app_private.ai_call_counters WHERE scope = 'global'), (SELECT v FROM global_antes), 'conta nova não consome o balde global das contas antigas');

-- Conta antiga sem nenhuma obra (nem como membro): recusada sem gastar cota
INSERT INTO auth.users (id, email, created_at) VALUES ('11000000-0000-4000-8000-0000000000e1', 'quota-e.sem-obra@construlink.test', now() - interval '3 days');
SELECT set_config('request.jwt.claims', '{"sub":"11000000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
SELECT is(public.consume_ai_call(40, 300), false, 'conta sem obra é recusada');
SELECT is((SELECT count(*)::int FROM app_private.ai_call_counters WHERE scope = 'user:11000000-0000-4000-8000-0000000000e1'), 0, 'conta sem obra não gasta cota do usuário');

-- Conta antiga sem obra própria, mas membro (lançador) de uma obra: liberada
INSERT INTO auth.users (id, email, created_at) VALUES ('11000000-0000-4000-8000-0000000000f1', 'quota-f.lancador@construlink.test', now() - interval '3 days');
INSERT INTO public.work_members (work_id, user_id, role)
  SELECT w.id, '11000000-0000-4000-8000-0000000000f1', 'launcher' FROM public.works w WHERE w.owner_id = '11000000-0000-4000-8000-0000000000a1';
SELECT set_config('request.jwt.claims', '{"sub":"11000000-0000-4000-8000-0000000000f1","role":"authenticated"}', true);
SELECT is(public.consume_ai_call(40, 300), true, 'lançador de obra alheia pode usar a leitura');

-- Teto do balde novo cheio: conta nova bloqueia; conta antiga continua
INSERT INTO app_private.ai_call_counters (scope, usage_day, calls) VALUES ('global:new', (now() at time zone 'America/Sao_Paulo')::date, 60)
  ON CONFLICT (scope, usage_day) DO UPDATE SET calls = 60;
INSERT INTO auth.users (id, email, created_at) VALUES ('11000000-0000-4000-8000-0000000000e2', 'quota-g.novo@construlink.test', now());
INSERT INTO public.works (owner_id, name) VALUES ('11000000-0000-4000-8000-0000000000e2', 'Obra G');
SELECT set_config('request.jwt.claims', '{"sub":"11000000-0000-4000-8000-0000000000e2","role":"authenticated"}', true);
SELECT is(public.consume_ai_call(40, 300), false, 'balde global:new cheio bloqueia conta nova');
INSERT INTO auth.users (id, email, created_at) VALUES ('11000000-0000-4000-8000-0000000000e4', 'quota-h.antigo@construlink.test', now() - interval '3 days');
INSERT INTO public.works (owner_id, name) VALUES ('11000000-0000-4000-8000-0000000000e4', 'Obra H');
SELECT set_config('request.jwt.claims', '{"sub":"11000000-0000-4000-8000-0000000000e4","role":"authenticated"}', true);
SELECT is(public.consume_ai_call(40, 300), true, 'balde global:new cheio não bloqueia conta antiga');

SELECT * FROM finish();
ROLLBACK;
