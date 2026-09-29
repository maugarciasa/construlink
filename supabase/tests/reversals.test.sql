begin;
select no_plan();

insert into auth.users (id,email) values
  ('1a000000-0000-4000-8000-000000000101','adjust-owner@construlink.test'),
  ('1a000000-0000-4000-8000-000000000102','adjust-other@construlink.test');
insert into public.works(id,owner_id,name,timezone,created_by) values
  ('2a000000-0000-4000-8000-000000000101','1a000000-0000-4000-8000-000000000101','Adjustment fixture','America/Sao_Paulo','1a000000-0000-4000-8000-000000000101');
insert into public.counterparties(id,work_id,name,created_by) values
  ('5a000000-0000-4000-8000-000000000101','2a000000-0000-4000-8000-000000000101','Fornecedor','1a000000-0000-4000-8000-000000000101');
insert into public.financial_accounts(id,work_id,name,account_type,created_by) values
  ('6a000000-0000-4000-8000-000000000101','2a000000-0000-4000-8000-000000000101','Conta','checking','1a000000-0000-4000-8000-000000000101');
insert into public.categories(id,work_id,name,created_by) values
  ('3a000000-0000-4000-8000-000000000101','2a000000-0000-4000-8000-000000000101','Material','1a000000-0000-4000-8000-000000000101');
insert into public.scope_items(id,work_id,name,item_type,cost_domain,category_id,unit,created_by) values
  ('4a000000-0000-4000-8000-000000000101','2a000000-0000-4000-8000-000000000101','Item retornado','material','construction','3a000000-0000-4000-8000-000000000101','un','1a000000-0000-4000-8000-000000000101');

insert into public.operations(id,work_id,counterparty_id,description,cost_domain,status,freight_cents,confirmed_total_cents,version,created_by) values
  ('7a000000-0000-4000-8000-000000000101','2a000000-0000-4000-8000-000000000101','5a000000-0000-4000-8000-000000000101','Compra retornável','construction','draft',500,20500,1,'1a000000-0000-4000-8000-000000000101'),
  ('7a000000-0000-4000-8000-000000000102','2a000000-0000-4000-8000-000000000101','5a000000-0000-4000-8000-000000000101','Pedido cancelável','construction','draft',0,20000,1,'1a000000-0000-4000-8000-000000000101'),
  ('7a000000-0000-4000-8000-000000000103','2a000000-0000-4000-8000-000000000101','5a000000-0000-4000-8000-000000000101','Pagamento reversível','construction','draft',0,5000,1,'1a000000-0000-4000-8000-000000000101');
insert into public.operation_items(id,work_id,operation_id,scope_item_id,description,item_type,quantity,unit,unit_price,created_by) values
  ('8a000000-0000-4000-8000-000000000101','2a000000-0000-4000-8000-000000000101','7a000000-0000-4000-8000-000000000101','4a000000-0000-4000-8000-000000000101','Item retornado','material',2,'un',100,'1a000000-0000-4000-8000-000000000101'),
  ('8a000000-0000-4000-8000-000000000102','2a000000-0000-4000-8000-000000000101','7a000000-0000-4000-8000-000000000102','4a000000-0000-4000-8000-000000000101','Pedido cancelável','material',2,'un',100,'1a000000-0000-4000-8000-000000000101'),
  ('8a000000-0000-4000-8000-000000000103','2a000000-0000-4000-8000-000000000101','7a000000-0000-4000-8000-000000000103','4a000000-0000-4000-8000-000000000101','Pagamento reversível','material',1,'un',50,'1a000000-0000-4000-8000-000000000101');
