begin;
select no_plan();

insert into auth.users (id, email) values
  ('15000000-0000-4000-8000-000000000101', 'payments-owner@construlink.test');
insert into public.works (id, owner_id, name, timezone, created_by) values
  ('25000000-0000-4000-8000-000000000101', '15000000-0000-4000-8000-000000000101', 'Payments fixture', 'America/Sao_Paulo', '15000000-0000-4000-8000-000000000101');
insert into public.counterparties (id, work_id, name, created_by) values
  ('55000000-0000-4000-8000-000000000101', '25000000-0000-4000-8000-000000000101', 'Fornecedor de teste', '15000000-0000-4000-8000-000000000101'),
  ('55000000-0000-4000-8000-000000000102', '25000000-0000-4000-8000-000000000101', 'Banco de teste', '15000000-0000-4000-8000-000000000101');
insert into public.financial_accounts (id, work_id, name, account_type, created_by) values
  ('65000000-0000-4000-8000-000000000101', '25000000-0000-4000-8000-000000000101', 'Conta principal', 'checking', '15000000-0000-4000-8000-000000000101'),
  ('65000000-0000-4000-8000-000000000102', '25000000-0000-4000-8000-000000000101', 'Conta secundária', 'savings', '15000000-0000-4000-8000-000000000101');
insert into public.categories (id, work_id, name, created_by) values
  ('35000000-0000-4000-8000-000000000101', '25000000-0000-4000-8000-000000000101', 'Materiais', '15000000-0000-4000-8000-000000000101');
insert into public.scope_items (id, work_id, name, item_type, cost_domain, category_id, unit, created_by) values
  ('45000000-0000-4000-8000-000000000101', '25000000-0000-4000-8000-000000000101', 'Revestimento', 'material', 'construction', '35000000-0000-4000-8000-000000000101', 'm2', '15000000-0000-4000-8000-000000000101'),
  ('45000000-0000-4000-8000-000000000102', '25000000-0000-4000-8000-000000000101', 'Encargos financeiros', 'service', 'financing', '35000000-0000-4000-8000-000000000101', 'serviço', '15000000-0000-4000-8000-000000000101');

insert into public.operations (id, work_id, counterparty_id, description, cost_domain, status, created_by) values
  ('75000000-0000-4000-8000-000000000101', '25000000-0000-4000-8000-000000000101', '55000000-0000-4000-8000-000000000101', 'Revestimento recebido', 'construction', 'draft', '15000000-0000-4000-8000-000000000101');
insert into public.operation_items (id, work_id, operation_id, scope_item_id, description, item_type, quantity, unit, unit_price, created_by) values
  ('85000000-0000-4000-8000-000000000101', '25000000-0000-4000-8000-000000000101', '75000000-0000-4000-8000-000000000101', '45000000-0000-4000-8000-000000000101', 'Revestimento recebido', 'material', 1, 'lote', 10000, '15000000-0000-4000-8000-000000000101');
update public.operations set status = 'confirmed', confirmed_total_cents = 1000000, version = 2
where id = '75000000-0000-4000-8000-000000000101';
insert into public.finance_events (id, work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version) values
  ('95000000-0000-4000-8000-000000000101', '25000000-0000-4000-8000-000000000101', '15000000-0000-4000-8000-000000000101', 'confirm_commitment', current_date, 'Fixture de custo recebido', 'a5000000-0000-4000-8000-000000000101', 1),
  ('95000000-0000-4000-8000-000000000102', '25000000-0000-4000-8000-000000000101', '15000000-0000-4000-8000-000000000101', 'create_obligation', current_date, 'Fixture de obrigação', 'a5000000-0000-4000-8000-000000000102', 1);
insert into public.commitment_effects (work_id, finance_event_id, operation_item_id, quantity_delta, amount_delta_cents, occurred_on) values
  ('25000000-0000-4000-8000-000000000101', '95000000-0000-4000-8000-000000000101', '85000000-0000-4000-8000-000000000101', 1, 1000000, current_date);
insert into public.recognition_effects (work_id, finance_event_id, operation_item_id, quantity_delta, amount_delta_cents, occurred_on) values
  ('25000000-0000-4000-8000-000000000101', '95000000-0000-4000-8000-000000000101', '85000000-0000-4000-8000-000000000101', 1, 1000000, current_date);
