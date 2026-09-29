-- Report recognized construction costs by each operation item's current stage
-- and environment. Payment allocations never enter this read model.
create function public.financial_cost_dimensions(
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
  v_result jsonb;
begin
  if auth.uid() is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  if p_from is not null and p_to is not null and p_from > p_to then
    raise exception using errcode = '22023', message = 'invalid cost dimension period';
  end if;

  with recognized_lines as (
    select
      stage.id as stage_id,
      stage.name as stage_name,
      environment.id as environment_id,
      environment.name as environment_name,
      effect.amount_delta_cents::numeric as amount_cents
    from public.recognition_effects as effect
    join public.operation_items as item
      on item.work_id = effect.work_id and item.id = effect.operation_item_id
    join public.operations as operation
      on operation.work_id = item.work_id and operation.id = item.operation_id
    left join public.scope_items as scope
      on scope.work_id = item.work_id and scope.id = item.scope_item_id
    left join public.stages as stage
      on stage.work_id = scope.work_id and stage.id = scope.stage_id
    left join public.environments as environment
      on environment.work_id = scope.work_id and environment.id = scope.environment_id
    where effect.work_id = p_work_id
      and operation.cost_domain = 'construction'
      and (p_from is null or effect.occurred_on >= p_from)
      and (p_to is null or effect.occurred_on <= p_to)
      and (p_counterparty_id is null or operation.counterparty_id = p_counterparty_id)
      and (p_category_id is null or scope.category_id = p_category_id)
      and (p_stage_id is null or scope.stage_id = p_stage_id)
      and (p_environment_id is null or scope.environment_id = p_environment_id)
  ), stage_totals as (
    select stage_id, coalesce(stage_name, 'Sem etapa') as name,
      sum(amount_cents)::numeric as recognized_cents
    from recognized_lines
    group by stage_id, stage_name
  ), environment_totals as (
    select environment_id, coalesce(environment_name, 'Sem ambiente') as name,
      sum(amount_cents)::numeric as recognized_cents
    from recognized_lines
    group by environment_id, environment_name
  )
  select jsonb_build_object(
    'stages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', stage_id::text,
        'name', name,
        'recognizedCents', recognized_cents::text
      ) order by recognized_cents desc, name, stage_id nulls last)
      from stage_totals
    ), '[]'::jsonb),
    'environments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', environment_id::text,
        'name', name,
        'recognizedCents', recognized_cents::text
      ) order by recognized_cents desc, name, environment_id nulls last)
      from environment_totals
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.financial_cost_dimensions(uuid, date, date, uuid, uuid, uuid, uuid) from public, anon, service_role;
grant execute on function public.financial_cost_dimensions(uuid, date, date, uuid, uuid, uuid, uuid) to authenticated;
