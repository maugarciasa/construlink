begin;

create or replace function app_private.record_supplier_delivery(p_work_id uuid, p_order_id uuid, p_key uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_hash bytea;
  v_cached jsonb;
  v_order public.supplier_orders%rowtype;
  v_operation public.operations%rowtype;
  v_item jsonb;
  v_order_item_id uuid;
  v_order_item public.supplier_order_items%rowtype;
  v_finance_items jsonb := '[]'::jsonb;
  v_finance_command jsonb;
  v_finance_result jsonb;
  v_delivery_id uuid;
  v_quantity numeric(18,6);
  v_previous_quantity numeric;
  v_recognized_cents bigint;
  v_remaining_cents numeric;
  v_expected jsonb;
  v_occurred_on date;
  v_today date;
  v_notes text;
  v_result jsonb;
  v_item_count integer;
  v_ordinal bigint;
  v_item_ids uuid[] := array[]::uuid[];
  v_quantities numeric[] := array[]::numeric[];
begin
  v_actor := app_private.purchasing_actor(p_work_id);
  if p_order_id is null or p_key is null or p_payload is null or jsonb_typeof(p_payload) is distinct from 'object'
     or (select array_agg(key order by key) from jsonb_object_keys(p_payload) as keys(key)) is distinct from array['items','notes','occurredOn']::text[]
     or jsonb_typeof(p_payload->'items') is distinct from 'array'
     or jsonb_array_length(p_payload->'items') not between 1 and 100
     or jsonb_typeof(p_payload->'notes') is distinct from 'string'
     or length(p_payload->>'notes') > 1000
     or jsonb_typeof(p_payload->'occurredOn') is distinct from 'string'
     or coalesce(p_payload->>'occurredOn','') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception using errcode='22023', message='delivery payload is invalid';
  end if;
  begin v_occurred_on := (p_payload->>'occurredOn')::date;
  exception when others then raise exception using errcode='22023', message='delivery date is invalid'; end;
  if v_occurred_on::text <> p_payload->>'occurredOn' then raise exception using errcode='22023', message='delivery date is invalid'; end if;
  v_notes := btrim(p_payload->>'notes');
  perform 1 from public.works where id=p_work_id for update;
  select (pg_catalog.now() at time zone work.timezone)::date into v_today from public.works as work where work.id=p_work_id;
  if v_occurred_on > v_today then raise exception using errcode='22023', message='delivery date cannot be in the future'; end if;
  v_hash := extensions.digest(pg_catalog.convert_to(p_payload::text,'UTF8'),'sha256');
  v_cached := app_private.find_purchasing_request(p_work_id,v_actor,p_key,'record_delivery',v_hash);
  if v_cached is not null then return v_cached; end if;
  if exists (select 1 from public.command_requests where work_id=p_work_id and actor_id=v_actor and idempotency_key=p_key) then
    raise exception using errcode='23505', message='idempotency key was already used by a financial command';
  end if;
  select * into v_order from public.supplier_orders where work_id=p_work_id and id=p_order_id;
  if not found then raise exception using errcode='23503', message='order not found in this work'; end if;
  select * into v_operation from public.operations where work_id=p_work_id and id=v_order.operation_id;
  if not found or v_operation.status <> 'confirmed' then raise exception using errcode='23514', message='order is not open for delivery'; end if;
  select count(*) into v_item_count from jsonb_array_elements(p_payload->'items');
  if v_item_count <> (select count(distinct value->>'orderItemId') from jsonb_array_elements(p_payload->'items')) then
    raise exception using errcode='22023', message='duplicate order item in delivery';
  end if;
  for v_item in select value from jsonb_array_elements(p_payload->'items') as items(value) loop
    if jsonb_typeof(v_item) is distinct from 'object'
       or (select array_agg(key order by key) from jsonb_object_keys(v_item) as keys(key)) is distinct from array['orderItemId','quantity']::text[]
       or jsonb_typeof(v_item->'orderItemId') is distinct from 'string'
       or jsonb_typeof(v_item->'quantity') is distinct from 'string'
       or coalesce(v_item->>'quantity','') !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$' then
      raise exception using errcode='22023', message='delivery item is invalid';
    end if;
    begin v_order_item_id := (v_item->>'orderItemId')::uuid;
    exception when others then raise exception using errcode='22023', message='delivery item id is invalid'; end;
    select * into v_order_item from public.supplier_order_items
    where work_id=p_work_id and order_id=p_order_id and id=v_order_item_id;
    if not found then raise exception using errcode='23503', message='delivery item not found in this order'; end if;
    v_quantity := (v_item->>'quantity')::numeric(18,6);
    if v_quantity <= 0 then raise exception using errcode='22023', message='delivery quantity must be positive'; end if;
    select coalesce(sum(effect.quantity_delta),0)::numeric into v_previous_quantity
    from public.recognition_effects as effect where effect.work_id=p_work_id and effect.operation_item_id=v_order_item.operation_item_id;
    if v_quantity > v_order_item.quantity - v_previous_quantity then
      raise exception using errcode='23514', message='delivery quantity exceeds the undelivered order balance';
    end if;
    v_recognized_cents := round((v_previous_quantity + v_quantity) * v_order_item.effective_unit_price * 100)
      - round(v_previous_quantity * v_order_item.effective_unit_price * 100);
    v_remaining_cents := round(v_order_item.quantity * v_order_item.effective_unit_price * 100)
      - round((v_previous_quantity + v_quantity) * v_order_item.effective_unit_price * 100);
    if v_recognized_cents <= 0 then
      raise exception using errcode='23514', message='delivery quantity is below one cent at the contracted unit price';
    end if;
    if v_quantity < v_order_item.quantity - v_previous_quantity and v_remaining_cents <= 0 then
      raise exception using errcode='23514', message='delivery would leave an undeliverable balance below one cent';
    end if;
    v_item_ids := array_append(v_item_ids,v_order_item.id);
    v_quantities := array_append(v_quantities,v_quantity);
    v_finance_items := v_finance_items || jsonb_build_array(jsonb_build_object('operationItemId',v_order_item.operation_item_id::text,'quantity',v_quantity::text));
  end loop;
  v_finance_command := jsonb_build_object('version',1,'type','recognize','occurredOn',v_occurred_on::text,
    'operationId',v_order.operation_id::text,'expectedVersion',v_operation.version,'items',v_finance_items);
  v_finance_result := app_private.execute_financial_command(p_work_id,p_key,v_finance_command);
  insert into public.supplier_deliveries(work_id,order_id,finance_event_id,occurred_on,notes,recognized_total_cents,created_by)
  values(p_work_id,p_order_id,(v_finance_result->>'eventId')::uuid,v_occurred_on,v_notes,
    (v_finance_result->>'recognizedAmountCents')::bigint,v_actor) returning id into v_delivery_id;
  for v_ordinal in select ordinality from jsonb_array_elements(p_payload->'items') with ordinality as items(value,ordinality) loop
    select * into v_order_item from public.supplier_order_items where work_id=p_work_id and id=v_item_ids[v_ordinal];
    select coalesce(sum(effect.quantity_delta),0)::numeric into v_previous_quantity
    from public.recognition_effects as effect where effect.work_id=p_work_id and effect.operation_item_id=v_order_item.operation_item_id
      and effect.finance_event_id <> (v_finance_result->>'eventId')::uuid;
    v_recognized_cents := round((v_previous_quantity + v_quantities[v_ordinal]) * v_order_item.effective_unit_price * 100)
      - round(v_previous_quantity * v_order_item.effective_unit_price * 100);
    insert into public.supplier_delivery_items(work_id,delivery_id,order_item_id,quantity,recognized_cents)
    values(p_work_id,v_delivery_id,v_order_item.id,v_quantities[v_ordinal],v_recognized_cents);
  end loop;
  v_result := jsonb_build_object('type','recognize','eventId',v_finance_result->>'eventId','deliveryId',v_delivery_id::text,
    'orderId',p_order_id::text,'recognizedAmountCents',v_finance_result->>'recognizedAmountCents',
    'operationVersion',v_finance_result->'operationVersion');
  insert into public.purchasing_command_requests(work_id,actor_id,idempotency_key,action,payload_hash,result)
  values(p_work_id,v_actor,p_key,'record_delivery',v_hash,v_result);
  return v_result;
end;
$$;

commit;
