begin;
select no_plan();

insert into auth.users (id, email) values
  ('81000000-0000-4000-8000-000000000001', 'event-detail-a@construlink.test'),
  ('81000000-0000-4000-8000-000000000002', 'event-detail-b@construlink.test');
insert into public.works (id, owner_id, name, created_by) values
  ('82000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', 'Detalhe A', '81000000-0000-4000-8000-000000000001'),
  ('82000000-0000-4000-8000-000000000002', '81000000-0000-4000-8000-000000000002', 'Detalhe B', '81000000-0000-4000-8000-000000000002');
insert into public.categories (id, work_id, name, created_by)
values ('83000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', 'Material', '81000000-0000-4000-8000-000000000001');
insert into public.scope_items (id, work_id, name, item_type, cost_domain, category_id, unit, created_by)
values ('84000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', 'Item de teste', 'material', 'construction', '83000000-0000-4000-8000-000000000001', 'un', '81000000-0000-4000-8000-000000000001');
insert into public.counterparties (id, work_id, name, created_by)
values ('85000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', 'Fornecedor de teste', '81000000-0000-4000-8000-000000000001');
insert into public.financial_accounts (id, work_id, name, account_type, created_by)
values ('86000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', 'Conta de teste', 'checking', '81000000-0000-4000-8000-000000000001');
insert into public.operations (id, work_id, counterparty_id, description, created_by)
values ('87000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', '85000000-0000-4000-8000-000000000001', 'Compra de teste', '81000000-0000-4000-8000-000000000001');
insert into public.operation_items (id, work_id, operation_id, scope_item_id, description, item_type, quantity, unit, unit_price, created_by)
values ('88000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', '87000000-0000-4000-8000-000000000001', '84000000-0000-4000-8000-000000000001', 'Item com valor exato', 'material', 1, 'un', 1, '81000000-0000-4000-8000-000000000001');
insert into public.finance_events (id, work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version, source_event_id) values
  ('89000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', 'record_expense', date '2026-09-28', 'Despesa de teste', '8a000000-0000-4000-8000-000000000001', 1, null),
  ('89000000-0000-4000-8000-000000000002', '82000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', 'reverse', date '2026-09-28', 'Estorno parcial', '8a000000-0000-4000-8000-000000000002', 1, '89000000-0000-4000-8000-000000000001');
insert into public.commitment_effects (id, work_id, finance_event_id, operation_item_id, quantity_delta, amount_delta_cents, occurred_on)
values ('8b000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', '89000000-0000-4000-8000-000000000001', '88000000-0000-4000-8000-000000000001', 1, 9007199254740993, date '2026-09-28');
insert into public.recognition_effects (id, work_id, finance_event_id, operation_item_id, quantity_delta, amount_delta_cents, occurred_on)
values ('8c000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', '89000000-0000-4000-8000-000000000001', '88000000-0000-4000-8000-000000000001', 1, 9007199254740993, date '2026-09-28');
insert into public.obligations (id, work_id, operation_id, counterparty_id, obligation_type, description, original_amount_cents, created_by)
values ('8d000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', '87000000-0000-4000-8000-000000000001', '85000000-0000-4000-8000-000000000001', 'commercial', 'Parcela acima do limite seguro', 9007199254740993, '81000000-0000-4000-8000-000000000001');
insert into public.installments (id, work_id, obligation_id, installment_number, due_on, original_amount_cents)
values ('8e000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', '8d000000-0000-4000-8000-000000000001', 1, date '2026-10-01', 9007199254740993);
insert into public.installment_adjustments (id, work_id, installment_id, finance_event_id, amount_delta_cents, reason)
values ('8f000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', '8e000000-0000-4000-8000-000000000001', '89000000-0000-4000-8000-000000000001', -1, 'Ajuste de teste');
insert into public.payments (id, work_id, finance_event_id, counterparty_id, source_kind, financial_account_id, paid_on, amount_cents, created_by)
values ('90000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', '89000000-0000-4000-8000-000000000001', '85000000-0000-4000-8000-000000000001', 'cash', '86000000-0000-4000-8000-000000000001', date '2026-09-28', 9007199254740993, '81000000-0000-4000-8000-000000000001');
insert into public.payment_allocations (id, work_id, finance_event_id, installment_id, payment_id, amount_cents) values
  ('91000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', '89000000-0000-4000-8000-000000000001', '8e000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000001', 9007199254740993),
  ('91000000-0000-4000-8000-000000000002', '82000000-0000-4000-8000-000000000001', '89000000-0000-4000-8000-000000000002', '8e000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000001', -1);

set local role authenticated;
set local "request.jwt.claim.sub" = '81000000-0000-4000-8000-000000000001';
select is(public.financial_event_detail('82000000-0000-4000-8000-000000000001', '89000000-0000-4000-8000-000000000001')->'commitments'->0->>'amountDeltaCents', '9007199254740993', 'commitment cents remain exact text above 2^53');
select is(public.financial_event_detail('82000000-0000-4000-8000-000000000001', '89000000-0000-4000-8000-000000000001')->'recognitions'->0->>'amountDeltaCents', '9007199254740993', 'recognized cents remain exact text above 2^53');
select is(public.financial_event_detail('82000000-0000-4000-8000-000000000001', '89000000-0000-4000-8000-000000000001')->'payments'->0->>'amountCents', '9007199254740993', 'payment cents remain exact text above 2^53');
select is(public.financial_event_detail('82000000-0000-4000-8000-000000000001', '89000000-0000-4000-8000-000000000001')->'adjustments'->0->>'amountDeltaCents', '-1', 'adjustment cents remain exact text');
select is(public.financial_event_detail('82000000-0000-4000-8000-000000000001', '89000000-0000-4000-8000-000000000001')->'allocations'->0->>'amountCents', '9007199254740993', 'payment allocation remains exact text above 2^53');
select is(public.financial_event_detail('82000000-0000-4000-8000-000000000001', '89000000-0000-4000-8000-000000000001')->'allocations'->1->>'amountCents', '-1', 'reversal allocation remains signed text');
set local "request.jwt.claim.sub" = '81000000-0000-4000-8000-000000000002';
select throws_ok($$select public.financial_event_detail('82000000-0000-4000-8000-000000000001', '89000000-0000-4000-8000-000000000001')$$, '42501', null, 'another owner cannot inspect event detail');
reset role;
select ok(not has_function_privilege('anon', 'public.financial_event_detail(uuid,uuid)', 'EXECUTE'), 'anonymous cannot execute event detail');
select * from finish();
rollback;
