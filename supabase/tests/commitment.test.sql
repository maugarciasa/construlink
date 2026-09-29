BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('15000000-0000-4000-8000-000000000001', 'commitment-owner@construlink.test');
INSERT INTO public.works (id, owner_id, name, timezone, created_by) VALUES
  ('25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000001', 'Commitment fixture', 'Pacific/Kiritimati', '15000000-0000-4000-8000-000000000001');
INSERT INTO public.categories (id, work_id, name, created_by) VALUES
  ('35000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', 'Material', '15000000-0000-4000-8000-000000000001');
INSERT INTO public.scope_items (id, work_id, name, item_type, category_id, unit, created_by) VALUES
  ('45000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', 'Bloco estrutural', 'material', '35000000-0000-4000-8000-000000000001', 'un', '15000000-0000-4000-8000-000000000001'),
  ('45000000-0000-4000-8000-000000000002', '25000000-0000-4000-8000-000000000001', 'Item fracionário', 'material', '35000000-0000-4000-8000-000000000001', 'un', '15000000-0000-4000-8000-000000000001'),
  ('45000000-0000-4000-8000-000000000003', '25000000-0000-4000-8000-000000000001', 'Item de baixo valor', 'material', '35000000-0000-4000-8000-000000000001', 'un', '15000000-0000-4000-8000-000000000001');
INSERT INTO public.counterparties (id, work_id, name, created_by) VALUES
  ('55000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', 'Fornecedor de teste', '15000000-0000-4000-8000-000000000001');

