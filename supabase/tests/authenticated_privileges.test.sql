BEGIN;
SELECT no_plan();

SELECT ok(
  NOT has_table_privilege('authenticated', 'public.' || quote_ident(tablename), 'TRUNCATE'),
  format('authenticated does not have TRUNCATE on public.%I', tablename)
)
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

SELECT ok(
  NOT has_table_privilege('authenticated', 'public.' || quote_ident(tablename), 'TRIGGER'),
  format('authenticated does not have TRIGGER on public.%I', tablename)
)
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

SELECT ok(
  NOT has_table_privilege('authenticated', 'public.' || quote_ident(tablename), 'REFERENCES'),
  format('authenticated does not have REFERENCES on public.%I', tablename)
)
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

SELECT ok(
  NOT has_table_privilege('authenticated', 'public.' || quote_ident(tablename), 'MAINTAIN'),
  format('authenticated does not have MAINTAIN on public.%I', tablename)
)
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

SELECT * FROM finish();
ROLLBACK;
