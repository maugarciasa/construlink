-- Keep line deletion inside the owner-checked, versioned command boundary.
alter function public.delete_budget_line(uuid, uuid, uuid, integer) security definer;
alter function public.delete_budget_line(uuid, uuid, uuid, integer) set search_path = '';

revoke all on function public.publish_forecast(uuid, uuid) from public, anon, authenticated;
drop function public.publish_forecast(uuid, uuid);

create function public.publish_forecast(p_work_id uuid, p_draft_id uuid, p_expected_version integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draft public.forecast_versions%rowtype;
  v_missing_count bigint;
begin
  if auth.uid() is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  perform 1 from public.works where id = p_work_id for update;
  if not found then raise exception using errcode = '42501', message = 'work not found'; end if;
  select * into v_draft from public.forecast_versions
  where work_id = p_work_id and id = p_draft_id for update;
  if found and (v_draft.status = 'stale' or v_draft.is_stale) then
    raise exception using errcode = '55000', message = 'forecast draft was invalidated by financial activity';
  end if;
  if not found or v_draft.status <> 'draft' or v_draft.version is distinct from p_expected_version then
    raise exception using errcode = '40001', message = 'forecast draft changed; reload before publishing';
  end if;
  select count(*) into v_missing_count from public.scope_items as item
  where item.work_id = p_work_id and item.archived_at is null
    and not exists (
      select 1 from public.forecast_lines as line
      where line.work_id = p_work_id and line.forecast_version_id = p_draft_id and line.scope_item_id = item.id
    );
  if v_draft.coverage_complete and v_missing_count > 0 then
    raise exception using errcode = '23514', message = 'complete forecast must cover every active scope item';
  end if;
  perform public.publish_forecast_version(p_work_id, p_draft_id);
  return p_draft_id;
end;
$$;
revoke all on function public.publish_forecast(uuid, uuid, integer) from public, anon;
grant execute on function public.publish_forecast(uuid, uuid, integer) to authenticated;
