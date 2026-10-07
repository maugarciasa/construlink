BEGIN;
SELECT no_plan();
SET TIME ZONE 'America/Sao_Paulo';

INSERT INTO auth.users (id, email) VALUES
  ('17000000-0000-4000-8000-000000000001', 'professional-owner-a@construlink.test'),
  ('17000000-0000-4000-8000-000000000002', 'professional-owner-b@construlink.test');
INSERT INTO public.works (id, owner_id, name, timezone, created_by) VALUES
  ('27000000-0000-4000-8000-000000000001', '17000000-0000-4000-8000-000000000001', 'Profissionais A', 'America/Sao_Paulo', '17000000-0000-4000-8000-000000000001'),
  ('27000000-0000-4000-8000-000000000002', '17000000-0000-4000-8000-000000000002', 'Profissionais B', 'America/Sao_Paulo', '17000000-0000-4000-8000-000000000002');
INSERT INTO public.categories (id, work_id, name, created_by) VALUES
  ('37000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'Mão de obra', '17000000-0000-4000-8000-000000000001');
INSERT INTO public.scope_items (id, work_id, name, item_type, cost_domain, category_id, unit, created_by) VALUES
  ('47000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'Assentamento de revestimento', 'labor', 'construction', '37000000-0000-4000-8000-000000000001', 'm2', '17000000-0000-4000-8000-000000000001'),
  ('47000000-0000-4000-8000-000000000002', '27000000-0000-4000-8000-000000000001', 'Rejuntamento', 'labor', 'construction', '37000000-0000-4000-8000-000000000001', 'm2', '17000000-0000-4000-8000-000000000001'),
  ('47000000-0000-4000-8000-000000000003', '27000000-0000-4000-8000-000000000001', 'Item customizado', 'labor', 'other', '37000000-0000-4000-8000-000000000001', 'un', '17000000-0000-4000-8000-000000000001');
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

SELECT throws_ok($$SELECT public.cancel_professional_measurement(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.professional_draft')::jsonb->>'measurementId')::uuid,
  2, current_date, 'Cancelando medição com crédito aplicado', 'a7000000-0000-4000-8000-000000000008'
)$$, '23514', NULL, 'measurement with applied credit cannot be cancelled before reversal');

SELECT set_config('test.reverse_credit', public.execute_financial_command(
  '27000000-0000-4000-8000-000000000001', 'a7000000-0000-4000-8000-000000000009',
  jsonb_build_object('version', 1, 'type', 'reverse', 'occurredOn', current_date::text,
    'sourceEventId', current_setting('test.professional_credit')::jsonb->>'eventId',
    'amountCents', '2000', 'reason', 'Estorno do adiantamento aplicado',
    'allocations', jsonb_build_array(jsonb_build_object('installmentId', current_setting('test.professional_installment'), 'amountCents', '2000')))
)::text, true);
SELECT is(current_setting('test.reverse_credit')::jsonb->>'type', 'reverse', 'apply_credit reversal succeeded');

SELECT set_config('test.cancel_after_reverse', public.cancel_professional_measurement(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.professional_draft')::jsonb->>'measurementId')::uuid,
  2, current_date, 'Cancelando medição após estorno do adiantamento', 'a7000000-0000-4000-8000-00000000000a'
)::text, true);
SELECT is(current_setting('test.cancel_after_reverse')::jsonb->>'status', 'cancelled', 'measurement is successfully cancelled after credit reversal');

SELECT set_config('test.overconsumption_contract', public.save_professional_contract(
  '27000000-0000-4000-8000-000000000001', NULL, 'Pintura', 'Pintor', NULL, NULL, NULL,
  NULL, NULL, current_date, NULL, 'Medições aprovadas com vencimento informado', 'Contrato pintura',
  '[{"scopeItemId":"47000000-0000-4000-8000-000000000001","pricingMode":"unit","quantity":"5","unitPrice":"50.000000"}]'::jsonb
)::text, true);

SELECT set_config('test.draft_a', public.create_professional_measurement(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.overconsumption_contract')::jsonb->>'contractId')::uuid,
  current_date, jsonb_build_array(jsonb_build_object('contractLineId', (SELECT id::text FROM public.professional_contract_lines
    WHERE contract_id=(current_setting('test.overconsumption_contract')::jsonb->>'contractId')::uuid), 'quantity','3'))
)::text, true);

SELECT set_config('test.draft_b', public.create_professional_measurement(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.overconsumption_contract')::jsonb->>'contractId')::uuid,
  current_date, jsonb_build_array(jsonb_build_object('contractLineId', (SELECT id::text FROM public.professional_contract_lines
    WHERE contract_id=(current_setting('test.overconsumption_contract')::jsonb->>'contractId')::uuid), 'quantity','3'))
)::text, true);

SELECT public.approve_professional_measurement(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.draft_a')::jsonb->>'measurementId')::uuid,
  1, current_date + 7, 'a7000000-0000-4000-8000-00000000000b'
);

SELECT throws_ok($$SELECT public.approve_professional_measurement(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.draft_b')::jsonb->>'measurementId')::uuid,
  1, current_date + 7, 'a7000000-0000-4000-8000-00000000000c'
)$$, '23514', NULL, 'approving concurrent drafts cannot exceed contracted scope');

SELECT is(public.professional_overview('27000000-0000-4000-8000-000000000001')->'contracts'->0->>'currentVersionNumber', '2', 'overview includes the latest contract version');
SELECT is((SELECT count(*)::integer FROM public.professional_measurement_revisions
  WHERE measurement_id=(current_setting('test.professional_draft')::jsonb->>'measurementId')::uuid), 2, 'approved measurement keeps its draft history');
SELECT ok(not has_table_privilege('authenticated','public.professional_measurements','INSERT'), 'authenticated users cannot write professional rows directly');
SELECT ok(not has_function_privilege('anon','public.approve_professional_measurement(uuid,uuid,integer,date,uuid)','EXECUTE'), 'anonymous users cannot approve professional measurements');

-- Regression 1: Daily rate fractional rejection (Bug 3)
SELECT set_config('test.daily_contract', public.save_professional_contract(
  '27000000-0000-4000-8000-000000000001', NULL, 'Servente Diarista', 'Ajudante', NULL, NULL, NULL,
  NULL, NULL, current_date, NULL, 'Diárias', 'Contrato diarista',
  '[{"scopeItemId":"47000000-0000-4000-8000-000000000001","pricingMode":"daily","quantity":"10","unitPrice":"150.000000"}]'::jsonb
)::text, true);

SELECT throws_ok($$SELECT public.create_professional_measurement(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.daily_contract')::jsonb->>'contractId')::uuid,
  current_date, jsonb_build_array(jsonb_build_object('contractLineId', (SELECT id::text FROM public.professional_contract_lines
    WHERE contract_id=(current_setting('test.daily_contract')::jsonb->>'contractId')::uuid), 'quantity','1.5'))
)$$, '22023', NULL, 'fractional daily measurement is rejected');

SELECT lives_ok($$SELECT public.create_professional_measurement(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.daily_contract')::jsonb->>'contractId')::uuid,
  current_date, jsonb_build_array(jsonb_build_object('contractLineId', (SELECT id::text FROM public.professional_contract_lines
    WHERE contract_id=(current_setting('test.daily_contract')::jsonb->>'contractId')::uuid), 'quantity','2'))
)$$, 'whole daily measurement succeeds');

-- Regression 2: Multi-version amendment line deletion protection (v1 -> v2 -> v3) (Bug 1)
SELECT set_config('test.mv_contract', public.save_professional_contract(
  '27000000-0000-4000-8000-000000000001', NULL, 'Equipe Revestimento e Rejunte', 'Acabamentos', NULL, NULL, NULL,
  NULL, NULL, current_date, NULL, 'Por produção', 'Contrato inicial v1',
  '[{"scopeItemId":"47000000-0000-4000-8000-000000000001","pricingMode":"unit","quantity":"10","unitPrice":"100.000000"},
    {"scopeItemId":"47000000-0000-4000-8000-000000000002","pricingMode":"unit","quantity":"20","unitPrice":"50.000000"}]'::jsonb
)::text, true);

SELECT set_config('test.mv_draft', public.create_professional_measurement(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.mv_contract')::jsonb->>'contractId')::uuid,
  current_date, jsonb_build_array(jsonb_build_object('contractLineId', (SELECT id::text FROM public.professional_contract_lines
    WHERE contract_id=(current_setting('test.mv_contract')::jsonb->>'contractId')::uuid
      AND scope_item_id='47000000-0000-4000-8000-000000000001'), 'quantity','5'))
)::text, true);

SELECT public.approve_professional_measurement(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.mv_draft')::jsonb->>'measurementId')::uuid,
  1, current_date + 7, 'a7000000-0000-4000-8000-000000000020'
);

SELECT set_config('test.mv_v2', public.save_professional_contract(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.mv_contract')::jsonb->>'counterpartyId')::uuid,
  'Equipe Revestimento e Rejunte', 'Acabamentos', NULL, NULL, NULL,
  (current_setting('test.mv_contract')::jsonb->>'contractId')::uuid,
  1, current_date, NULL, 'Por produção', 'Aditivo v2',
  '[{"scopeItemId":"47000000-0000-4000-8000-000000000001","pricingMode":"unit","quantity":"10","unitPrice":"100.000000"},
    {"scopeItemId":"47000000-0000-4000-8000-000000000002","pricingMode":"unit","quantity":"20","unitPrice":"60.000000"}]'::jsonb
)::text, true);
SELECT is(current_setting('test.mv_v2')::jsonb->>'versionNumber', '2', 'amendment v2 succeeds');

