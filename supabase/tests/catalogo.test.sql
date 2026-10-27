BEGIN;
SELECT plan(9);

SELECT is_empty($$
  SELECT c.relname || ':' || p.priv FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  CROSS JOIN unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) AS p(priv)
  WHERE n.nspname = 'public' AND c.relkind IN ('r', 'v', 'm', 'p') AND has_table_privilege('anon', c.oid, p.priv)
$$, 'anon não tem privilégio em tabela ou view de public');

SELECT is_empty($$
  SELECT c.relname || ':' || p.priv FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  CROSS JOIN unnest(array['TRUNCATE', 'REFERENCES', 'TRIGGER']) AS p(priv)
  WHERE n.nspname = 'public' AND c.relkind IN ('r', 'v', 'm', 'p') AND has_table_privilege('authenticated', c.oid, p.priv)
$$, 'authenticated não tem TRUNCATE, TRIGGER nem REFERENCES');

SELECT is_empty($$
  SELECT p.oid::regprocedure::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname IN ('public', 'app_private') AND p.prosecdef
    AND NOT EXISTS (SELECT 1 FROM unnest(coalesce(p.proconfig, '{}')) AS c WHERE c LIKE 'search_path=%')
$$, 'toda função SECURITY DEFINER fixa o search_path');

SELECT is_empty($$
  SELECT p.oid::regprocedure::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname IN ('public', 'app_private') AND p.prosecdef AND has_function_privilege('anon', p.oid, 'execute')
    -- exceção deliberada: funções do job de vencimento, protegidas pelo segredo (alerta_vencimento.test.sql)
    AND p.oid::regprocedure::text NOT IN ('claim_due_alerts(text)', 'drop_dead_subscriptions(text,text[])', 'release_due_alerts(text,uuid[],text)', 'mark_due_alerts_sent(text,uuid[],text)', 'get_public_summary(uuid)')
$$, 'nenhuma função SECURITY DEFINER é executável por anon (fora o job de vencimento, que exige segredo)');

-- RLS ligada em toda tabela de public e de app_private (as de app_private só aceitam acesso do banco).
SELECT is_empty($$
  SELECT n.nspname || '.' || c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname IN ('public', 'app_private') AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity
$$, 'toda tabela de public e app_private tem RLS ligada');

-- Tabela com RLS e sem nenhuma policy fica inacessível: só vale em app_private, onde o acesso é por função.
SELECT is_empty($$
  SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
    AND NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid)
$$, 'toda tabela de public tem ao menos uma policy');

-- View só lê: SELECT é o único privilégio que authenticated pode ter nela.
SELECT is_empty($$
  SELECT c.relname || ':' || p.priv FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  CROSS JOIN unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) AS p(priv)
  WHERE n.nspname = 'public' AND c.relkind IN ('v', 'm') AND has_table_privilege('authenticated', c.oid, p.priv)
$$, 'authenticated só tem SELECT em view');

-- Tabela criada depois das migrations herda os default privileges revogados.
CREATE TABLE public._catalogo_probe (id int);
SELECT ok(NOT has_table_privilege('anon', 'public._catalogo_probe', 'SELECT'), 'tabela nova não dá SELECT a anon');
SELECT ok(NOT has_table_privilege('authenticated', 'public._catalogo_probe', 'TRUNCATE'), 'tabela nova não dá TRUNCATE a authenticated');

SELECT * FROM finish();
ROLLBACK;
