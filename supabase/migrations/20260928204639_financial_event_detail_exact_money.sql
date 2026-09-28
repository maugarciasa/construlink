-- One owner-scoped read model serializes all financial numeric values before
-- they cross PostgREST/JSON, avoiding IEEE-754 rounding in event details.
create function public.financial_event_detail(p_work_id uuid, p_event_id uuid)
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
    'paymentId', payment.id,
    'financeEventId', allocation.finance_event_id,
    'installmentId', installment.id,
    'amountCents', allocation.amount_cents::text,
    'installmentNumber', installment.installment_number::text,
    'dueOn', installment.due_on
  ) order by allocation.created_at, allocation.id), '[]'::jsonb)
  into v_allocations
  from public.payments as payment
  join public.payment_allocations as allocation
    on allocation.work_id = payment.work_id and allocation.payment_id = payment.id
  join public.installments as installment
    on installment.work_id = allocation.work_id and installment.id = allocation.installment_id
  where payment.work_id = p_work_id and payment.finance_event_id = p_event_id;

  return jsonb_build_object(
    'commitments', v_commitments,
    'recognitions', v_recognitions,
    'payments', v_payments,
    'adjustments', v_adjustments,
    'allocations', v_allocations
  );
end;
$$;

revoke all on function public.financial_event_detail(uuid, uuid) from public, anon, service_role;
grant execute on function public.financial_event_detail(uuid, uuid) to authenticated;
