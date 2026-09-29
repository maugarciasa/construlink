-- Exact, owner-scoped read models for finance lists. Monetary values leave SQL
-- as decimal text so PostgREST never converts bigint cents through JS numbers.
create function public.financial_payables(
  p_work_id uuid,
  p_from date default null,
  p_to date default null,
  p_counterparty_id uuid default null,
  p_category_id uuid default null,
  p_stage_id uuid default null,
  p_environment_id uuid default null,
  p_status text default 'all',
  p_limit integer default 50,
  p_offset integer default 0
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
  if p_status is null or p_status not in ('all', 'open', 'overdue', 'paid')
     or p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset not between 0 and 100000
     or (p_from is not null and p_to is not null and p_from > p_to) then
    raise exception using errcode = '22023', message = 'invalid financial payables filters';
  end if;

  with adjustments as (
    select installment_id, sum(coalesce(amount_delta_cents, 0))::numeric as delta_cents,
      (array_agg(new_due_on order by created_at desc, id desc)
        filter (where new_due_on is not null))[1] as new_due_on
    from public.installment_adjustments
    where work_id = p_work_id
    group by installment_id
  ), allocations as (
    select installment_id, sum(amount_cents)::numeric as settled_cents
    from public.payment_allocations
    where work_id = p_work_id
    group by installment_id
  ), payables_base as (
    select i.id as installment_id, i.obligation_id,
      coalesce(adj.new_due_on, i.due_on) as due_on,
      o.description, o.counterparty_id, cp.name as counterparty,
      i.original_amount_cents::numeric as original_cents,
      coalesce(adj.delta_cents, 0) as adjusted_cents,
      coalesce(alloc.settled_cents, 0) as settled_cents,
      i.original_amount_cents::numeric + coalesce(adj.delta_cents, 0)
        - coalesce(alloc.settled_cents, 0) as remaining_cents
    from public.installments as i
    join public.obligations as o on o.work_id = i.work_id and o.id = i.obligation_id
    join public.counterparties as cp on cp.work_id = o.work_id and cp.id = o.counterparty_id
    left join adjustments as adj on adj.installment_id = i.id
    left join allocations as alloc on alloc.installment_id = i.id
    where i.work_id = p_work_id
      and (p_from is null or coalesce(adj.new_due_on, i.due_on) >= p_from)
      and (p_to is null or coalesce(adj.new_due_on, i.due_on) <= p_to)
      and (p_counterparty_id is null or o.counterparty_id = p_counterparty_id)
      and (p_category_id is null or exists (
          select 1 from public.operation_items as oi
          join public.scope_items as si on si.work_id = oi.work_id and si.id = oi.scope_item_id
          where oi.work_id = o.work_id and oi.operation_id = o.operation_id
            and si.category_id = p_category_id
        ))
      and (p_stage_id is null or exists (
        select 1 from public.operation_items as oi
        join public.scope_items as si on si.work_id = oi.work_id and si.id = oi.scope_item_id
        where oi.work_id = o.work_id and oi.operation_id = o.operation_id and si.stage_id = p_stage_id
      ))
      and (p_environment_id is null or exists (
        select 1 from public.operation_items as oi
        join public.scope_items as si on si.work_id = oi.work_id and si.id = oi.scope_item_id
        where oi.work_id = o.work_id and oi.operation_id = o.operation_id and si.environment_id = p_environment_id
      ))
  ), filtered as (
    select payables_base.*,
      case when remaining_cents <= 0 then 'paid'
        when due_on < current_date then 'overdue' else 'open' end as status
    from payables_base
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'installmentId', installment_id,
    'obligationId', obligation_id,
    'dueOn', due_on::text,
    'description', description,
    'counterpartyId', counterparty_id,
    'counterparty', counterparty,
    'originalCents', original_cents::text,
    'adjustedCents', adjusted_cents::text,
    'settledCents', settled_cents::text,
    'remainingCents', remaining_cents::text,
    'status', status
  ) order by due_on, installment_id), '[]'::jsonb)
  into v_rows
  from (
    select * from filtered
    where (p_status = 'all')
       or (p_status = 'open' and status in ('open', 'overdue'))
       or (p_status = 'overdue' and status = 'overdue')
       or (p_status = 'paid' and status = 'paid')
    order by due_on, installment_id
    limit p_limit offset p_offset
  ) as page;
  return v_rows;
end;
$$;
revoke all on function public.financial_payables(uuid, date, date, uuid, uuid, uuid, uuid, text, integer, integer) from public, anon;
grant execute on function public.financial_payables(uuid, date, date, uuid, uuid, uuid, uuid, text, integer, integer) to authenticated;

create function public.financial_activity(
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
declare
  v_rows jsonb;
begin
  if auth.uid() is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  if p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset not between 0 and 100000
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
      coalesce((select sum(p.amount_cents)::numeric from public.payments as p where p.work_id=e.work_id and p.finance_event_id=e.id),0) as paid_cents,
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
revoke all on function public.financial_activity(uuid, date, date, uuid, uuid, uuid, uuid, integer, integer) from public, anon;
grant execute on function public.financial_activity(uuid, date, date, uuid, uuid, uuid, uuid, integer, integer) to authenticated;

create function public.financial_accounts_summary(p_work_id uuid)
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
  select coalesce(jsonb_agg(account_row order by name, id), '[]'::jsonb)
  into v_rows
  from (
    select a.id, a.name, jsonb_build_object(
      'id', a.id,
      'name', a.name,
      'accountType', a.account_type,
      'balanceCents', coalesce(sum(c.amount_cents)::numeric,0)::text
    ) as account_row
    from public.financial_accounts as a
    left join public.cash_entries as c on c.work_id=a.work_id and c.financial_account_id=a.id
    where a.work_id=p_work_id and a.archived_at is null
    group by a.id, a.name, a.account_type
  ) as accounts;
  return v_rows;
end;
$$;
revoke all on function public.financial_accounts_summary(uuid) from public, anon;
grant execute on function public.financial_accounts_summary(uuid) to authenticated;