SELECT throws_ok($$SELECT public.save_professional_contract(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.mv_contract')::jsonb->>'counterpartyId')::uuid,
  'Equipe Revestimento e Rejunte', 'Acabamentos', NULL, NULL, NULL,
  (current_setting('test.mv_contract')::jsonb->>'contractId')::uuid,
  2, current_date, NULL, 'Por produção', 'Aditivo v3 tentando remover item 1 medido na v1',
  '[{"scopeItemId":"47000000-0000-4000-8000-000000000002","pricingMode":"unit","quantity":"20","unitPrice":"60.000000"}]'::jsonb
)$$, '23514', NULL, 'amendment v3 cannot remove scope line measured in v1');

-- Regression 3: Multi-line measurement cancellation with cash payment (Bug 2)
SELECT set_config('test.ml_contract', public.save_professional_contract(
  '27000000-0000-4000-8000-000000000001', NULL, 'Empreiteiro Geral', 'Alvenaria', NULL, NULL, NULL,
  NULL, NULL, current_date, NULL, 'Por etapa', 'Contrato multi-linha',
  '[{"scopeItemId":"47000000-0000-4000-8000-000000000001","pricingMode":"unit","quantity":"10","unitPrice":"100.000000"},
    {"scopeItemId":"47000000-0000-4000-8000-000000000002","pricingMode":"unit","quantity":"10","unitPrice":"100.000000"}]'::jsonb
)::text, true);

