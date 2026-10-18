BEGIN;
SELECT no_plan();
INSERT INTO auth.users (id, email) VALUES ('19000000-0000-4000-8000-000000000001', 'conta-security@construlink.test');
INSERT INTO auth.sessions (id, user_id, created_at, not_after) VALUES
 ('19000000-0000-4000-8000-000000000002', '19000000-0000-4000-8000-000000000001', now(), now() + interval '1 hour');

-- Each rejected call must leave the user available for the next assertion.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', jsonb_build_object('sub','19000000-0000-4000-8000-000000000001','role','authenticated')::text, true);
SELECT throws_ok($$SELECT public.delete_my_account()$$, '42501', NULL, 'auth.uid alone cannot bypass password confirmation');
RESET ROLE;
-- Roll back the destructive effect of a vulnerable implementation to preserve independent RED assertions.
INSERT INTO auth.users (id, email) VALUES ('19000000-0000-4000-8000-000000000001', 'conta-security@construlink.test') ON CONFLICT DO NOTHING;
INSERT INTO auth.sessions (id, user_id, created_at, not_after) VALUES
 ('19000000-0000-4000-8000-000000000002', '19000000-0000-4000-8000-000000000001', now(), now() + interval '1 hour') ON CONFLICT DO NOTHING;

CREATE FUNCTION pg_temp.claims(method text, age_seconds int, session_id text DEFAULT '19000000-0000-4000-8000-000000000002') RETURNS text
LANGUAGE sql AS $$ SELECT jsonb_build_object('sub','19000000-0000-4000-8000-000000000001','role','authenticated','session_id', session_id,
 'amr', jsonb_build_array(jsonb_build_object('method',method,'timestamp',floor(extract(epoch from now())) - age_seconds)))::text $$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', pg_temp.claims('password', 301), true);
SELECT throws_ok($$SELECT public.delete_my_account()$$, '42501', NULL, 'stale password AMR is rejected even with a current token');
SELECT set_config('request.jwt.claims', pg_temp.claims('otp', 0), true);
SELECT throws_ok($$SELECT public.delete_my_account()$$, '42501', NULL, 'recent OTP is not password proof');
SELECT set_config('request.jwt.claims', pg_temp.claims('password', -60), true);
SELECT throws_ok($$SELECT public.delete_my_account()$$, '42501', NULL, 'future password timestamp is rejected');
SELECT set_config('request.jwt.claims', pg_temp.claims('password', 0, '19000000-0000-4000-8000-000000000003'), true);
SELECT throws_ok($$SELECT public.delete_my_account()$$, '42501', NULL, 'signed out or nonexistent session is rejected');
RESET ROLE;
SELECT is((SELECT count(*) FROM auth.users WHERE id = '19000000-0000-4000-8000-000000000001'), 1::bigint, 'rejected calls preserve the account');
-- Expired sessions remain in auth.sessions temporarily; existence alone is insufficient.
UPDATE auth.sessions SET not_after = now() - interval '1 second' WHERE id = '19000000-0000-4000-8000-000000000002';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', pg_temp.claims('password', 0), true);
SELECT throws_ok($$SELECT public.delete_my_account()$$, '42501', NULL, 'expired session is rejected');
RESET ROLE;
INSERT INTO auth.users (id, email) VALUES ('19000000-0000-4000-8000-000000000001', 'conta-security@construlink.test') ON CONFLICT DO NOTHING;
INSERT INTO auth.sessions (id, user_id, created_at, not_after) VALUES
 ('19000000-0000-4000-8000-000000000002', '19000000-0000-4000-8000-000000000001', now(), now() + interval '1 hour') ON CONFLICT (id) DO UPDATE SET not_after = excluded.not_after;

INSERT INTO public.works (id, owner_id, name) VALUES ('19000000-0000-4000-8000-000000000004', '19000000-0000-4000-8000-000000000001', 'Storage guard');
INSERT INTO public.work_files (owner_id, work_id, kind, doc_type, title, storage_path, mime_type, size_bytes)
VALUES ('19000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-000000000004', 'document', 'outro', 'Guard', '19000000-0000-4000-8000-000000000001/19000000-0000-4000-8000-000000000004/guard.pdf', 'application/pdf', 1);
INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES ('work-files', '19000000-0000-4000-8000-000000000001/19000000-0000-4000-8000-000000000004/guard.pdf', 'another-uploader');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', pg_temp.claims('password', 0), true);
SELECT throws_ok($$SELECT public.delete_my_account()$$, '42501', NULL, 'RPC cannot bypass work-files cleanup even for a different uploader');
RESET ROLE;
-- Simulate Storage API deletion in this rolled-back SQL-only fixture.
SELECT set_config('storage.allow_delete_query', 'true', true);
DELETE FROM storage.objects WHERE name = '19000000-0000-4000-8000-000000000001/19000000-0000-4000-8000-000000000004/guard.pdf';
INSERT INTO storage.objects (bucket_id, name) VALUES ('receipts', '19000000-0000-4000-8000-000000000001/orphan.jpg.thumb.webp');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', pg_temp.claims('password', 0), true);
SELECT throws_ok($$SELECT public.delete_my_account()$$, '42501', NULL, 'orphan thumbnail without public row blocks deletion too');
RESET ROLE;
INSERT INTO auth.users (id, email) VALUES ('19000000-0000-4000-8000-000000000001', 'conta-security@construlink.test') ON CONFLICT DO NOTHING;
INSERT INTO auth.sessions (id, user_id, created_at, not_after) VALUES ('19000000-0000-4000-8000-000000000002', '19000000-0000-4000-8000-000000000001', now(), now() + interval '1 hour') ON CONFLICT DO NOTHING;
DELETE FROM storage.objects WHERE name = '19000000-0000-4000-8000-000000000001/orphan.jpg.thumb.webp';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', pg_temp.claims('password', 0), true);
SELECT lives_ok($$SELECT public.delete_my_account()$$, 'active session with recent password can use the old zero-argument signature');
RESET ROLE;
SELECT is((SELECT count(*) FROM auth.users WHERE id = '19000000-0000-4000-8000-000000000001'), 0::bigint, 'authorized call deletes the account');
SELECT throws_ok($$INSERT INTO storage.objects (bucket_id, name) VALUES ('work-files', '19000000-0000-4000-8000-000000000001/late.pdf')$$, '42501', NULL, 'upload after account deletion is fenced even without application checks');
SELECT * FROM finish();
ROLLBACK;
