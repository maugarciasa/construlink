BEGIN;
SELECT no_plan();
SELECT has_view('public', 'work_counterparties', 'view de fornecedores existe');
SELECT ok(
  (SELECT coalesce(reloptions, '{}') @> ARRAY['security_invoker=true']
   FROM pg_class WHERE oid = 'public.work_counterparties'::regclass),
  'view respeita RLS de expenses'
);
SELECT ok(has_table_privilege('authenticated', 'public.work_counterparties', 'SELECT'), 'authenticated lê');
SELECT ok(NOT has_table_privilege('anon', 'public.work_counterparties', 'SELECT'), 'anon não lê');
SELECT is_empty($$
  SELECT privilege_type FROM information_schema.table_privileges
  WHERE table_schema = 'public' AND table_name = 'work_counterparties' AND grantee = 'PUBLIC'
$$, 'sem grants para PUBLIC');
SELECT is_empty($$
  SELECT p FROM unnest(ARRAY['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p
  WHERE has_table_privilege('authenticated', 'public.work_counterparties', p)
$$, 'authenticated não escreve nem altera a view');
SELECT * FROM finish();
ROLLBACK;
