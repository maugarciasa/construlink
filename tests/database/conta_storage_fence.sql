-- Optional local concurrency proof: run psql as supabase_admin on the
-- disposable local database only (dblink requires superuser with trust auth).
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT no_plan();
CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA extensions;
SELECT extensions.dblink_connect('account_fence', 'host=127.0.0.1 dbname=postgres user=postgres password=postgres');
-- A real second connection owns a committed fixture, then holds the exact row
-- lock used by delete_my_account. No timing assumptions or sleeps are needed.
SELECT extensions.dblink_exec('account_fence', $$INSERT INTO auth.users (id,email) VALUES ('19500000-0000-4000-8000-000000000001','account-fence@construlink.test')$$);
SELECT extensions.dblink_exec('account_fence', 'BEGIN');
SELECT * FROM extensions.dblink('account_fence', $$SELECT id FROM auth.users WHERE id='19500000-0000-4000-8000-000000000001' FOR UPDATE$$) AS locked(id uuid);
SET LOCAL lock_timeout = '100ms';
SELECT throws_ok($$INSERT INTO storage.objects (bucket_id,name) VALUES ('work-files','19500000-0000-4000-8000-000000000001/late.pdf')$$,
 '55P03', NULL, 'upload blocks behind concurrent account deletion before inserting metadata');
SELECT extensions.dblink_exec('account_fence', $$DELETE FROM auth.users WHERE id='19500000-0000-4000-8000-000000000001'$$);
SELECT extensions.dblink_exec('account_fence', 'COMMIT');
SELECT throws_ok($$INSERT INTO storage.objects (bucket_id,name) VALUES ('work-files','19500000-0000-4000-8000-000000000001/late.pdf')$$,
 '42501', NULL, 'upload resumed after deletion cannot create orphan metadata');
SELECT is((SELECT count(*) FROM storage.objects WHERE name='19500000-0000-4000-8000-000000000001/late.pdf'), 0::bigint, 'no orphan metadata survives either interleaving');
SELECT extensions.dblink_disconnect('account_fence');
SELECT * FROM finish();
ROLLBACK;
