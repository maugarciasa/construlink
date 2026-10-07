-- Fix: derive work civil date from works.timezone instead of current_date for payables status
create or replace function public.financial_payables(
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
  v_work_today date;
begin
  if auth.uid() is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  if p_status is null or p_status not in ('all', 'open', 'overdue', 'paid')
     or p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset not between 0 and 100000
     or (p_from is not null and p_to is not null and p_from > p_to) then
    raise exception using errcode = '22023', message = 'invalid financial payables filters';
  end if;

  select (statement_timestamp() at time zone coalesce(w.timezone, 'America/Sao_Paulo'))::date
  into v_work_today
  from public.works w
  where w.id = p_work_id;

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
        when due_on < v_work_today then 'overdue' else 'open' end as status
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
