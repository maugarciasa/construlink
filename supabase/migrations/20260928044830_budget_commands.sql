-- Budget drafts are editable; published snapshots preserve the names and classifications
-- that users reviewed at publication time. All amount-bearing JSON values are text.
alter table public.budget_lines
  add column scope_name_snapshot text,
  add column item_type_snapshot text,
  add column cost_domain_snapshot text,
  add column category_id_snapshot uuid,
  add column category_name_snapshot text,
  add column stage_id_snapshot uuid,
  add column stage_name_snapshot text,
  add column environment_id_snapshot uuid,
  add column environment_name_snapshot text;

update public.budget_lines as line
set scope_name_snapshot = item.name,
    item_type_snapshot = item.item_type,
    cost_domain_snapshot = item.cost_domain,
    category_id_snapshot = item.category_id,
    category_name_snapshot = category.name,
    stage_id_snapshot = item.stage_id,
    stage_name_snapshot = stage.name,
    environment_id_snapshot = item.environment_id,
    environment_name_snapshot = environment.name
from public.scope_items as item
join public.categories as category on category.work_id = item.work_id and category.id = item.category_id
left join public.stages as stage on stage.work_id = item.work_id and stage.id = item.stage_id
left join public.environments as environment on environment.work_id = item.work_id and environment.id = item.environment_id
where line.work_id = item.work_id and line.scope_item_id = item.id;

alter table public.budget_lines
  alter column scope_name_snapshot set not null,
  alter column item_type_snapshot set not null,
  alter column cost_domain_snapshot set not null,
  alter column category_id_snapshot set not null,
  alter column category_name_snapshot set not null;

create function public.snapshot_budget_line()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select item.name, item.item_type, item.cost_domain, item.category_id, category.name,
         item.stage_id, stage.name, item.environment_id, environment.name
  into new.scope_name_snapshot, new.item_type_snapshot, new.cost_domain_snapshot,
       new.category_id_snapshot, new.category_name_snapshot, new.stage_id_snapshot,
       new.stage_name_snapshot, new.environment_id_snapshot, new.environment_name_snapshot
  from public.scope_items as item
  join public.categories as category on category.work_id = item.work_id and category.id = item.category_id
  left join public.stages as stage on stage.work_id = item.work_id and stage.id = item.stage_id
  left join public.environments as environment on environment.work_id = item.work_id and environment.id = item.environment_id
  where item.work_id = new.work_id and item.id = new.scope_item_id;
  if not found then
    raise exception using errcode = '23503', message = 'budget line scope item not found';
  end if;
  return new;
end;
$$;
revoke all on function public.snapshot_budget_line() from public, anon, authenticated;
create trigger budget_lines_00_snapshot before insert or update on public.budget_lines
for each row execute function public.snapshot_budget_line();

-- Any change to an editable line increments its draft version, including direct
-- owner writes, so optimistic publication cannot overlook a concurrent edit.
create or replace function public.guard_budget_line()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_work_id uuid;
  v_version_id uuid;
  v_status text;
begin
  if tg_op = 'INSERT' then
    v_work_id := new.work_id;
    v_version_id := new.budget_version_id;
  else
    v_work_id := old.work_id;
    v_version_id := old.budget_version_id;
  end if;

  select budget.status into v_status
  from public.budget_versions as budget
  where budget.work_id = v_work_id and budget.id = v_version_id
  for update;
  if v_status is distinct from 'draft' then
    raise exception using errcode = '23514', message = 'lines of an approved budget are immutable';
  end if;

  if tg_op = 'UPDATE' and
     (new.id, new.work_id, new.budget_version_id, new.created_by, new.created_at)
       is distinct from (old.id, old.work_id, old.budget_version_id, old.created_by, old.created_at) then
    raise exception using errcode = '23514', message = 'budget line identity is immutable';
  end if;

  update public.budget_versions
  set version = version + 1
  where work_id = v_work_id and id = v_version_id;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.guard_budget_line() from public, anon, authenticated;

-- Forecasts are manually reviewed U values. Commitment or recognition changes
-- invalidate the published projection; they never alter any forecast amount.
alter table public.forecast_versions
  add column is_stale boolean not null default false,
  add column stale_at timestamptz,
  add constraint forecast_stale_timestamp_check
    check ((is_stale and stale_at is not null) or (not is_stale and stale_at is null));