SELECT set_config('test.ml_draft', public.create_professional_measurement(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.ml_contract')::jsonb->>'contractId')::uuid,
  current_date, jsonb_build_array(
    jsonb_build_object('contractLineId', (SELECT id::text FROM public.professional_contract_lines
      WHERE contract_id=(current_setting('test.ml_contract')::jsonb->>'contractId')::uuid
        AND scope_item_id='47000000-0000-4000-8000-000000000001'), 'quantity','1'),
    jsonb_build_object('contractLineId', (SELECT id::text FROM public.professional_contract_lines
      WHERE contract_id=(current_setting('test.ml_contract')::jsonb->>'contractId')::uuid
        AND scope_item_id='47000000-0000-4000-8000-000000000002'), 'quantity','1')
  )
)::text, true);

SELECT set_config('test.ml_approval', public.approve_professional_measurement(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.ml_draft')::jsonb->>'measurementId')::uuid,
  1, current_date + 7, 'a7000000-0000-4000-8000-000000000021'
)::text, true);
SELECT is(current_setting('test.ml_approval')::jsonb->>'amountCents', '20000', 'multi-line measurement amount is 200.00');

SELECT set_config('test.ml_installment', (SELECT id::text FROM public.installments
  WHERE obligation_id=(current_setting('test.ml_approval')::jsonb->>'obligationId')::uuid), true);

SELECT public.execute_financial_command(
  '27000000-0000-4000-8000-000000000001', 'a7000000-0000-4000-8000-000000000022',
  jsonb_build_object('version',1,'type','pay','occurredOn',current_date::text,'sourceKind','cash',
    'accountId','67000000-0000-4000-8000-000000000001',
    'counterpartyId',(current_setting('test.ml_contract')::jsonb->>'counterpartyId'),
    'amount','10000',
    'allocations',jsonb_build_array(jsonb_build_object('installmentId',current_setting('test.ml_installment'),'amount','10000')))
);