insert into public.obligations (id, work_id, operation_id, counterparty_id, obligation_type, description, original_amount_cents, created_by) values
  ('b5000000-0000-4000-8000-000000000101', '25000000-0000-4000-8000-000000000101', '75000000-0000-4000-8000-000000000101', '55000000-0000-4000-8000-000000000101', 'commercial', 'Revestimento recebido', 2000000, '15000000-0000-4000-8000-000000000101');
insert into public.installments (id, work_id, obligation_id, installment_number, due_on, original_amount_cents) values
  ('c5000000-0000-4000-8000-000000000101', '25000000-0000-4000-8000-000000000101', 'b5000000-0000-4000-8000-000000000101', 1, current_date, 1000000),
  ('c5000000-0000-4000-8000-000000000102', '25000000-0000-4000-8000-000000000101', 'b5000000-0000-4000-8000-000000000101', 2, current_date, 1000000);

set local role authenticated;
set local "request.jwt.claim.sub" = '15000000-0000-4000-8000-000000000101';

select throws_ok($$select public.execute_financial_command(
  '25000000-0000-4000-8000-000000000101', 'a5000000-0000-4000-8000-000000000110',
  '{"version":1,"type":"pay","sourceKind":"cash","occurredOn":"2026-09-28","accountId":"65000000-0000-4000-8000-000000000101","counterpartyId":"55000000-0000-4000-8000-000000000101","amount":200000,"allocations":[{"installmentId":"c5000000-0000-4000-8000-000000000101","amount":"200000"}]}'::jsonb
)$$, '22023', null, 'pay refuses JSON numeric money');

select set_config('test.fund_result', public.execute_financial_command(
  '25000000-0000-4000-8000-000000000101', 'a5000000-0000-4000-8000-000000000111',
  '{"version":1,"type":"fund","occurredOn":"2026-09-28","accountId":"65000000-0000-4000-8000-000000000101","amount":"2000000","sourceName":"Recursos próprios","sourceType":"own"}'::jsonb
)::text, true);
select is((current_setting('test.fund_result')::jsonb->>'amountCents'), '2000000', 'fund returns exact cent amount');
select is((select sum(amount_cents)::text from public.cash_entries where work_id = '25000000-0000-4000-8000-000000000101'), '2000000', 'fund adds one cash inflow');
select is((select count(*)::bigint from public.recognition_effects where work_id = '25000000-0000-4000-8000-000000000101'), 1::bigint, 'funding does not create construction cost');

RESET ROLE;
CREATE FUNCTION public.test_reject_payment_cash()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.entry_type = 'payment' THEN
    RAISE EXCEPTION USING errcode = 'P0001', message = 'injected payment cash failure';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER test_reject_payment_cash
BEFORE INSERT ON public.cash_entries
FOR EACH ROW EXECUTE FUNCTION public.test_reject_payment_cash();

SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.execute_financial_command(
  '25000000-0000-4000-8000-000000000101', 'a5000000-0000-4000-8000-000000000118',
  '{"version":1,"type":"pay","sourceKind":"cash","occurredOn":"2026-09-28","accountId":"65000000-0000-4000-8000-000000000101","counterpartyId":"55000000-0000-4000-8000-000000000101","amount":"1","allocations":[{"installmentId":"c5000000-0000-4000-8000-000000000101","amount":"1"}]}'::jsonb
)$$, 'P0001', 'injected payment cash failure', 'cash failure aborts payment transaction');
SELECT is((SELECT count(*)::bigint FROM public.payments WHERE work_id = '25000000-0000-4000-8000-000000000101'), 0::bigint, 'cash failure rolls back payment row');
SELECT is((SELECT count(*)::bigint FROM public.payment_allocations WHERE work_id = '25000000-0000-4000-8000-000000000101'), 0::bigint, 'cash failure rolls back obligation allocation');
SELECT is((SELECT count(*)::bigint FROM public.finance_events WHERE work_id = '25000000-0000-4000-8000-000000000101' AND type = 'pay'), 0::bigint, 'cash failure rolls back finance event');
SELECT is((SELECT count(*)::bigint FROM public.command_requests WHERE work_id = '25000000-0000-4000-8000-000000000101' AND idempotency_key = 'a5000000-0000-4000-8000-000000000118'), 0::bigint, 'cash failure rolls back idempotency key');
SELECT is((SELECT count(*)::bigint FROM public.audit_log WHERE work_id = '25000000-0000-4000-8000-000000000101' AND command_type = 'pay'), 0::bigint, 'cash failure rolls back payment audit event');

