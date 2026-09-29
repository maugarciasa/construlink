-- Stable construction scope and versioned budget/forecast snapshots.
create table public.scope_items (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 160),
  item_type text not null check (item_type in ('material', 'labor', 'service', 'land', 'documentation', 'financing', 'other')),
  cost_domain text not null default 'construction' check (cost_domain in ('construction', 'land', 'documentation', 'financing', 'other')),
  category_id uuid not null,
  stage_id uuid,
  environment_id uuid,
  unit text not null check (length(btrim(unit)) between 1 and 32),
  archived_at timestamptz,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  unique (work_id, id),
  constraint scope_items_category_work_fk foreign key (work_id, category_id)
    references public.categories(work_id, id) on delete restrict,
  constraint scope_items_stage_work_fk foreign key (work_id, stage_id)
    references public.stages(work_id, id) on delete restrict,
  constraint scope_items_environment_work_fk foreign key (work_id, environment_id)
    references public.environments(work_id, id) on delete restrict
);
create index scope_items_work_category_idx on public.scope_items (work_id, category_id, id);
create index scope_items_work_stage_idx on public.scope_items (work_id, stage_id, id) where stage_id is not null;
create index scope_items_work_environment_idx on public.scope_items (work_id, environment_id, id) where environment_id is not null;
create trigger scope_items_touch_updated_at before update on public.scope_items
for each row execute function public.set_updated_at();
create trigger scope_items_identity_immutable before update on public.scope_items
for each row execute function public.prevent_record_identity_change();

create table public.budget_versions (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  version_number integer not null check (version_number > 0),
  status text not null default 'draft' check (status in ('draft', 'approved', 'superseded')),
  reason text not null check (length(btrim(reason)) between 1 and 500),
  is_initial boolean not null default false,
  is_current boolean not null default false,
  approved_at timestamptz,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  unique (work_id, id),
  unique (work_id, version_number),
  check ((status = 'draft' and approved_at is null and not is_initial and not is_current)
      or (status = 'approved' and approved_at is not null and is_current)
      or (status = 'superseded' and approved_at is not null and not is_current))
);
create unique index budget_one_initial_per_work_idx on public.budget_versions (work_id) where is_initial;
create unique index budget_one_current_per_work_idx on public.budget_versions (work_id) where is_current;
create index budget_versions_work_created_idx on public.budget_versions (work_id, version_number desc, id);

create table public.budget_lines (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  budget_version_id uuid not null,
  scope_item_id uuid not null,
  quantity numeric(18,6) not null check (quantity > 0),
  unit text not null check (length(btrim(unit)) between 1 and 32),
  unit_price numeric(18,6) not null check (unit_price >= 0),
  line_total_cents bigint generated always as (round(quantity * unit_price * 100)::bigint) stored,
  notes text check (notes is null or length(notes) <= 1000),
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  unique (work_id, id),
  constraint budget_lines_version_work_fk foreign key (work_id, budget_version_id)
    references public.budget_versions(work_id, id) on delete restrict,
  constraint budget_lines_scope_work_fk foreign key (work_id, scope_item_id)
    references public.scope_items(work_id, id) on delete restrict
);
create index budget_lines_work_version_idx on public.budget_lines (work_id, budget_version_id, id);
create index budget_lines_work_scope_idx on public.budget_lines (work_id, scope_item_id, budget_version_id);

create function public.guard_budget_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' or new.approved_at is not null or new.is_initial or new.is_current then
      raise exception using errcode = '23514', message = 'budget versions must start as drafts';
    end if;
  else
    if (new.id, new.work_id, new.version_number, new.created_by, new.created_at)
       is distinct from (old.id, old.work_id, old.version_number, old.created_by, old.created_at) then
      raise exception using errcode = '23514', message = 'budget version identity is immutable';
    end if;
    if old.status <> 'draft' then
      if old.status = 'approved'
         and new.status = 'superseded'
         and old.is_current and not new.is_current
         and (to_jsonb(new) - array['status','is_current','updated_at','version'])
             = (to_jsonb(old) - array['status','is_current','updated_at','version']) then
        return new;
      end if;
      raise exception using errcode = '23514', message = 'approved budget content is immutable';
    elsif (new.status, new.approved_at, new.is_initial, new.is_current)
          is distinct from (old.status, old.approved_at, old.is_initial, old.is_current)
          and current_setting('construlink.publish_budget_version', true) is distinct from 'on' then
      raise exception using errcode = '23514', message = 'publish budget versions through publish_budget_version';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.guard_budget_version() from public, anon, authenticated;
create trigger budget_versions_guard before insert or update on public.budget_versions
for each row execute function public.guard_budget_version();
create trigger budget_versions_touch_updated_at before update on public.budget_versions
for each row execute function public.set_updated_at();

