begin;
select no_plan();
set local time zone 'America/Sao_Paulo';

insert into auth.users (id,email) values
  ('18000000-0000-4000-8000-000000000001','purchasing-owner@construlink.test'),
  ('18000000-0000-4000-8000-000000000002','purchasing-other@construlink.test');
insert into public.works (id,owner_id,name,timezone,created_by) values
  ('28000000-0000-4000-8000-000000000001','18000000-0000-4000-8000-000000000001','Compras','America/Sao_Paulo','18000000-0000-4000-8000-000000000001'),
  ('28000000-0000-4000-8000-000000000002','18000000-0000-4000-8000-000000000002','Privada','America/Sao_Paulo','18000000-0000-4000-8000-000000000002');
insert into public.categories (id,work_id,name,created_by) values
  ('38000000-0000-4000-8000-000000000001','28000000-0000-4000-8000-000000000001','Materiais','18000000-0000-4000-8000-000000000001');
insert into public.scope_items (id,work_id,name,item_type,cost_domain,category_id,unit,created_by) values
  ('48000000-0000-4000-8000-000000000001','28000000-0000-4000-8000-000000000001','Bloco','material','construction','38000000-0000-4000-8000-000000000001','un','18000000-0000-4000-8000-000000000001'),
  ('48000000-0000-4000-8000-000000000002','28000000-0000-4000-8000-000000000001','Escritura','documentation','documentation','38000000-0000-4000-8000-000000000001','un','18000000-0000-4000-8000-000000000001');
insert into public.counterparties (id,work_id,name,created_by) values
  ('58000000-0000-4000-8000-000000000001','28000000-0000-4000-8000-000000000001','Loja A','18000000-0000-4000-8000-000000000001');
insert into public.financial_accounts (id,work_id,name,account_type,created_by) values
  ('68000000-0000-4000-8000-000000000001','28000000-0000-4000-8000-000000000001','Conta de teste','checking','18000000-0000-4000-8000-000000000001');

select ok(not has_table_privilege('authenticated','public.supplier_quotes','INSERT'),'authenticated users cannot write immutable quote rows directly');
select ok(not has_table_privilege('authenticated','public.supplier_orders','UPDATE'),'authenticated users cannot change a confirmed order directly');

set local role authenticated;
set local "request.jwt.claim.sub" = '18000000-0000-4000-8000-000000000001';
select is((public.get_supplier_purchasing_workspace('28000000-0000-4000-8000-000000000001')->'quotes'), '[]'::jsonb, 'owner starts with an empty quote comparison');
select is((select count(*)::bigint from public.finance_events where work_id='28000000-0000-4000-8000-000000000001'), 0::bigint, 'empty purchasing workspace has no financial events');

select throws_ok($$select public.create_supplier_quote(
  '28000000-0000-4000-8000-000000000001','a8000000-0000-4000-8000-000000000012',
  jsonb_build_object('counterpartyId','58000000-0000-4000-8000-000000000001','title','Domínios incompatíveis','quotedOn',current_date::text,
    'expiresOn',null,'expectedDeliveryOn',null,'paymentTerms','','freightCents','0','discountCents','0',
    'items',jsonb_build_array(
      jsonb_build_object('scopeItemId','48000000-0000-4000-8000-000000000001','quantity','1','unitPrice','10.000000'),
      jsonb_build_object('scopeItemId','48000000-0000-4000-8000-000000000002','quantity','1','unitPrice','10.000000')))
)$$,'23514',null,'one quote cannot combine construction and documentation cost domains');
select is((select count(*)::bigint from public.supplier_quotes where work_id='28000000-0000-4000-8000-000000000001'),0::bigint,'rejected mixed-domain quote leaves no purchasing record');