RESET ROLE;
DROP TRIGGER test_reject_payment_cash ON public.cash_entries;
DROP FUNCTION public.test_reject_payment_cash();
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '15000000-0000-4000-8000-000000000101';
select set_config('test.pay_first', public.execute_financial_command(
  '25000000-0000-4000-8000-000000000101', 'a5000000-0000-4000-8000-000000000112',
  '{"version":1,"type":"pay","sourceKind":"cash","occurredOn":"2026-09-28","accountId":"65000000-0000-4000-8000-000000000101","counterpartyId":"55000000-0000-4000-8000-000000000101","amount":"200000","allocations":[{"installmentId":"c5000000-0000-4000-8000-000000000101","amount":"200000"}]}'::jsonb
)::text, true);
select is((current_setting('test.pay_first')::jsonb->>'allocatedAmountCents'), '200000', 'partial payment allocates exact amount');
select set_config('test.pay_second', public.execute_financial_command(
  '25000000-0000-4000-8000-000000000101', 'a5000000-0000-4000-8000-000000000113',
  '{"version":1,"type":"pay","sourceKind":"cash","occurredOn":"2026-09-28","accountId":"65000000-0000-4000-8000-000000000101","counterpartyId":"55000000-0000-4000-8000-000000000101","amount":"800000","allocations":[{"installmentId":"c5000000-0000-4000-8000-000000000101","amount":"800000"}]}'::jsonb
)::text, true);
select is((select sum(amount_cents)::text from public.payment_allocations where work_id = '25000000-0000-4000-8000-000000000101' and payment_id is not null), '1000000', 'two partial payments settle one million cents');
select is((select sum(amount_delta_cents)::text from public.recognition_effects where work_id = '25000000-0000-4000-8000-000000000101'), '1000000', 'payments do not duplicate recognized cost');
select is((select sum(amount_cents)::text from public.cash_entries where work_id = '25000000-0000-4000-8000-000000000101'), '1000000', 'payments reduce cash by exactly one million');

select set_config('test.advance_result', public.execute_financial_command(
  '25000000-0000-4000-8000-000000000101', 'a5000000-0000-4000-8000-000000000114',
  '{"version":1,"type":"advance","occurredOn":"2026-09-28","accountId":"65000000-0000-4000-8000-000000000101","counterpartyId":"55000000-0000-4000-8000-000000000101","amount":"50000","reason":"Adiantamento de material"}'::jsonb
)::text, true);
select is((current_setting('test.advance_result')::jsonb->>'creditGrantedCents'), '50000', 'advance grants matching supplier credit');
select is((select sum(amount_cents)::text from public.cash_entries where work_id = '25000000-0000-4000-8000-000000000101'), '950000', 'advance moves cash once');
select is((select sum(amount_delta_cents)::text from public.recognition_effects where work_id = '25000000-0000-4000-8000-000000000101'), '1000000', 'advance does not recognize cost');

select set_config('test.credit_result', public.execute_financial_command(
  '25000000-0000-4000-8000-000000000101', 'a5000000-0000-4000-8000-000000000115',
  jsonb_build_object(
    'version', 1, 'type', 'apply_credit', 'occurredOn', '2026-09-28',
    'creditEffectId', current_setting('test.advance_result')::jsonb->>'creditEffectId',
    'allocations', jsonb_build_array(jsonb_build_object('installmentId','c5000000-0000-4000-8000-000000000102','amount','50000'))
  )
)::text, true);
select is((current_setting('test.credit_result')::jsonb->>'allocatedAmountCents'), '50000', 'credit settles an installment');
select is((select sum(amount_cents)::text from public.cash_entries where work_id = '25000000-0000-4000-8000-000000000101'), '950000', 'applying credit does not move cash again');
select is((select sum(delta_cents)::text from public.supplier_credit_effects where work_id = '25000000-0000-4000-8000-000000000101'), '0', 'applying all credit closes the advance credit balance');

