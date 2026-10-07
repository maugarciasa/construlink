begin;
select no_plan();

insert into auth.users (id, email) values
  ('71000000-0000-4000-8000-000000000001', 'activity-a@construlink.test'),
  ('71000000-0000-4000-8000-000000000002', 'activity-b@construlink.test');
insert into public.works (id, owner_id, name, timezone, created_by) values
  ('72000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000001', 'Atividade A', 'America/Sao_Paulo', '71000000-0000-4000-8000-000000000001'),
  ('72000000-0000-4000-8000-000000000002', '71000000-0000-4000-8000-000000000002', 'Atividade B', 'America/Sao_Paulo', '71000000-0000-4000-8000-000000000002');
insert into public.counterparties (id, work_id, name, created_by) values
  ('73000000-0000-4000-8000-000000000001', '72000000-0000-4000-8000-000000000001', 'Fornecedor A', '71000000-0000-4000-8000-000000000001');
insert into public.financial_accounts (id, work_id, name, account_type, created_by) values
  ('74000000-0000-4000-8000-000000000001', '72000000-0000-4000-8000-000000000001', 'Conta exata', 'checking', '71000000-0000-4000-8000-000000000001');
insert into public.finance_events (id, work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version) values
  ('75000000-0000-4000-8000-000000000001', '72000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000001', 'fund', date '2026-09-28', 'Aporte fixture exato', '76000000-0000-4000-8000-000000000001', 1),
  ('75000000-0000-4000-8000-000000000002', '72000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000001', 'record_expense', date '2026-09-28', 'Compra fixture', '76000000-0000-4000-8000-000000000002', 1);
insert into public.cash_entries (work_id, finance_event_id, financial_account_id, entry_type, amount_cents, occurred_on) values
  ('72000000-0000-4000-8000-000000000001', '75000000-0000-4000-8000-000000000001', '74000000-0000-4000-8000-000000000001', 'opening', 9007199254740993, date '2026-09-28');
insert into public.operations (id, work_id, counterparty_id, description, status, created_by) values
  ('77000000-0000-4000-8000-000000000001', '72000000-0000-4000-8000-000000000001', '73000000-0000-4000-8000-000000000001', 'Compra fixture', 'draft', '71000000-0000-4000-8000-000000000001');
insert into public.obligations (id, work_id, operation_id, counterparty_id, obligation_type, description, original_amount_cents, created_by) values
  ('78000000-0000-4000-8000-000000000001', '72000000-0000-4000-8000-000000000001', '77000000-0000-4000-8000-000000000001', '73000000-0000-4000-8000-000000000001', 'commercial', 'Compra fixture', 1501, '71000000-0000-4000-8000-000000000001');
insert into public.installments (id, work_id, obligation_id, installment_number, due_on, original_amount_cents) values
  ('79000000-0000-4000-8000-000000000001', '72000000-0000-4000-8000-000000000001', '78000000-0000-4000-8000-000000000001', 1, date '2000-01-01', 1500),
  ('79000000-0000-4000-8000-000000000002', '72000000-0000-4000-8000-000000000001', '78000000-0000-4000-8000-000000000001', 2, date '2099-01-01', 1);

set local role authenticated;
set local "request.jwt.claim.sub" = '71000000-0000-4000-8000-000000000001';
select is(public.financial_accounts_summary('72000000-0000-4000-8000-000000000001')->0->>'balanceCents', '9007199254740993', 'account balance remains exact text above the JS safe integer');
select is(public.financial_payables('72000000-0000-4000-8000-000000000001', p_status := 'overdue')->0->>'remainingCents', '1500', 'overdue installment returns an exact open balance');
select is(public.financial_payables('72000000-0000-4000-8000-000000000001', p_status := 'paid'), '[]'::jsonb, 'paid filter does not include open balances');
select is(public.financial_activity('72000000-0000-4000-8000-000000000001')->0->>'description', 'Compra fixture', 'owner reads their event history');
select is(public.financial_activity('72000000-0000-4000-8000-000000000001')->0->>'commitmentCents', '0', 'event amounts serialize as text');
select is(public.financial_cost_dimensions('72000000-0000-4000-8000-000000000001')->'stages', '[]'::jsonb, 'cost dimensions return empty stages when no costs are recognized');
select throws_ok($$select public.financial_activity('72000000-0000-4000-8000-000000000001', p_limit := 101)$$, '22023', null, 'oversized page is rejected');
reset role;