alter table public.forecast_versions drop constraint forecast_versions_status_check;
alter table public.forecast_versions add constraint forecast_versions_status_check
  check (status in ('draft', 'published', 'superseded', 'stale'));
alter table public.forecast_versions drop constraint forecast_versions_check;
alter table public.forecast_versions add constraint forecast_versions_check
  check ((status = 'draft' and published_at is null and not is_current)
      or (status = 'published' and published_at is not null and is_current)
      or (status = 'superseded' and published_at is not null and not is_current)
      or (status = 'stale' and published_at is null and not is_current and is_stale));

create or replace function public.guard_forecast_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' or new.published_at is not null or new.is_current
       or new.is_stale or new.stale_at is not null then
      raise exception using errcode = '23514', message = 'forecast versions must start as drafts';
    end if;
  else
    if (new.id, new.work_id, new.version_number, new.created_by, new.created_at)
       is distinct from (old.id, old.work_id, old.version_number, old.created_by, old.created_at) then
      raise exception using errcode = '23514', message = 'forecast version identity is immutable';
    end if;
    if current_setting('construlink.invalidate_forecast', true) = 'on'
       and new.is_stale and new.stale_at is not null
       and ((old.status = 'published' and old.is_current and new.status = 'published' and new.is_current)
         or (old.status = 'draft' and new.status = 'stale' and not new.is_current and new.published_at is null))
       and (to_jsonb(new) - array['status','is_stale','stale_at','updated_at','version'])
           = (to_jsonb(old) - array['status','is_stale','stale_at','updated_at','version']) then
      return new;
    elsif old.status <> 'draft' then
      if old.status = 'published' and new.status = 'superseded' and old.is_current and not new.is_current
         and (to_jsonb(new) - array['status','is_current','updated_at','version'])
             = (to_jsonb(old) - array['status','is_current','updated_at','version']) then
        return new;
      end if;
      raise exception using errcode = '23514', message = 'published forecast content is immutable';
    elsif (new.status, new.published_at, new.is_current, new.is_stale, new.stale_at)
          is distinct from (old.status, old.published_at, old.is_current, old.is_stale, old.stale_at)
          and current_setting('construlink.publish_forecast_version', true) is distinct from 'on' then
      raise exception using errcode = '23514', message = 'publish forecast versions through publish_forecast';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.guard_forecast_version() from public, anon, authenticated;

create or replace function public.guard_forecast_line()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_work_id uuid;
  v_version_id uuid;
  v_status text;
begin
  if tg_op = 'INSERT' then
    v_work_id := new.work_id;
    v_version_id := new.forecast_version_id;
  else
    v_work_id := old.work_id;
    v_version_id := old.forecast_version_id;
  end if;
  select forecast.status into v_status
  from public.forecast_versions as forecast
  where forecast.work_id = v_work_id and forecast.id = v_version_id
  for update;
  if v_status is distinct from 'draft' then
    raise exception using errcode = '23514', message = 'lines of a published forecast are immutable';
  end if;
  if tg_op = 'UPDATE' and
     (new.id, new.work_id, new.forecast_version_id, new.scope_item_id, new.created_by, new.created_at)
       is distinct from (old.id, old.work_id, old.forecast_version_id, old.scope_item_id, old.created_by, old.created_at) then
    raise exception using errcode = '23514', message = 'forecast line identity is immutable';
  end if;
  update public.forecast_versions
  set version = version + 1
  where work_id = v_work_id and id = v_version_id;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.guard_forecast_line() from public, anon, authenticated;

create unique index budget_one_draft_per_work_idx on public.budget_versions (work_id)
where status = 'draft';
create unique index forecast_one_draft_per_work_idx on public.forecast_versions (work_id)
where status = 'draft';

create function public.create_budget_draft(p_work_id uuid, p_reason text)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_draft_id uuid;
  v_version_number integer;
  v_current_id uuid;
