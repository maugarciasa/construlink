begin;

-- ============================================================================
-- 1. Deterministic Tie-Breaking in app_private.allocate_quote_adjustment
-- ============================================================================
create or replace function app_private.allocate_quote_adjustment(p_work_id uuid, p_quote_id uuid, p_amount bigint, p_kind text)
returns table (quote_item_id uuid, allocated_cents bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_weight_total numeric;
begin
  if p_amount < 0 or p_kind not in ('freight', 'discount') then
    raise exception using errcode = '22023', message = 'quote adjustment is invalid';
  end if;
  if p_kind = 'freight' then
    select sum(item.line_total_cents::numeric) into v_weight_total
    from public.supplier_quote_items as item where item.work_id=p_work_id and item.quote_id=p_quote_id;
  else
    if p_amount > (
      select coalesce(sum(item.line_total_cents), 0) + quote.freight_cents
      from public.supplier_quotes as quote
      left join public.supplier_quote_items as item on item.work_id = quote.work_id and item.quote_id = quote.id
      where quote.work_id = p_work_id and quote.id = p_quote_id
      group by quote.freight_cents
    ) then
      raise exception using errcode = '23514', message = 'discount exceeds quote subtotal with freight';
    end if;
    select sum(item.line_total_cents::numeric + coalesce(freight.allocated_cents, 0)) into v_weight_total
    from public.supplier_quote_items as item
    join app_private.allocate_quote_adjustment(p_work_id,p_quote_id,
      (select quote.freight_cents from public.supplier_quotes as quote where quote.work_id=p_work_id and quote.id=p_quote_id),'freight') as freight
      on freight.quote_item_id=item.id
    where item.work_id=p_work_id and item.quote_id=p_quote_id;
  end if;
  if v_weight_total is null or v_weight_total <= 0 then
    raise exception using errcode = '23514', message = 'quote has no eligible item value';
  end if;
  if p_kind = 'freight' then
    return query
    with weighted as (
      select item.id, item.line_total_cents::numeric as weight, item.created_at, item.scope_item_id
      from public.supplier_quote_items as item
      where item.work_id=p_work_id and item.quote_id=p_quote_id
    ), apportioned as (
      select weighted.*,floor(p_amount::numeric*weighted.weight/v_weight_total)::bigint as base_cents,
        mod(p_amount::numeric*weighted.weight,v_weight_total) as remainder from weighted
    ), ranked as (
      select apportioned.*,p_amount-sum(base_cents) over () as remainder_cents,
        row_number() over(order by remainder desc,scope_item_id,created_at,id) as remainder_rank from apportioned
    )
    select ranked.id,ranked.base_cents+case when ranked.remainder_rank<=ranked.remainder_cents then 1 else 0 end
    from ranked order by ranked.created_at,ranked.id;
  else
    return query
    with freight as (
      select * from app_private.allocate_quote_adjustment(p_work_id,p_quote_id,
        (select quote.freight_cents from public.supplier_quotes as quote where quote.work_id=p_work_id and quote.id=p_quote_id),'freight')
    ), weighted as (
      select item.id,item.line_total_cents::numeric+freight.allocated_cents as weight,item.created_at,item.scope_item_id
      from public.supplier_quote_items as item
      join freight on freight.quote_item_id=item.id
      where item.work_id=p_work_id and item.quote_id=p_quote_id
    ), apportioned as (
      select weighted.*,floor(p_amount::numeric*weighted.weight/v_weight_total)::bigint as base_cents,
        mod(p_amount::numeric*weighted.weight,v_weight_total) as remainder from weighted
    ), ranked as (
      select apportioned.*,p_amount-sum(base_cents) over () as remainder_cents,
        row_number() over(order by remainder desc,scope_item_id,created_at,id) as remainder_rank from apportioned
    )
    select ranked.id,ranked.base_cents+case when ranked.remainder_rank<=ranked.remainder_cents then 1 else 0 end
    from ranked order by ranked.created_at,ranked.id;
  end if;
end;
$$;

alter function app_private.allocate_quote_adjustment(uuid,uuid,bigint,text) owner to construlink_finance_executor;
revoke all on function app_private.allocate_quote_adjustment(uuid,uuid,bigint,text) from public, anon, authenticated;
grant execute on function app_private.allocate_quote_adjustment(uuid,uuid,bigint,text) to postgres;

-- ============================================================================
-- 2. Precision & Exact Balance in app_private.cancel_supplier_order_balance
-- ============================================================================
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
      coalesce((select sum(effect.amount_delta_cents) from public.commitment_effects as effect where effect.work_id=order_item.work_id and effect.operation_item_id=order_item.operation_item_id),0)::bigint as committed_amount,
      coalesce((select sum(effect.quantity_delta) from public.recognition_effects as effect where effect.work_id=order_item.work_id and effect.operation_item_id=order_item.operation_item_id),0)::numeric as recognized_quantity,
      coalesce((select sum(effect.amount_delta_cents) from public.recognition_effects as effect where effect.work_id=order_item.work_id and effect.operation_item_id=order_item.operation_item_id),0)::bigint as recognized_amount
    from public.supplier_order_items as order_item
    where order_item.work_id=p_work_id and order_item.order_id=p_order_id
    order by order_item.created_at, order_item.id
  loop
    v_quantity := v_line.committed_quantity - v_line.recognized_quantity;
    if v_quantity <= 0 then continue; end if;
    v_amount := (v_line.committed_amount - v_line.recognized_amount)::bigint;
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

alter function app_private.cancel_supplier_order_balance(uuid,uuid,uuid,date,text) owner to construlink_finance_executor;
revoke all on function app_private.cancel_supplier_order_balance(uuid,uuid,uuid,date,text) from public, anon;
grant execute on function app_private.cancel_supplier_order_balance(uuid,uuid,uuid,date,text) to construlink_finance_executor, postgres;

-- ============================================================================
-- 3. Overconsumption Prevention in approve_professional_measurement
-- ============================================================================
create or replace function public.approve_professional_measurement(
  p_work_id uuid, p_measurement_id uuid, p_expected_revision integer, p_due_on date, p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_measurement public.professional_measurements%rowtype;
  v_contract public.professional_contracts%rowtype;
  v_version public.professional_contract_versions%rowtype;
  v_amount numeric;
  v_items jsonb;
  v_command jsonb;
  v_result jsonb;
  v_event_id uuid;
  v_operation_id uuid;
  v_obligation_id uuid;
  v_ml record;
  v_already_approved numeric;
begin
  if v_actor is null or p_work_id is null or not coalesce(public.owns_work(p_work_id),false) then
    raise exception using errcode='42501', message='work not found';
  end if;
  if p_idempotency_key is null or p_due_on is null then raise exception using errcode='22023', message='idempotency key and explicit payment due date are required'; end if;
  perform 1 from public.works where id=p_work_id for update;
  select * into v_measurement from public.professional_measurements
  where work_id=p_work_id and id=p_measurement_id for update;
  if not found then raise exception using errcode='23503', message='measurement not found'; end if;
  if p_due_on < v_measurement.measured_on then
    raise exception using errcode='22023', message='payment due date cannot precede measurement date';
  end if;
  if v_measurement.status in ('approved','cancelled') and v_measurement.approval_key=p_idempotency_key then
    if p_expected_revision is distinct from v_measurement.revision or p_due_on is distinct from v_measurement.due_on then
      raise exception using errcode='23505', message='approval idempotency key was reused with different values';
    end if;
    return jsonb_build_object('measurementId',v_measurement.id::text,'status',v_measurement.status,
      'eventId',v_measurement.approval_event_id::text,'operationId',v_measurement.operation_id::text,
      'obligationId',v_measurement.obligation_id::text,'amountCents',v_measurement.amount_cents::text);
  end if;
  if v_measurement.status <> 'draft' then raise exception using errcode='23514', message='measurement is not an approvable draft'; end if;
  if v_measurement.revision <> p_expected_revision then raise exception using errcode='40001', message='measurement draft changed; reload before approval'; end if;
  select * into v_contract from public.professional_contracts where work_id=p_work_id and id=v_measurement.contract_id for update;
  select * into v_version from public.professional_contract_versions where work_id=p_work_id and id=v_measurement.contract_version_id;
  if v_contract.status <> 'active' or v_contract.current_version_number <> v_version.version_number
     or v_version.payment_trigger <> 'approved_measurement' then
    raise exception using errcode='40001', message='active contract version or supported payment trigger not found';
  end if;

  -- Validate that measurement lines do not exceed remaining contracted quantity
  for v_ml in
    select ml.quantity, line.contracted_quantity, line.line_key
    from public.professional_measurement_lines ml
    join public.professional_contract_lines line on line.work_id = ml.work_id and line.id = ml.contract_line_id
    where ml.work_id = p_work_id and ml.measurement_id = p_measurement_id
  loop
    select coalesce(sum(other_ml.quantity), 0)::numeric into v_already_approved
    from public.professional_measurement_lines other_ml
    join public.professional_measurements other_m on other_m.work_id = other_ml.work_id and other_m.id = other_ml.measurement_id
    join public.professional_contract_lines other_line on other_line.work_id = other_ml.work_id and other_line.id = other_ml.contract_line_id
    where other_ml.work_id = p_work_id
      and other_m.contract_id = v_contract.id
      and other_m.status = 'approved'
      and other_m.id <> p_measurement_id
      and other_line.line_key = v_ml.line_key;

    if v_ml.quantity + v_already_approved > v_ml.contracted_quantity then
      raise exception using errcode = '23514', message = 'measurement exceeds the remaining contract line quantity';
    end if;
  end loop;

  select sum(round(ml.quantity * line.unit_price * 100))::numeric,
    jsonb_agg(jsonb_build_object('scopeItemId',line.scope_item_id::text,'quantity',ml.quantity::text,
      'unitPrice',line.unit_price::text,'recognizedQuantity',ml.quantity::text) order by line.scope_item_id)
  into v_amount,v_items
  from public.professional_measurement_lines as ml
  join public.professional_contract_lines as line on line.work_id=ml.work_id and line.id=ml.contract_line_id
  where ml.work_id=p_work_id and ml.measurement_id=p_measurement_id;
  if v_amount is null or v_amount <= 0 or v_amount > 9223372036854775807 then
    raise exception using errcode='23514', message='measurement total must fit positive signed cents';
  end if;
  if exists (select 1 from public.professional_measurement_lines ml
    join public.professional_contract_lines line on line.work_id=ml.work_id and line.id=ml.contract_line_id
    where ml.work_id=p_work_id and ml.measurement_id=p_measurement_id
      and round(ml.quantity * line.unit_price * 100) <= 0) then
    raise exception using errcode='23514', message='each accepted line must recognize at least one cent';
  end if;
  v_command := jsonb_build_object(
    'version',1,'type','record_expense','occurredOn',v_measurement.measured_on::text,
    'counterpartyId',(select c.counterparty_id::text from public.professional_contracts c where c.work_id=p_work_id and c.id=v_contract.id),
    'description','Medição profissional · ' || (select cp.name from public.counterparties cp where cp.work_id=p_work_id and cp.id=v_contract.counterparty_id),
    'totalAmountCents',v_amount::text,'items',v_items,
    'installments',jsonb_build_array(jsonb_build_object('dueOn',p_due_on::text,'amount',v_amount::text))
  );
  v_result := public.execute_financial_command(p_work_id,p_idempotency_key,v_command);
  v_event_id := (v_result->>'eventId')::uuid;
  v_operation_id := (v_result->>'operationId')::uuid;
  v_obligation_id := (v_result->>'obligationId')::uuid;
  update public.professional_measurements set status='approved',due_on=p_due_on,amount_cents=v_amount::bigint,
    operation_id=v_operation_id,obligation_id=v_obligation_id,approval_event_id=v_event_id,approval_key=p_idempotency_key,
    approved_by=v_actor,approved_at=now(),updated_at=now()
  where work_id=p_work_id and id=p_measurement_id;
  return jsonb_build_object('measurementId',p_measurement_id::text,'status','approved','eventId',v_event_id::text,
    'operationId',v_operation_id::text,'obligationId',v_obligation_id::text,'amountCents',v_amount::text);
end;
$$;

alter function public.approve_professional_measurement(uuid,uuid,integer,date,uuid) owner to postgres;
revoke all on function public.approve_professional_measurement(uuid,uuid,integer,date,uuid) from public,anon;
grant execute on function public.approve_professional_measurement(uuid,uuid,integer,date,uuid) to authenticated;

-- ============================================================================
-- 4. Reversal of apply_credit in app_private.execute_financial_adjustment_command
-- ============================================================================
create or replace function app_private.execute_financial_adjustment_command(
  p_work_id uuid,
  p_key uuid,
  p_command jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid;
  v_type text;
  v_hash bytea;
  v_request public.command_requests%rowtype;
  v_source public.finance_events%rowtype;
  v_event_id uuid;
  v_source_event_id uuid;
  v_operation public.operations%rowtype;
  v_item public.operation_items%rowtype;
  v_obligation public.obligations%rowtype;
  v_installment public.installments%rowtype;
  v_payment public.payments%rowtype;
  v_claim public.supplier_credit_claims%rowtype;
  v_credit public.supplier_credit_effects%rowtype;
  v_account public.financial_accounts%rowtype;
  v_item_record jsonb;
  v_alloc_record jsonb;
  v_result jsonb;
  v_reason text;
  v_date_text text;
  v_today date;
  v_date date;
  v_quantity numeric(18,6);
  v_committed_quantity numeric;
  v_recognized_quantity numeric;
  v_committed_amount numeric;
  v_recognized_amount numeric;
  v_amount bigint;
  v_line_amount bigint;
  v_expected_amount bigint;
  v_total numeric := 0;
  v_allocated numeric;
  v_credit_total numeric;
  v_open numeric;
  v_available numeric;
  v_decided numeric;
  v_claim_id uuid;
  v_payment_id uuid;
  v_credit_effect_id uuid;
  v_cash_account_id uuid;
  v_operation_version integer;
  v_operation_item_id uuid;
  v_installment_id uuid;
  v_status text;
  v_mode text;
  v_claim_ids uuid[] := array[]::uuid[];
  v_accepted_credit numeric := 0;
begin
  v_actor_id := public.current_actor_id();
  if v_actor_id is null or p_work_id is null or p_key is null
     or not coalesce(public.owns_work(p_work_id), false) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  perform 1 from public.works where id = p_work_id for update;
  if not found then raise exception using errcode = '42501', message = 'work not found'; end if;

  if p_command is null or jsonb_typeof(p_command) is distinct from 'object'
     or jsonb_typeof(p_command->'version') is distinct from 'number'
     or p_command->>'version' is distinct from '1'
     or jsonb_typeof(p_command->'type') is distinct from 'string' then
    raise exception using errcode = '22023', message = 'financial command envelope is invalid';
  end if;
  v_type := p_command->>'type';
  if v_type not in ('adjust', 'cancel', 'return', 'refund', 'reverse') then
    raise exception using errcode = '22023', message = 'adjustment command type is not available';
  end if;
  v_hash := extensions.digest(pg_catalog.convert_to(p_command::text, 'UTF8'), 'sha256');
  select * into v_request from public.command_requests
  where work_id = p_work_id and actor_id = v_actor_id and idempotency_key = p_key;
  if found then
    if v_request.payload_hash is distinct from v_hash then
      raise exception using errcode = '23505', message = 'idempotency key was already used with another payload';
    end if;
    return v_request.result;
  end if;

  v_date_text := p_command->>'occurredOn';
  if jsonb_typeof(p_command->'occurredOn') is distinct from 'string'
     or coalesce(v_date_text, '') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception using errcode = '22023', message = 'occurredOn must be a valid civil date';
  end if;
  begin
    v_date := v_date_text::date;
    select (pg_catalog.now() at time zone work.timezone)::date into v_today
    from public.works as work where work.id = p_work_id;
  exception when others then
    raise exception using errcode = '22023', message = 'occurredOn or work timezone is invalid';
  end;
  if v_date::text <> v_date_text or v_date > v_today then
    raise exception using errcode = '22023', message = 'occurredOn must be a valid non-future date';
  end if;
  v_reason := btrim(coalesce(p_command->>'reason', ''));
  if length(v_reason) not between 1 and 1000 then
    raise exception using errcode = '22023', message = 'reason is required';
  end if;

  if v_type in ('cancel', 'return') or (v_type = 'adjust' and p_command->>'mode' = 'discount') then
    v_mode := coalesce(p_command->>'mode', v_type);
    if v_type in ('cancel','return') then
      if v_type = 'cancel' and
         (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
           is distinct from array['expectedVersion','items','occurredOn','operationId','reason','type','version']::text[] then
        raise exception using errcode = '22023', message = 'adjustment command fields are invalid';
      elsif v_type = 'return' and
         (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
           is distinct from array['creditStatus','expectedVersion','items','occurredOn','operationId','reason','type','version']::text[] then
        raise exception using errcode = '22023', message = 'adjustment command fields are invalid';
      end if;
    else
      if (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
           is distinct from array['expectedVersion','items','mode','occurredOn','operationId','reason','type','version']::text[] then
        raise exception using errcode = '22023', message = 'discount command fields are invalid';
      end if;
    end if;
    if jsonb_typeof(p_command->'items') is distinct from 'array'
       or jsonb_array_length(p_command->'items') < 1
       or jsonb_array_length(p_command->'items') > 100 then
      raise exception using errcode = '22023', message = 'adjustment items must be a non-empty array';
    end if;
    if (select count(*) from jsonb_array_elements(p_command->'items'))
       <> (select count(distinct value->>'operationItemId') from jsonb_array_elements(p_command->'items')) then
      raise exception using errcode = '22023', message = 'duplicate operation items are not allowed';
    end if;
    v_operation_item_id := null;
    begin
      v_operation_item_id := (p_command->>'operationId')::uuid;
      v_operation_version := (p_command->>'expectedVersion')::integer;
    exception when others then
      raise exception using errcode = '22023', message = 'operation identity or version is invalid';
    end;
    select * into v_operation from public.operations
    where work_id = p_work_id and id = v_operation_item_id for update;
    if not found or v_operation.status <> 'confirmed' then
      raise exception using errcode = '23503', message = 'confirmed operation not found in this work';
    end if;
    if v_operation.version is distinct from v_operation_version then
      raise exception using errcode = '40001', message = 'operation changed; reload before adjusting';
    end if;
    if v_operation.discount_cents > 0 and v_type in ('cancel','return','adjust') then
      raise exception using errcode='23514', message='aggregate operation discount has no item-level rateio';
    end if;
    if v_operation.freight_cents > 0 and v_type = 'cancel' then
      raise exception using errcode='23514', message='cancellation with aggregate freight has no safe item-level rateio';
    end if;
    if v_operation.version = 2147483647 then
      raise exception using errcode = '22003', message = 'operation version exceeds supported range';
    end if;
    if v_type='return' and coalesce(p_command->>'creditStatus','') not in ('claimed','accepted') then
      raise exception using errcode='22023', message='creditStatus must be claimed or accepted';
    end if;
    v_type := case when v_mode = 'discount' then 'adjust' else v_type end;
    insert into public.finance_events (work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
    values (p_work_id, v_actor_id, v_type, v_date, v_reason, p_key, 1)
    returning id into v_event_id;

    for v_item_record in select value from jsonb_array_elements(p_command->'items') as rows(value) loop
      if v_type = 'cancel' then
        if jsonb_typeof(v_item_record) is distinct from 'object'
           or (select array_agg(key order by key) from jsonb_object_keys(v_item_record) as keys(key))
              is distinct from array['amountCents','obligationAdjustments','operationItemId','quantity']::text[] then
          raise exception using errcode = '22023', message = 'cancel item is invalid';
        end if;
      elsif v_type = 'return' then
        if jsonb_typeof(v_item_record) is distinct from 'object'
           or (select array_agg(key order by key) from jsonb_object_keys(v_item_record) as keys(key))
              is distinct from array['amountCents','creditAllocations','obligationAdjustments','operationItemId','quantity']::text[] then
          raise exception using errcode = '22023', message = 'return item is invalid';
        end if;
      else
        if jsonb_typeof(v_item_record) is distinct from 'object'
           or (select array_agg(key order by key) from jsonb_object_keys(v_item_record) as keys(key))
              is distinct from array['amountCents','creditAllocations','obligationAdjustments','operationItemId']::text[] then
          raise exception using errcode = '22023', message = 'discount item is invalid';
        end if;
      end if;
      if jsonb_typeof(v_item_record->'operationItemId') is distinct from 'string'
         or jsonb_typeof(v_item_record->'amountCents') is distinct from 'string'
         or coalesce(v_item_record->>'amountCents','') !~ '^[1-9][0-9]*$'
         or jsonb_typeof(v_item_record->'obligationAdjustments') is distinct from 'array'
         or (v_type <> 'cancel' and jsonb_typeof(v_item_record->'creditAllocations') is distinct from 'array') then
        raise exception using errcode = '22023', message = 'adjustment item values are invalid';
      end if;
      begin
        v_operation_item_id := (v_item_record->>'operationItemId')::uuid;
        v_line_amount := (v_item_record->>'amountCents')::bigint;
        if v_type <> 'adjust' then v_quantity := (v_item_record->>'quantity')::numeric(18,6); end if;
      exception when others then
        raise exception using errcode = '22023', message = 'adjustment item values are invalid';
      end;
      if v_line_amount <= 0 or (v_type <> 'adjust' and v_quantity <= 0) then
        raise exception using errcode = '22023', message = 'adjustment amount and quantity must be positive';
      end if;
      select * into v_item from public.operation_items
      where work_id = p_work_id and id = v_operation_item_id and operation_id = v_operation.id;
      if not found then raise exception using errcode = '23503', message = 'operation item not found in this commitment'; end if;
      select coalesce(sum(quantity_delta), 0)::numeric, coalesce(sum(amount_delta_cents), 0)::numeric
        into v_committed_quantity, v_committed_amount from public.commitment_effects
      where work_id = p_work_id and operation_item_id = v_item.id;
      select coalesce(sum(quantity_delta), 0)::numeric, coalesce(sum(amount_delta_cents), 0)::numeric
        into v_recognized_quantity, v_recognized_amount from public.recognition_effects
      where work_id = p_work_id and operation_item_id = v_item.id;
      if v_type = 'cancel' then
        if v_quantity > v_committed_quantity - v_recognized_quantity then
          raise exception using errcode = '23514', message = 'cancel can only remove unrecognized commitment quantity';
        end if;
        v_expected_amount := (v_committed_amount - v_recognized_amount)
          - pg_catalog.round((v_committed_quantity - v_recognized_quantity - v_quantity) * v_item.unit_price * 100);
      elsif v_type = 'return' then
        if v_quantity > v_recognized_quantity or v_quantity > v_committed_quantity then
          raise exception using errcode = '23514', message = 'return quantity exceeds accepted received quantity';
        end if;
        if exists (select 1 from public.recognition_effects where work_id = p_work_id
                   and operation_item_id = v_item.id and quantity_delta = 0) then
          raise exception using errcode = '23514', message = 'return after a price discount needs an explicit item valuation';
        end if;
        v_expected_amount := pg_catalog.round(v_recognized_quantity * v_item.unit_price * 100)
          - pg_catalog.round((v_recognized_quantity - v_quantity) * v_item.unit_price * 100);
      else
        if v_line_amount > v_recognized_amount or v_line_amount > v_committed_amount then
          raise exception using errcode = '23514', message = 'discount exceeds recognized cost or commitment';
        end if;
        v_expected_amount := v_line_amount;
      end if;
      if v_line_amount is distinct from v_expected_amount or v_expected_amount <= 0 then
        raise exception using errcode = '23514', message = 'item cents do not match the deterministic item amount';
      end if;
      if jsonb_typeof(v_item_record->'obligationAdjustments') is distinct from 'array' then
        raise exception using errcode = '22023', message = 'obligationAdjustments must be an array';
      end if;
      v_allocated := 0;
      if (select count(*) from jsonb_array_elements(v_item_record->'obligationAdjustments'))
         <> (select count(distinct value->>'installmentId') from jsonb_array_elements(v_item_record->'obligationAdjustments')) then
        raise exception using errcode='22023', message='duplicate installment allocations are not allowed';
      end if;
      for v_alloc_record in select value from jsonb_array_elements(v_item_record->'obligationAdjustments') as rows(value) loop
        if jsonb_typeof(v_alloc_record) is distinct from 'object'
           or (select array_agg(key order by key) from jsonb_object_keys(v_alloc_record) as keys(key))
              is distinct from array['amountCents','installmentId']::text[]
           or jsonb_typeof(v_alloc_record->'installmentId') is distinct from 'string'
           or jsonb_typeof(v_alloc_record->'amountCents') is distinct from 'string'
           or coalesce(v_alloc_record->>'amountCents','') !~ '^[1-9][0-9]*$' then
          raise exception using errcode = '22023', message = 'installment adjustment allocation is invalid';
        end if;
        begin
          v_installment_id := (v_alloc_record->>'installmentId')::uuid;
          v_amount := (v_alloc_record->>'amountCents')::bigint;
        exception when others then
          raise exception using errcode = '22023', message = 'installment adjustment allocation is invalid';
        end;
        select installment.* into v_installment
        from public.installments as installment join public.obligations as obligation
          on obligation.work_id = installment.work_id and obligation.id = installment.obligation_id
        where installment.work_id = p_work_id and installment.id = v_installment_id
          and obligation.operation_id = v_operation.id;
        if not found then raise exception using errcode = '23503', message = 'installment is not for this operation'; end if;
        select coalesce(sum(amount_delta_cents), 0)::numeric into v_total
        from public.installment_adjustments where work_id = p_work_id and installment_id = v_installment.id;
        select coalesce(sum(amount_cents), 0)::numeric into v_open
        from public.payment_allocations where work_id = p_work_id and installment_id = v_installment.id;
        v_open := v_installment.original_amount_cents + v_total - v_open;
        if v_amount > v_open then raise exception using errcode = '23514', message = 'adjustment exceeds unpaid installment balance'; end if;
        v_allocated := v_allocated + v_amount;
      end loop;
      v_credit_total := 0;
      if v_type <> 'cancel' then
        if (select count(*) from jsonb_array_elements(v_item_record->'creditAllocations'))
           <> (select count(distinct value->>'paymentId') from jsonb_array_elements(v_item_record->'creditAllocations')) then
          raise exception using errcode='22023', message='duplicate source payment allocations are not allowed';
        end if;
        for v_alloc_record in select value from jsonb_array_elements(v_item_record->'creditAllocations') as rows(value) loop
          if jsonb_typeof(v_alloc_record) is distinct from 'object'
             or (select array_agg(key order by key) from jsonb_object_keys(v_alloc_record) as keys(key))
               is distinct from array['amountCents','paymentId']::text[]
             or jsonb_typeof(v_alloc_record->'paymentId') is distinct from 'string'
             or jsonb_typeof(v_alloc_record->'amountCents') is distinct from 'string'
             or coalesce(v_alloc_record->>'amountCents','') !~ '^[1-9][0-9]*$' then
            raise exception using errcode='22023', message='credit allocation is invalid';
          end if;
          v_credit_total := v_credit_total + (v_alloc_record->>'amountCents')::numeric;
        end loop;
      end if;
      if v_type = 'cancel' and v_allocated <> v_expected_amount then
        raise exception using errcode = '23514', message = 'cancel must allocate its full amount to open installments';
      end if;
      if v_type in ('return','adjust') and v_allocated + v_credit_total <> v_line_amount then
        raise exception using errcode='23514', message='open installment and paid credit allocations must equal the item adjustment';
      end if;
    end loop;

    for v_item_record in
      select jsonb_build_object('installmentId', item.value->>'installmentId', 'amountCents', sum((item.value->>'amountCents')::numeric)::text) as value
      from jsonb_array_elements(p_command->'items') as lines(value)
      cross join lateral jsonb_array_elements(lines.value->'obligationAdjustments') as item(value)
      group by item.value->>'installmentId'
    loop
      v_installment_id := (v_item_record->>'installmentId')::uuid;
      v_amount := (v_item_record->>'amountCents')::bigint;
      select installment.* into v_installment from public.installments as installment
      join public.obligations as obligation on obligation.work_id=installment.work_id and obligation.id=installment.obligation_id
      where installment.work_id=p_work_id and installment.id=v_installment_id and obligation.operation_id=v_operation.id;
      if not found then raise exception using errcode='23503', message='installment is not for this operation'; end if;
      select coalesce(sum(amount_delta_cents),0)::numeric into v_allocated from public.installment_adjustments
        where work_id=p_work_id and installment_id=v_installment.id;
      select coalesce(sum(amount_cents),0)::numeric into v_open from public.payment_allocations
        where work_id=p_work_id and installment_id=v_installment.id;
      if v_amount > v_installment.original_amount_cents + v_allocated - v_open then
        raise exception using errcode='23514', message='combined item adjustments exceed unpaid installment balance';
      end if;
    end loop;
    for v_item_record in
      select jsonb_build_object('paymentId', credit.value->>'paymentId', 'amountCents', sum((credit.value->>'amountCents')::numeric)::text) as value
      from jsonb_array_elements(p_command->'items') as lines(value)
      cross join lateral jsonb_array_elements(coalesce(lines.value->'creditAllocations','[]'::jsonb)) as credit(value)
      group by credit.value->>'paymentId'
    loop
      v_payment_id := (v_item_record->>'paymentId')::uuid;
      v_amount := (v_item_record->>'amountCents')::bigint;
      select payment.* into v_payment from public.payments as payment
      where payment.work_id=p_work_id and payment.id=v_payment_id and payment.counterparty_id=v_operation.counterparty_id;
      if not found then raise exception using errcode='23503', message='credit source payment is not for this operation supplier'; end if;
      select coalesce(sum(allocation.amount_cents),0)::numeric into v_available
      from public.payment_allocations as allocation join public.installments as installment
        on installment.work_id=allocation.work_id and installment.id=allocation.installment_id
      join public.obligations as obligation on obligation.work_id=installment.work_id and obligation.id=installment.obligation_id
      where allocation.work_id=p_work_id and allocation.payment_id=v_payment.id and obligation.operation_id=v_operation.id;
      select coalesce(sum(claim.amount_cents),0)::numeric into v_decided
      from public.supplier_credit_claims as claim
      where claim.work_id=p_work_id and claim.payment_id=v_payment.id and claim.operation_id=v_operation.id;
      if v_amount > v_available - v_decided then
        raise exception using errcode='23514', message='credit claim exceeds unreversed paid amount';
      end if;
    end loop;

    perform pg_catalog.set_config('construlink.operation_version_update', 'on', true);
    update public.operations set version=version+1
      where work_id=p_work_id and id=v_operation.id and version=v_operation_version
      returning version into v_operation_version;
    perform pg_catalog.set_config('construlink.operation_version_update', 'off', true);
    if not found then raise exception using errcode='40001', message='operation changed while adjusting'; end if;
    v_total := 0;
    for v_item_record in select value from jsonb_array_elements(p_command->'items') as rows(value) loop
      v_operation_item_id := (v_item_record->>'operationItemId')::uuid;
      v_line_amount := (v_item_record->>'amountCents')::bigint;
      v_amount := v_line_amount;
      if v_type = 'cancel' then
        v_quantity := (v_item_record->>'quantity')::numeric(18,6);
        insert into public.commitment_effects(work_id,finance_event_id,operation_item_id,quantity_delta,amount_delta_cents,occurred_on)
        values(p_work_id,v_event_id,v_operation_item_id,-v_quantity,-v_amount,v_date);
      elsif v_type = 'return' then
        v_quantity := (v_item_record->>'quantity')::numeric(18,6);
        insert into public.recognition_effects(work_id,finance_event_id,operation_item_id,quantity_delta,amount_delta_cents,occurred_on)
        values(p_work_id,v_event_id,v_operation_item_id,-v_quantity,-v_amount,v_date);
        insert into public.commitment_effects(work_id,finance_event_id,operation_item_id,quantity_delta,amount_delta_cents,occurred_on)
        values(p_work_id,v_event_id,v_operation_item_id,-v_quantity,-v_amount,v_date);
      else
        insert into public.recognition_effects(work_id,finance_event_id,operation_item_id,quantity_delta,amount_delta_cents,occurred_on)
        values(p_work_id,v_event_id,v_operation_item_id,0,-v_amount,v_date);
        insert into public.commitment_effects(work_id,finance_event_id,operation_item_id,quantity_delta,amount_delta_cents,occurred_on)
        values(p_work_id,v_event_id,v_operation_item_id,0,-v_amount,v_date);
      end if;
      for v_alloc_record in select value from jsonb_array_elements(v_item_record->'obligationAdjustments') as rows(value) loop
        insert into public.installment_adjustments(work_id,installment_id,finance_event_id,amount_delta_cents,reason)
        values(p_work_id,(v_alloc_record->>'installmentId')::uuid,v_event_id,-(v_alloc_record->>'amountCents')::bigint,v_reason);
      end loop;
      if v_type in ('return','adjust') then
        for v_alloc_record in select value from jsonb_array_elements(v_item_record->'creditAllocations') as rows(value) loop
          insert into public.supplier_credit_claims(work_id,finance_event_id,operation_id,counterparty_id,payment_id,amount_cents,reason)
          values(p_work_id,v_event_id,v_operation.id,v_operation.counterparty_id,(v_alloc_record->>'paymentId')::uuid,
            (v_alloc_record->>'amountCents')::bigint,v_reason)
          returning id into v_claim_id;
          v_claim_ids := array_append(v_claim_ids,v_claim_id);
          if v_type = 'adjust' or p_command->>'creditStatus' = 'accepted' then
            insert into public.supplier_credit_claim_decisions(work_id,claim_id,finance_event_id,decision,amount_cents,reason)
            values(p_work_id,v_claim_id,v_event_id,'accept',(v_alloc_record->>'amountCents')::bigint,v_reason);
            insert into public.supplier_credit_effects(work_id,finance_event_id,counterparty_id,payment_id,effect_type,delta_cents,reason)
            values(p_work_id,v_event_id,v_operation.counterparty_id,(v_alloc_record->>'paymentId')::uuid,'grant',
              (v_alloc_record->>'amountCents')::bigint,v_reason);
            v_accepted_credit := v_accepted_credit + (v_alloc_record->>'amountCents')::numeric;
          end if;
        end loop;
      end if;
      v_total := v_total + v_line_amount;
    end loop;
    if v_total > 9223372036854775807 or v_accepted_credit > 9223372036854775807 then
      raise exception using errcode='22003', message='adjustment total exceeds supported cents';
    end if;
    if v_type = 'cancel' and not exists (
      select 1 from public.operation_items as item
      where item.work_id=p_work_id and item.operation_id=v_operation.id
        and coalesce((select sum(effect.quantity_delta) from public.commitment_effects as effect
          where effect.work_id=item.work_id and effect.operation_item_id=item.id),0) > 0
    ) and not exists (
      select 1 from public.operation_items as item
      where item.work_id=p_work_id and item.operation_id=v_operation.id
        and coalesce((select sum(effect.quantity_delta) from public.recognition_effects as effect
          where effect.work_id=item.work_id and effect.operation_item_id=item.id),0) > 0
    ) then
      perform pg_catalog.set_config('construlink.operation_transition','on',true);
      update public.operations set status='cancelled',version=version
        where work_id=p_work_id and id=v_operation.id;
      perform pg_catalog.set_config('construlink.operation_transition','off',true);
    end if;
    if v_type = 'cancel' then
      v_result := pg_catalog.jsonb_build_object('type','cancel','eventId',v_event_id::text,'operationId',v_operation.id::text,
        'adjustedAmountCents',v_total::text,'operationVersion',v_operation_version);
    elsif v_type = 'return' then
      v_result := pg_catalog.jsonb_build_object('type','return','eventId',v_event_id::text,'operationId',v_operation.id::text,
        'returnedAmountCents',v_total::text,'creditClaimIds',to_jsonb(v_claim_ids),'acceptedCreditCents',v_accepted_credit::text,
        'operationVersion',v_operation_version);
    else
      v_result := pg_catalog.jsonb_build_object('type','adjust','mode','discount','eventId',v_event_id::text,
        'operationId',v_operation.id::text,'decidedAmountCents',v_total::text,'operationVersion',v_operation_version,
        'creditClaimIds',to_jsonb(v_claim_ids));
    end if;

  elsif v_type = 'adjust' then
    if (coalesce(p_command->>'mode','') not in ('accept_credit','reject_credit')
       or (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
         is distinct from array['amountCents','claimId','mode','occurredOn','reason','type','version']::text[]
       or jsonb_typeof(p_command->'amountCents') is distinct from 'string'
       or coalesce(p_command->>'amountCents','') !~ '^[1-9][0-9]*$') then
      raise exception using errcode='22023', message='credit decision command is invalid';
    end if;
    begin
      v_claim_id := (p_command->>'claimId')::uuid;
      v_amount := (p_command->>'amountCents')::bigint;
    exception when others then raise exception using errcode='22023', message='credit claim or amount is invalid';
    end;
    select * into v_claim from public.supplier_credit_claims where work_id=p_work_id and id=v_claim_id;
    if not found then raise exception using errcode='23503', message='supplier credit claim not found in this work'; end if;
    select coalesce(sum(amount_cents),0)::numeric into v_decided from public.supplier_credit_claim_decisions
    where work_id=p_work_id and claim_id=v_claim.id;
    if v_amount > v_claim.amount_cents - v_decided then
      raise exception using errcode='23514', message='credit decision exceeds undecided claim balance';
    end if;
    v_mode := p_command->>'mode';
    v_reason := btrim(p_command->>'reason');
    v_source_event_id := v_claim.finance_event_id;
    insert into public.finance_events(work_id,actor_id,type,occurred_on,reason,source_event_id,idempotency_key,command_version)
    values(p_work_id,v_actor_id,'adjust',v_date,v_reason,v_source_event_id,p_key,1) returning id into v_event_id;
    insert into public.supplier_credit_claim_decisions(work_id,claim_id,finance_event_id,decision,amount_cents,reason)
    values(p_work_id,v_claim.id,v_event_id,case when v_mode='accept_credit' then 'accept' else 'reject' end,v_amount,v_reason);
    if v_mode='accept_credit' then
      insert into public.supplier_credit_effects(work_id,finance_event_id,counterparty_id,payment_id,effect_type,delta_cents,reason)
      values(p_work_id,v_event_id,v_claim.counterparty_id,v_claim.payment_id,'grant',v_amount,v_reason);
    end if;
    v_result := pg_catalog.jsonb_build_object('type','adjust','eventId',v_event_id::text,'mode',v_mode,
      'claimId',v_claim.id::text,'decision',case when v_mode='accept_credit' then 'accept' else 'reject' end,
      'decidedAmountCents',v_amount::text);

  elsif v_type = 'refund' then
    if (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
         is distinct from array['accountId','amountCents','creditEffectId','occurredOn','reason','type','version']::text[]
       or jsonb_typeof(p_command->'amountCents') is distinct from 'string'
       or coalesce(p_command->>'amountCents','') !~ '^[1-9][0-9]*$' then
      raise exception using errcode='22023', message='refund command is invalid';
    end if;
    begin
      v_credit_effect_id := (p_command->>'creditEffectId')::uuid;
      v_cash_account_id := (p_command->>'accountId')::uuid;
      v_amount := (p_command->>'amountCents')::bigint;
    exception when others then raise exception using errcode='22023', message='refund references or amount are invalid';
    end;
    select * into v_credit from public.supplier_credit_effects
    where work_id=p_work_id and id=v_credit_effect_id and effect_type='grant' and delta_cents>0;
    if not found then raise exception using errcode='23503', message='accepted supplier credit not found'; end if;
    select coalesce(sum(child.delta_cents),0)::numeric into v_available from public.supplier_credit_effects as child
    where child.work_id=p_work_id and child.source_effect_id=v_credit.id;
    v_available := v_credit.delta_cents + v_available;
    if v_amount > v_available then raise exception using errcode='23514', message='refund exceeds free accepted supplier credit'; end if;
    select * into v_account from public.financial_accounts
    where work_id=p_work_id and id=v_cash_account_id and archived_at is null;
    if not found then raise exception using errcode='23503', message='active refund account not found in this work'; end if;
    v_reason := btrim(p_command->>'reason');
    insert into public.finance_events(work_id,actor_id,type,occurred_on,reason,source_event_id,idempotency_key,command_version)
    values(p_work_id,v_actor_id,'refund',v_date,v_reason,v_credit.finance_event_id,p_key,1) returning id into v_event_id;
    insert into public.payments(work_id,finance_event_id,counterparty_id,source_kind,financial_account_id,paid_on,amount_cents,created_by)
    values(p_work_id,v_event_id,v_credit.counterparty_id,'cash',v_account.id,v_date,v_amount,v_actor_id)
    returning id into v_payment_id;
    insert into public.cash_entries(work_id,finance_event_id,financial_account_id,entry_type,amount_cents,payment_id,occurred_on)
    values(p_work_id,v_event_id,v_account.id,'refund',v_amount,v_payment_id,v_date);
    insert into public.supplier_credit_effects(work_id,finance_event_id,counterparty_id,source_effect_id,effect_type,delta_cents,reason)
    values(p_work_id,v_event_id,v_credit.counterparty_id,v_credit.id,'refund',-v_amount,v_reason)
    returning id into v_credit_effect_id;
    v_result := pg_catalog.jsonb_build_object('type','refund','eventId',v_event_id::text,'paymentId',v_payment_id::text,
      'creditEffectId',v_credit_effect_id::text,'amountCents',v_amount::text);

  elsif v_type = 'reverse' then
    if (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
         not in (
           array['allocations','amountCents','occurredOn','paymentId','reason','sourceEventId','type','version']::text[],
           array['allocations','amountCents','creditEffectId','occurredOn','reason','sourceEventId','type','version']::text[],
           array['allocations','amountCents','creditEffectId','occurredOn','paymentId','reason','sourceEventId','type','version']::text[],
           array['allocations','amountCents','occurredOn','reason','sourceEventId','type','version']::text[]
         )
       or jsonb_typeof(p_command->'amountCents') is distinct from 'string'
       or coalesce(p_command->>'amountCents','') !~ '^[1-9][0-9]*$'
       or jsonb_typeof(p_command->'allocations') is distinct from 'array' then
      raise exception using errcode='22023', message='reverse command is invalid';
    end if;
    begin
      v_source_event_id := (p_command->>'sourceEventId')::uuid;
      if p_command ? 'paymentId' and p_command->>'paymentId' is not null then
        v_payment_id := (p_command->>'paymentId')::uuid;
      else
        v_payment_id := null;
      end if;
      v_amount := (p_command->>'amountCents')::bigint;
    exception when others then raise exception using errcode='22023', message='reverse references or amount are invalid';
    end;
    select * into v_source from public.finance_events where work_id=p_work_id and id=v_source_event_id;
    if not found then raise exception using errcode='23503', message='source event not found in this work'; end if;
    v_reason := btrim(p_command->>'reason');

    if v_source.type in ('pay','record_expense','advance','refund') then
      if v_payment_id is null then raise exception using errcode='22023', message='reverse references or amount are invalid'; end if;
      select * into v_payment from public.payments where work_id=p_work_id and id=v_payment_id;
      if not found or v_payment.finance_event_id <> v_source_event_id then
        raise exception using errcode='23503', message='payment does not belong to the source event in this work';
      end if;
    end if;

    if v_source.type in ('pay','record_expense') then
      if v_payment.source_kind <> 'cash' or jsonb_array_length(p_command->'allocations') < 1 then
        raise exception using errcode='23514', message='only allocated cash payments can be reversed with installment allocations';
      end if;
      if (select count(*) from jsonb_array_elements(p_command->'allocations'))
         <> (select count(distinct value->>'installmentId') from jsonb_array_elements(p_command->'allocations')) then
        raise exception using errcode='22023', message='duplicate reverse installment allocations are not allowed';
      end if;
      v_allocated := 0;
      for v_alloc_record in select value from jsonb_array_elements(p_command->'allocations') as rows(value) loop
        if jsonb_typeof(v_alloc_record) is distinct from 'object'
           or (select array_agg(key order by key) from jsonb_object_keys(v_alloc_record) as keys(key))
             is distinct from array['amountCents','installmentId']::text[]
           or jsonb_typeof(v_alloc_record->'amountCents') is distinct from 'string'
           or coalesce(v_alloc_record->>'amountCents','') !~ '^[1-9][0-9]*$' then
          raise exception using errcode='22023', message='reverse installment allocation is invalid';
        end if;
        begin
          v_installment_id := (v_alloc_record->>'installmentId')::uuid;
          v_amount := (v_alloc_record->>'amountCents')::bigint;
        exception when others then raise exception using errcode='22023', message='reverse installment allocation is invalid';
        end;
        select * into v_installment from public.installments where work_id=p_work_id and id=v_installment_id;
        if not found then raise exception using errcode='23503', message='reverse installment not found in this work'; end if;
        select coalesce(sum(amount_cents),0)::numeric into v_available from public.payment_allocations
        where work_id=p_work_id and payment_id=v_payment.id and installment_id=v_installment.id;
        if v_amount > v_available then raise exception using errcode='23514', message='reverse exceeds unreversed payment allocation'; end if;
        v_allocated := v_allocated + v_amount;
      end loop;
      if v_allocated <> (p_command->>'amountCents')::numeric then
        raise exception using errcode='23514', message='reverse allocations must equal the reversal amount';
      end if;
      select coalesce(sum(amount_cents),0)::numeric into v_available
      from public.payment_allocations where work_id=p_work_id and payment_id=v_payment.id;
      select coalesce(sum(amount_cents),0)::numeric into v_decided
      from public.supplier_credit_claims where work_id=p_work_id and payment_id=v_payment.id;
      if v_allocated > v_available - v_decided then
        raise exception using errcode='23514', message='payment reversal would consume an amount already claimed as supplier credit';
      end if;
      select v_payment.financial_account_id into v_cash_account_id;
      if v_cash_account_id is null then raise exception using errcode='23514', message='cash account for reversal cannot be identified'; end if;
      insert into public.finance_events(work_id,actor_id,type,occurred_on,reason,source_event_id,idempotency_key,command_version)
      values(p_work_id,v_actor_id,'reverse',v_date,v_reason,v_source_event_id,p_key,1) returning id into v_event_id;
      for v_alloc_record in select value from jsonb_array_elements(p_command->'allocations') as rows(value) loop
        insert into public.payment_allocations(work_id,finance_event_id,installment_id,payment_id,amount_cents)
        values(p_work_id,v_event_id,(v_alloc_record->>'installmentId')::uuid,v_payment.id,-(v_alloc_record->>'amountCents')::bigint);
      end loop;
      insert into public.cash_entries(work_id,finance_event_id,financial_account_id,entry_type,amount_cents,payment_id,occurred_on)
      values(p_work_id,v_event_id,v_cash_account_id,'reversal',(p_command->>'amountCents')::bigint,v_payment.id,v_date);
      v_result := pg_catalog.jsonb_build_object('type','reverse','eventId',v_event_id::text,
        'sourceEventId',v_source_event_id::text,'paymentId',v_payment.id::text,'reversedAmountCents',(p_command->>'amountCents'));
    elsif v_source.type = 'advance' then
      if jsonb_array_length(p_command->'allocations') <> 0 then raise exception using errcode='22023', message='advance reversal has no installment allocations'; end if;
      select * into v_credit from public.supplier_credit_effects where work_id=p_work_id and finance_event_id=v_source_event_id
        and payment_id=v_payment.id and effect_type='grant';
      if not found then raise exception using errcode='23503', message='advance credit grant not found'; end if;
      select v_credit.delta_cents + coalesce(sum(child.delta_cents),0)::numeric into v_available
      from public.supplier_credit_effects as child where child.work_id=p_work_id and child.source_effect_id=v_credit.id;
      if v_amount > v_available then raise exception using errcode='23514', message='advance reversal exceeds unconsumed supplier credit'; end if;
      select v_payment.financial_account_id into v_cash_account_id;
      if v_cash_account_id is null then raise exception using errcode='23514', message='cash account for advance reversal cannot be identified'; end if;
      insert into public.finance_events(work_id,actor_id,type,occurred_on,reason,source_event_id,idempotency_key,command_version)
      values(p_work_id,v_actor_id,'reverse',v_date,v_reason,v_source_event_id,p_key,1) returning id into v_event_id;
      insert into public.supplier_credit_effects(work_id,finance_event_id,counterparty_id,source_effect_id,effect_type,delta_cents,reason)
      values(p_work_id,v_event_id,v_credit.counterparty_id,v_credit.id,'reverse',-v_amount,v_reason);
      insert into public.cash_entries(work_id,finance_event_id,financial_account_id,entry_type,amount_cents,payment_id,occurred_on)
      values(p_work_id,v_event_id,v_cash_account_id,'reversal',v_amount,v_payment.id,v_date);
      v_result := pg_catalog.jsonb_build_object('type','reverse','eventId',v_event_id::text,
        'sourceEventId',v_source_event_id::text,'paymentId',v_payment.id::text,'reversedAmountCents',(p_command->>'amountCents'));
    elsif v_source.type = 'refund' then
      if jsonb_array_length(p_command->'allocations') <> 0 then raise exception using errcode='22023', message='refund reversal has no installment allocations'; end if;
      select * into v_credit from public.supplier_credit_effects where work_id=p_work_id and finance_event_id=v_source_event_id
        and effect_type='refund' and source_effect_id is not null;
      if not found then raise exception using errcode='23503', message='refund credit consumption not found'; end if;
      select coalesce(-v_credit.delta_cents,0)::numeric - coalesce(sum(reversal.delta_cents),0)::numeric
        into v_available from public.supplier_credit_effects as reversal
        join public.finance_events as reverse_event on reverse_event.work_id=reversal.work_id
          and reverse_event.id=reversal.finance_event_id and reverse_event.source_event_id=v_source_event_id
        where reversal.work_id=p_work_id and reversal.source_effect_id=v_credit.source_effect_id
          and reversal.effect_type='reverse' and reversal.delta_cents>0;
      if v_amount > v_available then raise exception using errcode='23514', message='refund reversal exceeds unreversed refund amount'; end if;
      select v_payment.financial_account_id into v_cash_account_id;
      if v_cash_account_id is null then raise exception using errcode='23514', message='cash account for refund reversal cannot be identified'; end if;
      insert into public.finance_events(work_id,actor_id,type,occurred_on,reason,source_event_id,idempotency_key,command_version)
      values(p_work_id,v_actor_id,'reverse',v_date,v_reason,v_source_event_id,p_key,1) returning id into v_event_id;
      insert into public.supplier_credit_effects(work_id,finance_event_id,counterparty_id,source_effect_id,effect_type,delta_cents,reason)
      values(p_work_id,v_event_id,v_credit.counterparty_id,v_credit.source_effect_id,'reverse',v_amount,v_reason);
      insert into public.cash_entries(work_id,finance_event_id,financial_account_id,entry_type,amount_cents,payment_id,occurred_on)
      values(p_work_id,v_event_id,v_cash_account_id,'reversal',-v_amount,v_payment.id,v_date);
      v_result := pg_catalog.jsonb_build_object('type','reverse','eventId',v_event_id::text,
        'sourceEventId',v_source_event_id::text,'paymentId',v_payment.id::text,'reversedAmountCents',(p_command->>'amountCents'));
    elsif v_source.type = 'apply_credit' then
      select * into v_credit from public.supplier_credit_effects
      where work_id = p_work_id and finance_event_id = v_source_event_id and effect_type = 'apply';
      if not found then raise exception using errcode = '23503', message = 'applied supplier credit not found'; end if;
      if jsonb_array_length(p_command->'allocations') < 1 then
        raise exception using errcode = '22023', message = 'reverse requires installment allocations';
      end if;
      if (select count(*) from jsonb_array_elements(p_command->'allocations'))
         <> (select count(distinct value->>'installmentId') from jsonb_array_elements(p_command->'allocations')) then
        raise exception using errcode = '22023', message = 'duplicate reverse installment allocations are not allowed';
      end if;
      v_allocated := 0;
      for v_alloc_record in select value from jsonb_array_elements(p_command->'allocations') as rows(value) loop
        if jsonb_typeof(v_alloc_record) is distinct from 'object'
           or (select array_agg(key order by key) from jsonb_object_keys(v_alloc_record) as keys(key))
             is distinct from array['amountCents','installmentId']::text[]
           or jsonb_typeof(v_alloc_record->'amountCents') is distinct from 'string'
           or coalesce(v_alloc_record->>'amountCents','') !~ '^[1-9][0-9]*$' then
          raise exception using errcode = '22023', message = 'reverse installment allocation is invalid';
        end if;
        begin
          v_installment_id := (v_alloc_record->>'installmentId')::uuid;
          v_amount := (v_alloc_record->>'amountCents')::bigint;
        exception when others then raise exception using errcode = '22023', message = 'reverse installment allocation is invalid';
        end;
        select * into v_installment from public.installments where work_id = p_work_id and id = v_installment_id;
        if not found then raise exception using errcode = '23503', message = 'reverse installment not found in this work'; end if;
        select coalesce(sum(amount_cents), 0)::numeric into v_available
        from public.payment_allocations
        where work_id = p_work_id and credit_effect_id = v_credit.id and installment_id = v_installment.id;
        if v_amount > v_available then
          raise exception using errcode = '23514', message = 'reverse exceeds unreversed credit allocation';
        end if;
        v_allocated := v_allocated + v_amount;
      end loop;
      if v_allocated <> (p_command->>'amountCents')::numeric then
        raise exception using errcode = '23514', message = 'reverse allocations must equal the reversal amount';
      end if;
      insert into public.finance_events(work_id,actor_id,type,occurred_on,reason,source_event_id,idempotency_key,command_version)
      values(p_work_id,v_actor_id,'reverse',v_date,v_reason,v_source_event_id,p_key,1) returning id into v_event_id;
      insert into public.supplier_credit_effects(work_id,finance_event_id,counterparty_id,source_effect_id,effect_type,delta_cents,reason)
      values(p_work_id,v_event_id,v_credit.counterparty_id,v_credit.source_effect_id,'reverse',v_allocated::bigint,v_reason);
      for v_alloc_record in select value from jsonb_array_elements(p_command->'allocations') as rows(value) loop
        insert into public.payment_allocations(work_id,finance_event_id,installment_id,credit_effect_id,amount_cents)
        values(p_work_id,v_event_id,(v_alloc_record->>'installmentId')::uuid,v_credit.id,-(v_alloc_record->>'amountCents')::bigint);
      end loop;
      v_result := pg_catalog.jsonb_build_object('type','reverse','eventId',v_event_id::text,
        'sourceEventId',v_source_event_id::text,'creditEffectId',v_credit.id::text,'reversedAmountCents',(p_command->>'amountCents'));
    else
      raise exception using errcode='23514', message='source event type cannot be safely reversed';
    end if;
  end if;

  insert into public.audit_log(work_id,finance_event_id,actor_id,command_type,reason,before_values,after_values)
  values(p_work_id,v_event_id,v_actor_id,v_type,v_reason,'{}'::jsonb,v_result);
  insert into public.command_requests(work_id,actor_id,idempotency_key,payload_hash,command_type,command_version,finance_event_id,result)
  values(p_work_id,v_actor_id,p_key,v_hash,v_type,1,v_event_id,v_result);
  return v_result;
end;
$$;

alter function app_private.execute_financial_adjustment_command(uuid,uuid,jsonb) owner to construlink_finance_executor;
revoke all on function app_private.execute_financial_adjustment_command(uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function app_private.execute_financial_adjustment_command(uuid,uuid,jsonb) to postgres;

-- ============================================================================
-- 5. Cancellation Deadlock Check in cancel_professional_measurement
-- ============================================================================
create or replace function public.cancel_professional_measurement(
  p_work_id uuid, p_measurement_id uuid, p_expected_revision integer,
  p_cancelled_on date, p_reason text, p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_measurement public.professional_measurements%rowtype;
  v_operation public.operations%rowtype;
  v_installment public.installments%rowtype;
  v_open numeric;
  v_open_left numeric;
  v_line record;
  v_payment record;
  v_line_amount numeric;
  v_left numeric;
  v_take numeric;
  v_adjustments jsonb;
  v_credits jsonb;
  v_items jsonb := '[]'::jsonb;
  v_command jsonb;
  v_result jsonb;
  v_event_id uuid;
  v_credit record;
  v_claimed_payments jsonb := '{}'::jsonb;
  v_prior_claimed numeric;
  v_payment_available numeric;
begin
  if v_actor is null or p_work_id is null or not coalesce(public.owns_work(p_work_id),false) then
    raise exception using errcode='42501', message='work not found';
  end if;
  if p_idempotency_key is null or p_cancelled_on is null
     or length(btrim(coalesce(p_reason,''))) not between 1 and 1000 then
    raise exception using errcode='22023', message='cancellation reason, date and idempotency key are required';
  end if;
  perform 1 from public.works where id=p_work_id for update;
  select * into v_measurement from public.professional_measurements
  where work_id=p_work_id and id=p_measurement_id for update;
  if not found then raise exception using errcode='23503', message='measurement not found'; end if;
  if v_measurement.status='cancelled' and v_measurement.cancellation_key=p_idempotency_key then
    if p_expected_revision is distinct from v_measurement.revision or not exists (
      select 1 from public.finance_events event where event.work_id=p_work_id
        and event.id=v_measurement.cancellation_event_id and event.occurred_on=p_cancelled_on
        and event.reason=btrim(p_reason)
    ) then
      raise exception using errcode='23505', message='cancellation idempotency key was reused with different values';
    end if;
    return jsonb_build_object('measurementId',v_measurement.id::text,'status','cancelled',
      'eventId',v_measurement.cancellation_event_id::text,'amountCents',v_measurement.amount_cents::text);
  end if;
  if v_measurement.status <> 'approved' or v_measurement.revision <> p_expected_revision then
    raise exception using errcode='40001', message='only the current approved measurement can be cancelled';
  end if;
  if p_cancelled_on < v_measurement.measured_on then
    raise exception using errcode='22023', message='cancellation date cannot precede measurement date';
  end if;
  select * into v_operation from public.operations where work_id=p_work_id and id=v_measurement.operation_id for update;
  if not found or v_operation.status <> 'confirmed' or v_operation.discount_cents <> 0 or v_operation.freight_cents <> 0 then
    raise exception using errcode='23514', message='measurement operation has later financial adjustments; use the finance correction workflow';
  end if;
  if coalesce((select sum(pa.amount_cents) from public.payment_allocations pa
    join public.installments i on i.work_id=pa.work_id and i.id=pa.installment_id
    where pa.work_id=p_work_id and i.obligation_id=v_measurement.obligation_id and pa.credit_effect_id is not null), 0) > 0 then
    raise exception using errcode='23514', message='applied advance must be reversed through finance before cancelling this measurement';
  end if;
  select count(*) into v_open from public.installments
  where work_id=p_work_id and obligation_id=v_measurement.obligation_id;
  if v_open <> 1 then raise exception using errcode='23514', message='measurement obligation must have one installment for safe cancellation'; end if;
  select * into v_installment from public.installments
  where work_id=p_work_id and obligation_id=v_measurement.obligation_id for update;
  select v_installment.original_amount_cents + coalesce(sum(adj.amount_delta_cents),0)::numeric
    - coalesce((select sum(pa.amount_cents)::numeric from public.payment_allocations pa
      where pa.work_id=p_work_id and pa.installment_id=v_installment.id),0)
    into v_open from public.installment_adjustments adj where adj.work_id=p_work_id and adj.installment_id=v_installment.id;
  if v_open < 0 then raise exception using errcode='23514', message='measurement payable has an invalid negative balance'; end if;
  v_open_left := v_open;

  for v_line in
    select oi.id as operation_item_id, oi.quantity, oi.unit_price,
      round(oi.quantity * oi.unit_price * 100)::bigint as amount_cents,
      coalesce(sum(re.quantity_delta),0)::numeric as recognized_quantity,
      coalesce(sum(re.amount_delta_cents),0)::numeric as recognized_amount,
      ml.quantity as measurement_quantity
    from public.operation_items oi
    join public.professional_measurement_lines ml on ml.work_id=oi.work_id
      and ml.measurement_id=p_measurement_id
      and ml.contract_line_id in (select cl.id from public.professional_contract_lines cl
        where cl.work_id=p_work_id and cl.scope_item_id=oi.scope_item_id
          and cl.contract_version_id=v_measurement.contract_version_id)
    left join public.recognition_effects re on re.work_id=oi.work_id and re.operation_item_id=oi.id
    where oi.work_id=p_work_id and oi.operation_id=v_operation.id
    group by oi.id,oi.quantity,oi.unit_price,ml.quantity
    order by oi.id
  loop
    if v_line.recognized_quantity <> v_line.measurement_quantity or v_line.recognized_amount <> v_line.amount_cents then
      raise exception using errcode='23514', message='measurement has later recognition changes; use the finance correction workflow';
    end if;
    v_line_amount := v_line.amount_cents;
    v_left := v_line_amount;
    v_adjustments := '[]'::jsonb;
    v_credits := '[]'::jsonb;
    if v_open_left > 0 then
      v_take := least(v_left,v_open_left);
      if v_take > 0 then
        v_adjustments := jsonb_build_array(jsonb_build_object('installmentId',v_installment.id::text,'amountCents',v_take::bigint::text));
        v_left := v_left-v_take;
        v_open_left := v_open_left-v_take;
      end if;
    end if;
    for v_payment in
      select pay.id,
        coalesce((select sum(pa.amount_cents)::numeric from public.payment_allocations pa
          where pa.work_id=p_work_id and pa.installment_id=v_installment.id and pa.payment_id=pay.id),0)
        - coalesce((select sum(cl.amount_cents)::numeric from public.supplier_credit_claims cl
          where cl.work_id=p_work_id and cl.operation_id=v_operation.id and cl.payment_id=pay.id),0) as available_cents
      from public.payments pay
      where pay.work_id=p_work_id and pay.counterparty_id=v_operation.counterparty_id
        and exists (select 1 from public.payment_allocations pa where pa.work_id=p_work_id
          and pa.installment_id=v_installment.id and pa.payment_id=pay.id)
      order by pay.created_at,pay.id
    loop
      exit when v_left <= 0;
      v_prior_claimed := coalesce((v_claimed_payments->>v_payment.id::text)::numeric, 0);
      v_payment_available := v_payment.available_cents - v_prior_claimed;
      if v_payment_available > 0 then
        v_take := least(v_left, v_payment_available);
        v_credits := v_credits || jsonb_build_array(jsonb_build_object('paymentId',v_payment.id::text,'amountCents',v_take::bigint::text));
        v_claimed_payments := jsonb_set(v_claimed_payments, array[v_payment.id::text], to_jsonb(v_prior_claimed + v_take), true);
        v_left := v_left-v_take;
      end if;
    end loop;
    if v_left <> 0 then raise exception using errcode='23514', message='settled amount is already tied to another credit decision; reverse it before cancellation'; end if;
    v_items := v_items || jsonb_build_array(jsonb_build_object('operationItemId',v_line.operation_item_id::text,
      'quantity',v_line.measurement_quantity::text,'amountCents',v_line_amount::bigint::text,
      'obligationAdjustments',v_adjustments,'creditAllocations',v_credits));
  end loop;
  if jsonb_array_length(v_items)=0 then raise exception using errcode='23514', message='approved measurement has no finance lines'; end if;
  v_command := jsonb_build_object('version',1,'type','return','occurredOn',p_cancelled_on::text,
    'operationId',v_operation.id::text,'expectedVersion',v_operation.version,'reason',btrim(p_reason),
    'creditStatus','accepted','items',v_items);
  v_result := public.execute_financial_command(p_work_id,p_idempotency_key,v_command);
  v_event_id := (v_result->>'eventId')::uuid;
  update public.professional_measurements set status='cancelled',cancellation_event_id=v_event_id,
    cancellation_key=p_idempotency_key,cancelled_by=v_actor,cancelled_at=now(),cancellation_reason=btrim(p_reason),updated_at=now()
  where work_id=p_work_id and id=p_measurement_id;
  for v_credit in select id from public.supplier_credit_effects
    where work_id=p_work_id and finance_event_id=v_event_id and effect_type='grant' and delta_cents > 0
  loop
    insert into public.professional_contract_credits(work_id,contract_id,credit_effect_id,source_event_id,source_type,created_by)
    values(p_work_id,v_measurement.contract_id,v_credit.id,v_event_id,'measurement_return',v_actor);
  end loop;
  return jsonb_build_object('measurementId',p_measurement_id::text,'status','cancelled','eventId',v_event_id::text,
    'amountCents',v_measurement.amount_cents::text,'creditCents',coalesce(v_result->>'acceptedCreditCents','0'));
end;
$$;

alter function public.cancel_professional_measurement(uuid,uuid,integer,date,text,uuid) owner to postgres;
revoke all on function public.cancel_professional_measurement(uuid,uuid,integer,date,text,uuid) from public,anon;
grant execute on function public.cancel_professional_measurement(uuid,uuid,integer,date,text,uuid) to authenticated;

-- ============================================================================
-- 6. Integrity check on contract amendments in save_professional_contract
-- ============================================================================
create or replace function public.save_professional_contract(
  p_work_id uuid, p_counterparty_id uuid, p_professional_name text, p_specialty text,
  p_phone text, p_email text, p_profile_notes text, p_contract_id uuid,
  p_expected_version integer, p_valid_from date, p_valid_until date,
  p_payment_terms text, p_reason text, p_lines jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_counterparty_id uuid := p_counterparty_id;
  v_contract public.professional_contracts%rowtype;
  v_version_id uuid;
  v_version_number integer;
  v_scope_id uuid;
  v_scope_name text;
  v_line_key uuid;
  v_mode text;
  v_quantity numeric(18,6);
  v_price numeric(18,6);
  v_unit text;
  v_old_line public.professional_contract_lines%rowtype;
  v_produced numeric(18,6);
  v_total numeric;
  v_record jsonb;
  v_cost_domain text := null;
  v_line_cost_domain text;
begin
  if v_actor is null or p_work_id is null or not coalesce(public.owns_work(p_work_id),false) then
    raise exception using errcode='42501', message='work not found';
  end if;
  if length(btrim(coalesce(p_specialty,''))) not between 1 and 120
     or length(btrim(coalesce(p_professional_name,''))) not between 1 and 160
     or length(btrim(coalesce(p_payment_terms,''))) not between 1 and 500
     or length(btrim(coalesce(p_reason,''))) not between 1 and 500
     or p_valid_from is null or (p_valid_until is not null and p_valid_until < p_valid_from)
     or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 100 then
    raise exception using errcode='22023', message='professional contract fields are invalid';
  end if;
  perform 1 from public.works where id=p_work_id for update;
  if not found then raise exception using errcode='42501', message='work not found'; end if;

  if v_counterparty_id is null then
    insert into public.counterparties(work_id,name,created_by)
    values(p_work_id,btrim(p_professional_name),v_actor) returning id into v_counterparty_id;
  else
    perform 1 from public.counterparties where work_id=p_work_id and id=v_counterparty_id and archived_at is null for update;
    if not found then raise exception using errcode='23503', message='professional does not belong to this work'; end if;
    if not exists (select 1 from public.counterparties where work_id=p_work_id and id=v_counterparty_id
       and name=btrim(p_professional_name)) then
      raise exception using errcode='23514', message='existing professional name is immutable; create a new profile to change identity';
    end if;
  end if;
  insert into public.professional_profiles(work_id,counterparty_id,specialty,phone,email,notes,created_by)
  values(p_work_id,v_counterparty_id,btrim(p_specialty),nullif(btrim(p_phone),''),nullif(btrim(p_email),''),nullif(btrim(p_profile_notes),''),v_actor)
  on conflict(work_id,counterparty_id) do update set specialty=excluded.specialty,phone=excluded.phone,email=excluded.email,
    notes=excluded.notes,version=professional_profiles.version+1;

  if p_contract_id is null then
    if p_expected_version is not null then raise exception using errcode='22023', message='new contract cannot have an expected version'; end if;
    insert into public.professional_contracts(work_id,counterparty_id,created_by)
    values(p_work_id,v_counterparty_id,v_actor) returning * into v_contract;
  else
    select * into v_contract from public.professional_contracts where work_id=p_work_id and id=p_contract_id for update;
    if not found or v_contract.counterparty_id <> v_counterparty_id or v_contract.status <> 'active' then
      raise exception using errcode='23503', message='active contract for this professional not found';
    end if;
    if p_expected_version is null or p_expected_version <> v_contract.current_version_number then
      raise exception using errcode='40001', message='contract changed; reload before creating an amendment';
    end if;
    if exists (select 1 from public.professional_measurements where work_id=p_work_id and contract_id=v_contract.id and status='draft') then
      raise exception using errcode='23514', message='approve draft measurements before creating a contract amendment';
    end if;
  end if;
  v_version_number := v_contract.current_version_number + 1;
  insert into public.professional_contract_versions(work_id,contract_id,version_number,valid_from,valid_until,
    payment_terms,reason,created_by)
  values(p_work_id,v_contract.id,v_version_number,p_valid_from,p_valid_until,btrim(p_payment_terms),btrim(p_reason),v_actor)
  returning id into v_version_id;

  if (select count(*) from jsonb_array_elements(p_lines)) <>
     (select count(distinct value->>'scopeItemId') from jsonb_array_elements(p_lines)) then
    raise exception using errcode='22023', message='a scope item can appear only once in a contract version';
  end if;
  for v_record in select value from jsonb_array_elements(p_lines) as rows(value) loop
    if jsonb_typeof(v_record) is distinct from 'object'
       or not (v_record ?& array['scopeItemId','pricingMode','quantity','unitPrice'])
       or exists (select 1 from jsonb_object_keys(v_record) as keys(key)
         where key not in ('scopeItemId','pricingMode','quantity','unitPrice','lineKey','notes'))
       or jsonb_typeof(v_record->'scopeItemId') is distinct from 'string'
       or jsonb_typeof(v_record->'pricingMode') is distinct from 'string'
       or jsonb_typeof(v_record->'quantity') is distinct from 'string'
       or jsonb_typeof(v_record->'unitPrice') is distinct from 'string'
       or coalesce(v_record->>'quantity','') !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$'
       or coalesce(v_record->>'unitPrice','') !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$'
       or coalesce(v_record->>'pricingMode','') not in ('unit','daily','fixed') then
      raise exception using errcode='22023', message='contract scope line is invalid';
    end if;
    begin
      v_scope_id := (v_record->>'scopeItemId')::uuid;
      v_quantity := (v_record->>'quantity')::numeric(18,6);
      v_price := (v_record->>'unitPrice')::numeric(18,6);
      v_line_key := nullif(v_record->>'lineKey','')::uuid;
    exception when others then
      raise exception using errcode='22023', message='contract scope values exceed supported precision';
    end;
    v_mode := v_record->>'pricingMode';
    if v_quantity <= 0 or v_price <= 0
       or (v_mode='fixed' and v_quantity <> 1)
       or (v_mode='daily' and v_quantity <> trunc(v_quantity)) then
      raise exception using errcode='22023', message='contract quantity or price is invalid for its pricing mode';
    end if;
    select si.name,si.unit,si.cost_domain into v_scope_name,v_unit,v_line_cost_domain from public.scope_items as si
    where si.work_id=p_work_id and si.id=v_scope_id and si.archived_at is null;
    if not found then raise exception using errcode='23503', message='scope item not found in this work'; end if;
    if v_cost_domain is null then
      v_cost_domain := v_line_cost_domain;
    elsif v_cost_domain is distinct from v_line_cost_domain then
      raise exception using errcode='23514', message='contract cannot mix items with different cost domains';
    end if;
    if v_contract.current_version_number > 0 then
      select * into v_old_line from public.professional_contract_lines
      where work_id=p_work_id and contract_id=v_contract.id and contract_version_id=(
        select id from public.professional_contract_versions where work_id=p_work_id and contract_id=v_contract.id
        and version_number=v_contract.current_version_number)
        and scope_item_id=v_scope_id;
      if found then
        if v_line_key is not null and v_line_key <> v_old_line.line_key then
          raise exception using errcode='23514', message='amendment must keep the scope line identity';
        end if;
        v_line_key := v_old_line.line_key;
      else
        v_line_key := coalesce(v_line_key,gen_random_uuid());
      end if;
    else
      v_line_key := coalesce(v_line_key,gen_random_uuid());
    end if;
    select coalesce(sum(ml.quantity),0)::numeric into v_produced
    from public.professional_measurement_lines as ml
    join public.professional_measurements as m on m.work_id=ml.work_id and m.id=ml.measurement_id
    join public.professional_contract_lines as prior_line on prior_line.work_id=ml.work_id and prior_line.id=ml.contract_line_id
    where ml.work_id=p_work_id and m.contract_id=v_contract.id and m.status='approved'
      and prior_line.line_key=v_line_key;
    if v_produced > 0 and (v_mode <> coalesce(v_old_line.pricing_mode,v_mode)
       or v_unit <> coalesce(v_old_line.unit,v_unit) or v_quantity < v_produced) then
      raise exception using errcode='23514', message='amendment cannot change measured unit or reduce below accepted production';
    end if;
    insert into public.professional_contract_lines(work_id,contract_id,contract_version_id,line_key,scope_item_id,
      scope_name,pricing_mode,unit,contracted_quantity,unit_price,notes)
    values(p_work_id,v_contract.id,v_version_id,v_line_key,v_scope_id,v_scope_name,v_mode,v_unit,v_quantity,v_price,nullif(btrim(v_record->>'notes'),''));
  end loop;
  if exists (
    select 1 from public.professional_contract_lines as old_line
    join public.professional_contract_versions as old_version on old_version.work_id=old_line.work_id and old_version.id=old_line.contract_version_id
    where old_line.work_id=p_work_id and old_version.contract_id=v_contract.id and old_version.version_number=v_contract.current_version_number
      and exists (
        select 1 from public.professional_measurement_lines as ml
        join public.professional_measurements as m on m.work_id=ml.work_id and m.id=ml.measurement_id
        join public.professional_contract_lines as prior_line on prior_line.work_id=ml.work_id and prior_line.id=ml.contract_line_id
        where ml.work_id=p_work_id and m.contract_id=v_contract.id and m.status='approved' and prior_line.line_key=old_line.line_key
      )
      and not exists (select 1 from public.professional_contract_lines new_line where new_line.work_id=p_work_id
        and new_line.contract_version_id=v_version_id and new_line.line_key=old_line.line_key)
  ) then
    raise exception using errcode='23514', message='amendment cannot remove a line with accepted production';
  end if;
  select coalesce(sum(line_total_cents),0)::numeric into v_total from public.professional_contract_lines
  where work_id=p_work_id and contract_version_id=v_version_id;
  if v_total <= 0 or v_total > 9223372036854775807 then
    raise exception using errcode='22003', message='contract total exceeds supported cents';
  end if;
  update public.professional_contracts set current_version_number=v_version_number, version=version+1
  where work_id=p_work_id and id=v_contract.id;
  return jsonb_build_object('contractId',v_contract.id::text,'contractVersionId',v_version_id::text,
    'counterpartyId',v_counterparty_id::text,'versionNumber',v_version_number,'contractedCents',v_total::text);
end;
$$;

alter function public.save_professional_contract(uuid,uuid,text,text,text,text,text,uuid,integer,date,date,text,text,jsonb) owner to postgres;
revoke all on function public.save_professional_contract(uuid,uuid,text,text,text,text,text,uuid,integer,date,date,text,text,jsonb) from public,anon;
grant execute on function public.save_professional_contract(uuid,uuid,text,text,text,text,text,uuid,integer,date,date,text,text,jsonb) to authenticated;

-- ============================================================================
-- 7. Integer daily rates in app_private.replace_professional_measurement_lines
-- ============================================================================
create or replace function app_private.replace_professional_measurement_lines(
  p_work_id uuid, p_measurement_id uuid, p_contract_id uuid,
  p_contract_version_id uuid, p_lines jsonb, p_actor_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_record jsonb;
  v_line public.professional_contract_lines%rowtype;
  v_line_id uuid;
  v_quantity numeric(18,6);
  v_accepted numeric(18,6);
  v_rows jsonb;
begin
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 100 then
    raise exception using errcode = '22023', message = 'measurement requires one to one hundred scope lines';
  end if;
  if (select count(*) from jsonb_array_elements(p_lines)) <>
     (select count(distinct value->>'contractLineId') from jsonb_array_elements(p_lines)) then
    raise exception using errcode = '22023', message = 'measurement lines cannot repeat a contract line';
  end if;

  delete from public.professional_measurement_lines where work_id = p_work_id and measurement_id = p_measurement_id;
  for v_record in select value from jsonb_array_elements(p_lines) as rows(value) loop
    if jsonb_typeof(v_record) is distinct from 'object'
       or (select array_agg(key order by key) from jsonb_object_keys(v_record) as keys(key))
         is distinct from array['contractLineId','quantity']::text[]
       or jsonb_typeof(v_record->'contractLineId') is distinct from 'string'
       or jsonb_typeof(v_record->'quantity') is distinct from 'string'
       or coalesce(v_record->>'quantity','') !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$' then
      raise exception using errcode = '22023', message = 'measurement line values are invalid';
    end if;
    begin
      v_line_id := (v_record->>'contractLineId')::uuid;
      v_quantity := (v_record->>'quantity')::numeric(18,6);
    exception when others then
      raise exception using errcode = '22023', message = 'measurement line values exceed supported precision';
    end;
    if v_quantity <= 0 then raise exception using errcode = '22023', message = 'measurement quantity must be positive'; end if;
    select * into v_line from public.professional_contract_lines
    where work_id = p_work_id and id = v_line_id and contract_id = p_contract_id
      and contract_version_id = p_contract_version_id;
    if not found then raise exception using errcode = '23503', message = 'contract line is not part of this contract version'; end if;
    if v_line.pricing_mode = 'daily' and v_quantity <> trunc(v_quantity) then
      raise exception using errcode = '22023', message = 'daily measurement requires whole days';
    end if;
    -- Cancelled measurements no longer consume production allowance.
    select coalesce(sum(ml.quantity),0)::numeric into v_accepted
    from public.professional_measurement_lines as ml
    join public.professional_measurements as m on m.work_id = ml.work_id and m.id = ml.measurement_id
    join public.professional_contract_lines as prior_line on prior_line.work_id = ml.work_id and prior_line.id = ml.contract_line_id
    where ml.work_id = p_work_id and m.contract_id = p_contract_id and m.status = 'approved'
      and prior_line.line_key = v_line.line_key;
    if v_quantity + v_accepted > v_line.contracted_quantity then
      raise exception using errcode = '23514', message = 'measurement exceeds the remaining contract line quantity';
    end if;
    insert into public.professional_measurement_lines(work_id,measurement_id,contract_line_id,quantity)
    values(p_work_id,p_measurement_id,v_line_id,v_quantity);
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object(
    'contractLineId', l.id::text, 'scopeItemId', l.scope_item_id::text, 'scopeName',l.scope_name, 'pricingMode', l.pricing_mode,
    'unit', l.unit, 'quantity', ml.quantity::text, 'unitPrice', l.unit_price::text,
    'amountCents', round(ml.quantity * l.unit_price * 100)::bigint::text
  ) order by l.id), '[]'::jsonb) into v_rows
  from public.professional_measurement_lines as ml
  join public.professional_contract_lines as l on l.work_id=ml.work_id and l.id=ml.contract_line_id
  where ml.work_id=p_work_id and ml.measurement_id=p_measurement_id;
  return v_rows;
end;
$$;

alter function app_private.replace_professional_measurement_lines(uuid,uuid,uuid,uuid,jsonb,uuid) owner to postgres;
revoke all on function app_private.replace_professional_measurement_lines(uuid,uuid,uuid,uuid,jsonb,uuid) from public, anon, authenticated;
grant execute on function app_private.replace_professional_measurement_lines(uuid,uuid,uuid,uuid,jsonb,uuid) to postgres;

-- ============================================================================
-- 8. Enhanced professional_overview with cancellationEventId and advance reversals
-- ============================================================================
create or replace function public.professional_overview(p_work_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if auth.uid() is null or not coalesce(public.owns_work(p_work_id),false) then
    raise exception using errcode='42501', message='work not found';
  end if;
  select jsonb_build_object(
    'professionals',coalesce((
      select jsonb_agg(row_value order by name,counterparty_id)
      from (
        select jsonb_build_object('counterpartyId',cp.id::text,'name',cp.name,'specialty',profile.specialty,
          'phone',profile.phone,'email',profile.email,'notes',profile.notes) as row_value,
          cp.name as name, cp.id as counterparty_id
        from public.professional_profiles profile
        join public.counterparties cp on cp.work_id=profile.work_id and cp.id=profile.counterparty_id
        where profile.work_id=p_work_id and cp.archived_at is null
        order by cp.name,cp.id limit 500
      ) limited
    ),'[]'::jsonb),
    'contracts',coalesce((
      select jsonb_agg(row_value order by professional_name,updated_at desc,contract_id)
      from (
        select jsonb_build_object('id',contract.id::text,'counterpartyId',contract.counterparty_id::text,
        'professionalName',cp.name,'specialty',profile.specialty,'phone',profile.phone,'email',profile.email,
        'profileNotes',profile.notes,'status',contract.status,
        'currentVersionNumber',contract.current_version_number,'versionId',version.id::text,
        'validFrom',version.valid_from::text,'validUntil',version.valid_until::text,
        'paymentTerms',version.payment_terms,'reason',version.reason,
        'contractedCents',coalesce(lines.total_cents,0)::text,'lines',coalesce(lines.items,'[]'::jsonb),
        'versions',coalesce(versions.items,'[]'::jsonb)) as row_value,
        cp.name as professional_name,contract.updated_at as updated_at,contract.id as contract_id
      from public.professional_contracts contract
      join public.counterparties cp on cp.work_id=contract.work_id and cp.id=contract.counterparty_id
      join public.professional_profiles profile on profile.work_id=contract.work_id and profile.counterparty_id=contract.counterparty_id
      left join public.professional_contract_versions version on version.work_id=contract.work_id
        and version.contract_id=contract.id and version.version_number=contract.current_version_number
      left join lateral (
        select sum(line.line_total_cents)::numeric as total_cents,
          jsonb_agg(jsonb_build_object('id',line.id::text,'lineKey',line.line_key::text,
            'scopeItemId',line.scope_item_id::text,'scopeName',line.scope_name,'pricingMode',line.pricing_mode,
            'unit',line.unit,'quantity',line.contracted_quantity::text,'unitPrice',line.unit_price::text,
            'amountCents',line.line_total_cents::text,'producedQuantity',coalesce(produced.quantity,0)::text,
            'remainingQuantity',(line.contracted_quantity-coalesce(produced.quantity,0))::text,'notes',line.notes)
            order by line.scope_name,line.id) as items
        from public.professional_contract_lines line
        left join lateral (
          select sum(ml.quantity)::numeric as quantity
          from public.professional_measurement_lines ml
          join public.professional_measurements m on m.work_id=ml.work_id and m.id=ml.measurement_id
          join public.professional_contract_lines prior_line on prior_line.work_id=ml.work_id and prior_line.id=ml.contract_line_id
          where ml.work_id=line.work_id and m.contract_id=line.contract_id and m.status='approved'
            and prior_line.line_key=line.line_key
        ) produced on true
        where line.work_id=contract.work_id and line.contract_version_id=version.id
      ) lines on true
      left join lateral (
        select jsonb_agg(jsonb_build_object('versionNumber',history.version_number,
          'validFrom',history.valid_from::text,'validUntil',history.valid_until::text,
          'paymentTerms',history.payment_terms,'reason',history.reason,'createdAt',history.created_at::text,
          'contractedCents',coalesce(version_lines.total_cents,0)::text,
          'lines',coalesce(version_lines.items,'[]'::jsonb)) order by history.version_number desc) as items
        from public.professional_contract_versions history
        left join lateral (
          select sum(line.line_total_cents)::numeric as total_cents,
            jsonb_agg(jsonb_build_object('scopeItemId',line.scope_item_id::text,'scopeName',line.scope_name,
              'pricingMode',line.pricing_mode,'unit',line.unit,'quantity',line.contracted_quantity::text,
              'unitPrice',line.unit_price::text,'amountCents',line.line_total_cents::text,'notes',line.notes)
              order by line.scope_name,line.id) as items
          from public.professional_contract_lines line
          where line.work_id=history.work_id and line.contract_version_id=history.id
        ) version_lines on true
        where history.work_id=contract.work_id and history.contract_id=contract.id
      ) versions on true
      where contract.work_id=p_work_id
      order by cp.name,contract.updated_at desc,contract.id limit 500
      ) limited_contracts
    ),'[]'::jsonb),
    'measurements',coalesce((
      select jsonb_agg(row_value order by created_at desc,measurement_id)
      from (
        select jsonb_build_object('id',measurement.id::text,'contractId',measurement.contract_id::text,
        'professionalName',cp.name,'status',measurement.status,'revision',measurement.revision,
        'measuredOn',measurement.measured_on::text,'dueOn',measurement.due_on::text,
        'amountCents',measurement.amount_cents::text,'approvalEventId',measurement.approval_event_id::text,
        'cancellationEventId',measurement.cancellation_event_id::text,
        'operationId',measurement.operation_id::text,'obligationId',measurement.obligation_id::text,
        'approvedBy',measurement.approved_by::text,'approvedAt',measurement.approved_at::text,
        'cancelledBy',measurement.cancelled_by::text,'cancelledAt',measurement.cancelled_at::text,
        'cancellationReason',measurement.cancellation_reason,'revisionHistory',revisions.history,
        'lines',measurement_lines.items) as row_value,measurement.created_at as created_at,measurement.id as measurement_id
      from public.professional_measurements measurement
      join public.professional_contracts contract on contract.work_id=measurement.work_id and contract.id=measurement.contract_id
      join public.counterparties cp on cp.work_id=contract.work_id and cp.id=contract.counterparty_id
      left join lateral (
         select jsonb_agg(jsonb_build_object('contractLineId',line.id::text,'scopeName',line.scope_name,
          'pricingMode',line.pricing_mode,'unit',line.unit,'quantity',ml.quantity::text,
          'unitPrice',line.unit_price::text,'amountCents',round(ml.quantity*line.unit_price*100)::bigint::text)
           order by line.scope_name,line.id) as items
        from public.professional_measurement_lines ml
        join public.professional_contract_lines line on line.work_id=ml.work_id and line.id=ml.contract_line_id
        where ml.work_id=measurement.work_id and ml.measurement_id=measurement.id
      ) measurement_lines on true
      left join lateral (
        select jsonb_agg(jsonb_build_object('revision',history.revision,'actorId',history.actor_id::text,
          'snapshot',history.snapshot,'createdAt',history.created_at::text) order by history.revision) as history
        from public.professional_measurement_revisions history
        where history.work_id=measurement.work_id and history.measurement_id=measurement.id
      ) revisions on true
      where measurement.work_id=p_work_id
      order by measurement.created_at desc,measurement.id limit 500
      ) limited_measurements
    ),'[]'::jsonb),
    'advances',coalesce((
      select jsonb_agg(row_value order by occurred_on desc,advance_id)
      from (
        select jsonb_build_object('id',advance.id::text,'contractId',advance.contract_id::text,
        'professionalName',cp.name,'occurredOn',advance.occurred_on::text,'amountCents',advance.amount_cents::text,
        'reason',advance.reason,'financeEventId',advance.finance_event_id::text,'creditEffectId',advance.credit_effect_id::text,
        'availableCents',(credit.delta_cents+coalesce(consumed.amount_cents,0))::text,
        'reversedCents',coalesce(reversals.amount_cents,0)::text,
        'netAmountCents',(advance.amount_cents-coalesce(reversals.amount_cents,0))::text) as row_value,
        advance.occurred_on as occurred_on,advance.id as advance_id
      from public.professional_advances advance
      join public.professional_contracts contract on contract.work_id=advance.work_id and contract.id=advance.contract_id
      join public.counterparties cp on cp.work_id=contract.work_id and cp.id=contract.counterparty_id
      join public.supplier_credit_effects credit on credit.work_id=advance.work_id and credit.id=advance.credit_effect_id
      left join lateral (select sum(child.delta_cents)::numeric as amount_cents from public.supplier_credit_effects child
        where child.work_id=credit.work_id and child.source_effect_id=credit.id) consumed on true
      left join lateral (select sum(-reversal.delta_cents)::numeric as amount_cents from public.supplier_credit_effects reversal
        where reversal.work_id=credit.work_id and reversal.source_effect_id=credit.id and reversal.effect_type='reverse') reversals on true
      where advance.work_id=p_work_id
      order by advance.occurred_on desc,advance.id limit 500
      ) limited_advances
    ),'[]'::jsonb),
    'credits',coalesce((
      select jsonb_agg(row_value order by created_at,credit_effect_id)
      from (
        select jsonb_build_object('contractId',source.contract_id::text,'creditEffectId',credit.id::text,
        'sourceType',source.source_type,'amountCents',credit.delta_cents::text,
        'availableCents',(credit.delta_cents+coalesce(consumed.amount_cents,0))::text) as row_value,
        source.created_at as created_at,source.credit_effect_id as credit_effect_id
      from public.professional_contract_credits source
      join public.supplier_credit_effects credit on credit.work_id=source.work_id and credit.id=source.credit_effect_id
      left join lateral (select sum(child.delta_cents)::numeric as amount_cents from public.supplier_credit_effects child
        where child.work_id=credit.work_id and child.source_effect_id=credit.id) consumed on true
      where source.work_id=p_work_id and credit.delta_cents > 0
      order by source.created_at,source.credit_effect_id limit 500
      ) limited_credits
    ),'[]'::jsonb),
    'payables',coalesce((
      select jsonb_agg(row_value order by due_on,installment_id)
      from (
        select jsonb_build_object('contractId',measurement.contract_id::text,'measurementId',measurement.id::text,
        'professionalName',cp.name,'installmentId',installment.id::text,'dueOn',coalesce(latest_due.new_due_on,installment.due_on)::text,
        'originalCents',installment.original_amount_cents::text,'adjustedCents',coalesce(adj.amount_cents,0)::text,
        'settledCents',coalesce(alloc.amount_cents,0)::text,
        'remainingCents',(installment.original_amount_cents+coalesce(adj.amount_cents,0)-coalesce(alloc.amount_cents,0))::text) as row_value,
        coalesce(latest_due.new_due_on,installment.due_on) as due_on,installment.id as installment_id
      from public.professional_measurements measurement
      join public.professional_contracts contract on contract.work_id=measurement.work_id and contract.id=measurement.contract_id
      join public.counterparties cp on cp.work_id=contract.work_id and cp.id=contract.counterparty_id
      join public.installments installment on installment.work_id=measurement.work_id
        and installment.obligation_id=measurement.obligation_id
      left join lateral (select sum(amount_delta_cents)::numeric as amount_cents from public.installment_adjustments a
        where a.work_id=installment.work_id and a.installment_id=installment.id) adj on true
      left join lateral (select sum(amount_cents)::numeric as amount_cents from public.payment_allocations a
        where a.work_id=installment.work_id and a.installment_id=installment.id) alloc on true
      left join lateral (select new_due_on from public.installment_adjustments a
        where a.work_id=installment.work_id and a.installment_id=installment.id and a.new_due_on is not null
        order by a.created_at desc,a.id desc limit 1) latest_due on true
      where measurement.work_id=p_work_id and measurement.status in ('approved','cancelled')
      order by coalesce(latest_due.new_due_on,installment.due_on),installment.id limit 500
      ) limited_payables
    ),'[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

alter function public.professional_overview(uuid) owner to postgres;
revoke all on function public.professional_overview(uuid) from public,anon;
grant execute on function public.professional_overview(uuid) to authenticated;

-- ============================================================================
-- 9. Enhanced financial_event_detail supporting apply_credit and credit effects
-- ============================================================================
create or replace function public.financial_event_detail(p_work_id uuid, p_event_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_commitments jsonb;
  v_recognitions jsonb;
  v_payments jsonb;
  v_adjustments jsonb;
  v_allocations jsonb;
  v_credits jsonb;
begin
  if (select auth.uid()) is null
     or not coalesce(public.owns_work(p_work_id), false)
     or not exists (
       select 1 from public.finance_events as event
       where event.work_id = p_work_id and event.id = p_event_id
     ) then
    raise exception using errcode = '42501', message = 'event not found';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', effect.id,
    'operationItemId', effect.operation_item_id,
    'quantityDelta', effect.quantity_delta::text,
    'amountDeltaCents', effect.amount_delta_cents::text,
    'occurredOn', effect.occurred_on
  ) order by effect.created_at, effect.id), '[]'::jsonb)
  into v_commitments
  from public.commitment_effects as effect
  where effect.work_id = p_work_id and effect.finance_event_id = p_event_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', effect.id,
    'operationItemId', effect.operation_item_id,
    'quantityDelta', effect.quantity_delta::text,
    'amountDeltaCents', effect.amount_delta_cents::text,
    'occurredOn', effect.occurred_on
  ) order by effect.created_at, effect.id), '[]'::jsonb)
  into v_recognitions
  from public.recognition_effects as effect
  where effect.work_id = p_work_id and effect.finance_event_id = p_event_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', payment.id,
    'sourceKind', payment.source_kind,
    'amountCents', payment.amount_cents::text,
    'paidOn', payment.paid_on,
    'reference', payment.reference
  ) order by payment.created_at, payment.id), '[]'::jsonb)
  into v_payments
  from public.payments as payment
  where payment.work_id = p_work_id and payment.finance_event_id = p_event_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', adjustment.id,
    'installmentId', adjustment.installment_id,
    'amountDeltaCents', adjustment.amount_delta_cents::text,
    'reason', adjustment.reason,
    'createdAt', adjustment.created_at
  ) order by adjustment.created_at, adjustment.id), '[]'::jsonb)
  into v_adjustments
  from public.installment_adjustments as adjustment
  where adjustment.work_id = p_work_id and adjustment.finance_event_id = p_event_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'paymentId', allocation.payment_id,
    'creditEffectId', allocation.credit_effect_id,
    'financeEventId', allocation.finance_event_id,
    'installmentId', installment.id,
    'amountCents', allocation.amount_cents::text,
    'installmentNumber', installment.installment_number::text,
    'dueOn', installment.due_on
  ) order by allocation.created_at, allocation.id), '[]'::jsonb)
  into v_allocations
  from public.payment_allocations as allocation
  join public.installments as installment
    on installment.work_id = allocation.work_id and installment.id = allocation.installment_id
  where allocation.work_id = p_work_id
    and (
      (allocation.payment_id is not null and allocation.payment_id in (
        select payment.id from public.payments as payment
        where payment.work_id = p_work_id and payment.finance_event_id = p_event_id
      ))
      or allocation.finance_event_id = p_event_id
      or (
        allocation.credit_effect_id is not null
        and exists (
          select 1 from public.payment_allocations as orig
          where orig.work_id = p_work_id
            and orig.finance_event_id = p_event_id
            and orig.credit_effect_id = allocation.credit_effect_id
            and orig.installment_id = allocation.installment_id
        )
      )
    );

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', credit.id,
    'sourceEffectId', credit.source_effect_id,
    'effectType', credit.effect_type,
    'deltaCents', credit.delta_cents::text,
    'reason', credit.reason
  ) order by credit.created_at, credit.id), '[]'::jsonb)
  into v_credits
  from public.supplier_credit_effects as credit
  where credit.work_id = p_work_id and credit.finance_event_id = p_event_id;

  return jsonb_build_object(
    'commitments', v_commitments,
    'recognitions', v_recognitions,
    'payments', v_payments,
    'adjustments', v_adjustments,
    'allocations', v_allocations,
    'creditEffects', v_credits
  );
end;
$$;

revoke all on function public.financial_event_detail(uuid, uuid) from public, anon, service_role;
grant execute on function public.financial_event_detail(uuid, uuid) to authenticated;

commit;
