BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('17000000-0000-4000-8000-000000000001', 'professional-owner-a@construlink.test'),
  ('17000000-0000-4000-8000-000000000002', 'professional-owner-b@construlink.test');
INSERT INTO public.works (id, owner_id, name, timezone, created_by) VALUES
  ('27000000-0000-4000-8000-000000000001', '17000000-0000-4000-8000-000000000001', 'Profissionais A', 'America/Sao_Paulo', '17000000-0000-4000-8000-000000000001'),
  ('27000000-0000-4000-8000-000000000002', '17000000-0000-4000-8000-000000000002', 'Profissionais B', 'America/Sao_Paulo', '17000000-0000-4000-8000-000000000002');
INSERT INTO public.categories (id, work_id, name, created_by) VALUES
  ('37000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'Mão de obra', '17000000-0000-4000-8000-000000000001');
INSERT INTO public.scope_items (id, work_id, name, item_type, cost_domain, category_id, unit, created_by) VALUES
  ('47000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'Assentamento de revestimento', 'labor', 'construction', '37000000-0000-4000-8000-000000000001', 'm2', '17000000-0000-4000-8000-000000000001');
INSERT INTO public.financial_accounts (id, work_id, name, account_type, created_by) VALUES
  ('67000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'Conta da obra', 'checking', '17000000-0000-4000-8000-000000000001');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '17000000-0000-4000-8000-000000000001';

SELECT set_config('test.professional_contract', public.save_professional_contract(
  '27000000-0000-4000-8000-000000000001', NULL, 'Equipe de revestimento', 'Azulejista', NULL, NULL, NULL,
  NULL, NULL, current_date, NULL, 'Medições aprovadas com vencimento informado', 'Contrato inicial',
  '[{"scopeItemId":"47000000-0000-4000-8000-000000000001","pricingMode":"unit","quantity":"10","unitPrice":"100.000000"}]'::jsonb
)::text, true);
SELECT is(current_setting('test.professional_contract')::jsonb->>'versionNumber', '1', 'initial contract creates version one');
SELECT set_config('test.professional_contract_id', current_setting('test.professional_contract')::jsonb->>'contractId', true);
SELECT set_config('test.professional_counterparty_id', current_setting('test.professional_contract')::jsonb->>'counterpartyId', true);

RESET ROLE;
UPDATE public.scope_items SET name='Nome atualizado no orçamento'
WHERE id='47000000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '17000000-0000-4000-8000-000000000001';
SELECT set_config('test.professional_amendment', public.save_professional_contract(
  '27000000-0000-4000-8000-000000000001', current_setting('test.professional_counterparty_id')::uuid,
  'Equipe de revestimento', 'Azulejista', NULL, NULL, NULL, current_setting('test.professional_contract_id')::uuid,
  1, current_date, NULL, 'Medições aprovadas com vencimento informado', 'Reajuste pactuado',
  '[{"scopeItemId":"47000000-0000-4000-8000-000000000001","pricingMode":"unit","quantity":"10","unitPrice":"120.000000"}]'::jsonb
)::text, true);
SELECT is(current_setting('test.professional_amendment')::jsonb->>'versionNumber', '2', 'amendment appends version two');
SELECT is((SELECT count(*)::integer FROM public.professional_contract_versions
  WHERE contract_id=current_setting('test.professional_contract_id')::uuid), 2, 'both versions remain stored');
SELECT is(public.professional_overview('27000000-0000-4000-8000-000000000001') #>> '{contracts,0,versions,1,lines,0,scopeName}',
  'Assentamento de revestimento', 'older contract version preserves the scope label as signed');
SELECT is(public.professional_overview('27000000-0000-4000-8000-000000000001') #>> '{contracts,0,versions,0,lines,0,scopeName}',
  'Nome atualizado no orçamento', 'new version captures the current scope label');

RESET ROLE;
SELECT throws_ok($$UPDATE public.professional_contract_versions SET reason='Sobrescrita'
  WHERE contract_id=(SELECT id FROM public.professional_contracts WHERE work_id='27000000-0000-4000-8000-000000000001')
    AND version_number=1$$,
  '23514', NULL, 'contract version history cannot be edited');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '17000000-0000-4000-8000-000000000001';
SELECT set_config('test.professional_draft', public.create_professional_measurement(
  '27000000-0000-4000-8000-000000000001', current_setting('test.professional_contract_id')::uuid,
  current_date, jsonb_build_array(jsonb_build_object('contractLineId', (SELECT id::text FROM public.professional_contract_lines
    WHERE contract_version_id=(current_setting('test.professional_amendment')::jsonb->>'contractVersionId')::uuid), 'quantity','3'))
)::text, true);
SELECT is((current_setting('test.professional_draft')::jsonb->>'status'), 'draft', 'measurement begins as a draft');
SELECT is((SELECT count(*)::integer FROM public.finance_events WHERE work_id='27000000-0000-4000-8000-000000000001'), 0, 'draft creates no finance events');
SELECT is((SELECT count(*)::integer FROM public.obligations WHERE work_id='27000000-0000-4000-8000-000000000001'), 0, 'draft creates no payable');
SELECT throws_ok($$SELECT public.save_professional_contract(
  '27000000-0000-4000-8000-000000000001', current_setting('test.professional_counterparty_id')::uuid,
  'Equipe de revestimento', 'Azulejista', NULL, NULL, NULL, current_setting('test.professional_contract_id')::uuid,
  2, current_date, NULL, 'Medições aprovadas com vencimento informado', 'Aditivo durante rascunho',
  '[{"scopeItemId":"47000000-0000-4000-8000-000000000001","pricingMode":"unit","quantity":"10","unitPrice":"130.000000"}]'::jsonb
)$$, '23514', NULL, 'amendment is blocked while it would strand a draft');

SELECT set_config('test.professional_draft', public.update_professional_measurement(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.professional_draft')::jsonb->>'measurementId')::uuid,
  1, current_date,
  jsonb_build_array(jsonb_build_object('contractLineId', (SELECT id::text FROM public.professional_contract_lines
    WHERE contract_version_id=(current_setting('test.professional_amendment')::jsonb->>'contractVersionId')::uuid), 'quantity','2'))
)::text, true);
SELECT is((current_setting('test.professional_draft')::jsonb->>'revision'), '2', 'editing a draft advances its revision');
SELECT is((SELECT count(*)::integer FROM public.professional_measurement_revisions
  WHERE measurement_id=(current_setting('test.professional_draft')::jsonb->>'measurementId')::uuid), 2, 'both draft snapshots are retained');

SELECT set_config('test.professional_funding', public.execute_financial_command(
  '27000000-0000-4000-8000-000000000001', 'a7000000-0000-4000-8000-000000000001',
  jsonb_build_object('version',1,'type','fund','occurredOn',current_date::text,'accountId','67000000-0000-4000-8000-000000000001',
    'amount','1000000','sourceName','Recursos próprios','sourceType','own')
)::text, true);

SELECT set_config('test.professional_approval', public.approve_professional_measurement(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.professional_draft')::jsonb->>'measurementId')::uuid,
  2, current_date + 7, 'a7000000-0000-4000-8000-000000000002'
)::text, true);
SELECT is(current_setting('test.professional_approval')::jsonb->>'status', 'approved', 'measurement approval succeeds');
SELECT is(current_setting('test.professional_approval')::jsonb->>'amountCents', '24000', 'measurement amount uses the versioned rate in exact cents');
SELECT is((SELECT count(*)::integer FROM public.finance_events WHERE work_id='27000000-0000-4000-8000-000000000001' AND type='record_expense'), 1, 'approval uses one existing expense command');
SELECT is((SELECT sum(amount_delta_cents)::text FROM public.recognition_effects WHERE work_id='27000000-0000-4000-8000-000000000001'), '24000', 'approved measurement recognizes cost once');
SELECT is((SELECT sum(original_amount_cents)::text FROM public.obligations WHERE work_id='27000000-0000-4000-8000-000000000001'), '24000', 'approval creates matching payable');
SELECT is(public.approve_professional_measurement(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.professional_draft')::jsonb->>'measurementId')::uuid,
  2, current_date + 7, 'a7000000-0000-4000-8000-000000000002'
)->>'eventId', current_setting('test.professional_approval')::jsonb->>'eventId', 'same approval key returns the original financial event');
SELECT throws_ok($$SELECT public.approve_professional_measurement(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.professional_draft')::jsonb->>'measurementId')::uuid,
  2, current_date + 8, 'a7000000-0000-4000-8000-000000000002'
)$$, '23505', NULL, 'approval idempotency key cannot be reused with a different due date');
SELECT is((SELECT count(*)::integer FROM public.finance_events WHERE work_id='27000000-0000-4000-8000-000000000001' AND type='record_expense'), 1, 'approval retry does not duplicate cost or payable');

SELECT set_config('test.professional_installment', (SELECT id::text FROM public.installments
  WHERE obligation_id=(current_setting('test.professional_approval')::jsonb->>'obligationId')::uuid), true);
SELECT public.execute_financial_command(
  '27000000-0000-4000-8000-000000000001', 'a7000000-0000-4000-8000-000000000003',
  jsonb_build_object('version',1,'type','pay','occurredOn',current_date::text,'sourceKind','cash',
    'accountId','67000000-0000-4000-8000-000000000001','counterpartyId',current_setting('test.professional_counterparty_id'),
    'amount','5000','allocations',jsonb_build_array(jsonb_build_object('installmentId',current_setting('test.professional_installment'),'amount','5000')))
);
SELECT is((SELECT sum(amount_delta_cents)::text FROM public.recognition_effects WHERE work_id='27000000-0000-4000-8000-000000000001'), '24000', 'partial payment does not recognize cost again');

SELECT set_config('test.professional_advance', public.record_professional_advance(
  '27000000-0000-4000-8000-000000000001', current_setting('test.professional_contract_id')::uuid,
  '67000000-0000-4000-8000-000000000001', '3000', current_date, 'Adiantamento de diária',
  'a7000000-0000-4000-8000-000000000004'
)::text, true);
SELECT is((SELECT sum(amount_delta_cents)::text FROM public.recognition_effects WHERE work_id='27000000-0000-4000-8000-000000000001'), '24000', 'advance does not recognize a second cost');
SELECT is((SELECT sum(amount_cents)::text FROM public.cash_entries WHERE work_id='27000000-0000-4000-8000-000000000001'), '992000', 'advance debits cash once after funding and partial payment');
SELECT set_config('test.professional_credit', public.apply_professional_credit(
  '27000000-0000-4000-8000-000000000001', current_setting('test.professional_contract_id')::uuid,
  (current_setting('test.professional_advance')::jsonb->>'creditEffectId')::uuid,
  current_setting('test.professional_installment')::uuid, '2000', current_date,
  'a7000000-0000-4000-8000-000000000005'
)::text, true);
SELECT is(current_setting('test.professional_credit')::jsonb->>'allocatedAmountCents', '2000', 'advance credit is allocated to the contract payable');
SELECT is((SELECT sum(amount_cents)::text FROM public.cash_entries WHERE work_id='27000000-0000-4000-8000-000000000001'), '992000', 'applying the credit does not move cash again');

SELECT set_config('test.professional_second_draft', public.create_professional_measurement(
  '27000000-0000-4000-8000-000000000001', current_setting('test.professional_contract_id')::uuid,
  current_date, jsonb_build_array(jsonb_build_object('contractLineId', (SELECT id::text FROM public.professional_contract_lines
    WHERE contract_version_id=(current_setting('test.professional_amendment')::jsonb->>'contractVersionId')::uuid), 'quantity','1'))
)::text, true);
SELECT throws_ok($$SELECT public.create_professional_measurement(
  '27000000-0000-4000-8000-000000000001', current_setting('test.professional_contract_id')::uuid,
  current_date, jsonb_build_array(jsonb_build_object('contractLineId', (SELECT id::text FROM public.professional_contract_lines
    WHERE contract_version_id=(current_setting('test.professional_amendment')::jsonb->>'contractVersionId')::uuid), 'quantity','9'))
)$$, '23514', NULL, 'approved quantity cannot be exceeded by a new measurement');
SELECT set_config('test.professional_second_approval', public.approve_professional_measurement(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.professional_second_draft')::jsonb->>'measurementId')::uuid,
  1, current_date + 14, 'a7000000-0000-4000-8000-000000000006'
)::text, true);
SELECT set_config('test.professional_cancel', public.cancel_professional_measurement(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.professional_second_draft')::jsonb->>'measurementId')::uuid,
  1, current_date, 'Serviço cancelado antes do pagamento', 'a7000000-0000-4000-8000-000000000007'
)::text, true);
SELECT is(current_setting('test.professional_cancel')::jsonb->>'status', 'cancelled', 'cancellation appends a financial reversal');
SELECT is((SELECT sum(amount_delta_cents)::text FROM public.recognition_effects WHERE work_id='27000000-0000-4000-8000-000000000001'), '24000', 'cancellation reverses only its own recognized cost');
SELECT is((SELECT sum(original_amount_cents)::text FROM public.obligations WHERE work_id='27000000-0000-4000-8000-000000000001'), '36000', 'cancelled payable retains its original audit value');
SELECT is((SELECT sum(amount_delta_cents)::text FROM public.installment_adjustments WHERE work_id='27000000-0000-4000-8000-000000000001'), '-12000', 'cancellation reduces the open payable through finance adjustments');
SELECT is(public.cancel_professional_measurement(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.professional_second_draft')::jsonb->>'measurementId')::uuid,
  1, current_date, 'Serviço cancelado antes do pagamento', 'a7000000-0000-4000-8000-000000000007'
)->>'eventId', current_setting('test.professional_cancel')::jsonb->>'eventId', 'cancellation retry reuses the original event');
SELECT throws_ok($$SELECT public.cancel_professional_measurement(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.professional_second_draft')::jsonb->>'measurementId')::uuid,
  1, current_date, 'Outro motivo', 'a7000000-0000-4000-8000-000000000007'
)$$, '23505', NULL, 'cancellation idempotency key cannot be reused with a different reason');

SELECT is(public.professional_overview('27000000-0000-4000-8000-000000000001')->'contracts'->0->>'currentVersionNumber', '2', 'overview includes the latest contract version');
SELECT is((SELECT count(*)::integer FROM public.professional_measurement_revisions
  WHERE measurement_id=(current_setting('test.professional_draft')::jsonb->>'measurementId')::uuid), 2, 'approved measurement keeps its draft history');
SELECT ok(not has_table_privilege('authenticated','public.professional_measurements','INSERT'), 'authenticated users cannot write professional rows directly');
SELECT ok(not has_function_privilege('anon','public.approve_professional_measurement(uuid,uuid,integer,date,uuid)','EXECUTE'), 'anonymous users cannot approve professional measurements');

RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '17000000-0000-4000-8000-000000000002';
SELECT is((SELECT count(*)::integer FROM public.professional_contracts WHERE work_id='27000000-0000-4000-8000-000000000001'), 0, 'RLS hides another owner contract');
SELECT throws_ok($$SELECT public.professional_overview('27000000-0000-4000-8000-000000000001')$$, '42501', NULL, 'another owner cannot read the professional overview');
SELECT throws_ok($$SELECT public.create_professional_measurement(
  '27000000-0000-4000-8000-000000000001', current_setting('test.professional_contract_id')::uuid,
  current_date, '[]'::jsonb
)$$, '42501', NULL, 'another owner cannot create a measurement');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