select set_config('test.quote',public.create_supplier_quote(
  '28000000-0000-4000-8000-000000000001','a8000000-0000-4000-8000-000000000001',
  jsonb_build_object('counterpartyId','58000000-0000-4000-8000-000000000001','title','Proposta A','quotedOn',current_date::text,
    'expiresOn',null,'expectedDeliveryOn',null,'paymentTerms','Uma parcela','freightCents','100','discountCents','50',
    'items',jsonb_build_array(jsonb_build_object('scopeItemId','48000000-0000-4000-8000-000000000001','quantity','2','unitPrice','10.000000')))
)::text,true);
select set_config('test.quote_retry',public.create_supplier_quote(
  '28000000-0000-4000-8000-000000000001','a8000000-0000-4000-8000-000000000001',
  jsonb_build_object('counterpartyId','58000000-0000-4000-8000-000000000001','title','Proposta A','quotedOn',current_date::text,
    'expiresOn',null,'expectedDeliveryOn',null,'paymentTerms','Uma parcela','freightCents','100','discountCents','50',
    'items',jsonb_build_array(jsonb_build_object('scopeItemId','48000000-0000-4000-8000-000000000001','quantity','2','unitPrice','10.000000')))
)::text,true);
select is(current_setting('test.quote_retry')::jsonb->>'id',current_setting('test.quote')::jsonb->>'id','repeating a quote command returns the original revision');
select set_config('test.alternative',public.create_supplier_quote(
  '28000000-0000-4000-8000-000000000001','a8000000-0000-4000-8000-000000000002',
  jsonb_build_object('counterpartyId','58000000-0000-4000-8000-000000000001','title','Proposta B','quotedOn',current_date::text,
    'expiresOn',null,'expectedDeliveryOn',null,'paymentTerms','','freightCents','0','discountCents','0',
    'items',jsonb_build_array(jsonb_build_object('scopeItemId','48000000-0000-4000-8000-000000000001','quantity','2','unitPrice','9.500000')))
)::text,true);
select is(jsonb_array_length(public.get_supplier_purchasing_workspace('28000000-0000-4000-8000-000000000001')->'quotes'),2,'comparison retains both supplier proposals');
select is((select count(*)::bigint from public.finance_events where work_id='28000000-0000-4000-8000-000000000001'),0::bigint,'saving and comparing quotes does not create a commitment or cost');

select set_config('test.confirm',public.confirm_supplier_quote(
  '28000000-0000-4000-8000-000000000001',(current_setting('test.quote')::jsonb->>'id')::uuid,
  'a8000000-0000-4000-8000-000000000003',current_date
)::text,true);
select set_config('test.confirm_retry',public.confirm_supplier_quote(
  '28000000-0000-4000-8000-000000000001',(current_setting('test.quote')::jsonb->>'id')::uuid,
  'a8000000-0000-4000-8000-000000000003',current_date
)::text,true);
select is(current_setting('test.confirm_retry')::jsonb->>'eventId',current_setting('test.confirm')::jsonb->>'eventId','confirm retry reuses one financial commitment');
select is(current_setting('test.confirm')::jsonb->>'confirmedTotalCents','2050','freight and discount are reflected once in committed cents');
select is((select count(*)::bigint from public.finance_events where work_id='28000000-0000-4000-8000-000000000001' and type='confirm_commitment'),1::bigint,'one accepted quote creates exactly one commitment event');
select throws_ok($$select public.cancel_supplier_order_balance(
  '28000000-0000-4000-8000-000000000001',(current_setting('test.confirm')::jsonb->>'orderId')::uuid,
  'a8000000-0000-4000-8000-000000000008',current_date,'Saldo não entregue'
)$$,'23514',null,'cancellation requires open payable installments covering the balance');
select set_config('test.obligation',public.execute_financial_command(
  '28000000-0000-4000-8000-000000000001','a8000000-0000-4000-8000-000000000004',
  jsonb_build_object('version',1,'type','create_obligation','occurredOn',current_date::text,
    'operationId',current_setting('test.confirm')::jsonb->>'operationId',
    'expectedVersion',(current_setting('test.confirm')::jsonb->>'operationVersion')::integer,
    'counterpartyId','58000000-0000-4000-8000-000000000001',
    'installments',jsonb_build_array(jsonb_build_object('dueOn','2099-01-28','amount','2050')))
)::text,true);
select public.execute_financial_command(
  '28000000-0000-4000-8000-000000000001','a8000000-0000-4000-8000-000000000010',
  jsonb_build_object('version',1,'type','fund','occurredOn',current_date::text,'accountId','68000000-0000-4000-8000-000000000001',
    'amount','1025','sourceName','Aporte de teste','sourceType','own')
);
select public.execute_financial_command(
  '28000000-0000-4000-8000-000000000001','a8000000-0000-4000-8000-000000000011',
  jsonb_build_object('version',1,'type','pay','occurredOn',current_date::text,'sourceKind','cash',
    'accountId','68000000-0000-4000-8000-000000000001','counterpartyId','58000000-0000-4000-8000-000000000001',
    'amount','1025','allocations',jsonb_build_array(jsonb_build_object(
      'installmentId',(select id::text from public.installments where work_id='28000000-0000-4000-8000-000000000001'
        and obligation_id=(current_setting('test.obligation')::jsonb->>'obligationId')::uuid),'amount','1025')))
);
select set_config('test.order_item',public.get_supplier_purchasing_workspace('28000000-0000-4000-8000-000000000001')->'orders'->0->'items'->0->>'id',true);