create function public.guard_budget_line()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_status text;
begin
  if tg_op = 'INSERT' then
    select b.status into v_status from public.budget_versions as b
    where b.work_id = new.work_id and b.id = new.budget_version_id for update;
  else
    select b.status into v_status from public.budget_versions as b
    where b.work_id = old.work_id and b.id = old.budget_version_id for update;
  end if;
  if v_status is distinct from 'draft' then
    raise exception using errcode = '23514', message = 'lines of an approved budget are immutable';
  end if;
  if tg_op = 'UPDATE' and (new.id, new.work_id, new.budget_version_id, new.created_by, new.created_at)
       is distinct from (old.id, old.work_id, old.budget_version_id, old.created_by, old.created_at) then
    raise exception using errcode = '23514', message = 'budget line identity is immutable';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.guard_budget_line() from public, anon, authenticated;
create trigger budget_lines_guard before insert or update or delete on public.budget_lines
for each row execute function public.guard_budget_line();

create function public.publish_budget_version(p_work_id uuid, p_version_id uuid, p_is_initial boolean default false)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  perform 1 from public.works where id = p_work_id for update;
  if not exists (select 1 from public.budget_lines where work_id = p_work_id and budget_version_id = p_version_id) then
    raise exception using errcode = '23514', message = 'budget version requires at least one line';
  end if;
  if p_is_initial and exists (select 1 from public.budget_versions where work_id = p_work_id and is_initial) then
    raise exception using errcode = '23514', message = 'initial budget is already defined';
  end if;
  perform set_config('construlink.publish_budget_version', 'on', true);
  update public.budget_versions
  set status = 'superseded', is_current = false, version = version + 1
  where work_id = p_work_id and is_current;
  update public.budget_versions
  set status = 'approved', approved_at = now(), is_initial = p_is_initial,
      is_current = true, version = version + 1
  where work_id = p_work_id and id = p_version_id and status = 'draft';
  if not found then
    raise exception using errcode = '23514', message = 'draft budget version not found';
  end if;
  perform set_config('construlink.publish_budget_version', 'off', true);
  return p_version_id;
end;
$$;
revoke all on function public.publish_budget_version(uuid, uuid, boolean) from public, anon;
grant execute on function public.publish_budget_version(uuid, uuid, boolean) to authenticated;

create table public.forecast_versions (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  version_number integer not null check (version_number > 0),
  status text not null default 'draft' check (status in ('draft', 'published', 'superseded')),
  as_of date not null default current_date,
  coverage_complete boolean not null default false,
  reason text not null check (length(btrim(reason)) between 1 and 500),
  is_current boolean not null default false,
  published_at timestamptz,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  unique (work_id, id),
  unique (work_id, version_number),
  check ((status = 'draft' and published_at is null and not is_current)
      or (status = 'published' and published_at is not null and is_current)
      or (status = 'superseded' and published_at is not null and not is_current))
);
create unique index forecast_one_current_per_work_idx on public.forecast_versions (work_id) where is_current;
create index forecast_versions_work_created_idx on public.forecast_versions (work_id, version_number desc, id);

create table public.forecast_lines (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  forecast_version_id uuid not null,
  scope_item_id uuid not null,
  remaining_cost_cents bigint not null check (remaining_cost_cents >= 0),
  note text check (note is null or length(note) <= 1000),
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  unique (work_id, id),
  constraint forecast_lines_version_work_fk foreign key (work_id, forecast_version_id)
    references public.forecast_versions(work_id, id) on delete restrict,
  constraint forecast_lines_scope_work_fk foreign key (work_id, scope_item_id)
    references public.scope_items(work_id, id) on delete restrict,
  unique (work_id, forecast_version_id, scope_item_id)
);
create index forecast_lines_work_version_idx on public.forecast_lines (work_id, forecast_version_id, id);
create index forecast_lines_work_scope_idx on public.forecast_lines (work_id, scope_item_id, forecast_version_id);

create function public.guard_forecast_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' or new.published_at is not null or new.is_current then
      raise exception using errcode = '23514', message = 'forecast versions must start as drafts';
    end if;
  else
    if (new.id, new.work_id, new.version_number, new.created_by, new.created_at)
       is distinct from (old.id, old.work_id, old.version_number, old.created_by, old.created_at) then
      raise exception using errcode = '23514', message = 'forecast version identity is immutable';
    end if;
    if old.status <> 'draft' then
      if old.status = 'published'
         and new.status = 'superseded'
         and old.is_current and not new.is_current
         and (to_jsonb(new) - array['status','is_current','updated_at','version'])
             = (to_jsonb(old) - array['status','is_current','updated_at','version']) then
        return new;
      end if;
      raise exception using errcode = '23514', message = 'published forecast content is immutable';
    elsif (new.status, new.published_at, new.is_current)
          is distinct from (old.status, old.published_at, old.is_current)
          and current_setting('construlink.publish_forecast_version', true) is distinct from 'on' then
      raise exception using errcode = '23514', message = 'publish forecast versions through publish_forecast_version';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.guard_forecast_version() from public, anon, authenticated;

