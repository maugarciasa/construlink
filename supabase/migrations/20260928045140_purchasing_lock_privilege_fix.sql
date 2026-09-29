begin;

-- Work-row locks serialize all purchasing commands; child-row FOR UPDATE requires broader UPDATE grants.
create or replace function app_private.create_supplier_quote(p_work_id uuid, p_key uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_hash bytea;
  v_cached jsonb;
  v_quote public.supplier_quotes%rowtype;
  v_parent public.supplier_quotes%rowtype;
  v_scope public.scope_items%rowtype;
  v_item jsonb;
  v_counterparty uuid;
  v_item_id uuid;
  v_item_count integer;
  v_cost_domain text;
  v_gross numeric := 0;
  v_freight bigint;
  v_discount bigint;
  v_quoted_on date;
  v_expires_on date;
  v_expected_on date;
  v_today date;
  v_result jsonb;
  v_revision_of uuid;
  v_allowed_keys text[];
begin
  v_actor := app_private.purchasing_actor(p_work_id);
  if p_key is null or p_payload is null or jsonb_typeof(p_payload) is distinct from 'object'
     or jsonb_typeof(p_payload->'items') is distinct from 'array'
     or jsonb_array_length(p_payload->'items') not between 1 and 100 then
    raise exception using errcode = '22023', message = 'quote payload is invalid';
  end if;
  v_allowed_keys := case when p_payload ? 'revisionOfQuoteId'
    then array['counterpartyId','discountCents','expectedDeliveryOn','expiresOn','freightCents','items','paymentTerms','quotedOn','revisionOfQuoteId','title']::text[]
    else array['counterpartyId','discountCents','expectedDeliveryOn','expiresOn','freightCents','items','paymentTerms','quotedOn','title']::text[] end;
  if (select array_agg(key order by key) from jsonb_object_keys(p_payload) as keys(key)) is distinct from v_allowed_keys
     or jsonb_typeof(p_payload->'counterpartyId') is distinct from 'string'
     or jsonb_typeof(p_payload->'title') is distinct from 'string'
     or jsonb_typeof(p_payload->'quotedOn') is distinct from 'string'
     or jsonb_typeof(p_payload->'paymentTerms') is distinct from 'string'
     or jsonb_typeof(p_payload->'freightCents') is distinct from 'string'
     or jsonb_typeof(p_payload->'discountCents') is distinct from 'string'
     or length(coalesce(p_payload->>'title','')) not between 1 and 160
     or position(chr(10) in coalesce(p_payload->>'title','')) > 0
     or length(coalesce(p_payload->>'paymentTerms','')) > 1000
     or position(chr(10) in coalesce(p_payload->>'paymentTerms','')) > 0
     or coalesce(p_payload->>'freightCents','') !~ '^(0|[1-9][0-9]{0,18})$'
     or coalesce(p_payload->>'discountCents','') !~ '^(0|[1-9][0-9]{0,18})$' then
    raise exception using errcode = '22023', message = 'quote fields are invalid';
  end if;
  if p_payload->'expiresOn' <> 'null'::jsonb and jsonb_typeof(p_payload->'expiresOn') is distinct from 'string'
     or p_payload->'expectedDeliveryOn' <> 'null'::jsonb and jsonb_typeof(p_payload->'expectedDeliveryOn') is distinct from 'string' then
    raise exception using errcode = '22023', message = 'quote dates are invalid';
  end if;
  begin
    v_counterparty := (p_payload->>'counterpartyId')::uuid;
    v_quoted_on := (p_payload->>'quotedOn')::date;
    if jsonb_typeof(p_payload->'expiresOn') = 'string' then v_expires_on := (p_payload->>'expiresOn')::date; end if;
    if jsonb_typeof(p_payload->'expectedDeliveryOn') = 'string' then v_expected_on := (p_payload->>'expectedDeliveryOn')::date; end if;
    v_freight := (p_payload->>'freightCents')::bigint;
    v_discount := (p_payload->>'discountCents')::bigint;
    if p_payload ? 'revisionOfQuoteId' then v_revision_of := (p_payload->>'revisionOfQuoteId')::uuid; end if;
  exception when others then
    raise exception using errcode = '22023', message = 'quote field values are invalid';
  end;
  if v_quoted_on::text <> p_payload->>'quotedOn'
     or (v_expires_on is not null and (v_expires_on::text <> p_payload->>'expiresOn' or v_expires_on < v_quoted_on))
     or (v_expected_on is not null and (v_expected_on::text <> p_payload->>'expectedDeliveryOn' or v_expected_on < v_quoted_on)) then
    raise exception using errcode = '22023', message = 'quote date range is invalid';
  end if;
  perform 1 from public.works where id = p_work_id for update;
  select (pg_catalog.now() at time zone work.timezone)::date into v_today from public.works as work where work.id = p_work_id;
  if v_quoted_on > v_today then raise exception using errcode = '22023', message = 'quote date cannot be in the future'; end if;
  v_hash := extensions.digest(pg_catalog.convert_to(p_payload::text, 'UTF8'), 'sha256');
  v_cached := app_private.find_purchasing_request(p_work_id, v_actor, p_key, 'create_quote', v_hash);
  if v_cached is not null then return v_cached; end if;
  if exists (select 1 from public.purchasing_command_requests where work_id=p_work_id and actor_id=v_actor and idempotency_key=p_key) then
    raise exception using errcode = '23505', message = 'idempotency key belongs to another purchasing action';
  end if;
  if exists (select 1 from public.command_requests where work_id=p_work_id and actor_id=v_actor and idempotency_key=p_key) then
    raise exception using errcode = '23505', message = 'idempotency key was already used by a financial command';
  end if;
  if not exists (select 1 from public.counterparties where work_id=p_work_id and id=v_counterparty and archived_at is null) then
    raise exception using errcode = '23503', message = 'supplier not found in this work';
  end if;
  if v_revision_of is null then
    insert into public.supplier_quotes (work_id,counterparty_id,quote_group_id,revision_number,title,quoted_on,expires_on,expected_delivery_on,payment_terms,freight_cents,discount_cents,created_by)
    values (p_work_id,v_counterparty,gen_random_uuid(),1,btrim(p_payload->>'title'),v_quoted_on,v_expires_on,v_expected_on,btrim(p_payload->>'paymentTerms'),v_freight,v_discount,v_actor)
    returning * into v_quote;
  else
    select * into v_parent from public.supplier_quotes where work_id=p_work_id and id=v_revision_of;
    if not found or v_parent.counterparty_id <> v_counterparty
       or exists (select 1 from public.supplier_quote_decisions where work_id=p_work_id and quote_id=v_parent.id)
       or exists (select 1 from public.supplier_quotes where work_id=p_work_id and supersedes_quote_id=v_parent.id) then
      raise exception using errcode = '23514', message = 'quote revision is unavailable';
    end if;
    insert into public.supplier_quotes (work_id,counterparty_id,quote_group_id,revision_number,supersedes_quote_id,title,quoted_on,expires_on,expected_delivery_on,payment_terms,freight_cents,discount_cents,created_by)
    values (p_work_id,v_counterparty,v_parent.quote_group_id,v_parent.revision_number+1,v_parent.id,btrim(p_payload->>'title'),v_quoted_on,v_expires_on,v_expected_on,btrim(p_payload->>'paymentTerms'),v_freight,v_discount,v_actor)
    returning * into v_quote;
  end if;
  select count(*) into v_item_count from jsonb_array_elements(p_payload->'items');
  if v_item_count <> (select count(distinct value->>'scopeItemId') from jsonb_array_elements(p_payload->'items')) then
    raise exception using errcode = '22023', message = 'duplicate scope item in quote';
  end if;
  for v_item in select value from jsonb_array_elements(p_payload->'items') as items(value) loop
    if jsonb_typeof(v_item) is distinct from 'object'
       or (select array_agg(key order by key) from jsonb_object_keys(v_item) as keys(key)) is distinct from array['quantity','scopeItemId','unitPrice']::text[]
       or jsonb_typeof(v_item->'scopeItemId') is distinct from 'string'
       or jsonb_typeof(v_item->'quantity') is distinct from 'string'
       or jsonb_typeof(v_item->'unitPrice') is distinct from 'string'
       or coalesce(v_item->>'quantity','') !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$'
       or coalesce(v_item->>'unitPrice','') !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$' then
      raise exception using errcode = '22023', message = 'quote item is invalid';
    end if;
    begin v_item_id := (v_item->>'scopeItemId')::uuid;
    exception when others then raise exception using errcode = '22023', message = 'scope item id is invalid'; end;
    select * into v_scope from public.scope_items where work_id=p_work_id and id=v_item_id and archived_at is null;
    if not found then raise exception using errcode = '23503', message = 'scope item not found in this work'; end if;
    if v_cost_domain is null then v_cost_domain := v_scope.cost_domain;
    elsif v_cost_domain is distinct from v_scope.cost_domain then
      raise exception using errcode = '23514', message = 'one quote cannot mix financial cost domains';
    end if;
    insert into public.supplier_quote_items (work_id,quote_id,scope_item_id,scope_name_snapshot,item_type_snapshot,cost_domain_snapshot,unit_snapshot,quantity,unit_price)
    values (p_work_id,v_quote.id,v_scope.id,v_scope.name,v_scope.item_type,v_scope.cost_domain,v_scope.unit,
      (v_item->>'quantity')::numeric(18,6),(v_item->>'unitPrice')::numeric(18,6));
  end loop;
  select coalesce(sum(line_total_cents),0)::numeric into v_gross from public.supplier_quote_items where work_id=p_work_id and quote_id=v_quote.id;
  if v_gross + v_freight > 9223372036854775807 or v_discount > v_gross + v_freight
     or v_gross + v_freight - v_discount <= 0 then
    raise exception using errcode = '23514', message = 'quote discount or total is outside supported bounds';
  end if;
  v_result := jsonb_build_object('id',v_quote.id::text,'itemCount',v_item_count,'revisionNumber',v_quote.revision_number);
  insert into public.purchasing_command_requests (work_id,actor_id,idempotency_key,action,payload_hash,result)
  values (p_work_id,v_actor,p_key,'create_quote',v_hash,v_result);
  return v_result;
end;
$$;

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
  v_item jsonb;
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
  for v_item in select ordinality as idx from jsonb_array_elements(p_payload->'items') with ordinality as items(value,ordinality) loop
    select * into v_order_item from public.supplier_order_items where work_id=p_work_id and id=v_item_ids[v_item.idx];
    select coalesce(sum(effect.quantity_delta),0)::numeric into v_previous_quantity
    from public.recognition_effects as effect where effect.work_id=p_work_id and effect.operation_item_id=v_order_item.operation_item_id
      and effect.finance_event_id <> (v_finance_result->>'eventId')::uuid;
    v_recognized_cents := round((v_previous_quantity + v_quantities[v_item.idx]) * v_order_item.effective_unit_price * 100)
      - round(v_previous_quantity * v_order_item.effective_unit_price * 100);
    insert into public.supplier_delivery_items(work_id,delivery_id,order_item_id,quantity,recognized_cents)
    values(p_work_id,v_delivery_id,v_order_item.id,v_quantities[v_item.idx],v_recognized_cents);
  end loop;
  v_result := jsonb_build_object('type','recognize','eventId',v_finance_result->>'eventId','deliveryId',v_delivery_id::text,
    'orderId',p_order_id::text,'recognizedAmountCents',v_finance_result->>'recognizedAmountCents',
    'operationVersion',v_finance_result->'operationVersion');
  insert into public.purchasing_command_requests(work_id,actor_id,idempotency_key,action,payload_hash,result)
  values(p_work_id,v_actor,p_key,'record_delivery',v_hash,v_result);
  return v_result;
end;
$$;

create or replace function app_private.cancel_supplier_order_balance(p_work_id uuid, p_order_id uuid, p_key uuid, p_occurred_on date, p_reason text)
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
  v_order public.supplier_orders%rowtype;
  v_operation public.operations%rowtype;
  v_today date;
  v_line record;
  v_installment record;
  v_quantity numeric;
  v_committed numeric;
  v_recognized numeric;
  v_amount bigint;
  v_remaining numeric;
  v_available numeric;
  v_piece numeric;
  v_prior numeric;
  v_allocated jsonb := '{}'::jsonb;
  v_adjustments jsonb;
  v_cancel_items jsonb := '[]'::jsonb;
  v_command jsonb;
  v_finance_result jsonb;
  v_result jsonb;
begin
  v_actor := app_private.purchasing_actor(p_work_id);
  if p_order_id is null or p_key is null or p_occurred_on is null or length(btrim(coalesce(p_reason,''))) not between 1 and 1000 then
    raise exception using errcode='22023', message='order cancellation is invalid';
  end if;
  v_payload := jsonb_build_object('orderId',p_order_id::text,'occurredOn',p_occurred_on::text,'reason',btrim(p_reason));
  v_hash := extensions.digest(pg_catalog.convert_to(v_payload::text,'UTF8'),'sha256');
  perform 1 from public.works where id=p_work_id for update;
  v_cached := app_private.find_purchasing_request(p_work_id,v_actor,p_key,'cancel_order',v_hash);
  if v_cached is not null then return v_cached; end if;
  if exists (select 1 from public.command_requests where work_id=p_work_id and actor_id=v_actor and idempotency_key=p_key) then
    raise exception using errcode='23505', message='idempotency key was already used by a financial command';
  end if;
  select (pg_catalog.now() at time zone work.timezone)::date into v_today from public.works as work where work.id=p_work_id;
  if p_occurred_on > v_today then raise exception using errcode='22023', message='cancellation date cannot be in the future'; end if;
  select * into v_order from public.supplier_orders where work_id=p_work_id and id=p_order_id;
  if not found then raise exception using errcode='23503', message='order not found in this work'; end if;
  select * into v_operation from public.operations where work_id=p_work_id and id=v_order.operation_id;
  if not found or v_operation.status <> 'confirmed' then raise exception using errcode='23514', message='order has no cancellable balance'; end if;
  for v_line in
    select order_item.operation_item_id, order_item.effective_unit_price,
      coalesce((select sum(effect.quantity_delta) from public.commitment_effects as effect where effect.work_id=order_item.work_id and effect.operation_item_id=order_item.operation_item_id),0)::numeric as committed_quantity,
      coalesce((select sum(effect.quantity_delta) from public.recognition_effects as effect where effect.work_id=order_item.work_id and effect.operation_item_id=order_item.operation_item_id),0)::numeric as recognized_quantity
    from public.supplier_order_items as order_item
    where order_item.work_id=p_work_id and order_item.order_id=p_order_id
    order by order_item.created_at, order_item.id
  loop
    v_quantity := v_line.committed_quantity - v_line.recognized_quantity;
    if v_quantity <= 0 then continue; end if;
    v_amount := round(v_quantity * v_line.effective_unit_price * 100)::bigint;
    if v_amount <= 0 then raise exception using errcode='23514', message='order balance is below one cent'; end if;
    v_remaining := v_amount;
    v_adjustments := '[]'::jsonb;
    for v_installment in
      select installment.id, installment.original_amount_cents::numeric
        + coalesce((select sum(adjustment.amount_delta_cents) from public.installment_adjustments as adjustment where adjustment.work_id=installment.work_id and adjustment.installment_id=installment.id),0)
        - coalesce((select sum(allocation.amount_cents) from public.payment_allocations as allocation where allocation.work_id=installment.work_id and allocation.installment_id=installment.id),0) as open_cents
      from public.installments as installment join public.obligations as obligation
        on obligation.work_id=installment.work_id and obligation.id=installment.obligation_id
      where obligation.work_id=p_work_id and obligation.operation_id=v_order.operation_id
      order by installment.due_on, installment.installment_number, installment.id
    loop
      v_prior := coalesce((v_allocated->>v_installment.id::text)::numeric,0);
      v_available := v_installment.open_cents - v_prior;
      if v_available <= 0 or v_remaining <= 0 then continue; end if;
      v_piece := least(v_available,v_remaining);
      v_adjustments := v_adjustments || jsonb_build_array(jsonb_build_object('installmentId',v_installment.id::text,'amountCents',v_piece::bigint::text));
      v_allocated := jsonb_set(v_allocated,array[v_installment.id::text],to_jsonb(v_prior+v_piece),true);
      v_remaining := v_remaining - v_piece;
    end loop;
    if v_remaining > 0 then
      raise exception using errcode='23514', message='unpaid installments do not cover the cancellable order balance';
    end if;
    v_cancel_items := v_cancel_items || jsonb_build_array(jsonb_build_object(
      'operationItemId',v_line.operation_item_id::text,'quantity',v_quantity::text,
      'amountCents',v_amount::text,'obligationAdjustments',v_adjustments));
  end loop;
  if jsonb_array_length(v_cancel_items)=0 then raise exception using errcode='23514', message='order has no undelivered balance'; end if;
  v_command := jsonb_build_object('version',1,'type','cancel','occurredOn',p_occurred_on::text,
    'operationId',v_order.operation_id::text,'expectedVersion',v_operation.version,
    'reason',btrim(p_reason),'items',v_cancel_items);
  v_finance_result := app_private.execute_financial_command(p_work_id,p_key,v_command);
  v_result := jsonb_build_object('type','cancel','eventId',v_finance_result->>'eventId','orderId',p_order_id::text,
    'operationId',v_finance_result->>'operationId','cancelledAmountCents',v_finance_result->>'adjustedAmountCents',
    'operationVersion',v_finance_result->'operationVersion');
  insert into public.purchasing_command_requests(work_id,actor_id,idempotency_key,action,payload_hash,result)
  values(p_work_id,v_actor,p_key,'cancel_order',v_hash,v_result);
  return v_result;
end;
$$;

commit;
