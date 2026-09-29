begin;
select no_plan();

insert into auth.users (id, email) values
  ('16000000-0000-4000-8000-000000000001', 'report-owner@construlink.test'),
  ('16000000-0000-4000-8000-000000000002', 'report-other@construlink.test');
insert into public.works (id, owner_id, name, timezone, created_by) values
  ('26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001', 'Relatório 1501', 'UTC', '16000000-0000-4000-8000-000000000001'),
  ('26000000-0000-4000-8000-000000000002', '16000000-0000-4000-8000-000000000002', 'Relatório privado', 'UTC', '16000000-0000-4000-8000-000000000002');
insert into public.categories (id, work_id, name, created_by)
values ('36000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000001', 'Materiais', '16000000-0000-4000-8000-000000000001');
insert into public.scope_items (id, work_id, name, item_type, category_id, unit, created_by)
values ('46000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000001', 'Sem etapa ou ambiente', 'material', '36000000-0000-4000-8000-000000000001', 'un', '16000000-0000-4000-8000-000000000001');
insert into public.counterparties (id, work_id, name, created_by) values
  ('a6000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000001', 'Fornecedor relatório', '16000000-0000-4000-8000-000000000001'),
  ('a6000000-0000-4000-8000-000000000002', '26000000-0000-4000-8000-000000000001', 'Profissional relatório', '16000000-0000-4000-8000-000000000001');
insert into public.professional_profiles (work_id, counterparty_id, specialty, created_by)
values ('26000000-0000-4000-8000-000000000001', 'a6000000-0000-4000-8000-000000000002', 'Pedreiro', '16000000-0000-4000-8000-000000000001');
insert into public.financial_accounts (id, work_id, name, account_type, created_by)
values ('96000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000001', 'Conta relatório', 'checking', '16000000-0000-4000-8000-000000000001');
insert into public.operations (id, work_id, counterparty_id, description, created_by)
values ('56000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000001', 'a6000000-0000-4000-8000-000000000001', 'Compra do teste', '16000000-0000-4000-8000-000000000001');
insert into public.operation_items (id, work_id, operation_id, scope_item_id, description, item_type, quantity, unit, unit_price, created_by)
values ('66000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000001', '56000000-0000-4000-8000-000000000001', '46000000-0000-4000-8000-000000000001', 'Item reconhecido', 'material', 1, 'un', 10, '16000000-0000-4000-8000-000000000001');