CREATE FUNCTION public.test_reject_commitment_audit()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION USING errcode = 'P0001', message = 'injected audit failure';
END;
$$;
CREATE TRIGGER test_reject_commitment_audit
BEFORE INSERT ON public.audit_log
FOR EACH ROW
WHEN (NEW.command_type = 'confirm_commitment' AND NEW.reason LIKE '%Item de baixo valor%')
EXECUTE FUNCTION public.test_reject_commitment_audit();

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '15000000-0000-4000-8000-000000000001';
SELECT throws_ok($$SELECT public.execute_financial_command(
  '25000000-0000-4000-8000-000000000001', '65000000-0000-4000-8000-000000000020',
  '{"version":1,"type":"confirm_commitment","occurredOn":"2026-09-28","counterpartyId":"55000000-0000-4000-8000-000000000001","items":[{"scopeItemId":"45000000-0000-4000-8000-000000000001","quantity":10,"unitPrice":"1000.000000"}]}'::jsonb
)$$, '22023', NULL, 'commitment quantities must arrive as JSON strings');
SELECT throws_ok($$SELECT public.execute_financial_command(
  '25000000-0000-4000-8000-000000000001', '65000000-0000-4000-8000-000000000021',
  '{"version":1,"type":"confirm_commitment","occurredOn":"2026-09-28","counterpartyId":"55000000-0000-4000-8000-000000000001","items":[{"scopeItemId":"45000000-0000-4000-8000-000000000001","quantity":"10","unitPrice":1000.000000}]}'::jsonb
)$$, '22023', NULL, 'unit prices must arrive as JSON strings to preserve decimal precision');
SELECT set_config('test.work_today', (pg_catalog.now() at time zone 'Pacific/Kiritimati')::date::text, true);
SET LOCAL TIME ZONE 'Etc/GMT+12';
SELECT set_config('test.commitment_result', public.execute_financial_command(
  '25000000-0000-4000-8000-000000000001', '65000000-0000-4000-8000-000000000001',
  pg_catalog.jsonb_set('{"version":1,"type":"confirm_commitment","occurredOn":"2000-01-01","counterpartyId":"55000000-0000-4000-8000-000000000001","items":[{"scopeItemId":"45000000-0000-4000-8000-000000000001","quantity":"10","unitPrice":"1000.000000"}]}'::jsonb, '{occurredOn}', pg_catalog.to_jsonb(current_setting('test.work_today')))
)::text, true);
SET LOCAL TIME ZONE 'UTC';
SELECT is((current_setting('test.commitment_result')::jsonb->>'confirmedTotalCents'), '1000000', 'commitment total uses exact integer cents');
SELECT is((SELECT status FROM public.operations WHERE work_id = '25000000-0000-4000-8000-000000000001'), 'confirmed', 'commitment confirms one operation');
SELECT is((SELECT version FROM public.operations WHERE work_id = '25000000-0000-4000-8000-000000000001'), 2, 'confirmation increments operation version');
SELECT is((SELECT sum(amount_delta_cents)::text FROM public.commitment_effects WHERE work_id = '25000000-0000-4000-8000-000000000001'), '1000000', 'confirmed item creates one commitment effect');
SELECT is((SELECT count(*) FROM public.recognition_effects WHERE work_id = '25000000-0000-4000-8000-000000000001'), 0::bigint, 'commitment does not recognize cost');
SELECT set_config('test.commitment_replay', public.execute_financial_command(
  '25000000-0000-4000-8000-000000000001', '65000000-0000-4000-8000-000000000001',
  pg_catalog.jsonb_set('{"version":1,"type":"confirm_commitment","occurredOn":"2000-01-01","counterpartyId":"55000000-0000-4000-8000-000000000001","items":[{"scopeItemId":"45000000-0000-4000-8000-000000000001","quantity":"10","unitPrice":"1000.000000"}]}'::jsonb, '{occurredOn}', pg_catalog.to_jsonb(current_setting('test.work_today')))
)::text, true);
SELECT is((current_setting('test.commitment_replay')::jsonb->>'eventId'), (current_setting('test.commitment_result')::jsonb->>'eventId'), 'retry with the same key and payload returns the same event');
SELECT is((SELECT count(*) FROM public.finance_events WHERE work_id = '25000000-0000-4000-8000-000000000001'), 1::bigint, 'idempotent retry inserts no second event');
SELECT is((SELECT count(*) FROM public.commitment_effects WHERE work_id = '25000000-0000-4000-8000-000000000001'), 1::bigint, 'idempotent retry inserts no duplicate effect');
SELECT throws_ok($$SELECT public.execute_financial_command(
  '25000000-0000-4000-8000-000000000001', '65000000-0000-4000-8000-000000000001',
  '{"version":1,"type":"confirm_commitment","occurredOn":"2026-09-27","counterpartyId":"55000000-0000-4000-8000-000000000001","items":[{"scopeItemId":"45000000-0000-4000-8000-000000000001","quantity":"10","unitPrice":"1000.000000"}]}'::jsonb
)$$, '23505', NULL, 'same idempotency key with a different payload is rejected');
RESET ROLE;
SET LOCAL ROLE construlink_finance_executor;
SELECT is((
  SELECT count(*) FROM public.operation_items
  WHERE work_id = '25000000-0000-4000-8000-000000000001'
    AND id = (current_setting('test.commitment_result')::jsonb->'operationItemIds'->>0)::uuid
    AND operation_id = (current_setting('test.commitment_result')::jsonb->>'operationId')::uuid
), 1::bigint, 'finance executor RLS sees committed item by both result IDs');
SELECT is((
  SELECT id::text FROM public.operation_items
  WHERE work_id = '25000000-0000-4000-8000-000000000001'
    AND id = (current_setting('test.commitment_result')::jsonb->'operationItemIds'->>0)::uuid
    AND operation_id = (current_setting('test.commitment_result')::jsonb->>'operationId')::uuid
  FOR SHARE
), NULL::text, 'SELECT FOR SHARE on a confirmed item is excluded by the draft-only executor UPDATE policy');
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '15000000-0000-4000-8000-000000000001';