update public.operations set status='confirmed',version=case when id='7a000000-0000-4000-8000-000000000102' then 2 else 4 end
where work_id='2a000000-0000-4000-8000-000000000101';
insert into public.finance_events(id,work_id,actor_id,type,occurred_on,reason,idempotency_key,command_version) values
  ('9a000000-0000-4000-8000-000000000101','2a000000-0000-4000-8000-000000000101','1a000000-0000-4000-8000-000000000101','confirm_commitment',current_date,'Fixture','aa000000-0000-4000-8000-000000000101',1),
  ('9a000000-0000-4000-8000-000000000102','2a000000-0000-4000-8000-000000000101','1a000000-0000-4000-8000-000000000101','create_obligation',current_date,'Fixture','aa000000-0000-4000-8000-000000000102',1),
  ('9a000000-0000-4000-8000-000000000103','2a000000-0000-4000-8000-000000000101','1a000000-0000-4000-8000-000000000101','recognize',current_date,'Fixture','aa000000-0000-4000-8000-000000000103',1),
  ('9a000000-0000-4000-8000-000000000104','2a000000-0000-4000-8000-000000000101','1a000000-0000-4000-8000-000000000101','confirm_commitment',current_date,'Fixture','aa000000-0000-4000-8000-000000000104',1),
  ('9a000000-0000-4000-8000-000000000105','2a000000-0000-4000-8000-000000000101','1a000000-0000-4000-8000-000000000101','create_obligation',current_date,'Fixture','aa000000-0000-4000-8000-000000000105',1),
  ('9a000000-0000-4000-8000-000000000106','2a000000-0000-4000-8000-000000000101','1a000000-0000-4000-8000-000000000101','confirm_commitment',current_date,'Fixture','aa000000-0000-4000-8000-000000000106',1),
  ('9a000000-0000-4000-8000-000000000107','2a000000-0000-4000-8000-000000000101','1a000000-0000-4000-8000-000000000101','create_obligation',current_date,'Fixture','aa000000-0000-4000-8000-000000000107',1),
  ('9a000000-0000-4000-8000-000000000108','2a000000-0000-4000-8000-000000000101','1a000000-0000-4000-8000-000000000101','recognize',current_date,'Fixture','aa000000-0000-4000-8000-000000000108',1);
insert into public.commitment_effects(work_id,finance_event_id,operation_item_id,quantity_delta,amount_delta_cents,occurred_on) values
  ('2a000000-0000-4000-8000-000000000101','9a000000-0000-4000-8000-000000000101','8a000000-0000-4000-8000-000000000101',2,20000,current_date),
  ('2a000000-0000-4000-8000-000000000101','9a000000-0000-4000-8000-000000000104','8a000000-0000-4000-8000-000000000102',2,20000,current_date),
  ('2a000000-0000-4000-8000-000000000101','9a000000-0000-4000-8000-000000000106','8a000000-0000-4000-8000-000000000103',1,5000,current_date);
insert into public.recognition_effects(work_id,finance_event_id,operation_item_id,quantity_delta,amount_delta_cents,occurred_on) values
  ('2a000000-0000-4000-8000-000000000101','9a000000-0000-4000-8000-000000000103','8a000000-0000-4000-8000-000000000101',2,20000,current_date),
  ('2a000000-0000-4000-8000-000000000101','9a000000-0000-4000-8000-000000000108','8a000000-0000-4000-8000-000000000103',1,5000,current_date);
insert into public.obligations(id,work_id,operation_id,counterparty_id,obligation_type,description,original_amount_cents,created_by) values
  ('ba000000-0000-4000-8000-000000000101','2a000000-0000-4000-8000-000000000101','7a000000-0000-4000-8000-000000000101','5a000000-0000-4000-8000-000000000101','commercial','Retorno',20000,'1a000000-0000-4000-8000-000000000101'),
  ('ba000000-0000-4000-8000-000000000102','2a000000-0000-4000-8000-000000000101','7a000000-0000-4000-8000-000000000102','5a000000-0000-4000-8000-000000000101','commercial','Cancelamento',20000,'1a000000-0000-4000-8000-000000000101'),
  ('ba000000-0000-4000-8000-000000000103','2a000000-0000-4000-8000-000000000101','7a000000-0000-4000-8000-000000000103','5a000000-0000-4000-8000-000000000101','commercial','Estorno',5000,'1a000000-0000-4000-8000-000000000101');
insert into public.installments(id,work_id,obligation_id,installment_number,due_on,original_amount_cents) values
  ('ca000000-0000-4000-8000-000000000101','2a000000-0000-4000-8000-000000000101','ba000000-0000-4000-8000-000000000101',1,current_date,10000),
  ('ca000000-0000-4000-8000-000000000102','2a000000-0000-4000-8000-000000000101','ba000000-0000-4000-8000-000000000101',2,current_date,10000),
  ('ca000000-0000-4000-8000-000000000103','2a000000-0000-4000-8000-000000000101','ba000000-0000-4000-8000-000000000102',1,current_date,10000),
  ('ca000000-0000-4000-8000-000000000104','2a000000-0000-4000-8000-000000000101','ba000000-0000-4000-8000-000000000102',2,current_date,10000),
  ('ca000000-0000-4000-8000-000000000105','2a000000-0000-4000-8000-000000000101','ba000000-0000-4000-8000-000000000103',1,current_date,2500),
  ('ca000000-0000-4000-8000-000000000106','2a000000-0000-4000-8000-000000000101','ba000000-0000-4000-8000-000000000103',2,current_date,2500);