begin
  if auth.uid() is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  if p_reason is null or length(btrim(p_reason)) not between 1 and 500 then
    raise exception using errcode = '22023', message = 'budget reason must contain 1 to 500 characters';
  end if;
  perform 1 from public.works where id = p_work_id for update;
  if not found then raise exception using errcode = '42501', message = 'work not found'; end if;
  if exists (select 1 from public.budget_versions where work_id = p_work_id and status = 'draft') then
    raise exception using errcode = '55000', message = 'finish the existing budget draft before starting another';
  end if;
  select budget.id into v_current_id from public.budget_versions as budget
  where budget.work_id = p_work_id and budget.is_current;
  select coalesce(max(budget.version_number), 0) + 1 into v_version_number
  from public.budget_versions as budget where budget.work_id = p_work_id;
  insert into public.budget_versions (work_id, version_number, reason, created_by)
  values (p_work_id, v_version_number, btrim(p_reason), auth.uid())
  returning id into v_draft_id;
  if v_current_id is not null then
    insert into public.budget_lines (work_id, budget_version_id, scope_item_id, quantity, unit, unit_price, notes, created_by)
    select line.work_id, v_draft_id, line.scope_item_id, line.quantity, line.unit, line.unit_price, line.notes, auth.uid()
    from public.budget_lines as line
    where line.work_id = p_work_id and line.budget_version_id = v_current_id
    order by line.id;
  end if;
  return v_draft_id;
end;
$$;
revoke all on function public.create_budget_draft(uuid, text) from public, anon;
grant execute on function public.create_budget_draft(uuid, text) to authenticated;