create function public.publish_forecast_version(p_work_id uuid, p_version_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  perform 1 from public.works where id = p_work_id for update;
  if not exists (select 1 from public.forecast_lines where work_id = p_work_id and forecast_version_id = p_version_id) then
    raise exception using errcode = '23514', message = 'forecast version requires at least one line';
  end if;
  perform set_config('construlink.publish_forecast_version', 'on', true);
  update public.forecast_versions
  set status = 'superseded', is_current = false, version = version + 1
  where work_id = p_work_id and is_current;
  update public.forecast_versions
  set status = 'published', published_at = now(), is_current = true, version = version + 1
  where work_id = p_work_id and id = p_version_id and status = 'draft';
  if not found then
    raise exception using errcode = '23514', message = 'draft forecast version not found';
  end if;
  perform set_config('construlink.publish_forecast_version', 'off', true);
  return p_version_id;
end;
$$;
revoke all on function public.publish_forecast_version(uuid, uuid) from public, anon;
grant execute on function public.publish_forecast_version(uuid, uuid) to authenticated;

create trigger forecast_versions_guard before insert or update on public.forecast_versions
for each row execute function public.guard_forecast_version();
create trigger forecast_versions_touch_updated_at before update on public.forecast_versions
for each row execute function public.set_updated_at();

create function public.guard_forecast_line()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_status text;
begin
  if tg_op = 'INSERT' then
    select f.status into v_status from public.forecast_versions as f
    where f.work_id = new.work_id and f.id = new.forecast_version_id for update;
  else
    select f.status into v_status from public.forecast_versions as f
    where f.work_id = old.work_id and f.id = old.forecast_version_id for update;
  end if;
  if v_status is distinct from 'draft' then
    raise exception using errcode = '23514', message = 'lines of a published forecast are immutable';
  end if;
  if tg_op = 'UPDATE' and (new.id, new.work_id, new.forecast_version_id, new.scope_item_id, new.created_by, new.created_at)
       is distinct from (old.id, old.work_id, old.forecast_version_id, old.scope_item_id, old.created_by, old.created_at) then
    raise exception using errcode = '23514', message = 'forecast line identity is immutable';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.guard_forecast_line() from public, anon, authenticated;
create trigger forecast_lines_guard before insert or update or delete on public.forecast_lines
for each row execute function public.guard_forecast_line();

alter table public.scope_items enable row level security;
alter table public.budget_versions enable row level security;
alter table public.budget_lines enable row level security;
alter table public.forecast_versions enable row level security;
alter table public.forecast_lines enable row level security;

create policy scope_items_owner_select on public.scope_items for select to authenticated using (public.owns_work(work_id));
create policy scope_items_owner_insert on public.scope_items for insert to authenticated
with check (public.owns_work(work_id) and created_by = (select auth.uid()));
create policy scope_items_owner_update on public.scope_items for update to authenticated
using (public.owns_work(work_id)) with check (public.owns_work(work_id));
create policy budget_versions_owner_select on public.budget_versions for select to authenticated using (public.owns_work(work_id));
create policy budget_versions_owner_insert on public.budget_versions for insert to authenticated
with check (public.owns_work(work_id) and created_by = (select auth.uid()) and status = 'draft');
create policy budget_versions_owner_update on public.budget_versions for update to authenticated
using (public.owns_work(work_id)) with check (public.owns_work(work_id));
create policy budget_lines_owner_select on public.budget_lines for select to authenticated using (public.owns_work(work_id));
create policy budget_lines_owner_insert on public.budget_lines for insert to authenticated
with check (public.owns_work(work_id) and created_by = (select auth.uid()));
create policy budget_lines_owner_update on public.budget_lines for update to authenticated
using (public.owns_work(work_id)) with check (public.owns_work(work_id));
create policy forecast_versions_owner_select on public.forecast_versions for select to authenticated using (public.owns_work(work_id));
create policy forecast_versions_owner_insert on public.forecast_versions for insert to authenticated
with check (public.owns_work(work_id) and created_by = (select auth.uid()) and status = 'draft');
create policy forecast_versions_owner_update on public.forecast_versions for update to authenticated
using (public.owns_work(work_id)) with check (public.owns_work(work_id));
create policy forecast_lines_owner_select on public.forecast_lines for select to authenticated using (public.owns_work(work_id));
create policy forecast_lines_owner_insert on public.forecast_lines for insert to authenticated
with check (public.owns_work(work_id) and created_by = (select auth.uid()));
create policy forecast_lines_owner_update on public.forecast_lines for update to authenticated
using (public.owns_work(work_id)) with check (public.owns_work(work_id));

revoke all on table public.scope_items, public.budget_versions, public.budget_lines,
  public.forecast_versions, public.forecast_lines from public, anon;
grant select, insert, update on table public.scope_items, public.budget_versions,
  public.budget_lines, public.forecast_versions, public.forecast_lines to authenticated;
