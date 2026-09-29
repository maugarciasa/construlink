-- Keep the public activity page capped at 100 while the private report path reads
-- one owner-scoped window. Event paid amounts come only from signed installment
-- allocations; cash remains the signed ledger sum, including advances/refunds.
grant usage on schema app_private to authenticated;
create function app_private.financial_activity_window(
  p_work_id uuid,
  p_from date,
  p_to date,
  p_counterparty_id uuid,
  p_category_id uuid,
  p_stage_id uuid,
  p_environment_id uuid,
  p_limit integer,
  p_offset integer
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_rows jsonb;
begin
  if auth.uid() is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  if p_limit is null or p_limit not between 1 and 5001 or p_offset is null or p_offset not between 0 and 100000
     or (p_from is not null and p_to is not null and p_from > p_to) then
    raise exception using errcode = '22023', message = 'invalid financial activity filters';
  end if;

  with event_scope as (
    select ce.finance_event_id, oi.scope_item_id
    from public.commitment_effects as ce
    join public.operation_items as oi on oi.work_id = ce.work_id and oi.id = ce.operation_item_id
    where ce.work_id = p_work_id
    union all
    select re.finance_event_id, oi.scope_item_id
    from public.recognition_effects as re
    join public.operation_items as oi on oi.work_id = re.work_id and oi.id = re.operation_item_id
    where re.work_id = p_work_id
    union all
    select pa.finance_event_id, oi.scope_item_id
    from public.payment_allocations as pa
    join public.installments as i on i.work_id = pa.work_id and i.id = pa.installment_id
    join public.obligations as o on o.work_id = i.work_id and o.id = i.obligation_id
    join public.operation_items as oi on oi.work_id = o.work_id and oi.operation_id = o.operation_id
    where pa.work_id = p_work_id and o.operation_id is not null
  ), filtered_events as (
    select e.*
    from public.finance_events as e
    where e.work_id = p_work_id
      and (p_from is null or e.occurred_on >= p_from)
      and (p_to is null or e.occurred_on <= p_to)
      and (p_counterparty_id is null or
        exists (select 1 from public.payments as p where p.work_id=e.work_id and p.finance_event_id=e.id and p.counterparty_id=p_counterparty_id)
        or exists (select 1 from public.obligations as o where o.work_id=e.work_id and o.counterparty_id=p_counterparty_id
          and (exists (select 1 from public.payment_allocations as pa join public.installments as i on i.work_id=pa.work_id and i.id=pa.installment_id where pa.work_id=e.work_id and pa.finance_event_id=e.id and i.obligation_id=o.id)
            or exists (select 1 from public.installment_adjustments as ia join public.installments as i on i.work_id=ia.work_id and i.id=ia.installment_id where ia.work_id=e.work_id and ia.finance_event_id=e.id and i.obligation_id=o.id)))
        or exists (select 1 from public.commitment_effects as ce join public.operation_items as oi on oi.work_id=ce.work_id and oi.id=ce.operation_item_id join public.operations as o on o.work_id=oi.work_id and o.id=oi.operation_id where ce.work_id=e.work_id and ce.finance_event_id=e.id and o.counterparty_id=p_counterparty_id)
        or exists (select 1 from public.supplier_credit_effects as sc where sc.work_id=e.work_id and sc.finance_event_id=e.id and sc.counterparty_id=p_counterparty_id)
      )
      and (p_category_id is null and p_stage_id is null and p_environment_id is null or exists (
        select 1 from event_scope as es
        join public.scope_items as si on si.work_id=p_work_id and si.id=es.scope_item_id
        where es.finance_event_id=e.id
          and (p_category_id is null or si.category_id=p_category_id)
          and (p_stage_id is null or si.stage_id=p_stage_id)
          and (p_environment_id is null or si.environment_id=p_environment_id)
      ))
  ), event_values as (
    select e.*,
      coalesce((select sum(ce.amount_delta_cents)::numeric from public.commitment_effects as ce where ce.work_id=e.work_id and ce.finance_event_id=e.id),0) as commitment_cents,
      coalesce((select sum(re.amount_delta_cents)::numeric from public.recognition_effects as re where re.work_id=e.work_id and re.finance_event_id=e.id),0) as recognized_cents,
      coalesce((select sum(pa.amount_cents)::numeric from public.payment_allocations as pa where pa.work_id=e.work_id and pa.finance_event_id=e.id and pa.payment_id is not null),0) as paid_cents,
      coalesce((select sum(c.amount_cents)::numeric from public.cash_entries as c where c.work_id=e.work_id and c.finance_event_id=e.id),0) as cash_cents,
      coalesce(
        (select cp.name from public.payments as p join public.counterparties as cp on cp.work_id=p.work_id and cp.id=p.counterparty_id where p.work_id=e.work_id and p.finance_event_id=e.id order by p.id limit 1),
        (select cp.name from public.operations as o join public.counterparties as cp on cp.work_id=o.work_id and cp.id=o.counterparty_id join public.operation_items as oi on oi.work_id=o.work_id and oi.operation_id=o.id join public.commitment_effects as ce on ce.work_id=oi.work_id and ce.operation_item_id=oi.id where o.work_id=e.work_id and ce.finance_event_id=e.id order by o.id limit 1),
        (select cp.name from public.supplier_credit_effects as sc join public.counterparties as cp on cp.work_id=sc.work_id and cp.id=sc.counterparty_id where sc.work_id=e.work_id and sc.finance_event_id=e.id order by sc.id limit 1)
      ) as counterparty_name
    from filtered_events as e
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'eventId', id,
    'occurredOn', occurred_on::text,
    'type', type,
    'description', reason,
    'counterparty', counterparty_name,
    'commitmentCents', commitment_cents::text,
    'recognizedCents', recognized_cents::text,
    'paidCents', paid_cents::text,
    'cashCents', cash_cents::text
  ) order by occurred_on desc, recorded_at desc, id desc), '[]'::jsonb)
  into v_rows
  from (
    select * from event_values order by occurred_on desc, recorded_at desc, id desc limit p_limit offset p_offset
  ) as page;
  return v_rows;
