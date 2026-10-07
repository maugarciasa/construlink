BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('15000000-0000-4000-8000-000000000001', 'document-a@construlink.test'),
  ('15000000-0000-4000-8000-000000000002', 'document-b@construlink.test');
INSERT INTO public.works (id, owner_id, name, timezone, created_by) VALUES
  ('25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000001', 'Obra A', 'America/Sao_Paulo', '15000000-0000-4000-8000-000000000001'),
  ('25000000-0000-4000-8000-000000000002', '15000000-0000-4000-8000-000000000002', 'Obra B', 'America/Sao_Paulo', '15000000-0000-4000-8000-000000000002');
INSERT INTO public.documents (id, work_id, storage_path, original_filename, mime_type, file_size_bytes, status, created_by) VALUES
  ('35000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001',
   '15000000-0000-4000-8000-000000000001/25000000-0000-4000-8000-000000000001/35000000-0000-4000-8000-000000000001/45000000-0000-4000-8000-000000000001',
   'recibo.pdf', 'application/pdf', 20, 'pending', '15000000-0000-4000-8000-000000000001'),
  ('36000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001',
   '15000000-0000-4000-8000-000000000001/25000000-0000-4000-8000-000000000001/36000000-0000-4000-8000-000000000001/46000000-0000-4000-8000-000000000001',
   'recibo-vinculado.pdf', 'application/pdf', 20, 'pending', '15000000-0000-4000-8000-000000000001');
UPDATE public.documents SET status = 'ready', sha256 = decode(repeat('a', 64), 'hex')
WHERE id = '36000000-0000-4000-8000-000000000001';
INSERT INTO app_private.document_verifier_config(singleton, secret_hash)
VALUES (true, extensions.digest(convert_to(repeat('b', 64), 'UTF8'), 'sha256'))
ON CONFLICT (singleton) DO UPDATE SET secret_hash = EXCLUDED.secret_hash;
INSERT INTO public.finance_events (id, work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
VALUES ('55000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001',
  '15000000-0000-4000-8000-000000000001', 'record_expense', '2026-09-28', 'Evento fixture de documento',
  '65000000-0000-4000-8000-000000000001', 1);

SELECT ok(has_function_privilege('authenticated', 'public.confirm_private_document(uuid,uuid,text,text,bigint)', 'EXECUTE'), 'confirmation RPC is callable but requires a server-only credential');
SELECT ok(NOT has_function_privilege('anon', 'public.confirm_private_document(uuid,uuid,text,text,bigint)', 'EXECUTE'), 'anonymous users cannot confirm documents');
SELECT ok((SELECT prosecdef FROM pg_proc WHERE oid = 'public.confirm_private_document(uuid,uuid,text,text,bigint)'::regprocedure), 'confirmation runs in a restricted definer function');
SELECT is((SELECT r.rolname FROM pg_proc p JOIN pg_roles r ON r.oid = p.proowner WHERE p.oid = 'public.confirm_private_document(uuid,uuid,text,text,bigint)'::regprocedure), 'construlink_finance_executor', 'confirmation is owned by the no-login finance executor');
SELECT ok(NOT has_function_privilege('anon', 'public.link_private_document(uuid,uuid,uuid,uuid,uuid)', 'EXECUTE'), 'anonymous users cannot link documents');
SELECT ok((SELECT prosecdef FROM pg_proc WHERE oid = 'public.link_private_document(uuid,uuid,uuid,uuid,uuid)'::regprocedure), 'document linking runs in a restricted definer function');
SELECT ok((SELECT prosecdef FROM pg_proc WHERE oid = 'public.document_workflow_record(uuid,uuid,text)'::regprocedure), 'server-only workflow lookup runs in a restricted definer function');
SELECT ok(has_function_privilege('authenticated', 'public.claim_private_document_upload(uuid,uuid,text)', 'EXECUTE'), 'authenticated calls to the upload claim are still server-credential guarded');
SELECT ok(NOT has_table_privilege('authenticated', 'public.documents', 'UPDATE'), 'owners cannot mark documents ready through direct table updates');
SELECT ok(NOT has_table_privilege('authenticated', 'public.documents', 'INSERT'), 'clients cannot choose or insert Storage paths directly');
SELECT ok(NOT has_table_privilege('authenticated', 'public.documents', 'DELETE'), 'owners cannot delete confirmed document metadata');
SELECT ok(NOT has_column_privilege('authenticated', 'public.documents', 'storage_path', 'SELECT'), 'owners cannot read Storage paths through the Data API');
SELECT ok(NOT has_table_privilege('authenticated', 'public.document_links', 'INSERT'), 'clients cannot bypass the guarded link command');
SELECT ok(NOT has_table_privilege('authenticated', 'app_private.document_upload_claims', 'SELECT'), 'owners cannot read hash claims');
SELECT ok(NOT has_table_privilege('construlink_finance_executor', 'app_private.document_upload_claims', 'UPDATE'), 'hash claims do not grant UPDATE solely for a row lock');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'app_private.document_verifier_config'::regclass), 'verifier config keeps RLS enabled');
SELECT ok(has_table_privilege('construlink_finance_executor', 'app_private.document_verifier_config', 'SELECT'), 'the internal executor retains SELECT on verifier config');
SELECT ok(NOT has_table_privilege('construlink_finance_executor', 'app_private.document_verifier_config', 'UPDATE'), 'the internal executor cannot update verifier config');
SELECT ok(NOT has_table_privilege('anon', 'app_private.document_verifier_config', 'SELECT'), 'anonymous clients cannot read verifier config');
SELECT ok(NOT has_table_privilege('authenticated', 'app_private.document_verifier_config', 'SELECT'), 'authenticated clients cannot read verifier config');
SELECT ok(NOT has_table_privilege('service_role', 'app_private.document_verifier_config', 'SELECT'), 'service role has no direct verifier config grant');
SELECT ok(EXISTS (
  SELECT 1 FROM pg_policies WHERE schemaname = 'app_private' AND tablename = 'document_verifier_config'
    AND policyname = 'document_verifier_executor_select' AND cmd = 'SELECT'
    AND roles::text = '{construlink_finance_executor}' AND qual ILIKE '%singleton = true%' AND with_check IS NULL
), 'verifier config has only the singleton SELECT policy for the internal executor');
SELECT is((SELECT count(*) FROM pg_policies WHERE schemaname = 'app_private' AND tablename = 'document_verifier_config'),
  1::bigint, 'verifier config has no additional RLS policies');
