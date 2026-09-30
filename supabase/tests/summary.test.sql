begin;
select no_plan();
set local time zone 'America/Sao_Paulo';

insert into auth.users (id, email) values
  ('15000000-0000-4000-8000-000000000001', 'summary-owner@construlink.test'),
  ('15000000-0000-4000-8000-000000000002', 'summary-other@construlink.test');
insert into public.works (id, owner_id, name, created_by) values
  ('25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000001', 'Resumo', '15000000-0000-4000-8000-000000000001'),
  ('25000000-0000-4000-8000-000000000002', '15000000-0000-4000-8000-000000000002', 'Privada', '15000000-0000-4000-8000-000000000002');
insert into public.categories (id, work_id, name, created_by)
values ('35000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', 'Materiais', '15000000-0000-4000-8000-000000000001');
insert into public.scope_items (id, work_id, name, item_type, category_id, unit, created_by)
values
  ('45000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', 'Blocos', 'material', '35000000-0000-4000-8000-000000000001', 'un', '15000000-0000-4000-8000-000000000001'),
  ('45000000-0000-4000-8000-000000000002', '25000000-0000-4000-8000-000000000001', 'Terreno', 'land', '35000000-0000-4000-8000-000000000001', 'un', '15000000-0000-4000-8000-000000000001');
insert into public.operations (id, work_id, description, cost_domain, created_by) values
  ('55000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', 'Compra de blocos', 'construction', '15000000-0000-4000-8000-000000000001'),
  ('55000000-0000-4000-8000-000000000002', '25000000-0000-4000-8000-000000000001', 'Aquisição do terreno', 'land', '15000000-0000-4000-8000-000000000001');
insert into public.counterparties (id, work_id, name, created_by)
values ('a5000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', 'Fornecedor teste', '15000000-0000-4000-8000-000000000001');
insert into public.financial_accounts (id, work_id, name, account_type, created_by)
values ('95000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', 'Conta teste', 'checking', '15000000-0000-4000-8000-000000000001');
insert into public.scope_items (id, work_id, name, item_type, cost_domain, category_id, unit, created_by)
values ('45000000-0000-4000-8000-000000000003', '25000000-0000-4000-8000-000000000001', 'Escopo futuro', 'service', 'construction', '35000000-0000-4000-8000-000000000001', 'serviço', '15000000-0000-4000-8000-000000000001');
insert into public.operation_items (id, work_id, operation_id, scope_item_id, description, item_type, quantity, unit, unit_price, created_by) values
  ('65000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', '55000000-0000-4000-8000-000000000001', '45000000-0000-4000-8000-000000000001', 'Blocos', 'material', 1502, 'un', 1, '15000000-0000-4000-8000-000000000001'),
  ('65000000-0000-4000-8000-000000000002', '25000000-0000-4000-8000-000000000001', '55000000-0000-4000-8000-000000000002', '45000000-0000-4000-8000-000000000002', 'Terreno', 'land', 1, 'un', 1, '15000000-0000-4000-8000-000000000001');

