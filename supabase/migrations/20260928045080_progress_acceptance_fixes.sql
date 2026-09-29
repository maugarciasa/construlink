-- Preserve the affected-row status before restoring the transaction-local guard flag.
create or replace function app_private.update_stage_schedule(
  p_work_id uuid,
  p_stage_id uuid,
  p_expected_version integer,
  p_planned_start_on date,
  p_planned_end_on date,
  p_actual_start_on date,
  p_actual_end_on date
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public.current_actor_id();
  v_timezone text;
  v_today date;
  v_next_version integer;
begin
  if v_actor is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'construction progress access denied';
  end if;
  if p_expected_version is null or p_expected_version < 1
     or (p_planned_start_on is not null and p_planned_end_on is not null and p_planned_end_on < p_planned_start_on)
     or (p_actual_end_on is not null and p_actual_start_on is null)
     or (p_actual_start_on is not null and p_actual_end_on is not null and p_actual_end_on < p_actual_start_on) then
    raise exception using errcode = '22023', message = 'invalid stage schedule';
  end if;
  select w.timezone into v_timezone from public.works as w where w.id = p_work_id;
  select (pg_catalog.now() at time zone v_timezone)::date into v_today;
  if (p_actual_start_on is not null and p_actual_start_on > v_today)
     or (p_actual_end_on is not null and p_actual_end_on > v_today) then
    raise exception using errcode = '22023', message = 'actual dates cannot be in the future';
  end if;

  perform pg_catalog.set_config('construlink.stage_schedule_action', 'on', true);
  update public.stages
  set planned_start_on = p_planned_start_on,
      planned_end_on = p_planned_end_on,
      actual_start_on = p_actual_start_on,
      actual_end_on = p_actual_end_on
  where work_id = p_work_id and id = p_stage_id and archived_at is null and version = p_expected_version
  returning version into v_next_version;
  if not found then
    raise exception using errcode = '40001', message = 'stage changed; refresh before saving';
  end if;
  perform pg_catalog.set_config('construlink.stage_schedule_action', 'off', true);

  return pg_catalog.jsonb_build_object('stage_id', p_stage_id, 'version', v_next_version);
end;
$$;

alter function app_private.update_stage_schedule(uuid, uuid, integer, date, date, date, date)
  owner to construlink_finance_executor;
revoke all on function app_private.update_stage_schedule(uuid, uuid, integer, date, date, date, date)
  from public, anon;
grant execute on function app_private.update_stage_schedule(uuid, uuid, integer, date, date, date, date)
  to authenticated;