SELECT ok(EXISTS (
  SELECT 1 FROM pg_policies WHERE schemaname = 'app_private' AND tablename = 'document_upload_claims'
    AND policyname = 'document_upload_claims_executor_all' AND cmd = 'ALL'
    AND roles::text = '{construlink_finance_executor}'
    AND qual ILIKE '%owns_work%' AND qual ILIKE '%current_actor_id%'
    AND with_check ILIKE '%owns_work%' AND with_check ILIKE '%current_actor_id%'
), 'upload claims keep their work-and-actor scoped executor policy');
SELECT is((SELECT count(*) FROM pg_policies WHERE schemaname = 'app_private' AND tablename = 'document_upload_claims'),
  1::bigint, 'upload claims have no additional RLS policies');
SELECT ok(has_function_privilege('authenticated', 'public.reserve_private_document(uuid,text,text,bigint)', 'EXECUTE'), 'authenticated owners can request a server-generated reservation');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
    AND policyname like 'work_documents_%' AND cmd in ('DELETE', 'ALL')
), 'the retry path does not grant Storage delete access');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
    AND policyname = 'work_documents_%' AND cmd in ('UPDATE', 'ALL')
), 'no Storage update or broad mutation policy was added');
SELECT ok(EXISTS (
  SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'document_links_payment_document_once' AND indexdef ILIKE '%UNIQUE%'
), 'payment document associations are unique across retries');

SET LOCAL ROLE construlink_finance_executor;
SELECT is((SELECT count(*) FROM app_private.document_verifier_config WHERE singleton), 1::bigint,
  'internal executor reads the configured verifier hash with RLS active');
SELECT throws_ok($$UPDATE app_private.document_verifier_config SET secret_hash = secret_hash WHERE singleton$$,
  '42501', NULL, 'internal executor cannot update verifier config');
RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '15000000-0000-4000-8000-000000000001';
SET LOCAL "request.headers" = '{"x-document-verifier":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"}';
SELECT is((SELECT count(*) FROM public.documents), 2::bigint, 'document owner sees only their document reservations');
SELECT throws_ok($$SELECT secret_hash FROM app_private.document_verifier_config WHERE singleton$$,
  '42501', NULL, 'authenticated owner cannot read verifier config directly');
SELECT throws_ok($$SELECT storage_path FROM public.documents WHERE id = '35000000-0000-4000-8000-000000000001'$$,
  '42501', NULL, 'owner cannot retrieve a pending object path from the table');
SET LOCAL "request.headers" = '{}';
SELECT throws_ok($$SELECT public.reserve_private_document('25000000-0000-4000-8000-000000000001', 'sem segredo.pdf', 'application/pdf', 20)$$,
  '42501', NULL, 'direct owner cannot reserve a path without the server credential');
