BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('10000000-0000-4000-8000-000000000001', 'owner-a@construlink.test'),
  ('10000000-0000-4000-8000-000000000002', 'owner-b@construlink.test');

INSERT INTO public.works (id, owner_id, name, timezone, created_by) VALUES
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Obra A', 'America/Sao_Paulo', '10000000-0000-4000-8000-000000000001'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'Obra B', 'America/Sao_Paulo', '10000000-0000-4000-8000-000000000002');

INSERT INTO public.stages (id, work_id, name, sort_order, created_by) VALUES
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Etapa privada A', 1, '10000000-0000-4000-8000-000000000001');

INSERT INTO public.finance_events (id, work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version) VALUES
  ('40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'record_expense', DATE '2026-09-28', 'pgTAP fixture only', '50000000-0000-4000-8000-000000000001', 1);

SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT id FROM public.works$$, '42501', NULL, 'anon cannot read private works');
SELECT throws_ok($$INSERT INTO public.works (owner_id, name, created_by) VALUES ('10000000-0000-4000-8000-000000000001', 'Anonymous', '10000000-0000-4000-8000-000000000001')$$, '42501', NULL, 'anon cannot create a work');
SELECT ok(NOT has_schema_privilege('anon', 'app_private', 'USAGE'), 'anonymous callers cannot reach the private finance schema');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM pg_catalog.pg_proc AS proc
  JOIN pg_catalog.pg_namespace AS ns ON ns.oid = proc.pronamespace
  WHERE ns.nspname = 'app_private' AND proc.proname = 'execute_financial_command'
    AND has_function_privilege('anon', proc.oid, 'EXECUTE')
), 'anonymous callers cannot invoke the private executor');
RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000001';
SELECT is((SELECT count(*) FROM public.works), 1::bigint, 'owner A sees only their work');
SELECT is((SELECT count(*) FROM public.stages), 1::bigint, 'owner A sees their stage');
SELECT lives_ok($$INSERT INTO public.categories (work_id, name, created_by) VALUES ('20000000-0000-4000-8000-000000000001', 'Categoria A', '10000000-0000-4000-8000-000000000001')$$, 'owner A can create a classification in their work');
SELECT throws_ok($$UPDATE public.works SET owner_id = '10000000-0000-4000-8000-000000000002' WHERE id = '20000000-0000-4000-8000-000000000001'$$, '23514', NULL, 'work owner cannot be reassigned');
SELECT throws_ok($$UPDATE public.stages SET work_id = '20000000-0000-4000-8000-000000000002' WHERE id = '30000000-0000-4000-8000-000000000001'$$, '42501', NULL, 'classification cannot move to another work');
SELECT throws_ok($$DELETE FROM public.finance_events WHERE id = '40000000-0000-4000-8000-000000000001'$$, '42501', NULL, 'owner cannot delete financial history directly');
RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000002';
SELECT is((SELECT count(*) FROM public.works), 1::bigint, 'owner B sees only their work');
SELECT is((SELECT count(*) FROM public.stages), 0::bigint, 'owner B cannot read owner A stages');
SELECT is((SELECT count(*) FROM public.finance_events), 0::bigint, 'owner B cannot read owner A financial events');
SELECT throws_ok($$INSERT INTO public.stages (work_id, name, sort_order, created_by) VALUES ('20000000-0000-4000-8000-000000000001', 'Invasao', 2, '10000000-0000-4000-8000-000000000002')$$, '42501', NULL, 'owner B cannot write into owner A work');
SELECT throws_ok($$INSERT INTO public.finance_events (work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version) VALUES ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'record_expense', DATE '2026-09-28', 'unauthorized', '50000000-0000-4000-8000-000000000002', 1)$$, '42501', NULL, 'owner B cannot write financial events directly');
SELECT ok(NOT has_function_privilege('anon', 'public.execute_financial_command(uuid,uuid,jsonb)', 'EXECUTE'), 'anonymous callers cannot execute financial commands');
SELECT ok(has_function_privilege('authenticated', 'public.execute_financial_command(uuid,uuid,jsonb)', 'EXECUTE'), 'authenticated owners can invoke the guarded financial command wrapper');
SELECT ok(has_schema_privilege('authenticated', 'app_private', 'USAGE'), 'authenticated callers can reach only guarded private commands');
SELECT ok(EXISTS (
  SELECT 1 FROM pg_catalog.pg_proc AS proc
  JOIN pg_catalog.pg_namespace AS ns ON ns.oid = proc.pronamespace
  WHERE ns.nspname = 'app_private' AND proc.proname = 'execute_financial_command'
    AND has_function_privilege('authenticated', proc.oid, 'EXECUTE')
), 'authenticated callers can invoke the owner-checked private executor');
SELECT ok(NOT (SELECT prosecdef FROM pg_catalog.pg_proc WHERE oid = 'public.execute_financial_command(uuid,uuid,jsonb)'::regprocedure), 'public command wrapper runs as invoker');
SELECT ok((
  SELECT proc.prosecdef FROM pg_catalog.pg_proc AS proc
  JOIN pg_catalog.pg_namespace AS ns ON ns.oid = proc.pronamespace
  WHERE ns.nspname = 'app_private' AND proc.proname = 'execute_financial_command'
), 'private executor runs with its dedicated definer role');
SELECT throws_ok($$SELECT app_private.execute_financial_command(
  '20000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000003', '{}'::jsonb
)$$, '42501', NULL, 'direct private calls cannot cross work ownership');

INSERT INTO public.works (id, owner_id, name, timezone, created_by) VALUES
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', 'Obra B lock', 'America/Sao_Paulo', '10000000-0000-4000-8000-000000000002');
RESET ROLE;
SET LOCAL ROLE construlink_finance_executor;
SET LOCAL "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000001';
SELECT is((SELECT id FROM public.works WHERE id = '20000000-0000-4000-8000-000000000001' FOR UPDATE), '20000000-0000-4000-8000-000000000001'::uuid, 'finance executor takes the shared work-row lock');
SELECT is((SELECT id FROM public.works WHERE id = '20000000-0000-4000-8000-000000000003' FOR UPDATE), NULL::uuid, 'finance executor cannot lock another owner work');

SELECT * FROM finish();
ROLLBACK;