create function public.save_budget_line(p_work_id uuid, p_draft_id uuid, p_expected_version integer, p_line jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_draft public.budget_versions%rowtype;
  v_line public.budget_lines%rowtype;
  v_scope_id uuid;
  v_line_id uuid;
  v_name text;
  v_item_type text;
  v_cost_domain text;
  v_category_id uuid;
  v_stage_id uuid;
  v_environment_id uuid;
  v_unit text;
  v_quantity_text text;
  v_price_text text;
  v_quantity numeric(18,6);
  v_unit_price numeric(18,6);
  v_notes text;
begin
  if auth.uid() is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  if jsonb_typeof(p_line) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'budget line must be an object';
  end if;
  if exists (
    select 1 from jsonb_object_keys(p_line) as key_name
    where key_name not in (
      'scope_item_id','line_id','name','item_type','cost_domain','category_id',
      'stage_id','environment_id','unit','quantity','unit_price','notes'
    )
  ) then
    raise exception using errcode = '22023', message = 'budget line contains unknown fields';
  end if;
  perform 1 from public.works where id = p_work_id for update;
  if not found then raise exception using errcode = '42501', message = 'work not found'; end if;
  select * into v_draft from public.budget_versions
  where work_id = p_work_id and id = p_draft_id for update;
  if not found or v_draft.status <> 'draft' then
    raise exception using errcode = '40001', message = 'budget draft changed; reload before editing';
  end if;
  if v_draft.version is distinct from p_expected_version then
    raise exception using errcode = '40001', message = 'budget draft changed; reload before editing';
  end if;

  v_name := btrim(p_line->>'name');
  v_item_type := p_line->>'item_type';
  v_cost_domain := p_line->>'cost_domain';
  v_category_id := (p_line->>'category_id')::uuid;
  v_stage_id := nullif(p_line->>'stage_id', '')::uuid;
  v_environment_id := nullif(p_line->>'environment_id', '')::uuid;
  v_unit := btrim(p_line->>'unit');
  v_quantity_text := p_line->>'quantity';
  v_price_text := p_line->>'unit_price';
  v_notes := nullif(p_line->>'notes', '');
  v_scope_id := nullif(p_line->>'scope_item_id', '')::uuid;
  v_line_id := nullif(p_line->>'line_id', '')::uuid;

  if v_name is null or length(v_name) not between 1 and 160
     or v_item_type not in ('material','labor','service','land','documentation','financing','other')
     or v_cost_domain not in ('construction','land','documentation','financing','other')
     or v_category_id is null or v_unit is null or length(v_unit) not between 1 and 32
     or v_notes is not null and length(v_notes) > 1000 then
    raise exception using errcode = '22023', message = 'budget line fields are invalid';
  end if;
  if v_quantity_text is null or length(v_quantity_text) > 20
     or v_quantity_text !~ '^[0-9]{1,12}(\.[0-9]{1,6})?$' then
    raise exception using errcode = '22023', message = 'quantity must be a positive decimal with at most six places';
  end if;
  if v_price_text is null or length(v_price_text) > 20
     or v_price_text !~ '^[0-9]{1,12}(\.[0-9]{1,6})?$' then
    raise exception using errcode = '22023', message = 'unit price must be a non-negative decimal with at most six places';
  end if;
  v_quantity := v_quantity_text::numeric(18,6);
  v_unit_price := v_price_text::numeric(18,6);
  if v_quantity <= 0 then raise exception using errcode = '22023', message = 'quantity must be greater than zero'; end if;

  if v_scope_id is null then
    insert into public.scope_items (
      work_id, name, item_type, cost_domain, category_id, stage_id, environment_id, unit, created_by
    ) values (
      p_work_id, v_name, v_item_type, v_cost_domain, v_category_id, v_stage_id, v_environment_id, v_unit, auth.uid()
    ) returning id into v_scope_id;
  else
    update public.scope_items
    set name = v_name, item_type = v_item_type, cost_domain = v_cost_domain, category_id = v_category_id,
        stage_id = v_stage_id, environment_id = v_environment_id, unit = v_unit, version = version + 1
    where work_id = p_work_id and id = v_scope_id and archived_at is null;
    if not found then raise exception using errcode = '23503', message = 'active scope item not found in this work'; end if;
  end if;

  if v_line_id is null then
    insert into public.budget_lines (
      work_id, budget_version_id, scope_item_id, quantity, unit, unit_price, notes, created_by
    ) values (
      p_work_id, p_draft_id, v_scope_id, v_quantity, v_unit, v_unit_price, v_notes, auth.uid()
    ) returning * into v_line;
  else
    update public.budget_lines
    set scope_item_id = v_scope_id, quantity = v_quantity, unit = v_unit, unit_price = v_unit_price, notes = v_notes
    where work_id = p_work_id and budget_version_id = p_draft_id and id = v_line_id
    returning * into v_line;
    if not found then raise exception using errcode = '23503', message = 'budget line not found in this draft'; end if;
  end if;
  select version into v_draft.version from public.budget_versions
  where work_id = p_work_id and id = p_draft_id;
  return jsonb_build_object(
    'line_id', v_line.id::text, 'scope_item_id', v_scope_id::text,
    'quantity', v_line.quantity::text, 'unit_price', v_line.unit_price::text,
    'line_total_cents', v_line.line_total_cents::text, 'version', v_draft.version
  );
end;
$$;
revoke all on function public.save_budget_line(uuid, uuid, integer, jsonb) from public, anon;
grant execute on function public.save_budget_line(uuid, uuid, integer, jsonb) to authenticated;

create function public.delete_budget_line(p_work_id uuid, p_draft_id uuid, p_line_id uuid, p_expected_version integer)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_draft public.budget_versions%rowtype;
begin
  if auth.uid() is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  perform 1 from public.works where id = p_work_id for update;
  select * into v_draft from public.budget_versions
  where work_id = p_work_id and id = p_draft_id for update;
  if not found or v_draft.status <> 'draft' or v_draft.version is distinct from p_expected_version then
    raise exception using errcode = '40001', message = 'budget draft changed; reload before editing';
  end if;
  delete from public.budget_lines
  where work_id = p_work_id and budget_version_id = p_draft_id and id = p_line_id;
  if not found then raise exception using errcode = '23503', message = 'budget line not found in this draft'; end if;
  select version into v_draft.version from public.budget_versions
  where work_id = p_work_id and id = p_draft_id;
  return v_draft.version;
end;
$$;
revoke all on function public.delete_budget_line(uuid, uuid, uuid, integer) from public, anon;
grant execute on function public.delete_budget_line(uuid, uuid, uuid, integer) to authenticated;

create function public.publish_budget(p_work_id uuid, p_draft_id uuid, p_expected_version integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draft public.budget_versions%rowtype;
  v_is_initial boolean;
begin
  if auth.uid() is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  perform 1 from public.works where id = p_work_id for update;
  if not found then raise exception using errcode = '42501', message = 'work not found'; end if;
  select * into v_draft from public.budget_versions
  where work_id = p_work_id and id = p_draft_id for update;
  if not found or v_draft.status <> 'draft' or v_draft.version is distinct from p_expected_version then
    raise exception using errcode = '40001', message = 'budget draft changed; reload before publishing';
  end if;
  if not exists (select 1 from public.budget_lines where work_id = p_work_id and budget_version_id = p_draft_id) then
    raise exception using errcode = '23514', message = 'budget version requires at least one line';
  end if;
  select not exists (select 1 from public.budget_versions where work_id = p_work_id and is_initial)
  into v_is_initial;
  perform public.publish_budget_version(p_work_id, p_draft_id, v_is_initial);
  perform app_private.invalidate_current_forecast(p_work_id);
  return p_draft_id;
end;
$$;
revoke all on function public.publish_budget(uuid, uuid, integer) from public, anon;
grant execute on function public.publish_budget(uuid, uuid, integer) to authenticated;
revoke execute on function public.publish_budget_version(uuid, uuid, boolean) from public, anon, authenticated;

create function public.create_forecast_draft(p_work_id uuid, p_reason text, p_as_of date, p_coverage_complete boolean)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_draft_id uuid;
  v_version_number integer;
begin
  if auth.uid() is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  if p_reason is null or length(btrim(p_reason)) not between 1 and 500 or p_as_of is null or p_as_of > current_date then
    raise exception using errcode = '22023', message = 'forecast reason and non-future review date are required';
  end if;
  perform 1 from public.works where id = p_work_id for update;
  if not found then raise exception using errcode = '42501', message = 'work not found'; end if;
  if exists (select 1 from public.forecast_versions where work_id = p_work_id and status = 'draft') then
    raise exception using errcode = '55000', message = 'finish the existing forecast draft before starting another';
  end if;
  select coalesce(max(version_number), 0) + 1 into v_version_number
  from public.forecast_versions where work_id = p_work_id;
  insert into public.forecast_versions (work_id, version_number, reason, as_of, coverage_complete, created_by)
  values (p_work_id, v_version_number, btrim(p_reason), p_as_of, coalesce(p_coverage_complete, false), auth.uid())
  returning id into v_draft_id;
  return v_draft_id;
end;
$$;
revoke all on function public.create_forecast_draft(uuid, text, date, boolean) from public, anon;
grant execute on function public.create_forecast_draft(uuid, text, date, boolean) to authenticated;

create function public.save_forecast_line(
  p_work_id uuid, p_draft_id uuid, p_expected_version integer,
  p_scope_item_id uuid, p_remaining_cost_cents text, p_note text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_draft public.forecast_versions%rowtype;
  v_line public.forecast_lines%rowtype;
  v_cents bigint;
begin
  if auth.uid() is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  if p_remaining_cost_cents is null or length(p_remaining_cost_cents) > 19
     or p_remaining_cost_cents !~ '^(0|[1-9][0-9]*)$' or p_note is not null and length(p_note) > 1000 then
    raise exception using errcode = '22023', message = 'forecast line amount or note is invalid';
  end if;
  v_cents := p_remaining_cost_cents::bigint;
  perform 1 from public.works where id = p_work_id for update;
  select * into v_draft from public.forecast_versions
  where work_id = p_work_id and id = p_draft_id for update;
  if not found or v_draft.status <> 'draft' or v_draft.version is distinct from p_expected_version then
    raise exception using errcode = '40001', message = 'forecast draft changed; reload before editing';
  end if;
  insert into public.forecast_lines (work_id, forecast_version_id, scope_item_id, remaining_cost_cents, note, created_by)
  values (p_work_id, p_draft_id, p_scope_item_id, v_cents, p_note, auth.uid())
  on conflict (work_id, forecast_version_id, scope_item_id)
  do update set remaining_cost_cents = excluded.remaining_cost_cents, note = excluded.note
  returning * into v_line;
  select version into v_draft.version from public.forecast_versions
  where work_id = p_work_id and id = p_draft_id;
  return jsonb_build_object(
    'line_id', v_line.id::text, 'scope_item_id', v_line.scope_item_id::text,
    'remaining_cost_cents', v_line.remaining_cost_cents::text, 'version', v_draft.version
  );
end;
$$;
revoke all on function public.save_forecast_line(uuid, uuid, integer, uuid, text, text) from public, anon;
grant execute on function public.save_forecast_line(uuid, uuid, integer, uuid, text, text) to authenticated;

create function public.publish_forecast(p_work_id uuid, p_draft_id uuid)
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
  if not found or v_draft.status <> 'draft' then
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
revoke all on function public.publish_forecast(uuid, uuid) from public, anon;
grant execute on function public.publish_forecast(uuid, uuid) to authenticated;
revoke execute on function public.publish_forecast_version(uuid, uuid) from public, anon, authenticated;

create function public.budget_snapshot(p_work_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_current public.budget_versions%rowtype;
  v_initial public.budget_versions%rowtype;
  v_current_total text;
  v_initial_total text;
  v_versions jsonb;
  v_current_lines jsonb;
begin
  if auth.uid() is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  select * into v_current from public.budget_versions
  where work_id = p_work_id and is_current;
  select * into v_initial from public.budget_versions
  where work_id = p_work_id and is_initial;
  if v_current.id is not null then
    select coalesce(sum(line_total_cents), 0)::text into v_current_total
    from public.budget_lines where work_id = p_work_id and budget_version_id = v_current.id;
  end if;
  if v_initial.id is not null then
    select coalesce(sum(line_total_cents), 0)::text into v_initial_total
    from public.budget_lines where work_id = p_work_id and budget_version_id = v_initial.id;
  end if;
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', budget.id::text, 'version_number', budget.version_number, 'version', budget.version,
      'status', budget.status, 'reason', budget.reason, 'is_initial', budget.is_initial,
      'is_current', budget.is_current, 'approved_at', budget.approved_at,
      'total_cents', coalesce((select sum(line.line_total_cents)::text from public.budget_lines as line
        where line.work_id = p_work_id and line.budget_version_id = budget.id), '0'),
      'lines', coalesce((select jsonb_agg(jsonb_build_object(
        'line_id', line.id::text, 'scope_item_id', line.scope_item_id::text,
        'name', line.scope_name_snapshot, 'item_type', line.item_type_snapshot,
        'cost_domain', line.cost_domain_snapshot, 'category_id', line.category_id_snapshot::text,
        'category_name', line.category_name_snapshot, 'stage_id', line.stage_id_snapshot::text,
        'stage_name', line.stage_name_snapshot, 'environment_id', line.environment_id_snapshot::text,
        'environment_name', line.environment_name_snapshot, 'quantity', line.quantity::text,
        'unit', line.unit, 'unit_price', line.unit_price::text,
        'line_total_cents', line.line_total_cents::text, 'notes', line.notes
      ) order by line.created_at, line.id) from public.budget_lines as line
        where line.work_id = p_work_id and line.budget_version_id = budget.id), '[]'::jsonb)
    ) order by budget.version_number desc
  ), '[]'::jsonb) into v_versions
  from public.budget_versions as budget where budget.work_id = p_work_id;
  select coalesce(jsonb_agg(jsonb_build_object(
      'line_id', line.id::text, 'scope_item_id', line.scope_item_id::text,
      'name', line.scope_name_snapshot, 'item_type', line.item_type_snapshot,
      'cost_domain', line.cost_domain_snapshot, 'category_id', line.category_id_snapshot::text,
      'category_name', line.category_name_snapshot, 'stage_id', line.stage_id_snapshot::text,
      'stage_name', line.stage_name_snapshot, 'environment_id', line.environment_id_snapshot::text,
      'environment_name', line.environment_name_snapshot, 'quantity', line.quantity::text,
      'unit', line.unit, 'unit_price', line.unit_price::text,
      'line_total_cents', line.line_total_cents::text, 'notes', line.notes
    ) order by line.created_at, line.id), '[]'::jsonb) into v_current_lines
  from public.budget_lines as line
  where line.work_id = p_work_id and line.budget_version_id = v_current.id;
  return jsonb_build_object(
    'has_budget', v_current.id is not null,
    'current_total_cents', v_current_total,
    'initial_total_cents', v_initial_total,
    'current_version_id', v_current.id::text,
    'current_version_number', v_current.version_number,
    'initial_version_number', v_initial.version_number,
    'versions', v_versions,
    'lines', v_current_lines
  );
end;
$$;
revoke all on function public.budget_snapshot(uuid) from public, anon;
grant execute on function public.budget_snapshot(uuid) to authenticated;

create function public.forecast_snapshot(p_work_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_current public.forecast_versions%rowtype;
  v_total text;
  v_missing_count bigint;
  v_lines jsonb;
  v_versions jsonb;
begin
  if auth.uid() is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  select * into v_current from public.forecast_versions
  where work_id = p_work_id and is_current;
  if v_current.id is not null then
    select coalesce(sum(line.remaining_cost_cents), 0)::text into v_total
    from public.forecast_lines as line where line.work_id = p_work_id and line.forecast_version_id = v_current.id;
    select count(*) into v_missing_count from public.scope_items as item
    where item.work_id = p_work_id and item.archived_at is null and not exists (
      select 1 from public.forecast_lines as line
      where line.work_id = p_work_id and line.forecast_version_id = v_current.id and line.scope_item_id = item.id
    );
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'line_id', line.id::text, 'scope_item_id', line.scope_item_id::text,
    'remaining_cost_cents', line.remaining_cost_cents::text, 'note', line.note
  ) order by line.created_at, line.id), '[]'::jsonb) into v_lines
  from public.forecast_lines as line where line.work_id = p_work_id and line.forecast_version_id = v_current.id;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', forecast.id::text, 'version_number', forecast.version_number, 'version', forecast.version,
    'status', forecast.status, 'reason', forecast.reason, 'as_of', forecast.as_of,
    'coverage_complete', forecast.coverage_complete, 'is_current', forecast.is_current,
    'is_stale', forecast.is_stale, 'stale_at', forecast.stale_at, 'published_at', forecast.published_at,
    'total_remaining_cost_cents', coalesce((select sum(line.remaining_cost_cents)::text
      from public.forecast_lines as line where line.work_id = p_work_id and line.forecast_version_id = forecast.id), '0'),
      'lines', coalesce((select jsonb_agg(jsonb_build_object(
        'line_id', line.id::text, 'scope_item_id', line.scope_item_id::text,
        'remaining_cost_cents', line.remaining_cost_cents::text, 'note', line.note
      ) order by line.created_at, line.id) from public.forecast_lines as line
        where line.work_id = p_work_id and line.forecast_version_id = forecast.id), '[]'::jsonb)
  ) order by forecast.version_number desc), '[]'::jsonb) into v_versions
  from public.forecast_versions as forecast where forecast.work_id = p_work_id;
  return jsonb_build_object(
    'has_forecast', v_current.id is not null,
    'is_stale', v_current.is_stale,
    'stale_at', v_current.stale_at,
    'as_of', v_current.as_of,
    'coverage_complete', coalesce(v_current.coverage_complete, false) and coalesce(v_missing_count, 0) = 0,
    'missing_scope_items', coalesce(v_missing_count, 0),
    'total_remaining_cost_cents', v_total,
    'lines', v_lines,
    'versions', v_versions
  );