select public.execute_financial_command(
  '25000000-0000-4000-8000-000000000101', 'a5000000-0000-4000-8000-000000000116',
  '{"version":1,"type":"transfer","occurredOn":"2026-09-28","fromAccountId":"65000000-0000-4000-8000-000000000101","toAccountId":"65000000-0000-4000-8000-000000000102","amount":"100000"}'::jsonb
);
select is((select sum(amount_cents)::text from public.cash_entries where work_id = '25000000-0000-4000-8000-000000000101'), '950000', 'internal transfer preserves consolidated cash');
select is((select count(*)::bigint from public.cash_entries where work_id = '25000000-0000-4000-8000-000000000101' and entry_type = 'transfer'), 2::bigint, 'transfer writes two cash legs');
select set_config('test.direct_loan', public.execute_financial_command(
  '25000000-0000-4000-8000-000000000101', 'a5000000-0000-4000-8000-000000000123',
  '{"version":1,"type":"draw_loan","occurredOn":"2026-09-28","amount":"300000","loan":{"mode":"create","counterpartyId":"55000000-0000-4000-8000-000000000102","name":"Crédito direto","contractedPrincipalCents":"600000"},"destination":{"kind":"account","accountId":"65000000-0000-4000-8000-000000000101"}}'::jsonb
)::text, true);
select set_config('test.direct_payment', public.execute_financial_command(
  '25000000-0000-4000-8000-000000000101', 'a5000000-0000-4000-8000-000000000119',
  jsonb_build_object('version',1,'type','pay','sourceKind','bank_direct','occurredOn','2026-09-28',
    'counterpartyId','55000000-0000-4000-8000-000000000101','loanId',current_setting('test.direct_loan')::jsonb->>'loanId',
    'amount','250000','allocations',jsonb_build_array(jsonb_build_object('installmentId','c5000000-0000-4000-8000-000000000102','amount','250000')))
)::text, true);
select is((current_setting('test.direct_payment')::jsonb->>'cashAmountCents'), '0', 'direct bank payment reports no owner cash movement');
select is((select count(*)::bigint from public.payments where work_id='25000000-0000-4000-8000-000000000101' and source_kind='bank_direct' and financial_account_id is null), 1::bigint, 'direct payment is recorded without an owner account');
select is((select count(*)::bigint from public.cash_entries where work_id='25000000-0000-4000-8000-000000000101' and payment_id=(current_setting('test.direct_payment')::jsonb->>'paymentId')::uuid), 0::bigint, 'direct payment creates no cash entry');
select is((select sum(delta_cents)::text from public.loan_effects where work_id='25000000-0000-4000-8000-000000000101' and loan_id=(current_setting('test.direct_loan')::jsonb->>'loanId')::uuid), '550000', 'direct payment increases only the linked loan liability');
select is((select sum(amount_cents)::text from public.cash_entries where work_id='25000000-0000-4000-8000-000000000101'), '1250000', 'direct payment leaves owner cash unchanged');

select set_config('test.expense_result', public.execute_financial_command(
  '25000000-0000-4000-8000-000000000101', 'a5000000-0000-4000-8000-000000000120',
  '{"version":1,"type":"record_expense","occurredOn":"2026-09-28","counterpartyId":"55000000-0000-4000-8000-000000000101","description":"Compra recebida à vista","totalAmountCents":"100000","items":[{"scopeItemId":"45000000-0000-4000-8000-000000000101","quantity":"2","unitPrice":"500","recognizedQuantity":"2"}],"installments":[{"dueOn":"2026-09-28","amount":"100000"}],"payment":{"sourceKind":"cash","accountId":"65000000-0000-4000-8000-000000000101","amount":"100000","allocations":[{"installmentNumber":1,"amount":"100000"}]}}'::jsonb
)::text, true);
select is((current_setting('test.expense_result')::jsonb->>'recognizedAmountCents'), '100000', 'record_expense recognizes only accepted item quantity');
select is((select sum(amount_delta_cents)::text from public.recognition_effects where work_id='25000000-0000-4000-8000-000000000101'), '1100000', 'expense payment does not duplicate recognized cost');
select is((select sum(amount_cents)::text from public.cash_entries where work_id='25000000-0000-4000-8000-000000000101'), '1150000', 'paid expense creates one cash outflow');

