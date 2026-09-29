begin;

create or replace function app_private.confirm_supplier_quote(p_work_id uuid, p_quote_id uuid, p_key uuid, p_occurred_on date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_hash bytea;
  v_payload jsonb;
  v_cached jsonb;
  v_quote public.supplier_quotes%rowtype;
  v_today date;
  v_finance_items jsonb;
  v_finance_command jsonb;
  v_finance_result jsonb;
  v_operation_item_ids jsonb;
  v_order_id uuid;
  v_item record;
  v_ordinal bigint;
  v_result jsonb;
begin
  v_actor := app_private.purchasing_actor(p_work_id);
  if p_quote_id is null or p_key is null or p_occurred_on is null then
    raise exception using errcode='22023', message='quote confirmation is invalid';
  end if;
  perform 1 from public.works where id=p_work_id for update;
  select (pg_catalog.now() at time zone work.timezone)::date into v_today from public.works as work where work.id=p_work_id;
  if p_occurred_on > v_today then raise exception using errcode='22023', message='confirmation date cannot be in the future'; end if;
  v_payload := jsonb_build_object('quoteId',p_quote_id::text,'occurredOn',p_occurred_on::text);
  v_hash := extensions.digest(pg_catalog.convert_to(v_payload::text,'UTF8'),'sha256');
  v_cached := app_private.find_purchasing_request(p_work_id,v_actor,p_key,'confirm_order',v_hash);
  if v_cached is not null then return v_cached; end if;
  if exists (select 1 from public.command_requests where work_id=p_work_id and actor_id=v_actor and idempotency_key=p_key) then
    raise exception using errcode='23505', message='idempotency key was already used by a financial command';
  end if;
  select * into v_quote from public.supplier_quotes where work_id=p_work_id and id=p_quote_id;
  if not found then raise exception using errcode='23503', message='quote not found in this work'; end if;
  if exists (select 1 from public.supplier_quote_decisions where work_id=p_work_id and quote_id=p_quote_id)
     or (v_quote.expires_on is not null and v_quote.expires_on < p_occurred_on) then
    raise exception using errcode='23514', message='quote is already decided or expired';
  end if;
  if exists (
    select 1 from public.supplier_quote_items as quote_item
    join public.scope_items as scope on scope.work_id=quote_item.work_id and scope.id=quote_item.scope_item_id
    where quote_item.work_id=p_work_id and quote_item.quote_id=p_quote_id
      and (scope.archived_at is not null or scope.name is distinct from quote_item.scope_name_snapshot
        or scope.item_type is distinct from quote_item.item_type_snapshot
        or scope.cost_domain is distinct from quote_item.cost_domain_snapshot
        or scope.unit is distinct from quote_item.unit_snapshot)
  ) then raise exception using errcode='40001', message='scope item changed since the quote; create a new quote revision'; end if;
  v_finance_items := app_private.supplier_quote_finance_items(p_work_id,p_quote_id);
  v_finance_command := jsonb_build_object(
    'version',1,'type','confirm_commitment','occurredOn',p_occurred_on::text,
    'counterpartyId',v_quote.counterparty_id::text,
    'items',(select jsonb_agg(jsonb_build_object('scopeItemId',item.value->>'scopeItemId','quantity',item.value->>'quantity','unitPrice',item.value->>'unitPrice') order by item.ordinality)
      from jsonb_array_elements(v_finance_items) with ordinality as item(value,ordinality))
  );
  v_finance_result := app_private.execute_financial_command(p_work_id,p_key,v_finance_command);
  v_operation_item_ids := v_finance_result->'operationItemIds';
  if jsonb_array_length(v_operation_item_ids) <> jsonb_array_length(v_finance_items) then
    raise exception using errcode='XX000', message='financial command returned an inconsistent item list';
  end if;
  insert into public.supplier_quote_decisions(work_id,quote_id,decision,finance_event_id,reason,decided_by)
  values(p_work_id,p_quote_id,'accepted',(v_finance_result->>'eventId')::uuid,'Cotação aprovada como pedido',v_actor);
  insert into public.supplier_orders(work_id,quote_id,finance_event_id,operation_id,confirmed_total_cents,created_by)
  values(p_work_id,p_quote_id,(v_finance_result->>'eventId')::uuid,(v_finance_result->>'operationId')::uuid,
    (v_finance_result->>'confirmedTotalCents')::bigint,v_actor) returning id into v_order_id;
  for v_item in select value, ordinality from jsonb_array_elements(v_finance_items) with ordinality as items(value,ordinality) loop
    v_ordinal := v_item.ordinality;
    insert into public.supplier_order_items(work_id,order_id,quote_item_id,operation_item_id,quantity,quoted_unit_price,effective_unit_price,gross_cents,freight_cents,discount_cents,net_cents)
    values(p_work_id,v_order_id,(v_item.value->>'quoteItemId')::uuid,(v_operation_item_ids->>((v_ordinal-1)::integer))::uuid,
      (v_item.value->>'quantity')::numeric(18,6),(v_item.value->>'quotedUnitPrice')::numeric(18,6),
      (v_item.value->>'unitPrice')::numeric(18,6),(v_item.value->>'grossCents')::bigint,
      (v_item.value->>'freightCents')::bigint,(v_item.value->>'discountCents')::bigint,(v_item.value->>'netCents')::bigint);
  end loop;
  v_result := jsonb_build_object('type','confirm_commitment','eventId',v_finance_result->>'eventId',
    'orderId',v_order_id::text,'operationId',v_finance_result->>'operationId',
    'operationItemIds',v_operation_item_ids,'confirmedTotalCents',v_finance_result->>'confirmedTotalCents',
    'operationVersion',v_finance_result->'operationVersion');
  insert into public.purchasing_command_requests(work_id,actor_id,idempotency_key,action,payload_hash,result)
  values(p_work_id,v_actor,p_key,'confirm_order',v_hash,v_result);
  return v_result;
end;
$$;

commit;