end;
$$;
revoke all on function public.forecast_snapshot(uuid) from public, anon;
grant execute on function public.forecast_snapshot(uuid) to authenticated;

create function app_private.invalidate_current_forecast(p_work_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('construlink.invalidate_forecast', 'on', true);
  update public.forecast_versions
  set status = case when status = 'draft' then 'stale' else status end,
      is_stale = true, stale_at = pg_catalog.now(), version = version + 1
  where work_id = p_work_id and not is_stale
    and ((status = 'published' and is_current) or status = 'draft');
  perform set_config('construlink.invalidate_forecast', 'off', true);
end;
$$;
revoke all on function app_private.invalidate_current_forecast(uuid) from public, anon, authenticated, construlink_finance_executor;

create function app_private.mark_financial_change_stale()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_work_id uuid;
begin
  v_work_id := case when tg_op = 'DELETE' then old.work_id else new.work_id end;
  perform app_private.invalidate_current_forecast(v_work_id);
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function app_private.mark_financial_change_stale() from public, anon, authenticated, construlink_finance_executor;
create trigger commitment_effects_invalidate_forecast after insert or update or delete on public.commitment_effects
for each row execute function app_private.mark_financial_change_stale();
create trigger recognition_effects_invalidate_forecast after insert or update or delete on public.recognition_effects
for each row execute function app_private.mark_financial_change_stale();