SELECT set_config('test.obligation_result', public.execute_financial_command(
  '25000000-0000-4000-8000-000000000001', '65000000-0000-4000-8000-000000000002',
  jsonb_build_object(
    'version', 1, 'type', 'create_obligation', 'occurredOn', '2026-09-28',
    'operationId', current_setting('test.commitment_result')::jsonb->>'operationId',
    'expectedVersion', 2,
    'counterpartyId', '55000000-0000-4000-8000-000000000001',
    'installments', jsonb_build_array(
      jsonb_build_object('dueOn', '2026-10-01', 'amount', '500000'),
      jsonb_build_object('dueOn', '2026-11-01', 'amount', '500000')
    )
  )
)::text, true);
SELECT is((current_setting('test.obligation_result')::jsonb->>'totalAmountCents'), '1000000', 'installments create an obligation matching commitment');
SELECT is((SELECT sum(original_amount_cents)::text FROM public.installments WHERE work_id = '25000000-0000-4000-8000-000000000001'), '1000000', 'installments sum to obligation exactly');
SELECT is((SELECT count(*) FROM public.audit_log WHERE work_id = '25000000-0000-4000-8000-000000000001'), 2::bigint, 'each command records an audit row');
SELECT throws_ok($$SELECT public.execute_financial_command(
  '25000000-0000-4000-8000-000000000001', '65000000-0000-4000-8000-000000000022',
  jsonb_build_object(
    'version', 1, 'type', 'create_obligation', 'occurredOn', '2026-09-28',
    'operationId', current_setting('test.commitment_result')::jsonb->>'operationId',
    'expectedVersion', 3,
    'counterpartyId', '55000000-0000-4000-8000-000000000001',
    'installments', jsonb_build_array(jsonb_build_object('dueOn', '2026-10-01', 'amount', 1000000))
  )
)$$, '22023', NULL, 'installment amounts must arrive as JSON strings');
SELECT throws_ok($$SELECT public.execute_financial_command(
  '25000000-0000-4000-8000-000000000001', '65000000-0000-4000-8000-000000000023',
  jsonb_build_object(
    'version', 1, 'type', 'recognize', 'occurredOn', '2026-09-28',
    'operationId', current_setting('test.commitment_result')::jsonb->>'operationId',
    'expectedVersion', 3,
    'items', jsonb_build_array(jsonb_build_object(
      'operationItemId', current_setting('test.commitment_result')::jsonb->'operationItemIds'->>0,
      'quantity', 4
    ))
  )
)$$, '22023', NULL, 'recognized quantities must arrive as JSON strings');
SELECT set_config('test.partial_recognition', public.execute_financial_command(
  '25000000-0000-4000-8000-000000000001', '65000000-0000-4000-8000-000000000004',
  jsonb_build_object(
    'version', 1, 'type', 'recognize', 'occurredOn', '2026-09-28',
    'operationId', current_setting('test.commitment_result')::jsonb->>'operationId',
    'expectedVersion', 3,
    'items', jsonb_build_array(jsonb_build_object(
      'operationItemId', current_setting('test.commitment_result')::jsonb->'operationItemIds'->>0,
      'quantity', '4'
    ))
  )
)::text, true);
SELECT is((current_setting('test.partial_recognition')::jsonb->>'recognizedAmountCents'), '400000', '4 of 10 units recognize 400000 cents');
SELECT is((SELECT sum(quantity_delta)::text FROM public.recognition_effects WHERE work_id = '25000000-0000-4000-8000-000000000001'), '4.000000', 'partial receipt records only received quantity');
SELECT throws_ok($$SELECT public.execute_financial_command(
  '25000000-0000-4000-8000-000000000001', '65000000-0000-4000-8000-000000000005',
  jsonb_build_object(
    'version', 1, 'type', 'recognize', 'occurredOn', '2026-09-28',
    'operationId', current_setting('test.commitment_result')::jsonb->>'operationId',
    'expectedVersion', 3,
    'items', jsonb_build_array(jsonb_build_object(
      'operationItemId', current_setting('test.commitment_result')::jsonb->'operationItemIds'->>0,
      'quantity', '1'
    ))
  )
)$$, '40001', NULL, 'stale operation version is rejected');
SELECT set_config('test.final_recognition', public.execute_financial_command(
  '25000000-0000-4000-8000-000000000001', '65000000-0000-4000-8000-000000000006',
  jsonb_build_object(
    'version', 1, 'type', 'recognize', 'occurredOn', '2026-09-28',
    'operationId', current_setting('test.commitment_result')::jsonb->>'operationId',
    'expectedVersion', 4,
    'items', jsonb_build_array(jsonb_build_object(
      'operationItemId', current_setting('test.commitment_result')::jsonb->'operationItemIds'->>0,
      'quantity', '6'
    ))
  )
)::text, true);
SELECT is((current_setting('test.final_recognition')::jsonb->>'recognizedAmountCents'), '600000', 'remaining 6 units recognize exactly 600000 cents');
SELECT is((SELECT sum(amount_delta_cents)::text FROM public.recognition_effects WHERE work_id = '25000000-0000-4000-8000-000000000001'), '1000000', 'cumulative recognized cost equals commitment exactly');
SELECT is((SELECT sum(amount_delta_cents)::text FROM public.commitment_effects WHERE work_id = '25000000-0000-4000-8000-000000000001'), '1000000', 'recognition never duplicates commitment cost');
SELECT is((SELECT count(*) FROM public.payments WHERE work_id = '25000000-0000-4000-8000-000000000001'), 0::bigint, 'recognition does not create payment or cash movement');
SELECT throws_ok($$SELECT public.execute_financial_command(
  '25000000-0000-4000-8000-000000000001', '65000000-0000-4000-8000-000000000007',
  jsonb_build_object(
    'version', 1, 'type', 'recognize', 'occurredOn', '2026-09-28',
    'operationId', current_setting('test.commitment_result')::jsonb->>'operationId',
    'expectedVersion', 5,
    'items', jsonb_build_array(jsonb_build_object(
      'operationItemId', current_setting('test.commitment_result')::jsonb->'operationItemIds'->>0,
      'quantity', '0.000001'
    ))
  )
)$$, '23514', NULL, 'recognition cannot exceed remaining committed quantity');
SELECT throws_ok($$SELECT public.execute_financial_command(
  '25000000-0000-4000-8000-000000000001', '65000000-0000-4000-8000-000000000008',
  '{"version":1,"type":"confirm_commitment","occurredOn":"2026-09-28","counterpartyId":"55000000-0000-4000-8000-000000000001","items":[{"scopeItemId":"45000000-0000-4000-8000-000000000003","quantity":"10","unitPrice":"1000.000000"}]}'::jsonb
)$$, 'P0001', 'injected audit failure', 'audit failure is surfaced after operation effects are attempted');
SELECT is((SELECT count(*) FROM public.operations WHERE work_id = '25000000-0000-4000-8000-000000000001'), 1::bigint, 'audit failure rolls back inserted operation');
SELECT is((SELECT count(*) FROM public.finance_events WHERE work_id = '25000000-0000-4000-8000-000000000001'), 4::bigint, 'audit failure rolls back finance event');
SELECT is((SELECT count(*) FROM public.commitment_effects WHERE work_id = '25000000-0000-4000-8000-000000000001'), 1::bigint, 'audit failure rolls back commitment effect');
SELECT is((SELECT count(*) FROM public.command_requests WHERE work_id = '25000000-0000-4000-8000-000000000001'), 4::bigint, 'audit failure rolls back idempotency record');
SELECT is((SELECT count(*) FROM public.audit_log WHERE work_id = '25000000-0000-4000-8000-000000000001'), 4::bigint, 'audit failure leaves no partial audit rows');
RESET ROLE;
DROP TRIGGER test_reject_commitment_audit ON public.audit_log;
DROP FUNCTION public.test_reject_commitment_audit();

SELECT * FROM finish();
ROLLBACK;
