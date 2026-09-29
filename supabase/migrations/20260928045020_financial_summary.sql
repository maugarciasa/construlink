-- Owner-scoped, single-statement dashboard snapshot. Every monetary value is emitted as text.
create function public.financial_summary(p_work_id uuid, p_as_of date default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_as_of date;
  v_as_of_exclusive timestamptz;
  v_result jsonb;
begin
  if (select auth.uid()) is null or not coalesce(public.owns_work(p_work_id), false) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  select coalesce(p_as_of, (pg_catalog.now() at time zone work.timezone)::date),
    (coalesce(p_as_of, (pg_catalog.now() at time zone work.timezone)::date) + 1)::timestamp at time zone work.timezone
    into v_as_of, v_as_of_exclusive
  from public.works as work where work.id = p_work_id;
  if not found then raise exception using errcode = '42501', message = 'work not found'; end if;

  with
  budget_selection as (
    select
      (select version.id from public.budget_versions as version
        where version.work_id = p_work_id and version.is_initial and version.approved_at is not null
          and version.approved_at < v_as_of_exclusive
        order by version.version_number desc limit 1) as initial_id,
      (select version.id from public.budget_versions as version
        where version.work_id = p_work_id and version.approved_at is not null
          and version.approved_at < v_as_of_exclusive
        order by version.version_number desc limit 1) as current_id
  ),
  budget_totals as (
    select
      selected.initial_id is not null as has_initial,
      selected.current_id is not null as has_current,
      coalesce((select sum(line.line_total_cents)::numeric from public.budget_lines as line
        where line.work_id = p_work_id and line.budget_version_id = selected.initial_id
          and line.cost_domain_snapshot = 'construction'), 0)::numeric as initial_construction,
      coalesce((select sum(line.line_total_cents)::numeric from public.budget_lines as line
        where line.work_id = p_work_id and line.budget_version_id = selected.initial_id
          and line.cost_domain_snapshot = 'land'), 0)::numeric as initial_land,
      coalesce((select sum(line.line_total_cents)::numeric from public.budget_lines as line
        where line.work_id = p_work_id and line.budget_version_id = selected.initial_id
          and line.cost_domain_snapshot = 'documentation'), 0)::numeric as initial_documentation,
      coalesce((select sum(line.line_total_cents)::numeric from public.budget_lines as line
        where line.work_id = p_work_id and line.budget_version_id = selected.initial_id
          and line.cost_domain_snapshot = 'financing'), 0)::numeric as initial_financing,
      coalesce((select sum(line.line_total_cents)::numeric from public.budget_lines as line
        where line.work_id = p_work_id and line.budget_version_id = selected.initial_id
          and line.cost_domain_snapshot = 'other'), 0)::numeric as initial_other,
      coalesce((select sum(line.line_total_cents)::numeric from public.budget_lines as line
        where line.work_id = p_work_id and line.budget_version_id = selected.current_id
          and line.cost_domain_snapshot = 'construction'), 0)::numeric as current_construction,
      coalesce((select sum(line.line_total_cents)::numeric from public.budget_lines as line
        where line.work_id = p_work_id and line.budget_version_id = selected.current_id
          and line.cost_domain_snapshot = 'land'), 0)::numeric as current_land,
      coalesce((select sum(line.line_total_cents)::numeric from public.budget_lines as line
        where line.work_id = p_work_id and line.budget_version_id = selected.current_id
          and line.cost_domain_snapshot = 'documentation'), 0)::numeric as current_documentation,
      coalesce((select sum(line.line_total_cents)::numeric from public.budget_lines as line
        where line.work_id = p_work_id and line.budget_version_id = selected.current_id
          and line.cost_domain_snapshot = 'financing'), 0)::numeric as current_financing,
      coalesce((select sum(line.line_total_cents)::numeric from public.budget_lines as line
        where line.work_id = p_work_id and line.budget_version_id = selected.current_id
          and line.cost_domain_snapshot = 'other'), 0)::numeric as current_other
    from budget_selection as selected
  ),
  recognition_by_domain as (
    select operation.cost_domain, sum(effect.amount_delta_cents)::numeric as amount_cents
    from public.recognition_effects as effect
    join public.operation_items as item
      on item.work_id = effect.work_id and item.id = effect.operation_item_id
    join public.operations as operation
      on operation.work_id = item.work_id and operation.id = item.operation_id
    where effect.work_id = p_work_id and effect.occurred_on <= v_as_of
    group by operation.cost_domain
  ),
  recognized_totals as (
    select
      coalesce(sum(amount_cents) filter (where cost_domain = 'construction'), 0)::numeric as construction,
      coalesce(sum(amount_cents) filter (where cost_domain = 'land'), 0)::numeric as land,
      coalesce(sum(amount_cents) filter (where cost_domain = 'documentation'), 0)::numeric as documentation,
      coalesce(sum(amount_cents) filter (where cost_domain = 'financing'), 0)::numeric as financing,
      coalesce(sum(amount_cents) filter (where cost_domain = 'other'), 0)::numeric as other
    from recognition_by_domain
  ),
  commitment_effects_by_item as (
    select effect.work_id, effect.operation_item_id, sum(effect.amount_delta_cents)::numeric as amount_cents
    from public.commitment_effects as effect
    where effect.work_id = p_work_id and effect.occurred_on <= v_as_of
    group by effect.work_id, effect.operation_item_id
  ),
  recognition_effects_by_item as (
    select effect.work_id, effect.operation_item_id, sum(effect.amount_delta_cents)::numeric as amount_cents
    from public.recognition_effects as effect
    where effect.work_id = p_work_id and effect.occurred_on <= v_as_of
    group by effect.work_id, effect.operation_item_id
  ),
  commitment_by_item as (
    select
      operation.cost_domain,
      item.id as operation_item_id,
      coalesce(commitment.amount_cents, 0)::numeric as committed_cents,
      coalesce(recognition.amount_cents, 0)::numeric as recognized_cents
    from public.operation_items as item
    join public.operations as operation
      on operation.work_id = item.work_id and operation.id = item.operation_id
    left join commitment_effects_by_item as commitment
      on commitment.work_id = item.work_id and commitment.operation_item_id = item.id
    left join recognition_effects_by_item as recognition
      on recognition.work_id = item.work_id and recognition.operation_item_id = item.id
    where item.work_id = p_work_id
    group by operation.cost_domain, item.id
  ),
  commitment_totals as (
    select
      coalesce(sum(greatest(committed_cents - recognized_cents, 0)) filter (where cost_domain = 'construction'), 0)::numeric as construction,
      coalesce(sum(greatest(committed_cents - recognized_cents, 0)) filter (where cost_domain = 'land'), 0)::numeric as land,
      coalesce(sum(greatest(committed_cents - recognized_cents, 0)) filter (where cost_domain = 'documentation'), 0)::numeric as documentation,
      coalesce(sum(greatest(committed_cents - recognized_cents, 0)) filter (where cost_domain = 'financing'), 0)::numeric as financing,
      coalesce(sum(greatest(committed_cents - recognized_cents, 0)) filter (where cost_domain = 'other'), 0)::numeric as other
    from commitment_by_item
  ),
  adjustment_by_installment as (
    select adjustment.work_id, adjustment.installment_id,
      coalesce(sum(adjustment.amount_delta_cents), 0)::numeric as amount_cents,
      (array_agg(adjustment.new_due_on order by event.occurred_on desc, adjustment.created_at desc, adjustment.id desc)
        filter (where adjustment.new_due_on is not null))[1] as due_on
    from public.installment_adjustments as adjustment
    join public.finance_events as event
      on event.work_id = adjustment.work_id and event.id = adjustment.finance_event_id
    where adjustment.work_id = p_work_id and event.occurred_on <= v_as_of
    group by adjustment.work_id, adjustment.installment_id
  ),
  allocation_by_installment as (
    select allocation.work_id, allocation.installment_id, sum(allocation.amount_cents)::numeric as amount_cents
    from public.payment_allocations as allocation
    join public.finance_events as event
      on event.work_id = allocation.work_id and event.id = allocation.finance_event_id
    where allocation.work_id = p_work_id and event.occurred_on <= v_as_of
    group by allocation.work_id, allocation.installment_id
  ),
  installment_state as (
    select
      installment.id as installment_id,
      coalesce(adjustment.due_on, installment.due_on) as due_on,
      obligation.id as obligation_id,
      obligation.description,
      obligation.obligation_type,
      obligation.counterparty_id,
      greatest(
        installment.original_amount_cents
        + coalesce(adjustment.amount_cents, 0)
        - coalesce(allocation.amount_cents, 0),
        0
      )::numeric as remaining_cents
    from public.installments as installment
    join public.obligations as obligation
      on obligation.work_id = installment.work_id and obligation.id = installment.obligation_id
    left join adjustment_by_installment as adjustment
      on adjustment.work_id = installment.work_id and adjustment.installment_id = installment.id
    left join allocation_by_installment as allocation
      on allocation.work_id = installment.work_id and allocation.installment_id = installment.id
    where installment.work_id = p_work_id and installment.created_at < v_as_of_exclusive
  ),
  payable_totals as (
    select
      coalesce(sum(remaining_cents), 0)::numeric as total_cents,
      count(*) filter (where remaining_cents > 0 and due_on < v_as_of)::integer as overdue_count,
      coalesce(sum(remaining_cents) filter (where remaining_cents > 0 and due_on < v_as_of), 0)::numeric as overdue_cents,
      coalesce(sum(remaining_cents) filter (where remaining_cents > 0 and due_on between v_as_of and (v_as_of + 30)), 0)::numeric as next_30_days_cents
    from installment_state
  ),
  cash_totals as (
    select coalesce(sum(entry.amount_cents), 0)::numeric as balance_cents
    from public.cash_entries as entry
    where entry.work_id = p_work_id and entry.occurred_on <= v_as_of
  ),
  refund_cash_movements as (
    select date_trunc('month', event.occurred_on::timestamp)::date as month_start,
      entry.amount_cents::numeric as amount_cents
    from public.cash_entries as entry
    join public.finance_events as event
      on event.work_id = entry.work_id and event.id = entry.finance_event_id
    left join public.finance_events as source_event
      on source_event.work_id = event.work_id and source_event.id = event.source_event_id
    where entry.work_id = p_work_id and event.occurred_on <= v_as_of
      and ((entry.entry_type = 'refund' and event.type = 'refund')
        or (entry.entry_type = 'reversal' and event.type = 'reverse' and source_event.type = 'refund'))
  ),
  refund_cash_by_month as (
    select month_start, sum(amount_cents)::numeric as amount_cents
    from refund_cash_movements group by month_start
  ),
  paid_totals as (
    select
      (coalesce(sum(allocation.amount_cents) filter (where allocation.payment_id is not null and event.occurred_on <= v_as_of), 0)
        - coalesce((select sum(refund.amount_cents) from refund_cash_movements as refund), 0))::numeric as paid_cents,
      coalesce(sum(allocation.amount_cents) filter (where allocation.credit_effect_id is not null and event.occurred_on <= v_as_of), 0)::numeric as credited_cents
    from public.payment_allocations as allocation
    join public.finance_events as event
      on event.work_id = allocation.work_id and event.id = allocation.finance_event_id
    where allocation.work_id = p_work_id
  ),
  credit_totals as (
    select coalesce(sum(effect.delta_cents), 0)::numeric as available_cents
    from public.supplier_credit_effects as effect
    join public.finance_events as event
      on event.work_id = effect.work_id and event.id = effect.finance_event_id
    where effect.work_id = p_work_id and event.occurred_on <= v_as_of
  ),
  loan_totals as (
    select coalesce(sum(effect.delta_cents), 0)::numeric as principal_cents
    from public.loan_effects as effect
    where effect.work_id = p_work_id and effect.effect_type in ('disbursement', 'principal_repayment', 'adjustment')
      and effect.occurred_on <= v_as_of
  ),
  forecast_current as (
    select forecast.id, forecast.as_of, forecast.coverage_complete, forecast.published_at,
      forecast.is_stale, forecast.stale_at,
      coalesce(sum(line.remaining_cost_cents) filter (where scope.cost_domain = 'construction'), 0)::numeric as uncovered_cents
    from (
      select version.* from public.forecast_versions as version
      where version.work_id = p_work_id and version.published_at < v_as_of_exclusive
      order by version.published_at desc, version.version_number desc limit 1
    ) as forecast
    left join public.forecast_lines as line
      on line.work_id = forecast.work_id and line.forecast_version_id = forecast.id
    left join public.scope_items as scope
      on scope.work_id = line.work_id and scope.id = line.scope_item_id
    where forecast.work_id = p_work_id
    group by forecast.id, forecast.as_of, forecast.coverage_complete, forecast.published_at,
      forecast.is_stale, forecast.stale_at
  ),
  forecast_state as (
    select forecast.*,
      (coalesce(forecast.is_stale and forecast.stale_at < v_as_of_exclusive, false)
       or exists (
        select 1 from public.recognition_effects as effect
        join public.finance_events as event on event.work_id = effect.work_id and event.id = effect.finance_event_id
        where effect.work_id = p_work_id and event.occurred_on <= v_as_of and event.recorded_at < v_as_of_exclusive
          and (event.recorded_at > forecast.published_at or event.occurred_on > forecast.as_of)
      ) or exists (
        select 1 from public.commitment_effects as effect
        join public.finance_events as event on event.work_id = effect.work_id and event.id = effect.finance_event_id
        where effect.work_id = p_work_id and event.occurred_on <= v_as_of and event.recorded_at < v_as_of_exclusive
          and (event.recorded_at > forecast.published_at or event.occurred_on > forecast.as_of)
      ) or exists (
        select 1 from public.budget_versions as version
        where version.work_id = p_work_id and version.approved_at > forecast.published_at
          and version.approved_at < v_as_of_exclusive
      )) as is_stale
    from forecast_current as forecast
  ),
  monthly_series as (
    select generate_series(
      date_trunc('month', v_as_of::timestamp) - interval '11 months',
      date_trunc('month', v_as_of::timestamp),
      interval '1 month'
    )::date as month_start
  ),
  monthly_recognized as (
    select date_trunc('month', effect.occurred_on::timestamp)::date as month_start,
      sum(effect.amount_delta_cents)::numeric as amount_cents
    from public.recognition_effects as effect
    where effect.work_id = p_work_id
      and effect.occurred_on >= (select min(month_start) from monthly_series)
      and effect.occurred_on <= v_as_of
    group by date_trunc('month', effect.occurred_on::timestamp)::date
  ),
  monthly_paid as (
    select date_trunc('month', event.occurred_on::timestamp)::date as month_start,
      sum(allocation.amount_cents)::numeric as amount_cents
    from public.payment_allocations as allocation
    join public.finance_events as event
      on event.work_id = allocation.work_id and event.id = allocation.finance_event_id
    where allocation.work_id = p_work_id and allocation.payment_id is not null
      and event.occurred_on >= (select min(month_start) from monthly_series)
      and event.occurred_on <= v_as_of
    group by date_trunc('month', event.occurred_on::timestamp)::date
  ),
  category_totals as (
    select category.id, category.name, sum(effect.amount_delta_cents)::numeric as amount_cents
    from public.recognition_effects as effect
    join public.operation_items as item
      on item.work_id = effect.work_id and item.id = effect.operation_item_id
    join public.scope_items as scope
      on scope.work_id = item.work_id and scope.id = item.scope_item_id
    join public.categories as category
      on category.work_id = scope.work_id and category.id = scope.category_id
    where effect.work_id = p_work_id and effect.occurred_on <= v_as_of
    group by category.id, category.name
  ),
  budget_json as (
    select
      case when budget.has_initial then jsonb_build_object(
        'construction', budget.initial_construction::text, 'land', budget.initial_land::text,
        'documentation', budget.initial_documentation::text, 'financing', budget.initial_financing::text,
        'other', budget.initial_other::text,
        'total', (budget.initial_construction + budget.initial_land + budget.initial_documentation + budget.initial_financing + budget.initial_other)::text
      ) else null end as initial,
      case when budget.has_current then jsonb_build_object(
        'construction', budget.current_construction::text, 'land', budget.current_land::text,
        'documentation', budget.current_documentation::text, 'financing', budget.current_financing::text,
        'other', budget.current_other::text,
        'total', (budget.current_construction + budget.current_land + budget.current_documentation + budget.current_financing + budget.current_other)::text
      ) else null end as current_budget,
      budget.current_construction
    from budget_totals as budget
  )
  select jsonb_build_object(
    'asOf', v_as_of::text,
    'budgetInitial', budget.initial,
    'budgetCurrent', budget.current_budget,
    'recognized', jsonb_build_object(
      'construction', recognized.construction::text, 'land', recognized.land::text,
      'documentation', recognized.documentation::text, 'financing', recognized.financing::text,
      'other', recognized.other::text,
      'total', (recognized.construction + recognized.land + recognized.documentation + recognized.financing + recognized.other)::text
    ),
    'commitmentOpen', jsonb_build_object(
      'construction', commitment.construction::text, 'land', commitment.land::text,
      'documentation', commitment.documentation::text, 'financing', commitment.financing::text,
      'other', commitment.other::text,
      'total', (commitment.construction + commitment.land + commitment.documentation + commitment.financing + commitment.other)::text
    ),
    'paidCents', paid.paid_cents::text,
    'payableCents', payable.total_cents::text,
    'creditedCents', paid.credited_cents::text,
    'cashBalanceCents', cash.balance_cents::text,
    'loanPrincipalOutstandingCents', loan.principal_cents::text,
    'availableSupplierCreditCents', credit.available_cents::text,
    'budgetVarianceConstructionCents', case when budget.current_budget is null then null else (recognized.construction - budget.current_construction)::text end,
    'estimatedFinalVarianceConstructionCents', case
      when budget.current_budget is null or forecast.id is null then null
      else (recognized.construction + commitment.construction + forecast.uncovered_cents - budget.current_construction)::text
    end,
    'estimatedFinalConstructionCents', case when forecast.id is null then null else (recognized.construction + commitment.construction + forecast.uncovered_cents)::text end,
    'forecastStatus', case
      when forecast.id is null then 'partial'
      when forecast.is_stale then 'stale'
      when forecast.coverage_complete then 'complete'
      else 'partial'
    end,
    'forecastAsOf', forecast.as_of::text,
    'monthly', coalesce((
      select jsonb_agg(jsonb_build_object(
        'month', to_char(month.month_start, 'YYYY-MM'),
        'recognizedCents', coalesce(recognized_month.amount_cents, 0)::text,
        'paidCents', (coalesce(paid_month.amount_cents, 0) - coalesce(refund_month.amount_cents, 0))::text
      ) order by month.month_start)
      from monthly_series as month
      left join monthly_recognized as recognized_month using (month_start)
      left join monthly_paid as paid_month using (month_start)
      left join refund_cash_by_month as refund_month using (month_start)
    ), '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', ranked.id::text, 'name', ranked.name, 'recognizedCents', ranked.amount_cents::text)
        order by ranked.amount_cents desc, ranked.name, ranked.id)
      from (select * from category_totals order by amount_cents desc, name, id limit 10) as ranked
    ), '[]'::jsonb),
    'upcoming', coalesce((
      select jsonb_agg(jsonb_build_object(
        'installmentId', due.installment_id::text, 'obligationId', due.obligation_id::text,
        'description', due.description, 'counterparty', counterparty.name,
        'obligationType', due.obligation_type, 'dueOn', due.due_on::text,
        'remainingCents', due.remaining_cents::text
      ) order by due.due_on, due.installment_id)
      from (
        select state.* from installment_state as state
        where state.remaining_cents > 0 and state.due_on <= v_as_of + 30
        order by state.due_on, state.installment_id limit 10
      ) as due
      join public.counterparties as counterparty
        on counterparty.work_id = p_work_id and counterparty.id = due.counterparty_id
    ), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', recent.id::text, 'type', recent.type, 'occurredOn', recent.occurred_on::text, 'reason', recent.reason
      ) order by recent.recorded_at desc, recent.id desc)
      from (
        select event.id, event.type, event.occurred_on, event.reason, event.recorded_at
        from public.finance_events as event
        where event.work_id = p_work_id and event.occurred_on <= v_as_of
        order by event.recorded_at desc, event.id desc limit 8
      ) as recent
    ), '[]'::jsonb),
    'alerts', jsonb_build_object(
      'overdueInstallments', payable.overdue_count,
      'overdueCents', payable.overdue_cents::text,
      'next30DaysCents', payable.next_30_days_cents::text,
      'cashShortfallNext30DaysCents', greatest(payable.next_30_days_cents - cash.balance_cents, 0)::text,
      'constructionOverBudget', budget.current_budget is not null and (
        recognized.construction > budget.current_construction
        or forecast.id is not null
          and recognized.construction + commitment.construction + forecast.uncovered_cents > budget.current_construction
      )
    )
  )
  into v_result
  from budget_json as budget
  cross join recognized_totals as recognized
  cross join commitment_totals as commitment
  cross join paid_totals as paid
  cross join payable_totals as payable
  cross join cash_totals as cash
  cross join credit_totals as credit
  cross join loan_totals as loan
  left join forecast_state as forecast on true;

  return v_result;
end;
$$;

revoke all on function public.financial_summary(uuid, date) from public, anon, service_role;
grant execute on function public.financial_summary(uuid, date) to authenticated;