select set_config('test.loan_draw', public.execute_financial_command(
  '25000000-0000-4000-8000-000000000101', 'a5000000-0000-4000-8000-000000000121',
  '{"version":1,"type":"draw_loan","occurredOn":"2026-09-28","amount":"300000","loan":{"mode":"create","counterpartyId":"55000000-0000-4000-8000-000000000102","name":"Crédito obra","contractedPrincipalCents":"500000"},"destination":{"kind":"account","accountId":"65000000-0000-4000-8000-000000000101"}}'::jsonb
)::text, true);
select is((select sum(delta_cents)::text from public.loan_effects where work_id='25000000-0000-4000-8000-000000000101' and loan_id=(current_setting('test.loan_draw')::jsonb->>'loanId')::uuid), '300000', 'loan draw records debt principal');
select is((select sum(amount_cents)::text from public.cash_entries where work_id='25000000-0000-4000-8000-000000000101'), '1450000', 'loan draw creates one cash inflow');
select set_config('test.loan_repayment', public.execute_financial_command(
  '25000000-0000-4000-8000-000000000101', 'a5000000-0000-4000-8000-000000000122',
  jsonb_build_object('version',1,'type','repay_loan','occurredOn','2026-09-28',
    'loanId',current_setting('test.loan_draw')::jsonb->>'loanId','accountId','65000000-0000-4000-8000-000000000101',
    'principalCents','100000','feeCents','10000','feeScopeItemId','45000000-0000-4000-8000-000000000102')
)::text, true);
select is((current_setting('test.loan_repayment')::jsonb->>'principalCents'), '100000', 'loan repayment isolates principal');
select is((current_setting('test.loan_repayment')::jsonb->>'feeCents'), '10000', 'loan repayment isolates financing fees');
select is((select sum(delta_cents)::text from public.loan_effects where work_id='25000000-0000-4000-8000-000000000101' and loan_id=(current_setting('test.loan_draw')::jsonb->>'loanId')::uuid), '200000', 'repayment reduces debt by principal only');
select is((select sum(amount_delta_cents)::text from public.recognition_effects where work_id='25000000-0000-4000-8000-000000000101'), '1110000', 'only financing fee increases recognized cost');
select is((select sum(amount_cents)::text from public.cash_entries where work_id='25000000-0000-4000-8000-000000000101'), '1340000', 'repayment reduces cash by principal and fee');
select throws_ok($$select public.execute_financial_command(
  '25000000-0000-4000-8000-000000000101', 'a5000000-0000-4000-8000-000000000117',
  '{"version":1,"type":"pay","sourceKind":"cash","occurredOn":"2026-09-28","accountId":"65000000-0000-4000-8000-000000000101","counterpartyId":"55000000-0000-4000-8000-000000000101","amount":"1000001","allocations":[{"installmentId":"c5000000-0000-4000-8000-000000000102","amount":"1000001"}]}'::jsonb
)$$, '23514', null, 'overpayment against an installment is rejected');

select throws_ok($$select public.execute_financial_command(
  '25000000-0000-4000-8000-000000000101', 'a5000000-0000-4000-8000-000000000124',
  '{"version":1,"type":"record_expense","occurredOn":"2026-09-28","counterpartyId":"55000000-0000-4000-8000-000000000101","description":"Compra paga pelo banco sem vínculo","totalAmountCents":"100000","items":[{"scopeItemId":"45000000-0000-4000-8000-000000000101","quantity":"2","unitPrice":"500","recognizedQuantity":"2"}],"installments":[{"dueOn":"2026-09-28","amount":"100000"}],"payment":{"sourceKind":"bank_direct","amount":"100000","allocations":[{"installmentNumber":1,"amount":"100000"}]}}'::jsonb
)$$, '22023', null, 'direct-bank expense requires a loan reference');

select set_config('test.direct_expense_result', public.execute_financial_command(
  '25000000-0000-4000-8000-000000000101', 'a5000000-0000-4000-8000-000000000125',
  jsonb_build_object('version',1,'type','record_expense','occurredOn','2026-09-28',
    'counterpartyId','55000000-0000-4000-8000-000000000101','description','Compra paga pelo banco',
    'totalAmountCents','100000','items',jsonb_build_array(jsonb_build_object(
      'scopeItemId','45000000-0000-4000-8000-000000000101','quantity','2','unitPrice','500','recognizedQuantity','2')),
    'installments',jsonb_build_array(jsonb_build_object('dueOn','2026-09-28','amount','100000')),
    'payment',jsonb_build_object('sourceKind','bank_direct','loanId',current_setting('test.loan_draw')::jsonb->>'loanId',
      'amount','100000','allocations',jsonb_build_array(jsonb_build_object('installmentNumber',1,'amount','100000'))))
)::text, true);
select is((select sum(delta_cents)::text from public.loan_effects
  where work_id='25000000-0000-4000-8000-000000000101'
    and loan_id=(current_setting('test.loan_draw')::jsonb->>'loanId')::uuid), '300000', 'direct-bank expense increases linked principal by payment amount');
select is((select count(*)::bigint from public.cash_entries
  where work_id='25000000-0000-4000-8000-000000000101'
    and payment_id=(current_setting('test.direct_expense_result')::jsonb->>'paymentId')::uuid), 0::bigint,
    'direct-bank expense leaves owner cash unchanged');

reset role;
select * from finish();
rollback;