SET LOCAL "request.headers" = '{"x-document-verifier":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"}';
SELECT ok(
  (public.reserve_private_document('25000000-0000-4000-8000-000000000001', 'recibo dois.pdf', 'application/pdf', 20) ->> 'storage_path')
    ~ '^15000000-0000-4000-8000-000000000001/25000000-0000-4000-8000-000000000001/[0-9a-f-]{36}/[0-9a-f-]{36}$',
  'server creates a random path bound to authenticated owner, work and document'
);
SELECT throws_ok($$SELECT public.reserve_private_document('25000000-0000-4000-8000-000000000002', 'invasao.pdf', 'application/pdf', 20)$$,
  '42501', NULL, 'owner cannot reserve into another work');
SELECT throws_ok($$UPDATE public.documents SET status = 'ready', sha256 = decode(repeat('a', 64), 'hex') WHERE id = '35000000-0000-4000-8000-000000000001'$$,
  '42501', NULL, 'owner cannot bypass server verification with a direct update');
SELECT throws_ok($$SELECT public.confirm_private_document('25000000-0000-4000-8000-000000000002', '35000000-0000-4000-8000-000000000001', repeat('a', 64), 'application/pdf', 20)$$,
  '42501', NULL, 'owner cannot confirm a document across works');
SET LOCAL "request.headers" = '{}';
SELECT throws_ok($$SELECT public.confirm_private_document('25000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000001', repeat('c', 64), 'application/pdf', 20)$$,
  '42501', NULL, 'same owner cannot bypass byte verification with a direct RPC and invented hash');
SELECT throws_ok($$SELECT public.claim_private_document_upload('25000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000001', repeat('c', 64))$$,
  '42501', NULL, 'same owner cannot bind a forged hash without the server credential');
SELECT throws_ok($$SELECT public.document_workflow_record('25000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000001', 'pending')$$,
  '42501', NULL, 'same owner cannot retrieve a hidden upload path through the workflow RPC');
SET LOCAL "request.headers" = '{"x-document-verifier":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"}';
SELECT is(public.claim_private_document_upload('25000000-0000-4000-8000-000000000001',
  '35000000-0000-4000-8000-000000000001', repeat('a', 64)),
  '35000000-0000-4000-8000-000000000001'::uuid, 'server credential binds a pending reservation to verified bytes');
SELECT throws_ok($$SELECT public.claim_private_document_upload('25000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000001', repeat('c', 64))$$,
  '23514', NULL, 'a retry cannot bind different bytes to a claimed reservation');
SELECT throws_ok($$SELECT public.confirm_private_document('25000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000001', 'bad-hash', 'application/pdf', 20)$$,
  '22023', NULL, 'confirmation rejects malformed hashes');
SELECT throws_ok($$SELECT public.confirm_private_document('25000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000001', repeat('a', 64), NULL, 20)$$,
  '22023', NULL, 'confirmation rejects missing MIME metadata');
SELECT throws_ok($$SELECT public.confirm_private_document('25000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000001', repeat('a', 64), 'application/pdf', 20)$$,
  '55000', NULL, 'confirmation rejects an upload that is not present in private Storage');
SELECT throws_ok($$SELECT public.link_private_document('25000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000001', '55000000-0000-4000-8000-000000000001', NULL, NULL)$$,
  '42501', NULL, 'pending documents cannot be linked to finance');
SELECT set_config('test.document_link_id', public.link_private_document('25000000-0000-4000-8000-000000000001',
  '36000000-0000-4000-8000-000000000001', '55000000-0000-4000-8000-000000000001', NULL, NULL)::text, true);
SELECT is(current_setting('test.document_link_id')::uuid,
  (SELECT id FROM public.document_links WHERE work_id = '25000000-0000-4000-8000-000000000001'
    AND document_id = '36000000-0000-4000-8000-000000000001' AND finance_event_id = '55000000-0000-4000-8000-000000000001'),
  'linking an existing finance event returns its created link');
SELECT is(public.link_private_document('25000000-0000-4000-8000-000000000001', '36000000-0000-4000-8000-000000000001',
  '55000000-0000-4000-8000-000000000001', NULL, NULL),
  current_setting('test.document_link_id')::uuid,
  'retrying a document link returns the same link ID');
SELECT is((SELECT count(*) FROM public.document_links WHERE work_id = '25000000-0000-4000-8000-000000000001'
  AND document_id = '36000000-0000-4000-8000-000000000001'), 1::bigint, 'document-link retry does not duplicate the association');
RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '15000000-0000-4000-8000-000000000002';
SELECT is((SELECT count(*) FROM public.documents), 0::bigint, 'another owner cannot see pending reservations');
SELECT throws_ok($$SELECT public.confirm_private_document('25000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000001', repeat('a', 64), 'application/pdf', 20)$$,
  '42501', NULL, 'another owner cannot confirm the reservation');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