end;
$$;
revoke all on function app_private.financial_activity_window(uuid, date, date, uuid, uuid, uuid, uuid, integer, integer) from public, anon, service_role;
grant execute on function app_private.financial_activity_window(uuid, date, date, uuid, uuid, uuid, uuid, integer, integer) to authenticated;

create or replace function public.financial_activity(
  p_work_id uuid,
  p_from date default null,
  p_to date default null,
  p_counterparty_id uuid default null,
  p_category_id uuid default null,
  p_stage_id uuid default null,
  p_environment_id uuid default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  if p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset not between 0 and 100000
     or (p_from is not null and p_to is not null and p_from > p_to) then
    raise exception using errcode = '22023', message = 'invalid financial activity filters';
  end if;
  return app_private.financial_activity_window(
    p_work_id, p_from, p_to, p_counterparty_id,
    p_category_id, p_stage_id, p_environment_id, p_limit, p_offset
  );
end;
$$;

revoke all on function public.financial_activity(uuid, date, date, uuid, uuid, uuid, uuid, integer, integer) from public, anon, service_role;
grant execute on function public.financial_activity(uuid, date, date, uuid, uuid, uuid, uuid, integer, integer) to authenticated;
-- Keep the snapshot API stable while making operation-level payment obligations
-- independent from item dimensions and deriving paid/cash from their ledgers.
-- One invoker-scoped RPC composes every financial report section under the
-- statement snapshot of this STABLE function call. Monetary aggregates remain
-- decimal strings at the JSON boundary.
create or replace function public.financial_report_snapshot(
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

  -- Use one owner-scoped internal read and request one extra event to distinguish
  -- exactly 5,000 from truncation. The public activity RPC remains capped at 100.
  v_page := app_private.financial_activity_window(
    p_work_id, p_from, p_to, p_counterparty_id,
    p_category_id, p_stage_id, p_environment_id, v_event_limit + 1, 0
  );
  v_events_truncated := jsonb_array_length(v_page) > v_event_limit;
  if v_events_truncated then
    select coalesce(jsonb_agg(page.value order by page.ordinality), '[]'::jsonb)
      into v_events
    from jsonb_array_elements(v_page) with ordinality as page(value, ordinality)
    where page.ordinality <= v_event_limit;
  else
    v_events := v_page;
  end if;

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
  -- Items are not persisted as allocations of an obligation installment.
  -- Keep payable rows whole; category/stage/environment filters must not fan
  -- out or partially attribute this operation-level balance.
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
  -- Only signed payment allocations count as paid. Supplier-credit allocations
  -- settle installments but are not cash payments; reversals remain negative.
  payment_totals as (
    select payment.counterparty_id, sum(allocation.amount_cents)::numeric as cents
    from public.payment_allocations as allocation
    join public.payments as payment
      on payment.work_id = allocation.work_id and payment.id = allocation.payment_id
    join public.finance_events as event
      on event.work_id = allocation.work_id and event.id = allocation.finance_event_id
    where allocation.work_id = p_work_id and allocation.payment_id is not null
      and (p_from is null or event.occurred_on >= p_from)
      and (p_to is null or event.occurred_on <= p_to)
      and (p_counterparty_id is null or payment.counterparty_id = p_counterparty_id)
    group by payment.counterparty_id
  ),
  -- Cash is a separate signed ledger. Advances, refunds and reversals may not
  -- have installment allocations, so do not dimension-filter or infer it from
  -- payment face values.
  cash_totals as (
    select payment.counterparty_id, sum(cash.amount_cents)::numeric as cents
    from public.cash_entries as cash
    join public.payments as payment
      on payment.work_id = cash.work_id and payment.id = cash.payment_id
    where cash.work_id = p_work_id and cash.payment_id is not null
      and (p_from is null or cash.occurred_on >= p_from)
      and (p_to is null or cash.occurred_on <= p_to)
      and (p_counterparty_id is null or payment.counterparty_id = p_counterparty_id)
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
    'dimensionFiltersApplied', jsonb_build_object(
      'events', true,
      'recognizedCostsAndCommitments', true,
      'payables', false,
      'supplierPaidAndCash', false
    ),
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