insert into public.finance_events (id, work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
select ('75000000-0000-4000-8000-' || lpad(series.number::text, 12, '0'))::uuid,
  '25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000001', 'recognize', current_date,
  'Fixture de agregação', gen_random_uuid(), 1
from generate_series(1, 1502) as series(number);
insert into public.finance_events (id, work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
values ('75000000-0000-4000-8000-900000000001', '25000000-0000-4000-8000-000000000001',
  '15000000-0000-4000-8000-000000000001', 'recognize', current_date, 'Fixture de precisão', gen_random_uuid(), 1);

insert into public.commitment_effects (work_id, finance_event_id, operation_item_id, quantity_delta, amount_delta_cents, occurred_on)
select '25000000-0000-4000-8000-000000000001',
  ('75000000-0000-4000-8000-' || lpad(series.number::text, 12, '0'))::uuid,
  '65000000-0000-4000-8000-000000000001', 1, 1, current_date
from generate_series(1, 1502) as series(number);
insert into public.recognition_effects (work_id, finance_event_id, operation_item_id, quantity_delta, amount_delta_cents, occurred_on)
select '25000000-0000-4000-8000-000000000001',
  ('75000000-0000-4000-8000-' || lpad(series.number::text, 12, '0'))::uuid,
  '65000000-0000-4000-8000-000000000001', 1, 1, current_date
from generate_series(1, 1501) as series(number);
insert into public.commitment_effects (work_id, finance_event_id, operation_item_id, quantity_delta, amount_delta_cents, occurred_on)
values ('25000000-0000-4000-8000-000000000001', '75000000-0000-4000-8000-900000000001',
  '65000000-0000-4000-8000-000000000002', 1, 9007199254740993, current_date);
insert into public.recognition_effects (work_id, finance_event_id, operation_item_id, quantity_delta, amount_delta_cents, occurred_on)
values ('25000000-0000-4000-8000-000000000001', '75000000-0000-4000-8000-900000000001',
  '65000000-0000-4000-8000-000000000002', 1, 9007199254740993, current_date);
insert into public.obligations (id, work_id, operation_id, counterparty_id, obligation_type, description, original_amount_cents, created_by)
values ('b5000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001',
  '55000000-0000-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000001', 'commercial', 'Duas parcelas', 2000,
  '15000000-0000-4000-8000-000000000001');
insert into public.installments (id, work_id, obligation_id, installment_number, due_on, original_amount_cents)
values
  ('c5000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', 'b5000000-0000-4000-8000-000000000001', 1, current_date + 10, 1000),
  ('c5000000-0000-4000-8000-000000000002', '25000000-0000-4000-8000-000000000001', 'b5000000-0000-4000-8000-000000000001', 2, current_date + 20, 1000);
insert into public.finance_events (id, work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
values ('75000000-0000-4000-8000-900000000002', '25000000-0000-4000-8000-000000000001',
  '15000000-0000-4000-8000-000000000001', 'pay', current_date, 'Pagamento distribuído', gen_random_uuid(), 1);
insert into public.payments (id, work_id, finance_event_id, counterparty_id, source_kind, financial_account_id, paid_on, amount_cents, created_by)
values ('85000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001',
  '75000000-0000-4000-8000-900000000002', 'a5000000-0000-4000-8000-000000000001', 'cash',
  '95000000-0000-4000-8000-000000000001', current_date, 500, '15000000-0000-4000-8000-000000000001');
insert into public.payment_allocations (work_id, finance_event_id, installment_id, payment_id, amount_cents)
values
  ('25000000-0000-4000-8000-000000000001', '75000000-0000-4000-8000-900000000002', 'c5000000-0000-4000-8000-000000000001', '85000000-0000-4000-8000-000000000001', 250),
  ('25000000-0000-4000-8000-000000000001', '75000000-0000-4000-8000-900000000002', 'c5000000-0000-4000-8000-000000000002', '85000000-0000-4000-8000-000000000001', 250);
insert into public.cash_entries (work_id, finance_event_id, financial_account_id, entry_type, amount_cents, payment_id, occurred_on)
values ('25000000-0000-4000-8000-000000000001', '75000000-0000-4000-8000-900000000002',
  '95000000-0000-4000-8000-000000000001', 'payment', -500, '85000000-0000-4000-8000-000000000001', current_date);
insert into public.finance_events (id, work_id, actor_id, type, occurred_on, reason, source_event_id, idempotency_key, command_version)
values
  ('75000000-0000-4000-8000-f00000000001', '25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000001', 'refund', current_date, 'Reembolso parcial', null, gen_random_uuid(), 1),
  ('75000000-0000-4000-8000-f00000000002', '25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000001', 'reverse', current_date, 'Estorno parcial do reembolso', '75000000-0000-4000-8000-f00000000001', gen_random_uuid(), 1),
  ('75000000-0000-4000-8000-f00000000003', '25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000001', 'refund', current_date + 1, 'Reembolso futuro', null, gen_random_uuid(), 1);
insert into public.payments (id, work_id, finance_event_id, counterparty_id, source_kind, financial_account_id, paid_on, amount_cents, created_by)
values
  ('85000000-0000-4000-8000-f00000000001', '25000000-0000-4000-8000-000000000001', '75000000-0000-4000-8000-f00000000001', 'a5000000-0000-4000-8000-000000000001', 'cash', '95000000-0000-4000-8000-000000000001', current_date, 100, '15000000-0000-4000-8000-000000000001'),
  ('85000000-0000-4000-8000-f00000000002', '25000000-0000-4000-8000-000000000001', '75000000-0000-4000-8000-f00000000003', 'a5000000-0000-4000-8000-000000000001', 'cash', '95000000-0000-4000-8000-000000000001', current_date + 1, 50, '15000000-0000-4000-8000-000000000001');
insert into public.cash_entries (work_id, finance_event_id, financial_account_id, entry_type, amount_cents, payment_id, occurred_on)
values
  ('25000000-0000-4000-8000-000000000001', '75000000-0000-4000-8000-f00000000001', '95000000-0000-4000-8000-000000000001', 'refund', 100, '85000000-0000-4000-8000-f00000000001', current_date),
  ('25000000-0000-4000-8000-000000000001', '75000000-0000-4000-8000-f00000000002', '95000000-0000-4000-8000-000000000001', 'reversal', -40, '85000000-0000-4000-8000-f00000000001', current_date),
  ('25000000-0000-4000-8000-000000000001', '75000000-0000-4000-8000-f00000000003', '95000000-0000-4000-8000-000000000001', 'refund', 50, '85000000-0000-4000-8000-f00000000002', current_date + 1);

set local role authenticated;
set local "request.jwt.claim.sub" = '15000000-0000-4000-8000-000000000001';
select is(public.financial_summary('25000000-0000-4000-8000-000000000001', current_date)->'recognized'->>'construction', '1501', 'all 1,501 one-cent recognition effects are included once');
select is(public.financial_summary('25000000-0000-4000-8000-000000000001', current_date)->'commitmentOpen'->>'construction', '1', 'independent aggregates do not multiply commitment rows by recognition rows');
select is(public.financial_summary('25000000-0000-4000-8000-000000000001', current_date)->'recognized'->>'land', '9007199254740993', 'values above the JavaScript safe integer range stay exact JSON strings');
select is(public.financial_summary('25000000-0000-4000-8000-000000000001', current_date)->>'paidCents', '440', 'paid total nets refund cash and its partial reversal exactly once');
select is(public.financial_summary('25000000-0000-4000-8000-000000000001', current_date)->>'cashBalanceCents', '-440', 'cash balance includes refund and refund reversal movements once');
select is(public.financial_summary('25000000-0000-4000-8000-000000000001', current_date)->'monthly'->11->>'paidCents', '440', 'monthly paid total nets refund and reversal movements');
select is(public.financial_summary('25000000-0000-4000-8000-000000000001', current_date + 1)->>'paidCents', '390', 'refund is included only on or before the requested as-of date');
select is(public.financial_summary('25000000-0000-4000-8000-000000000001', current_date + 1)->>'cashBalanceCents', '-390', 'future refund movement is excluded from earlier cash snapshots');
select is(public.financial_summary('25000000-0000-4000-8000-000000000001', current_date)->>'payableCents', '1500', 'two installments retain their exact net payable balance');
select is(public.financial_summary('25000000-0000-4000-8000-000000000001', current_date)->'alerts'->>'next30DaysCents', '1500', 'next-30-day forecast uses the same installment balances');
select is(public.financial_summary('25000000-0000-4000-8000-000000000001', current_date)->>'budgetInitial', null::text, 'missing baseline remains null, not zero');
select is(public.financial_summary('25000000-0000-4000-8000-000000000001', current_date)->>'forecastStatus', 'partial', 'no forecast is explicitly partial');
select is(public.financial_summary('25000000-0000-4000-8000-000000000001', current_date - 1)->'recognized'->>'construction', '0', 'recognition after the snapshot date is excluded');
select is(public.financial_summary('25000000-0000-4000-8000-000000000001', current_date - 1)->'commitmentOpen'->>'construction', '0', 'commitment after the snapshot date is excluded');
select is(public.financial_summary('25000000-0000-4000-8000-000000000001', current_date - 1)->>'paidCents', '0', 'payment and refunds after the snapshot date are excluded');
select is(public.financial_summary('25000000-0000-4000-8000-000000000001', current_date - 1)->>'payableCents', '0', 'installments created after the snapshot date are excluded');
select is(public.financial_summary('25000000-0000-4000-8000-000000000001', current_date - 1)->>'cashBalanceCents', '0', 'cash movements after the snapshot date are excluded');

select set_config('test.budget_draft', public.create_budget_draft('25000000-0000-4000-8000-000000000001', 'Teste EAC')::text, true);
select set_config('test.budget_line', public.save_budget_line(
  '25000000-0000-4000-8000-000000000001', current_setting('test.budget_draft')::uuid, 1,
  jsonb_build_object('scope_item_id','45000000-0000-4000-8000-000000000001','name','Blocos','item_type','material',
    'cost_domain','construction','category_id','35000000-0000-4000-8000-000000000001','unit','un','quantity','1','unit_price','20.02')
)->>'version', true);
select public.publish_budget('25000000-0000-4000-8000-000000000001', current_setting('test.budget_draft')::uuid,
  current_setting('test.budget_line')::integer);
select set_config('test.forecast_draft', public.create_forecast_draft(
  '25000000-0000-4000-8000-000000000001', 'Teste U', current_date, false
)::text, true);
select public.save_forecast_line('25000000-0000-4000-8000-000000000001', current_setting('test.forecast_draft')::uuid,
  1, '45000000-0000-4000-8000-000000000003', '700', null);
select public.publish_forecast('25000000-0000-4000-8000-000000000001', current_setting('test.forecast_draft')::uuid, 2);
select is(public.financial_summary('25000000-0000-4000-8000-000000000001', current_date)->>'estimatedFinalConstructionCents', '2202', 'EAC is R plus unrecognized commitment plus non-contracted forecast U');
select is(public.financial_summary('25000000-0000-4000-8000-000000000001', current_date)->>'estimatedFinalVarianceConstructionCents', '200', 'estimated variance is EAC minus current construction budget');
select is(public.financial_summary('25000000-0000-4000-8000-000000000001', current_date)->'alerts'->>'constructionOverBudget', 'true', 'over-budget alert uses EAC even while realized cost is below budget');
select is(public.financial_summary('25000000-0000-4000-8000-000000000001', current_date - 1)->>'estimatedFinalConstructionCents', null::text, 'forecast published after the snapshot date is not applied retroactively');

reset role;
insert into public.finance_events (id, work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
values ('75000000-0000-4000-8000-900000000003', '25000000-0000-4000-8000-000000000001',
  '15000000-0000-4000-8000-000000000001', 'recognize', current_date, 'Novo reconhecimento', gen_random_uuid(), 1);
insert into public.recognition_effects (work_id, finance_event_id, operation_item_id, quantity_delta, amount_delta_cents, occurred_on)
values ('25000000-0000-4000-8000-000000000001', '75000000-0000-4000-8000-900000000003',
  '65000000-0000-4000-8000-000000000001', 1, 1, current_date);
set local role authenticated;
select set_config('request.jwt.claim.sub', '15000000-0000-4000-8000-000000000001', true);
select is(public.financial_summary('25000000-0000-4000-8000-000000000001', current_date)->>'forecastStatus', 'stale', 'new recognition invalidates the published forecast status');
select throws_ok($$select public.financial_summary('25000000-0000-4000-8000-000000000002', current_date)$$, '42501', null, 'another owner cannot query this work summary');
set local "request.jwt.claim.sub" = '15000000-0000-4000-8000-000000000002';
select lives_ok($$select public.financial_summary('25000000-0000-4000-8000-000000000002', current_date)$$, 'the second owner can read their own empty summary');
select throws_ok($$select public.financial_summary('25000000-0000-4000-8000-000000000001', current_date)$$, '42501', null, 'the second owner cannot read the first owner summary');
reset role;
set local role anon;
select throws_ok($$select public.financial_summary('25000000-0000-4000-8000-000000000001', current_date)$$, '42501', null, 'anonymous users cannot execute the summary RPC');
reset role;
select * from finish();
rollback;