set local role authenticated;
set local "request.jwt.claim.sub" = '71000000-0000-4000-8000-000000000002';
select throws_ok($$select public.financial_activity('72000000-0000-4000-8000-000000000001')$$, '42501', null, 'another owner cannot query activity');
select throws_ok($$select public.financial_payables('72000000-0000-4000-8000-000000000001')$$, '42501', null, 'another owner cannot query payables');
select throws_ok($$select public.financial_cost_dimensions('72000000-0000-4000-8000-000000000001')$$, '42501', null, 'another owner cannot query cost dimensions');
select is(public.financial_activity('72000000-0000-4000-8000-000000000002'), '[]'::jsonb, 'owner B sees an empty independent ledger');
reset role;

select ok(not has_function_privilege('anon', 'public.financial_activity(uuid,date,date,uuid,uuid,uuid,uuid,integer,integer)', 'EXECUTE'), 'anonymous cannot execute financial activity');
select ok(not has_function_privilege('anon', 'public.financial_cost_dimensions(uuid,date,date,uuid,uuid,uuid,uuid)', 'EXECUTE'), 'anonymous cannot execute cost dimensions');
-- Work-local civil date drives overdue status, not the database session timezone.
insert into public.works (id, owner_id, name, timezone, created_by) values
  ('72000000-0000-4000-8000-000000000003', '71000000-0000-4000-8000-000000000001', 'Atividade fuso', 'Etc/GMT+12', '71000000-0000-4000-8000-000000000001');
insert into public.counterparties (id, work_id, name, created_by) values
  ('73000000-0000-4000-8000-000000000003', '72000000-0000-4000-8000-000000000003', 'Fornecedor fuso', '71000000-0000-4000-8000-000000000001');
insert into public.operations (id, work_id, counterparty_id, description, status, created_by) values
  ('77000000-0000-4000-8000-000000000003', '72000000-0000-4000-8000-000000000003', '73000000-0000-4000-8000-000000000003', 'Compra fuso', 'draft', '71000000-0000-4000-8000-000000000001');
insert into public.obligations (id, work_id, operation_id, counterparty_id, obligation_type, description, original_amount_cents, created_by) values
  ('78000000-0000-4000-8000-000000000003', '72000000-0000-4000-8000-000000000003', '77000000-0000-4000-8000-000000000003', '73000000-0000-4000-8000-000000000003', 'commercial', 'Compra fuso', 100, '71000000-0000-4000-8000-000000000001');
insert into public.installments (id, work_id, obligation_id, installment_number, due_on, original_amount_cents) values
  ('79000000-0000-4000-8000-000000000003', '72000000-0000-4000-8000-000000000003', '78000000-0000-4000-8000-000000000003', 1,
   (statement_timestamp() at time zone 'Etc/GMT+12')::date, 100);
set local timezone = 'Pacific/Kiritimati';
set local role authenticated;
set local "request.jwt.claim.sub" = '71000000-0000-4000-8000-000000000001';
select is(public.financial_payables('72000000-0000-4000-8000-000000000003', p_status := 'overdue'), '[]'::jsonb, 'installment due today in the work timezone is not overdue even when the session date is ahead');
select is(public.financial_payables('72000000-0000-4000-8000-000000000003', p_status := 'open')->0->>'status', 'open', 'installment due today in the work timezone stays open');
reset role;

select * from finish();
rollback;
