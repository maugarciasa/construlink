BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('10000000-0000-4000-8000-000000000001', 'owner-a@minha-obra.test'),
  ('10000000-0000-4000-8000-000000000002', 'owner-b@minha-obra.test');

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
SELECT ok(to_regprocedure('public.execute_financial_command(uuid,uuid,jsonb)') IS NULL, 'financial RPC is not exposed before its transaction handlers are implemented');
SELECT ok(NOT has_schema_privilege('authenticated', 'app_private', 'USAGE'), 'owner B cannot access private command storage or functions');

SELECT * FROM finish();
ROLLBACK;