set local role authenticated;
set local "request.jwt.claim.sub"='1a000000-0000-4000-8000-000000000101';

select public.execute_financial_command(
  '2a000000-0000-4000-8000-000000000101','aa000000-0000-4000-8000-000000000109',
  '{"version":1,"type":"fund","occurredOn":"2026-09-28","accountId":"6a000000-0000-4000-8000-000000000101","amount":"20000","sourceName":"Recursos próprios","sourceType":"own"}'::jsonb
);

select set_config('test.pay_result',public.execute_financial_command(
  '2a000000-0000-4000-8000-000000000101','aa000000-0000-4000-8000-000000000110',
  '{"version":1,"type":"pay","occurredOn":"2026-09-28","sourceKind":"cash","accountId":"6a000000-0000-4000-8000-000000000101","counterpartyId":"5a000000-0000-4000-8000-000000000101","amount":"5000","allocations":[{"installmentId":"ca000000-0000-4000-8000-000000000101","amount":"5000"}]}'::jsonb
)::text,true);
select set_config('test.return_result',public.execute_financial_command(
  '2a000000-0000-4000-8000-000000000101','aa000000-0000-4000-8000-000000000111',
  jsonb_build_object('version',1,'type','return','occurredOn','2026-09-28','operationId','7a000000-0000-4000-8000-000000000101',
    'expectedVersion',4,'reason','Devolução parcial','creditStatus','claimed',
    'items',jsonb_build_array(jsonb_build_object('operationItemId','8a000000-0000-4000-8000-000000000101','quantity','1',
      'amountCents','10000','obligationAdjustments',jsonb_build_array(jsonb_build_object('installmentId','ca000000-0000-4000-8000-000000000101','amountCents','5000')),
      'creditAllocations',jsonb_build_array(jsonb_build_object('paymentId',current_setting('test.pay_result')::jsonb->>'paymentId','amountCents','5000')))))
)::text,true);
select is((select sum(amount_delta_cents)::text from public.recognition_effects where work_id='2a000000-0000-4000-8000-000000000101' and operation_item_id='8a000000-0000-4000-8000-000000000101'),'10000','return lowers recognized cost by returned item amount');
select is((select freight_cents::text from public.operations where work_id='2a000000-0000-4000-8000-000000000101' and id='7a000000-0000-4000-8000-000000000101'),'500','return does not refund or reduce non-item freight');
select is((select count(*)::bigint from public.supplier_credit_effects where work_id='2a000000-0000-4000-8000-000000000101' and effect_type='grant'),0::bigint,'claimed credit is not available as supplier credit');
select throws_ok($$select public.execute_financial_command(
  '2a000000-0000-4000-8000-000000000101','aa000000-0000-4000-8000-000000000112',
  jsonb_build_object('version',1,'type','apply_credit','occurredOn','2026-09-28','creditEffectId',current_setting('test.return_result')::jsonb->'creditClaimIds'->>0,
    'allocations',jsonb_build_array(jsonb_build_object('installmentId','ca000000-0000-4000-8000-000000000102','amount','1')))
)$$,'23503',null,'claimed supplier credit cannot be applied');
select set_config('test.accept_result',public.execute_financial_command(
  '2a000000-0000-4000-8000-000000000101','aa000000-0000-4000-8000-000000000113',
  jsonb_build_object('version',1,'type','adjust','mode','accept_credit','occurredOn','2026-09-28',
    'claimId',current_setting('test.return_result')::jsonb->'creditClaimIds'->>0,'amountCents','3000','reason','Crédito aceito parcialmente')
)::text,true);
select throws_ok($$select public.execute_financial_command(
  '2a000000-0000-4000-8000-000000000101','aa000000-0000-4000-8000-000000000114',
  jsonb_build_object('version',1,'type','adjust','mode','accept_credit','occurredOn','2026-09-28',
    'claimId',current_setting('test.return_result')::jsonb->'creditClaimIds'->>0,'amountCents','3000','reason','Tentativa duplicada')
)$$,'23514',null,'claim cannot be accepted above undecided balance');
select is((select count(*)::bigint from public.finance_events where work_id='2a000000-0000-4000-8000-000000000101' and idempotency_key='aa000000-0000-4000-8000-000000000114'),0::bigint,'invalid repeated acceptance leaves no financial event');
select set_config('test.reject_result',public.execute_financial_command(
  '2a000000-0000-4000-8000-000000000101','aa000000-0000-4000-8000-000000000119',
  jsonb_build_object('version',1,'type','adjust','mode','reject_credit','occurredOn','2026-09-28',
    'claimId',current_setting('test.return_result')::jsonb->'creditClaimIds'->>0,'amountCents','2000','reason','Fornecedor recusou o saldo')
)::text,true);
select is((select count(*)::bigint from public.supplier_credit_effects where work_id='2a000000-0000-4000-8000-000000000101' and finance_event_id=(current_setting('test.reject_result')::jsonb->>'eventId')::uuid),0::bigint,'rejecting a claim does not grant usable credit');
select throws_ok($$select public.execute_financial_command(
  '2a000000-0000-4000-8000-000000000101','aa000000-0000-4000-8000-00000000011a',
  jsonb_build_object('version',1,'type','adjust','mode','accept_credit','occurredOn','2026-09-28',
    'claimId',current_setting('test.return_result')::jsonb->'creditClaimIds'->>0,'amountCents','1','reason','Tentativa de aceitar saldo rejeitado')
)$$,'23514',null,'rejected claim amount cannot be accepted later');
select set_config('test.credit_effect_id',(select id::text from public.supplier_credit_effects where work_id='2a000000-0000-4000-8000-000000000101' and finance_event_id=(current_setting('test.accept_result')::jsonb->>'eventId')::uuid),true);
select set_config('test.refund_result',public.execute_financial_command(
  '2a000000-0000-4000-8000-000000000101','aa000000-0000-4000-8000-000000000115',
  jsonb_build_object('version',1,'type','refund','occurredOn','2026-09-28','creditEffectId',current_setting('test.credit_effect_id'),
    'accountId','6a000000-0000-4000-8000-000000000101','amountCents','3000','reason','Reembolso real')
)::text,true);
select is((select amount_cents::text from public.cash_entries where work_id='2a000000-0000-4000-8000-000000000101' and finance_event_id=(current_setting('test.refund_result')::jsonb->>'eventId')::uuid),'3000','refund is a positive cash movement');
select throws_ok($$select public.execute_financial_command(
  '2a000000-0000-4000-8000-000000000101','aa000000-0000-4000-8000-000000000116',
  jsonb_build_object('version',1,'type','refund','occurredOn','2026-09-28','creditEffectId',current_setting('test.credit_effect_id'),
    'accountId','6a000000-0000-4000-8000-000000000101','amountCents','1','reason','Crédito esgotado')
)$$,'23514',null,'refund cannot consume an exhausted accepted grant');
select set_config('test.refund_reverse_result',public.execute_financial_command(
  '2a000000-0000-4000-8000-000000000101','aa000000-0000-4000-8000-000000000117',
  jsonb_build_object('version',1,'type','reverse','occurredOn','2026-09-28',
    'sourceEventId',current_setting('test.refund_result')::jsonb->>'eventId',
    'paymentId',current_setting('test.refund_result')::jsonb->>'paymentId','amountCents','1000',
    'allocations','[]'::jsonb,'reason','Estorno parcial do reembolso')
)::text,true);
select throws_ok($$select public.execute_financial_command(
  '2a000000-0000-4000-8000-000000000101','aa000000-0000-4000-8000-000000000118',
  jsonb_build_object('version',1,'type','reverse','occurredOn','2026-09-28',
    'sourceEventId',current_setting('test.refund_result')::jsonb->>'eventId',
    'paymentId',current_setting('test.refund_result')::jsonb->>'paymentId','amountCents','2500',
    'allocations','[]'::jsonb,'reason','Estorno acima do saldo não estornado')
)$$,'23514',null,'refund reversal cannot be consumed twice');

