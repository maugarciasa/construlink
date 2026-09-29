-- One invoker-scoped RPC composes every financial report section under the
-- statement snapshot of this STABLE function call. Monetary aggregates remain
-- decimal strings at the JSON boundary.
create function public.financial_report_snapshot(
  p_work_id uuid,
  p_from date default null,
  p_to date default null,
  p_counterparty_id uuid default null,
  p_category_id uuid default null,
  p_stage_id uuid default null,
  p_environment_id uuid default null
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_work jsonb;
  v_work_name text;
  v_timezone text;
  v_as_of date;
  v_generated_at timestamptz := statement_timestamp();
  v_summary jsonb;
  v_dimensions jsonb;
  v_events jsonb := '[]'::jsonb;
  v_page jsonb;
  v_offset integer := 0;
  v_event_limit constant integer := 5000;
  v_events_truncated boolean := false;
  v_financial_sections jsonb;
begin
  if auth.uid() is null or not coalesce(public.owns_work(p_work_id), false) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  if (p_from is not null and p_to is not null and p_from > p_to) then
    raise exception using errcode = '22023', message = 'invalid report period';
  end if;

  select work.name, work.timezone,
    (v_generated_at at time zone work.timezone)::date
  into v_work_name, v_timezone, v_as_of
  from public.works as work
  where work.id = p_work_id;
  if not found then
    raise exception using errcode = '42501', message = 'work not found';
  end if;

  v_summary := public.financial_summary(p_work_id, v_as_of);
  v_dimensions := public.financial_cost_dimensions(
    p_work_id, p_from, p_to, p_counterparty_id,
    p_category_id, p_stage_id, p_environment_id
  );

  -- The nested read model is STABLE and runs under this RPC's statement
  -- snapshot. Read one extra page to distinguish exactly 5,000 from truncation.
  loop
    v_page := public.financial_activity(
      p_work_id, p_from, p_to, p_counterparty_id,
      p_category_id, p_stage_id, p_environment_id, 100, v_offset
    );
    if v_offset < v_event_limit then
      v_events := v_events || v_page;
    elsif jsonb_array_length(v_page) > 0 then
      v_events_truncated := true;
      exit;
    end if;
    exit when jsonb_array_length(v_page) < 100;
    v_offset := v_offset + 100;
  end loop;

  with
  adjustment_totals as (
    select adjustment.installment_id,
      sum(coalesce(adjustment.amount_delta_cents, 0))::numeric as delta_cents,
      (array_agg(adjustment.new_due_on order by adjustment.created_at desc, adjustment.id desc)
        filter (where adjustment.new_due_on is not null))[1] as new_due_on
    from public.installment_adjustments as adjustment
    where adjustment.work_id = p_work_id
    group by adjustment.installment_id
  ),
  allocation_totals as (
    select allocation.installment_id, sum(allocation.amount_cents)::numeric as settled_cents
    from public.payment_allocations as allocation
    where allocation.work_id = p_work_id
    group by allocation.installment_id
  ),
  installment_values as (
    select installment.id as installment_id, obligation.id as obligation_id,
      coalesce(adjustment.new_due_on, installment.due_on) as due_on,
      obligation.description, obligation.counterparty_id, counterparty.name as counterparty,
      installment.original_amount_cents::numeric as original_cents,
      coalesce(adjustment.delta_cents, 0) as adjusted_cents,
      coalesce(allocation.settled_cents, 0) as settled_cents,
      installment.original_amount_cents::numeric + coalesce(adjustment.delta_cents, 0)
        - coalesce(allocation.settled_cents, 0) as remaining_cents
    from public.installments as installment
    join public.obligations as obligation
      on obligation.work_id = installment.work_id and obligation.id = installment.obligation_id
    join public.counterparties as counterparty
      on counterparty.work_id = obligation.work_id and counterparty.id = obligation.counterparty_id
    left join adjustment_totals as adjustment on adjustment.installment_id = installment.id
    left join allocation_totals as allocation on allocation.installment_id = installment.id
    where installment.work_id = p_work_id
      and (p_from is null or coalesce(adjustment.new_due_on, installment.due_on) >= p_from)
      and (p_to is null or coalesce(adjustment.new_due_on, installment.due_on) <= p_to)
      and (p_counterparty_id is null or obligation.counterparty_id = p_counterparty_id)
      and (p_category_id is null or exists (
        select 1 from public.operation_items as item
        join public.scope_items as scope on scope.work_id = item.work_id and scope.id = item.scope_item_id
        where item.work_id = obligation.work_id and item.operation_id = obligation.operation_id
          and scope.category_id = p_category_id
      ))
      and (p_stage_id is null or exists (
        select 1 from public.operation_items as item
        join public.scope_items as scope on scope.work_id = item.work_id and scope.id = item.scope_item_id
        where item.work_id = obligation.work_id and item.operation_id = obligation.operation_id
          and scope.stage_id = p_stage_id
      ))
      and (p_environment_id is null or exists (
        select 1 from public.operation_items as item
        join public.scope_items as scope on scope.work_id = item.work_id and scope.id = item.scope_item_id
        where item.work_id = obligation.work_id and item.operation_id = obligation.operation_id
          and scope.environment_id = p_environment_id
      ))
  ),
  commitment_totals as (
    select operation.counterparty_id, sum(effect.amount_delta_cents)::numeric as cents
    from public.commitment_effects as effect
    join public.operation_items as item
      on item.work_id = effect.work_id and item.id = effect.operation_item_id
    join public.operations as operation
      on operation.work_id = item.work_id and operation.id = item.operation_id
    left join public.scope_items as scope
      on scope.work_id = item.work_id and scope.id = item.scope_item_id
    where effect.work_id = p_work_id and operation.counterparty_id is not null
      and (p_from is null or effect.occurred_on >= p_from)
      and (p_to is null or effect.occurred_on <= p_to)
      and (p_counterparty_id is null or operation.counterparty_id = p_counterparty_id)
      and (p_category_id is null or scope.category_id = p_category_id)
      and (p_stage_id is null or scope.stage_id = p_stage_id)
      and (p_environment_id is null or scope.environment_id = p_environment_id)
    group by operation.counterparty_id
  ),
  recognition_totals as (
    select operation.counterparty_id, sum(effect.amount_delta_cents)::numeric as cents
    from public.recognition_effects as effect
    join public.operation_items as item
      on item.work_id = effect.work_id and item.id = effect.operation_item_id
    join public.operations as operation
      on operation.work_id = item.work_id and operation.id = item.operation_id
    left join public.scope_items as scope
      on scope.work_id = item.work_id and scope.id = item.scope_item_id
    where effect.work_id = p_work_id and operation.counterparty_id is not null
      and (p_from is null or effect.occurred_on >= p_from)
      and (p_to is null or effect.occurred_on <= p_to)
      and (p_counterparty_id is null or operation.counterparty_id = p_counterparty_id)
      and (p_category_id is null or scope.category_id = p_category_id)
      and (p_stage_id is null or scope.stage_id = p_stage_id)
      and (p_environment_id is null or scope.environment_id = p_environment_id)
    group by operation.counterparty_id
  ),
  payment_totals as (
    select payment.counterparty_id, sum(payment.amount_cents)::numeric as cents
    from public.payments as payment
    join public.finance_events as event
      on event.work_id = payment.work_id and event.id = payment.finance_event_id
    where payment.work_id = p_work_id
      and (p_from is null or event.occurred_on >= p_from)
      and (p_to is null or event.occurred_on <= p_to)
      and (p_counterparty_id is null or payment.counterparty_id = p_counterparty_id)
      and ((p_category_id is null and p_stage_id is null and p_environment_id is null) or exists (
        select 1 from public.payment_allocations as allocation
        join public.installments as installment
          on installment.work_id = allocation.work_id and installment.id = allocation.installment_id
        join public.obligations as obligation
          on obligation.work_id = installment.work_id and obligation.id = installment.obligation_id
        join public.operation_items as item
          on item.work_id = obligation.work_id and item.operation_id = obligation.operation_id
        left join public.scope_items as scope
          on scope.work_id = item.work_id and scope.id = item.scope_item_id
        where allocation.work_id = payment.work_id and allocation.finance_event_id = event.id
          and (p_category_id is null or scope.category_id = p_category_id)
          and (p_stage_id is null or scope.stage_id = p_stage_id)
          and (p_environment_id is null or scope.environment_id = p_environment_id)
      ))
    group by payment.counterparty_id
  ),
  cash_totals as (
    select payment.counterparty_id, sum(cash.amount_cents)::numeric as cents
    from public.cash_entries as cash
    join public.payments as payment
      on payment.work_id = cash.work_id and payment.id = cash.payment_id
    join public.finance_events as event
      on event.work_id = cash.work_id and event.id = cash.finance_event_id
    where cash.work_id = p_work_id
      and (p_from is null or event.occurred_on >= p_from)
      and (p_to is null or event.occurred_on <= p_to)
      and (p_counterparty_id is null or payment.counterparty_id = p_counterparty_id)
      and ((p_category_id is null and p_stage_id is null and p_environment_id is null) or exists (
        select 1 from public.payment_allocations as allocation
        join public.installments as installment
          on installment.work_id = allocation.work_id and installment.id = allocation.installment_id
        join public.obligations as obligation
          on obligation.work_id = installment.work_id and obligation.id = installment.obligation_id
        join public.operation_items as item
          on item.work_id = obligation.work_id and item.operation_id = obligation.operation_id
        left join public.scope_items as scope
          on scope.work_id = item.work_id and scope.id = item.scope_item_id
        where allocation.work_id = payment.work_id and allocation.finance_event_id = event.id
          and (p_category_id is null or scope.category_id = p_category_id)
          and (p_stage_id is null or scope.stage_id = p_stage_id)
          and (p_environment_id is null or scope.environment_id = p_environment_id)
      ))
    group by payment.counterparty_id
  ),
  payable_totals as (
    select counterparty_id, sum(remaining_cents)::numeric as cents
    from installment_values group by counterparty_id
  ),
  counterparties as (
    select party.id, party.name, profile.specialty,
      coalesce(commitments.cents, 0)::numeric as commitment_cents,
      coalesce(recognitions.cents, 0)::numeric as recognized_cents,
      coalesce(payables.cents, 0)::numeric as payable_cents,
      coalesce(payments.cents, 0)::numeric as paid_cents,
      coalesce(cash.cents, 0)::numeric as cash_cents
    from public.counterparties as party
    left join public.professional_profiles as profile
      on profile.work_id = party.work_id and profile.counterparty_id = party.id
    left join commitment_totals as commitments on commitments.counterparty_id = party.id
    left join recognition_totals as recognitions on recognitions.counterparty_id = party.id
    left join payable_totals as payables on payables.counterparty_id = party.id
    left join payment_totals as payments on payments.counterparty_id = party.id
    left join cash_totals as cash on cash.counterparty_id = party.id
    where party.work_id = p_work_id
      and (p_counterparty_id is null or party.id = p_counterparty_id)
      and (profile.counterparty_id is not null or coalesce(commitments.cents, 0) <> 0
        or coalesce(recognitions.cents, 0) <> 0 or coalesce(payables.cents, 0) <> 0
        or coalesce(payments.cents, 0) <> 0 or coalesce(cash.cents, 0) <> 0)
  ),
  ranked_counterparties as (
    select counterparties.*,
      row_number() over (partition by (specialty is not null) order by name, id) as row_number
    from counterparties
  )
  select jsonb_build_object(
    'payables', jsonb_build_object(
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object(
          'installmentId', page.installment_id::text, 'obligationId', page.obligation_id::text,
          'dueOn', page.due_on::text, 'description', page.description,
          'counterpartyId', page.counterparty_id::text, 'counterparty', page.counterparty,
          'originalCents', page.original_cents::text, 'adjustedCents', page.adjusted_cents::text,
          'settledCents', page.settled_cents::text, 'remainingCents', page.remaining_cents::text,
          'status', case when page.remaining_cents <= 0 then 'paid'
            when page.due_on < v_as_of then 'overdue' else 'open' end
        ) order by page.due_on, page.installment_id)
        from (select * from installment_values order by due_on, installment_id limit 5000) as page
      ), '[]'::jsonb),
      'count', (select count(*) from installment_values),
      'remainingCents', coalesce((select sum(remaining_cents)::numeric from installment_values), 0)::text,
      'openCents', coalesce((select sum(remaining_cents)::numeric from installment_values where remaining_cents > 0), 0)::text,
      'settledCents', coalesce((select sum(settled_cents)::numeric from installment_values), 0)::text,
      'truncated', (select count(*) > 5000 from installment_values)
    ),
    'suppliers', jsonb_build_object(
      'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'counterpartyId', id::text, 'name', name, 'recognizedCents', recognized_cents::text,
        'commitmentCents', commitment_cents::text, 'payableCents', payable_cents::text,
        'paidCents', paid_cents::text, 'cashCents', cash_cents::text
      ) order by name, id) from ranked_counterparties where specialty is null and row_number <= 1000), '[]'::jsonb),
      'count', count(*) filter (where specialty is null),
      'recognizedCents', coalesce(sum(recognized_cents) filter (where specialty is null), 0)::text,
      'commitmentCents', coalesce(sum(commitment_cents) filter (where specialty is null), 0)::text,
      'payableCents', coalesce(sum(payable_cents) filter (where specialty is null), 0)::text,
      'paidCents', coalesce(sum(paid_cents) filter (where specialty is null), 0)::text,
      'cashCents', coalesce(sum(cash_cents) filter (where specialty is null), 0)::text,
      'truncated', count(*) filter (where specialty is null) > 1000
    ),
    'professionals', jsonb_build_object(
      'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'counterpartyId', id::text, 'name', name, 'specialty', specialty,
        'recognizedCents', recognized_cents::text, 'commitmentCents', commitment_cents::text,
        'payableCents', payable_cents::text, 'paidCents', paid_cents::text, 'cashCents', cash_cents::text
      ) order by name, id) from ranked_counterparties where specialty is not null and row_number <= 1000), '[]'::jsonb),
      'count', count(*) filter (where specialty is not null),
      'recognizedCents', coalesce(sum(recognized_cents) filter (where specialty is not null), 0)::text,
      'commitmentCents', coalesce(sum(commitment_cents) filter (where specialty is not null), 0)::text,
      'payableCents', coalesce(sum(payable_cents) filter (where specialty is not null), 0)::text,
      'paidCents', coalesce(sum(paid_cents) filter (where specialty is not null), 0)::text,
      'cashCents', coalesce(sum(cash_cents) filter (where specialty is not null), 0)::text,
      'truncated', count(*) filter (where specialty is not null) > 1000
    )
  ) into v_financial_sections
  from ranked_counterparties;

  v_work := jsonb_build_object('id', p_work_id::text, 'name', v_work_name);
  return jsonb_build_object(
    'templateVersion', '1',
    'generatedAt', pg_catalog.to_char(v_generated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'work', v_work,
    'filters', jsonb_strip_nulls(jsonb_build_object(
      'from', p_from::text, 'to', p_to::text, 'counterpartyId', p_counterparty_id::text,
      'categoryId', p_category_id::text, 'stageId', p_stage_id::text, 'environmentId', p_environment_id::text
    )),
    'summary', v_summary,
    'costDimensions', v_dimensions,
    'events', v_events,
    'eventsTruncated', v_events_truncated,
    'payables', v_financial_sections->'payables',
    'suppliers', v_financial_sections->'suppliers',
    'professionals', v_financial_sections->'professionals'
  );
end;
$$;

revoke all on function public.financial_report_snapshot(uuid, date, date, uuid, uuid, uuid, uuid) from public, anon, service_role;
grant execute on function public.financial_report_snapshot(uuid, date, date, uuid, uuid, uuid, uuid) to authenticated;