with inserted as (
  insert into public.finance_events (work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
  select '26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001', 'recognize', current_date,
    'Reconhecimento do teste', gen_random_uuid(), 1
  from generate_series(1, 1501)
  returning id, work_id, occurred_on
)
insert into public.recognition_effects (work_id, finance_event_id, operation_item_id, quantity_delta, amount_delta_cents, occurred_on)
select work_id, id, '66000000-0000-4000-8000-000000000001', 0.000001, 1, occurred_on from inserted;

insert into public.obligations (id, work_id, operation_id, counterparty_id, obligation_type, description, original_amount_cents, created_by)
values ('b6000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000001', '56000000-0000-4000-8000-000000000001',
  'a6000000-0000-4000-8000-000000000001', 'commercial', 'Conta do fornecedor', 1000, '16000000-0000-4000-8000-000000000001');
insert into public.installments (id, work_id, obligation_id, installment_number, due_on, original_amount_cents)
values ('c6000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000001', 'b6000000-0000-4000-8000-000000000001', 1, current_date, 1000);
insert into public.finance_events (id, work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
values ('76000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001',
  'pay', current_date, 'Pagamento parcial', gen_random_uuid(), 1);
insert into public.payments (id, work_id, finance_event_id, counterparty_id, source_kind, financial_account_id, paid_on, amount_cents, created_by)
values ('86000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000001',
  'a6000000-0000-4000-8000-000000000001', 'cash', '96000000-0000-4000-8000-000000000001', current_date, 250, '16000000-0000-4000-8000-000000000001');
insert into public.payment_allocations (work_id, finance_event_id, installment_id, payment_id, amount_cents)
values ('26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000001', 'c6000000-0000-4000-8000-000000000001', '86000000-0000-4000-8000-000000000001', 250);
insert into public.cash_entries (work_id, finance_event_id, financial_account_id, entry_type, amount_cents, payment_id, occurred_on)
values ('26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000001', '96000000-0000-4000-8000-000000000001', 'payment', -250,
  '86000000-0000-4000-8000-000000000001', current_date);

-- One operation has items in two categories, but its single installment is not
-- allocated to either item. Cash movements include advance, payment, refund,
-- and their signed reversals; an applied supplier credit is also settlement.
insert into public.categories (id, work_id, name, created_by) values
  ('36000000-0000-4000-8000-000000000002', '26000000-0000-4000-8000-000000000001', 'Categoria A', '16000000-0000-4000-8000-000000000001'),
  ('36000000-0000-4000-8000-000000000003', '26000000-0000-4000-8000-000000000001', 'Categoria B', '16000000-0000-4000-8000-000000000001');
insert into public.scope_items (id, work_id, name, item_type, category_id, unit, created_by) values
  ('46000000-0000-4000-8000-000000000002', '26000000-0000-4000-8000-000000000001', 'Item A', 'material', '36000000-0000-4000-8000-000000000002', 'un', '16000000-0000-4000-8000-000000000001'),
  ('46000000-0000-4000-8000-000000000003', '26000000-0000-4000-8000-000000000001', 'Item B', 'material', '36000000-0000-4000-8000-000000000003', 'un', '16000000-0000-4000-8000-000000000001');
insert into public.counterparties (id, work_id, name, created_by)
values ('a6000000-0000-4000-8000-000000000003', '26000000-0000-4000-8000-000000000001', 'Fornecedor multi-item', '16000000-0000-4000-8000-000000000001');
insert into public.operations (id, work_id, counterparty_id, description, created_by)
values ('56000000-0000-4000-8000-000000000002', '26000000-0000-4000-8000-000000000001', 'a6000000-0000-4000-8000-000000000003', 'Operação multi-item', '16000000-0000-4000-8000-000000000001');
insert into public.operation_items (id, work_id, operation_id, scope_item_id, description, item_type, quantity, unit, unit_price, created_by) values
  ('66000000-0000-4000-8000-000000000002', '26000000-0000-4000-8000-000000000001', '56000000-0000-4000-8000-000000000002', '46000000-0000-4000-8000-000000000002', 'Item A', 'material', 1, 'un', 5, '16000000-0000-4000-8000-000000000001'),
  ('66000000-0000-4000-8000-000000000003', '26000000-0000-4000-8000-000000000001', '56000000-0000-4000-8000-000000000002', '46000000-0000-4000-8000-000000000003', 'Item B', 'material', 1, 'un', 5, '16000000-0000-4000-8000-000000000001');
insert into public.obligations (id, work_id, operation_id, counterparty_id, obligation_type, description, original_amount_cents, created_by)
values ('b6000000-0000-4000-8000-000000000002', '26000000-0000-4000-8000-000000000001', '56000000-0000-4000-8000-000000000002',
  'a6000000-0000-4000-8000-000000000003', 'commercial', 'Parcela multi-item', 1000, '16000000-0000-4000-8000-000000000001');
insert into public.installments (id, work_id, obligation_id, installment_number, due_on, original_amount_cents)
values ('c6000000-0000-4000-8000-000000000002', '26000000-0000-4000-8000-000000000001', 'b6000000-0000-4000-8000-000000000002', 1, current_date, 1000);
insert into public.finance_events (id, work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version) values
  ('76000000-0000-4000-8000-000000000002', '26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001', 'confirm_commitment', current_date, 'Commitment A', gen_random_uuid(), 1),
  ('76000000-0000-4000-8000-000000000003', '26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001', 'advance', current_date, 'Adiantamento', gen_random_uuid(), 1),
  ('76000000-0000-4000-8000-000000000004', '26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001', 'apply_credit', current_date, 'Crédito aplicado', gen_random_uuid(), 1),
  ('76000000-0000-4000-8000-000000000005', '26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001', 'pay', current_date, 'Pagamento', gen_random_uuid(), 1),
  ('76000000-0000-4000-8000-000000000007', '26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001', 'refund', current_date, 'Reembolso', gen_random_uuid(), 1);
insert into public.finance_events (id, work_id, actor_id, type, occurred_on, reason, source_event_id, idempotency_key, command_version) values
  ('76000000-0000-4000-8000-000000000006', '26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001', 'reverse', current_date, 'Estorno do pagamento', '76000000-0000-4000-8000-000000000005', gen_random_uuid(), 1),
  ('76000000-0000-4000-8000-000000000008', '26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001', 'reverse', current_date, 'Estorno do reembolso', '76000000-0000-4000-8000-000000000007', gen_random_uuid(), 1);
insert into public.commitment_effects (work_id, finance_event_id, operation_item_id, quantity_delta, amount_delta_cents, occurred_on) values
  ('26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000002', '66000000-0000-4000-8000-000000000002', 1, 500, current_date),
  ('26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000002', '66000000-0000-4000-8000-000000000003', 1, 500, current_date);
insert into public.finance_events (id, work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version) values
  ('76000000-0000-4000-8000-000000000009', '26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001', 'create_obligation', current_date, 'Obrigação sem efeitos próprios', gen_random_uuid(), 1),
  ('76000000-0000-4000-8000-000000000010', '26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001', 'recognize', current_date, 'Reconhecimento multi-item', gen_random_uuid(), 1);
insert into public.command_requests (work_id, actor_id, idempotency_key, payload_hash, command_type, command_version, finance_event_id, result)
values ('26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001', gen_random_uuid(), decode(repeat('ab', 32), 'hex'), 'create_obligation', 1,
  '76000000-0000-4000-8000-000000000009', jsonb_build_object('type', 'create_obligation', 'eventId', '76000000-0000-4000-8000-000000000009',
    'operationId', '56000000-0000-4000-8000-000000000002', 'obligationId', 'b6000000-0000-4000-8000-000000000002'));
insert into public.recognition_effects (work_id, finance_event_id, operation_item_id, quantity_delta, amount_delta_cents, occurred_on) values
  ('26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000010', '66000000-0000-4000-8000-000000000002', 0.6, 300, current_date),
  ('26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000010', '66000000-0000-4000-8000-000000000003', 1.4, 700, current_date);
insert into public.payments (id, work_id, finance_event_id, counterparty_id, source_kind, financial_account_id, paid_on, amount_cents, created_by) values
  ('86000000-0000-4000-8000-000000000002', '26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000003', 'a6000000-0000-4000-8000-000000000003', 'cash', '96000000-0000-4000-8000-000000000001', current_date, 200, '16000000-0000-4000-8000-000000000001'),
  ('86000000-0000-4000-8000-000000000003', '26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000005', 'a6000000-0000-4000-8000-000000000003', 'cash', '96000000-0000-4000-8000-000000000001', current_date, 500, '16000000-0000-4000-8000-000000000001'),
  ('86000000-0000-4000-8000-000000000004', '26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000007', 'a6000000-0000-4000-8000-000000000003', 'cash', '96000000-0000-4000-8000-000000000001', current_date, 100, '16000000-0000-4000-8000-000000000001');
insert into public.supplier_credit_effects (id, work_id, finance_event_id, counterparty_id, payment_id, effect_type, delta_cents, reason)
values ('d6000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000003', 'a6000000-0000-4000-8000-000000000003', '86000000-0000-4000-8000-000000000002', 'grant', 200, 'Crédito do adiantamento');
insert into public.supplier_credit_effects (id, work_id, finance_event_id, counterparty_id, source_effect_id, effect_type, delta_cents, reason) values
  ('d6000000-0000-4000-8000-000000000002', '26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000007', 'a6000000-0000-4000-8000-000000000003', 'd6000000-0000-4000-8000-000000000001', 'refund', -100, 'Reembolso parcial do crédito'),
  ('d6000000-0000-4000-8000-000000000003', '26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000008', 'a6000000-0000-4000-8000-000000000003', 'd6000000-0000-4000-8000-000000000002', 'reverse', 50, 'Estorno parcial do reembolso');
insert into public.payment_allocations (work_id, finance_event_id, installment_id, credit_effect_id, amount_cents)
values ('26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000004', 'c6000000-0000-4000-8000-000000000002', 'd6000000-0000-4000-8000-000000000001', 200);
insert into public.payment_allocations (work_id, finance_event_id, installment_id, payment_id, amount_cents) values
  ('26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000005', 'c6000000-0000-4000-8000-000000000002', '86000000-0000-4000-8000-000000000003', 500),
  ('26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000006', 'c6000000-0000-4000-8000-000000000002', '86000000-0000-4000-8000-000000000003', -200);
insert into public.cash_entries (work_id, finance_event_id, financial_account_id, entry_type, amount_cents, payment_id, occurred_on) values
  ('26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000003', '96000000-0000-4000-8000-000000000001', 'payment', -200, '86000000-0000-4000-8000-000000000002', current_date),
  ('26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000005', '96000000-0000-4000-8000-000000000001', 'payment', -500, '86000000-0000-4000-8000-000000000003', current_date),
  ('26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000006', '96000000-0000-4000-8000-000000000001', 'reversal', 200, '86000000-0000-4000-8000-000000000003', current_date),
  ('26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000007', '96000000-0000-4000-8000-000000000001', 'refund', 100, '86000000-0000-4000-8000-000000000004', current_date),
  ('26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000008', '96000000-0000-4000-8000-000000000001', 'reversal', -50, '86000000-0000-4000-8000-000000000004', current_date);

set local role authenticated;
set local "request.jwt.claim.sub" = '16000000-0000-4000-8000-000000000001';
select set_config('test.report', public.financial_report_snapshot(
  '26000000-0000-4000-8000-000000000001', current_date, current_date, null, '36000000-0000-4000-8000-000000000001', null, null
)::text, true);
select set_config('test.report_main_supplier', (
  select value::text from jsonb_array_elements(current_setting('test.report')::jsonb->'suppliers'->'rows') as rows(value)
  where value->>'counterpartyId' = 'a6000000-0000-4000-8000-000000000001'
), true);
select is(current_setting('test.report')::jsonb->>'templateVersion', '1', 'report carries versioned template metadata');
select is(current_setting('test.report')::jsonb->'dimensionFiltersApplied'->>'payables', 'false', 'snapshot documents that category filters do not filter operation-level payables');
select is(current_setting('test.report')::jsonb->'dimensionFiltersApplied'->>'supplierPaidAndCash', 'false', 'snapshot documents that category filters do not filter supplier paid and cash totals');
select is(current_setting('test.report')::jsonb->'dimensionFiltersApplied'->>'eventCommitmentAndRecognition', 'true', 'dimension filters apply to item-level event commitment and recognition amounts');
select is(current_setting('test.report')::jsonb->'dimensionFiltersApplied'->>'eventPaidAndCash', 'false', 'dimension filters do not allocate event payment and cash amounts to items');
select ok((current_setting('test.report')::jsonb->>'generatedAt') is not null, 'report timestamp comes from the same snapshot call');
select is(jsonb_array_length(current_setting('test.report')::jsonb->'events'), 1502, 'the report reads all 1,501 events plus payment beyond PostgREST page size');
select is(current_setting('test.report')::jsonb->'summary'->'recognized'->>'construction', '2501', 'payment does not duplicate recognized cost alongside the multi-item recognition fixture');
select is(current_setting('test.report')::jsonb->'costDimensions'->'stages'->0->>'name', 'Sem etapa', 'missing stage is an explicit dimension');
select is(current_setting('test.report')::jsonb->'costDimensions'->'stages'->0->>'recognizedCents', '1501', 'stage total preserves every cent');
select is(current_setting('test.report')::jsonb->'costDimensions'->'environments'->0->>'name', 'Sem ambiente', 'missing environment is an explicit dimension');
select is(current_setting('test.report')::jsonb->'payables'->>'openCents', '1250', 'dimension-filtered payable totals include whole operation obligations');
select is(current_setting('test.report')::jsonb->'payables'->'rows'->0->>'dueOn', current_date::text, 'civil due date remains an exact date string');
select is(current_setting('test.report_main_supplier')::jsonb->>'recognizedCents', '1501', 'supplier recognized total comes from recognition effects');
select is(current_setting('test.report_main_supplier')::jsonb->>'paidCents', '250', 'supplier paid amount comes from signed payment allocations');
select is(current_setting('test.report_main_supplier')::jsonb->>'cashCents', '-250', 'supplier cash movement is separate and exact');
select is(current_setting('test.report')::jsonb->'professionals'->'rows'->0->>'specialty', 'Pedreiro', 'professional section includes the profile');
select set_config('test.report_all', public.financial_report_snapshot(
  '26000000-0000-4000-8000-000000000001', current_date, current_date, 'a6000000-0000-4000-8000-000000000003', null, null, null
)::text, true);
select set_config('test.activity_window', app_private.financial_activity_window(
  '26000000-0000-4000-8000-000000000001', current_date, current_date, null, null, null, null, 5001, 0
)::text, true);
select set_config('test.activity_counterparty', public.financial_activity(
  '26000000-0000-4000-8000-000000000001', current_date, current_date, 'a6000000-0000-4000-8000-000000000003', null, null, null, 100, 0
)::text, true);
select is(jsonb_array_length(current_setting('test.activity_window')::jsonb), 1511, 'private activity helper reads the complete fixture window in one call');
select is(jsonb_array_length(current_setting('test.activity_counterparty')::jsonb), 9, 'public activity wrapper preserves all supplier-related event rows in its 100-row page');
select is((select event_row.value->>'paidCents' from jsonb_array_elements(current_setting('test.activity_window')::jsonb) as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000003'), '0', 'advance event is not reported as paid');
select is((select event_row.value->>'cashCents' from jsonb_array_elements(current_setting('test.activity_window')::jsonb) as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000003'), '-200', 'advance event shows its signed cash outflow');
select is((select event_row.value->>'paidCents' from jsonb_array_elements(current_setting('test.activity_window')::jsonb) as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000007'), '0', 'refund without installment allocation is not reported as paid');
select is((select event_row.value->>'cashCents' from jsonb_array_elements(current_setting('test.activity_window')::jsonb) as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000007'), '100', 'refund event shows its signed cash inflow');
select is((select event_row.value->>'paidCents' from jsonb_array_elements(current_setting('test.activity_window')::jsonb) as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000006'), '-200', 'payment reversal reduces event paid amount');
select is((select event_row.value->>'cashCents' from jsonb_array_elements(current_setting('test.activity_window')::jsonb) as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000006'), '200', 'payment reversal event shows signed cash inflow');
select is((select event_row.value->>'paidCents' from jsonb_array_elements(current_setting('test.activity_window')::jsonb) as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000008'), '0', 'reversal of a refund without installment allocation is not reported as paid');
select is((select event_row.value->>'cashCents' from jsonb_array_elements(current_setting('test.activity_window')::jsonb) as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000008'), '-50', 'reversal of a refund preserves its signed cash outflow');
select is((select event_row.value->>'cashCents' from jsonb_array_elements(current_setting('test.activity_counterparty')::jsonb) as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000008'), '-50', 'counterparty-filtered activity retains a refund reversal linked through supplier credit effects');
select is((select event_row.value->>'counterparty' from jsonb_array_elements(current_setting('test.activity_counterparty')::jsonb) as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000009'), 'Fornecedor multi-item', 'create-obligation event resolves its counterparty from command result and obligation');
select is((select event_row.value->>'counterparty' from jsonb_array_elements(current_setting('test.activity_counterparty')::jsonb) as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000010'), 'Fornecedor multi-item', 'recognition event resolves its counterparty through its operation item');
select is((select event_row.value->>'commitmentCents' from jsonb_array_elements(current_setting('test.activity_counterparty')::jsonb) as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000002'), '1000', 'unfiltered multi-item commitment keeps its full exact event amount');
select is((select event_row.value->>'recognizedCents' from jsonb_array_elements(current_setting('test.activity_window')::jsonb) as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000010'), '1000', 'unfiltered multi-item recognition keeps its full exact event amount');
-- Credit decisions have no operation-item effects of their own. Their event
-- scope and counterparty come from decision -> claim -> operation -> items.
reset role;
insert into public.finance_events (id, work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version) values
  ('76000000-0000-4000-8000-000000000011', '26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001', 'return', current_date, 'Devolução com crédito reivindicado', gen_random_uuid(), 1),
  ('76000000-0000-4000-8000-000000000012', '26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001', 'adjust', current_date, 'Crédito aceito com efeito', gen_random_uuid(), 1),
  ('76000000-0000-4000-8000-000000000013', '26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001', 'adjust', current_date, 'Crédito aceito sem efeito', gen_random_uuid(), 1),
  ('76000000-0000-4000-8000-000000000014', '26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001', 'adjust', current_date, 'Crédito rejeitado', gen_random_uuid(), 1);
insert into public.supplier_credit_claims (id, work_id, finance_event_id, operation_id, counterparty_id, payment_id, amount_cents, reason) values
  ('e6000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000011', '56000000-0000-4000-8000-000000000002', 'a6000000-0000-4000-8000-000000000003', '86000000-0000-4000-8000-000000000003', 100, 'Crédito aceito com efeito'),
  ('e6000000-0000-4000-8000-000000000002', '26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000011', '56000000-0000-4000-8000-000000000002', 'a6000000-0000-4000-8000-000000000003', '86000000-0000-4000-8000-000000000003', 100, 'Crédito aceito sem efeito'),
  ('e6000000-0000-4000-8000-000000000003', '26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000011', '56000000-0000-4000-8000-000000000002', 'a6000000-0000-4000-8000-000000000003', '86000000-0000-4000-8000-000000000003', 100, 'Crédito rejeitado');
insert into public.supplier_credit_claim_decisions (work_id, claim_id, finance_event_id, decision, amount_cents, reason) values
  ('26000000-0000-4000-8000-000000000001', 'e6000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000012', 'accept', 100, 'Crédito aceito com efeito'),
  ('26000000-0000-4000-8000-000000000001', 'e6000000-0000-4000-8000-000000000002', '76000000-0000-4000-8000-000000000013', 'accept', 100, 'Crédito aceito sem efeito'),
  ('26000000-0000-4000-8000-000000000001', 'e6000000-0000-4000-8000-000000000003', '76000000-0000-4000-8000-000000000014', 'reject', 100, 'Crédito rejeitado');
insert into public.supplier_credit_effects (id, work_id, finance_event_id, counterparty_id, payment_id, effect_type, delta_cents, reason)
values ('d6000000-0000-4000-8000-000000000004', '26000000-0000-4000-8000-000000000001', '76000000-0000-4000-8000-000000000012', 'a6000000-0000-4000-8000-000000000003', '86000000-0000-4000-8000-000000000003', 'grant', 100, 'Crédito aceito com efeito');
set local role authenticated;
select set_config('test.report_a', public.financial_report_snapshot(
  '26000000-0000-4000-8000-000000000001', current_date, current_date, 'a6000000-0000-4000-8000-000000000003', '36000000-0000-4000-8000-000000000002', null, null
)::text, true);
select set_config('test.report_b', public.financial_report_snapshot(
  '26000000-0000-4000-8000-000000000001', current_date, current_date, 'a6000000-0000-4000-8000-000000000003', '36000000-0000-4000-8000-000000000003', null, null
)::text, true);
select set_config('test.category_a_events', app_private.financial_activity_window(
  '26000000-0000-4000-8000-000000000001', current_date, current_date, null, '36000000-0000-4000-8000-000000000002', null, null, 100, 0
)::text, true);
select set_config('test.category_b_events', app_private.financial_activity_window(
  '26000000-0000-4000-8000-000000000001', current_date, current_date, null, '36000000-0000-4000-8000-000000000003', null, null, 100, 0
)::text, true);
select is(current_setting('test.report_all')::jsonb->'payables'->>'openCents', '500', 'unfiltered report includes the entire single multi-item installment once');
select is(current_setting('test.report_all')::jsonb->'suppliers'->'rows'->0->>'paidCents', '300', 'unfiltered paid amount is the net payment allocation, not payment face value');
select is(current_setting('test.report_all')::jsonb->'suppliers'->'rows'->0->>'cashCents', '-450', 'unfiltered cash total preserves signed ledger movements');
select is(current_setting('test.report_a')::jsonb->'payables'->>'count', '1', 'one multi-item obligation appears once in a filtered report');
select is(current_setting('test.report_a')::jsonb->'payables'->>'openCents', '500', 'payable uses payment and credit allocations once in category A report');
select is(current_setting('test.report_b')::jsonb->'payables'->>'openCents', '500', 'the same operation-level payable stays whole in category B report');
select is(current_setting('test.report_a')::jsonb->'payables'->>'settledCents', '500', 'settled amount includes payment and applied supplier credit');
select is(current_setting('test.report_a')::jsonb->'suppliers'->'rows'->0->>'paidCents', '300', 'signed payment allocations net the reversal and exclude credit allocations');
select is(current_setting('test.report_b')::jsonb->'suppliers'->'rows'->0->>'paidCents', '300', 'payment is not duplicated or dimension-split across item categories');
select is(current_setting('test.report_a')::jsonb->'suppliers'->'rows'->0->>'cashCents', '-450', 'cash total includes advance, payment, refund, and signed reversal ledger rows');
select is(current_setting('test.report_b')::jsonb->'suppliers'->'rows'->0->>'cashCents', '-450', 'signed cash total is not dimension-filtered');
select is(current_setting('test.report_a')::jsonb->'suppliers'->'rows'->0->>'commitmentCents', '500', 'supplier item-level commitment remains scoped to category A');
select is(current_setting('test.report_b')::jsonb->'suppliers'->'rows'->0->>'commitmentCents', '500', 'supplier item-level commitment remains scoped to category B');
select is((select event_row.value->>'commitmentCents' from jsonb_array_elements(current_setting('test.report_a')::jsonb->'events') as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000002'), '500', 'filtered commitment event includes only category A item amount');
select is((select event_row.value->>'commitmentCents' from jsonb_array_elements(current_setting('test.report_b')::jsonb->'events') as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000002'), '500', 'filtered commitment event includes only category B item amount');
select is((select event_row.value->>'recognizedCents' from jsonb_array_elements(current_setting('test.report_a')::jsonb->'events') as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000010'), '300', 'category and counterparty filtered recognition includes only category A item amount');
select is((select event_row.value->>'recognizedCents' from jsonb_array_elements(current_setting('test.report_b')::jsonb->'events') as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000010'), '700', 'category and counterparty filtered recognition includes only category B item amount');
select ok((select count(*) = 1 from jsonb_array_elements(current_setting('test.report_a')::jsonb->'events') as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000009'), 'category A report includes create-obligation event with no direct financial effects');
select ok((select count(*) = 1 from jsonb_array_elements(current_setting('test.report_b')::jsonb->'events') as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000009'), 'category B report includes create-obligation event with no direct financial effects');
select is((select event_row.value->>'counterparty' from jsonb_array_elements(current_setting('test.report_a')::jsonb->'events') as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000012'), 'Fornecedor multi-item', 'accepted supplier-credit decision resolves counterparty from its claim');
select ok((select count(*) = 1 from jsonb_array_elements(current_setting('test.report_a')::jsonb->'events') as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000013'), 'accepted credit decision without a supplier-credit effect remains in category A report');
select is((select event_row.value->>'counterparty' from jsonb_array_elements(current_setting('test.report_a')::jsonb->'events') as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000013'), 'Fornecedor multi-item', 'accepted decision resolves its counterparty from the claim when no credit effect exists');
select ok((select count(*) = 1 from jsonb_array_elements(current_setting('test.report_b')::jsonb->'events') as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000013'), 'accepted credit decision is scoped through claim operation items in category B report');
select is((select event_row.value->>'counterparty' from jsonb_array_elements(current_setting('test.report_a')::jsonb->'events') as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000014'), 'Fornecedor multi-item', 'rejected supplier-credit decision resolves counterparty from its claim');
select ok((select count(*) = 1 from jsonb_array_elements(current_setting('test.report_a')::jsonb->'events') as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000014'), 'rejected decision with no supplier-credit effect remains in counterparty and category filtered report');
select is((select event_row.value->>'commitmentCents' from jsonb_array_elements(current_setting('test.category_b_events')::jsonb) as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000002'), '500', 'filtered activity window splits commitment by selected item dimension');
select is((select event_row.value->>'recognizedCents' from jsonb_array_elements(current_setting('test.category_b_events')::jsonb) as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000010'), '700', 'filtered activity window splits recognition by selected item dimension');
select ok((select count(*) = 1 from jsonb_array_elements(current_setting('test.category_b_events')::jsonb) as event_row(value) where event_row.value->>'eventId' = '76000000-0000-4000-8000-000000000009'), 'filtered activity window includes create-obligation event through operation-item scope');
select ok(has_function_privilege('authenticated', 'app_private.financial_activity_window(uuid,date,date,uuid,uuid,uuid,uuid,integer,integer)', 'EXECUTE'), 'authenticated report RPC can use the private activity helper');
select ok(not has_function_privilege('anon', 'app_private.financial_activity_window(uuid,date,date,uuid,uuid,uuid,uuid,integer,integer)', 'EXECUTE'), 'anonymous callers cannot execute the private activity helper');
select throws_ok($$select app_private.financial_activity_window('26000000-0000-4000-8000-000000000002', null, null, null, null, null, null, 1, 0)$$, '42501', null, 'private activity helper checks work ownership');
select is((public.financial_report_snapshot('26000000-0000-4000-8000-000000000001', current_date + 1, current_date + 1)->'events')::text, '[]', 'exclusive civil date window returns no events');
select throws_ok($$select public.financial_report_snapshot('26000000-0000-4000-8000-000000000002')$$, '42501', null, 'other owner cannot read this work report');

set local "request.jwt.claim.sub" = '16000000-0000-4000-8000-000000000002';
select is(jsonb_array_length(public.financial_report_snapshot('26000000-0000-4000-8000-000000000002')->'events'), 0, 'owner can read their own empty report');
select throws_ok($$select public.financial_report_snapshot('26000000-0000-4000-8000-000000000001')$$, '42501', null, 'second owner cannot read first owner report');
reset role;
set local role anon;
select throws_ok($$select public.financial_report_snapshot('26000000-0000-4000-8000-000000000001')$$, '42501', null, 'anonymous users cannot call report snapshot');
reset role;
select * from finish();
rollback;
