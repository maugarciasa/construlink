BEGIN;
SELECT plan(6);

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
    AND p.oid::regprocedure::text NOT IN ('claim_due_alerts(text)', 'drop_dead_subscriptions(text,text[])', 'get_public_summary(uuid)')
$$, 'nenhuma função SECURITY DEFINER é executável por anon (fora o job de vencimento, que exige segredo)');

-- Tabela criada depois das migrations herda os default privileges revogados.
CREATE TABLE public._catalogo_probe (id int);
SELECT ok(NOT has_table_privilege('anon', 'public._catalogo_probe', 'SELECT'), 'tabela nova não dá SELECT a anon');
SELECT ok(NOT has_table_privilege('authenticated', 'public._catalogo_probe', 'TRUNCATE'), 'tabela nova não dá TRUNCATE a authenticated');

SELECT * FROM finish();
ROLLBACK;