SELECT set_config('test.ml_cancel', public.cancel_professional_measurement(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.ml_draft')::jsonb->>'measurementId')::uuid,
  1, current_date, 'Cancelando medição multi-linha paga parcialmente', 'a7000000-0000-4000-8000-000000000023'
)::text, true);
SELECT is(current_setting('test.ml_cancel')::jsonb->>'status', 'cancelled', 'multi-line measurement cancelled successfully');
SELECT is(current_setting('test.ml_cancel')::jsonb->>'creditCents', '10000', 'partial payment converted to credit without duplicate claiming');

-- Regression 4: Overview projections (Bug 6 & Bug 7)
SELECT ok(
  ((public.professional_overview('27000000-0000-4000-8000-000000000001')->'measurements'->0) ? 'cancellationEventId'),
  'professional_overview projects cancellationEventId on measurements'
);
SELECT ok(
  ((public.professional_overview('27000000-0000-4000-8000-000000000001')->'advances'->0) ? 'reversedCents'),
  'professional_overview projects reversedCents on advances'
);
SELECT ok(
  ((public.professional_overview('27000000-0000-4000-8000-000000000001')->'advances'->0) ? 'netAmountCents'),
  'professional_overview projects netAmountCents on advances'
);

-- Regression 5: Mixed cost domain rejection (Bug 3)
SELECT throws_ok($$SELECT public.save_professional_contract(
  '27000000-0000-4000-8000-000000000001', NULL, 'Contrato Misto', 'Geral', NULL, NULL, NULL,
  NULL, NULL, current_date, NULL, 'Termos', 'Tentativa de misturar domínios de custo',
  '[{"scopeItemId":"47000000-0000-4000-8000-000000000001","pricingMode":"unit","quantity":"1","unitPrice":"50.000000"},{"scopeItemId":"47000000-0000-4000-8000-000000000003","pricingMode":"unit","quantity":"1","unitPrice":"50.000000"}]'::jsonb
)$$, '23514', 'contract cannot mix items with different cost domains', 'contract cannot mix items with different cost domains');

-- Regression 6: Measurement due date temporal coherence (Bug 4)
SELECT set_config('test.future_draft', public.create_professional_measurement(
  '27000000-0000-4000-8000-000000000001', (current_setting('test.ml_contract')::jsonb->>'contractId')::uuid,
  current_date + 5,
  jsonb_build_array(jsonb_build_object('contractLineId', (SELECT id::text FROM public.professional_contract_lines
    WHERE contract_id=(current_setting('test.ml_contract')::jsonb->>'contractId')::uuid
      AND scope_item_id='47000000-0000-4000-8000-000000000001'), 'quantity','1'))
)::text, true);

SELECT throws_ok(
  format('SELECT public.approve_professional_measurement(%L, %L::uuid, 1, %L::date, %L::uuid)',
    '27000000-0000-4000-8000-000000000001',
    (current_setting('test.future_draft')::jsonb->>'measurementId'),
    current_date,
    'a7000000-0000-4000-8000-000000000030'
  ),
  '22023',
  'payment due date cannot precede measurement date',
  'approve_professional_measurement rejects due date earlier than measurement date'
);

-- Regression 7: financial_event_detail returns allocations and creditEffects for apply_credit (Bug 1)
SELECT is(
  (SELECT count(*)::integer FROM jsonb_array_elements(
    (public.financial_event_detail(
      '27000000-0000-4000-8000-000000000001',
      (current_setting('test.professional_credit')::jsonb->>'eventId')::uuid
    ))->'allocations'
  )),
  2,
  'financial_event_detail projects original and reversal allocations for apply_credit event'
);
SELECT ok(
  ((public.financial_event_detail(
    '27000000-0000-4000-8000-000000000001',
    (current_setting('test.professional_credit')::jsonb->>'eventId')::uuid
  ))->'allocations'->0->>'creditEffectId') IS NOT NULL,
  'financial_event_detail allocation includes creditEffectId'
);
SELECT is(
  ((public.financial_event_detail(
    '27000000-0000-4000-8000-000000000001',
    (current_setting('test.professional_credit')::jsonb->>'eventId')::uuid
  ))->'allocations'->0->>'paymentId'),
  NULL,
  'financial_event_detail allocation has null paymentId for credit applications'
);