select set_config('test.partial_cancel',public.execute_financial_command(
  '2a000000-0000-4000-8000-000000000101','aa000000-0000-4000-8000-000000000120',
  '{"version":1,"type":"cancel","occurredOn":"2026-09-28","operationId":"7a000000-0000-4000-8000-000000000102","expectedVersion":2,"reason":"Cancelamento parcial","items":[{"operationItemId":"8a000000-0000-4000-8000-000000000102","quantity":"0.5","amountCents":"5000","obligationAdjustments":[{"installmentId":"ca000000-0000-4000-8000-000000000103","amountCents":"5000"}]}]}'::jsonb
)::text,true);
select is((select sum(quantity_delta) from public.commitment_effects where work_id='2a000000-0000-4000-8000-000000000101' and operation_item_id='8a000000-0000-4000-8000-000000000102'),1.5::numeric,'partial cancellation removes only its unexecuted quantity');
select public.execute_financial_command(
  '2a000000-0000-4000-8000-000000000101','aa000000-0000-4000-8000-000000000122',
  '{"version":1,"type":"pay","occurredOn":"2026-09-28","sourceKind":"cash","accountId":"6a000000-0000-4000-8000-000000000101","counterpartyId":"5a000000-0000-4000-8000-000000000101","amount":"1000","allocations":[{"installmentId":"ca000000-0000-4000-8000-000000000104","amount":"1000"}]}'::jsonb
);
select throws_ok($$select public.execute_financial_command(
  '2a000000-0000-4000-8000-000000000101','aa000000-0000-4000-8000-000000000121',
  '{"version":1,"type":"cancel","occurredOn":"2026-09-28","operationId":"7a000000-0000-4000-8000-000000000102","expectedVersion":3,"reason":"Rateio excessivo","items":[{"operationItemId":"8a000000-0000-4000-8000-000000000102","quantity":"1","amountCents":"10000","obligationAdjustments":[{"installmentId":"ca000000-0000-4000-8000-000000000104","amountCents":"10000"}]}]}'::jsonb
)$$,'23514',null,'cancel cannot erase the amount of a paid installment');