select set_config('test.delivery',public.record_supplier_delivery(
  '28000000-0000-4000-8000-000000000001',(current_setting('test.confirm')::jsonb->>'orderId')::uuid,
  'a8000000-0000-4000-8000-000000000005',
  jsonb_build_object('occurredOn',current_date::text,'notes','Primeira parte','items',
    jsonb_build_array(jsonb_build_object('orderItemId',current_setting('test.order_item'),'quantity','1')))
)::text,true);
select set_config('test.delivery_retry',public.record_supplier_delivery(
  '28000000-0000-4000-8000-000000000001',(current_setting('test.confirm')::jsonb->>'orderId')::uuid,
  'a8000000-0000-4000-8000-000000000005',
  jsonb_build_object('occurredOn',current_date::text,'notes','Primeira parte','items',
    jsonb_build_array(jsonb_build_object('orderItemId',current_setting('test.order_item'),'quantity','1')))
)::text,true);
select is(current_setting('test.delivery_retry')::jsonb->>'eventId',current_setting('test.delivery')::jsonb->>'eventId','delivery retry reuses the recognized cost event');
select is((select sum(amount_delta_cents)::text from public.recognition_effects where work_id='28000000-0000-4000-8000-000000000001'),'1025','partial delivery recognizes exactly one half of the net order');
select is((select count(*)::bigint from public.supplier_deliveries where work_id='28000000-0000-4000-8000-000000000001'),1::bigint,'one physical delivery snapshot is stored');
select throws_ok($$select public.record_supplier_delivery(
  '28000000-0000-4000-8000-000000000001',(current_setting('test.confirm')::jsonb->>'orderId')::uuid,
  'a8000000-0000-4000-8000-000000000009',
  jsonb_build_object('occurredOn',current_date::text,'notes','Quantidade acima do saldo','items',
    jsonb_build_array(jsonb_build_object('orderItemId',current_setting('test.order_item'),'quantity','2')))
)$$,'23514',null,'delivery cannot exceed the remaining ordered quantity');
select is((select count(*)::bigint from public.supplier_deliveries where work_id='28000000-0000-4000-8000-000000000001'),1::bigint,'rejected over-delivery has no partial database effects');

select set_config('test.cancel',public.cancel_supplier_order_balance(
  '28000000-0000-4000-8000-000000000001',(current_setting('test.confirm')::jsonb->>'orderId')::uuid,
  'a8000000-0000-4000-8000-000000000006',current_date,'Fornecedor não entregará o saldo'
)::text,true);
select set_config('test.cancel_retry',public.cancel_supplier_order_balance(
  '28000000-0000-4000-8000-000000000001',(current_setting('test.confirm')::jsonb->>'orderId')::uuid,
  'a8000000-0000-4000-8000-000000000006',current_date,'Fornecedor não entregará o saldo'
)::text,true);
select is(current_setting('test.cancel_retry')::jsonb->>'eventId',current_setting('test.cancel')::jsonb->>'eventId','cancellation retry reuses one financial reversal');
select is(current_setting('test.cancel')::jsonb->>'cancelledAmountCents','1025','cancellation reverses only the undelivered commitment');
select is((select coalesce(sum(amount_delta_cents),0)::text from public.commitment_effects where work_id='28000000-0000-4000-8000-000000000001'),'1025','recognized part remains committed while the unpaid undelivered balance is removed');
select is((select coalesce(sum(amount_delta_cents),0)::text from public.recognition_effects where work_id='28000000-0000-4000-8000-000000000001'),'1025','partial payment and delivery do not duplicate recognized cost');
select is((select coalesce(sum(amount_cents),0)::text from public.payment_allocations where work_id='28000000-0000-4000-8000-000000000001'),'1025','the delivered share was partially paid before the unpaid balance was cancelled');

reset role;
set local role authenticated;
set local "request.jwt.claim.sub" = '18000000-0000-4000-8000-000000000002';
select throws_ok($$select public.get_supplier_purchasing_workspace('28000000-0000-4000-8000-000000000001')$$,'42501',null,'another owner cannot inspect quote or order data');
select throws_ok($$select public.confirm_supplier_quote('28000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','a8000000-0000-4000-8000-000000000007',current_date)$$,'42501',null,'another owner cannot accept an order');
select is((select count(*)::bigint from public.supplier_quotes where work_id='28000000-0000-4000-8000-000000000001'),0::bigint,'row-level security does not reveal another owner quotes');
reset role;

set local role anon;
select throws_ok($$select public.get_supplier_purchasing_workspace('28000000-0000-4000-8000-000000000001')$$,'42501',null,'anonymous users cannot call the purchasing workspace');
reset role;

select * from finish();
rollback;