SELECT set_config('test.overview_old', public.professional_overview('27000000-0000-4000-8000-000000000001')::text, true);
SELECT set_config('test.overview_new', public.professional_overview('27000000-0000-4000-8000-000000000001', 100)::text, true);
SELECT set_config('test.overview_one', public.professional_overview('27000000-0000-4000-8000-000000000001', 1)::text, true);
SELECT is(current_setting('test.overview_new')::jsonb->'measurements', current_setting('test.overview_old')::jsonb->'measurements', 'paged overview keeps the same measurements below the limit');
SELECT is(current_setting('test.overview_new')::jsonb->'advances', current_setting('test.overview_old')::jsonb->'advances', 'paged overview keeps the same advances below the limit');
SELECT is(current_setting('test.overview_new')::jsonb->'credits', current_setting('test.overview_old')::jsonb->'credits', 'paged overview keeps the same credits below the limit');
SELECT is(current_setting('test.overview_new')::jsonb->'payables', current_setting('test.overview_old')::jsonb->'payables', 'paged overview keeps the same payables below the limit');
SELECT cmp_ok((SELECT coalesce(max(n), 0)::integer FROM (SELECT count(*) AS n FROM jsonb_array_elements(current_setting('test.overview_one')::jsonb->'measurements') m GROUP BY m->>'contractId') per_contract), '<='::text, 1, 'limit of one returns at most one measurement per contract');
SELECT is((SELECT sum((c #>> '{totals,measurements}')::integer) FROM jsonb_array_elements(current_setting('test.overview_one')::jsonb->'contracts') c),
  jsonb_array_length(current_setting('test.overview_old')::jsonb->'measurements')::bigint, 'totals count every measurement regardless of the page limit');
SELECT is((SELECT sum((c #>> '{totals,acceptedCents}')::numeric) FROM jsonb_array_elements(current_setting('test.overview_one')::jsonb->'contracts') c),
  (SELECT coalesce(sum((m->>'amountCents')::numeric), 0) FROM jsonb_array_elements(current_setting('test.overview_old')::jsonb->'measurements') m WHERE m->>'status'='approved'),
  'accepted total matches approved measurements');
SELECT is((SELECT sum((c #>> '{totals,availableCreditCents}')::numeric) FROM jsonb_array_elements(current_setting('test.overview_one')::jsonb->'contracts') c),
  (SELECT coalesce(sum((x->>'availableCents')::numeric), 0) FROM jsonb_array_elements(current_setting('test.overview_old')::jsonb->'credits') x),
  'available credit total matches the credit list');
SELECT is((SELECT sum((c #>> '{totals,openCents}')::numeric) FROM jsonb_array_elements(current_setting('test.overview_one')::jsonb->'contracts') c),
  (SELECT coalesce(sum((p->>'remainingCents')::numeric) FILTER (WHERE (p->>'remainingCents')::numeric > 0), 0)
   FROM jsonb_array_elements(current_setting('test.overview_old')::jsonb->'payables') p
   WHERE (p->>'measurementId') IN (SELECT m->>'id' FROM jsonb_array_elements(current_setting('test.overview_old')::jsonb->'measurements') m WHERE m->>'status'='approved')),
  'open total matches approved payables');
SELECT throws_ok($$SELECT public.professional_overview('27000000-0000-4000-8000-000000000001', 0)$$, '22023', NULL, 'invalid per-contract limit is rejected');

RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '17000000-0000-4000-8000-000000000002';
SELECT is((SELECT count(*)::integer FROM public.professional_contracts WHERE work_id='27000000-0000-4000-8000-000000000001'), 0, 'RLS hides another owner contract');
SELECT throws_ok($$SELECT public.professional_overview('27000000-0000-4000-8000-000000000001')$$, '42501', NULL, 'another owner cannot read the professional overview');
SELECT throws_ok($$SELECT public.professional_overview('27000000-0000-4000-8000-000000000001', 25)$$, '42501', NULL, 'another owner cannot read the paged professional overview');
SELECT throws_ok($$SELECT public.create_professional_measurement(
  '27000000-0000-4000-8000-000000000001', current_setting('test.professional_contract_id')::uuid,
  current_date, '[]'::jsonb
)$$, '42501', NULL, 'another owner cannot create a measurement');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