select set_config('test.reverse_payment',public.execute_financial_command(
  '2a000000-0000-4000-8000-000000000101','aa000000-0000-4000-8000-000000000130',
  '{"version":1,"type":"pay","occurredOn":"2026-09-28","sourceKind":"cash","accountId":"6a000000-0000-4000-8000-000000000101","counterpartyId":"5a000000-0000-4000-8000-000000000101","amount":"2500","allocations":[{"installmentId":"ca000000-0000-4000-8000-000000000105","amount":"2500"}]}'::jsonb
)::text,true);
select set_config('test.reverse_result',public.execute_financial_command(
  '2a000000-0000-4000-8000-000000000101','aa000000-0000-4000-8000-000000000131',
  jsonb_build_object('version',1,'type','reverse','occurredOn','2026-09-28','sourceEventId',current_setting('test.reverse_payment')::jsonb->>'eventId',
    'paymentId',current_setting('test.reverse_payment')::jsonb->>'paymentId','amountCents','1000',
    'allocations',jsonb_build_array(jsonb_build_object('installmentId','ca000000-0000-4000-8000-000000000105','amountCents','1000')),
    'reason','Estorno parcial')
)::text,true);
select is((select sum(amount_cents)::text from public.payment_allocations where work_id='2a000000-0000-4000-8000-000000000101' and installment_id='ca000000-0000-4000-8000-000000000105'),'1500','partial reversal reopens installment balance');
select is((select sum(amount_cents)::text from public.cash_entries where work_id='2a000000-0000-4000-8000-000000000101' and payment_id=(current_setting('test.reverse_payment')::jsonb->>'paymentId')::uuid),'-1500','partial reversal reverses only the cash amount');
select is((select sum(amount_delta_cents)::text from public.recognition_effects where work_id='2a000000-0000-4000-8000-000000000101' and operation_item_id='8a000000-0000-4000-8000-000000000103'),'5000','payment reversal keeps recognized cost unchanged');
select throws_ok($$select public.execute_financial_command(
  '2a000000-0000-4000-8000-000000000101','aa000000-0000-4000-8000-000000000132',
  jsonb_build_object('version',1,'type','reverse','occurredOn','2026-09-28','sourceEventId',current_setting('test.reverse_payment')::jsonb->>'eventId',
    'paymentId',current_setting('test.reverse_payment')::jsonb->>'paymentId','amountCents','2000',
    'allocations',jsonb_build_array(jsonb_build_object('installmentId','ca000000-0000-4000-8000-000000000105','amountCents','2000')),
    'reason','Estorno repetido')
)$$,'23514',null,'partial amount cannot be reversed twice');

set local "request.jwt.claim.sub"='1a000000-0000-4000-8000-000000000102';
select throws_ok($$select public.execute_financial_command(
  '2a000000-0000-4000-8000-000000000101','aa000000-0000-4000-8000-000000000140',
  '{"version":1,"type":"cancel","occurredOn":"2026-09-28","operationId":"7a000000-0000-4000-8000-000000000102","expectedVersion":3,"reason":"Acesso cruzado","items":[{"operationItemId":"8a000000-0000-4000-8000-000000000102","quantity":"0.1","amountCents":"1000","obligationAdjustments":[{"installmentId":"ca000000-0000-4000-8000-000000000104","amountCents":"1000"}]}]}'::jsonb
)$$,'42501',null,'another user cannot adjust this work');

reset role;
select * from finish();
rollback;
