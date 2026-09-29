BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('14000000-0000-4000-8000-000000000001', 'finance-owner-a@construlink.test'),
  ('14000000-0000-4000-8000-000000000002', 'finance-owner-b@construlink.test');
INSERT INTO public.works (id, owner_id, name, created_by) VALUES
  ('24000000-0000-4000-8000-000000000001', '14000000-0000-4000-8000-000000000001', 'Finance A', '14000000-0000-4000-8000-000000000001'),
  ('24000000-0000-4000-8000-000000000002', '14000000-0000-4000-8000-000000000002', 'Finance B', '14000000-0000-4000-8000-000000000002');
INSERT INTO public.finance_events (id, work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version) VALUES
  ('44000000-0000-4000-8000-000000000001', '24000000-0000-4000-8000-000000000001', '14000000-0000-4000-8000-000000000001', 'record_expense', DATE '2026-09-28', 'pgTAP fixture', '54000000-0000-4000-8000-000000000001', 1);

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '14000000-0000-4000-8000-000000000001';
SELECT is((SELECT count(*) FROM public.finance_events), 1::bigint, 'owner reads their finance events');
SELECT throws_ok($$INSERT INTO public.finance_events (work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
  VALUES ('24000000-0000-4000-8000-000000000001', '14000000-0000-4000-8000-000000000001', 'record_expense', DATE '2026-09-28', 'direct write', '54000000-0000-4000-8000-000000000002', 1)$$,
  '42501', NULL, 'authenticated cannot write the financial event log directly');
RESET ROLE;

DO $$
begin
  execute pg_catalog.format('grant construlink_finance_executor to %I with set true', current_user);
end;
$$;

SET LOCAL ROLE construlink_finance_executor;
SET LOCAL "request.jwt.claim.sub" = '14000000-0000-4000-8000-000000000001';
INSERT INTO public.finance_events (work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
  VALUES ('24000000-0000-4000-8000-000000000001', '14000000-0000-4000-8000-000000000001', 'record_expense', DATE '2026-09-28', 'executor own write', '54000000-0000-4000-8000-000000000003', 1);
DO $$
begin
  begin
    insert into public.finance_events (work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
    values ('24000000-0000-4000-8000-000000000002', '14000000-0000-4000-8000-000000000001', 'record_expense', DATE '2026-09-28', 'foreign write', '54000000-0000-4000-8000-000000000004', 1);
    raise exception using errcode = 'P0001', message = 'executor unexpectedly wrote a foreign work';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;
RESET ROLE;
SELECT is((SELECT count(*) FROM public.finance_events WHERE work_id = '24000000-0000-4000-8000-000000000001'), 2::bigint, 'executor write is visible to the owner after resetting role');

SET LOCAL ROLE construlink_finance_executor;
SET LOCAL "request.jwt.claim.sub" = '14000000-0000-4000-8000-000000000002';
DO $$
declare
  v_count bigint;
begin
  select count(*) into v_count from public.finance_events;
  if v_count <> 0 then raise exception 'executor read another owner financial events'; end if;
  begin
    insert into public.finance_events (work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
    values ('24000000-0000-4000-8000-000000000001', '14000000-0000-4000-8000-000000000002', 'record_expense', DATE '2026-09-28', 'foreign write', '54000000-0000-4000-8000-000000000005', 1);
    raise exception using errcode = 'P0001', message = 'executor unexpectedly wrote a foreign work';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
