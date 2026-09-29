begin;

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
  select * into v_operation from public.operations where work_id=p_work_id and id=v_measurement.operation_id for update;
  if not found or v_operation.status <> 'confirmed' or v_operation.discount_cents <> 0 or v_operation.freight_cents <> 0 then
    raise exception using errcode='23514', message='measurement operation has later financial adjustments; use the finance correction workflow';
  end if;
  if exists (select 1 from public.payment_allocations pa
    join public.installments i on i.work_id=pa.work_id and i.id=pa.installment_id
    where pa.work_id=p_work_id and i.obligation_id=v_measurement.obligation_id and pa.credit_effect_id is not null) then
    raise exception using errcode='23514', message='applied advance must be reversed through finance before cancelling this measurement';
  end if;
  select count(*) into v_open from public.installments
  where work_id=p_work_id and obligation_id=v_measurement.obligation_id;
  if v_open <> 1 then raise exception using errcode='23514', message='measurement obligation must have one installment for safe cancellation'; end if;
  select id into v_installment.id from public.installments
  where work_id=p_work_id and obligation_id=v_measurement.obligation_id order by id limit 1;
  select * into v_installment from public.installments where work_id=p_work_id and id=v_installment.id for update;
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
        where cl.work_id=p_work_id and cl.scope_item_id=oi.scope_item_id)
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
      if v_payment.available_cents > 0 then
        v_take := least(v_left,v_payment.available_cents);
        v_credits := v_credits || jsonb_build_array(jsonb_build_object('paymentId',v_payment.id::text,'amountCents',v_take::bigint::text));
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

commit;

