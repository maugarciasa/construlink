-- Core project boundaries and user-owned classifications.
create table public.works (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 120),
  status text not null default 'active' check (status in ('active', 'paused', 'completed', 'archived')),
  timezone text not null default 'America/Sao_Paulo',
  characteristics jsonb not null default '{}'::jsonb check (jsonb_typeof(characteristics) = 'object'),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  unique (owner_id, id)
);

create index works_owner_created_idx on public.works (owner_id, created_at desc, id);

create table public.stages (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 120),
  sort_order integer not null default 0,
  status text not null default 'planned' check (status in ('planned', 'in_progress', 'completed', 'paused')),
  planned_start_on date,
  planned_end_on date,
  actual_start_on date,
  actual_end_on date,
  archived_at timestamptz,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  unique (work_id, id),
  check (planned_end_on is null or planned_start_on is null or planned_end_on >= planned_start_on),
  check (actual_end_on is null or actual_start_on is null or actual_end_on >= actual_start_on)
);
create index stages_work_order_idx on public.stages (work_id, sort_order, id);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 100),
  domain text not null default 'construction' check (domain in ('construction', 'land', 'documentation', 'financing', 'other')),
  sort_order integer not null default 0,
  archived_at timestamptz,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  unique (work_id, id),
  unique (work_id, name)
);
create index categories_work_order_idx on public.categories (work_id, sort_order, id);

create table public.environments (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 100),
  sort_order integer not null default 0,
  archived_at timestamptz,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  unique (work_id, id),
  unique (work_id, name)
);
create index environments_work_order_idx on public.environments (work_id, sort_order, id);

create function public.owns_work(p_work_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.works as w
    where w.id = p_work_id and w.owner_id = (select auth.uid())
  );
$$;
revoke all on function public.owns_work(uuid) from public, anon;
grant execute on function public.owns_work(uuid) to authenticated;

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
revoke all on function public.set_updated_at() from public, anon, authenticated;

create function public.prevent_work_owner_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.owner_id is distinct from old.owner_id then
    raise exception using errcode = '23514', message = 'work owner is immutable';
  end if;
  return new;
end;
$$;
revoke all on function public.prevent_work_owner_change() from public, anon, authenticated;

create function public.prevent_record_identity_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id is distinct from old.id
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at then
    raise exception using errcode = '23514', message = 'record identity and creation audit fields are immutable';
  end if;
  return new;
end;
$$;
revoke all on function public.prevent_record_identity_change() from public, anon, authenticated;

create trigger works_touch_updated_at before update on public.works
for each row execute function public.set_updated_at();
create trigger works_owner_immutable before update of owner_id on public.works
for each row execute function public.prevent_work_owner_change();
create trigger works_identity_immutable before update on public.works
for each row execute function public.prevent_record_identity_change();
create trigger stages_touch_updated_at before update on public.stages
for each row execute function public.set_updated_at();
create trigger stages_identity_immutable before update on public.stages
for each row execute function public.prevent_record_identity_change();
create trigger categories_touch_updated_at before update on public.categories
for each row execute function public.set_updated_at();
create trigger categories_identity_immutable before update on public.categories
for each row execute function public.prevent_record_identity_change();
create trigger environments_touch_updated_at before update on public.environments
for each row execute function public.set_updated_at();
create trigger environments_identity_immutable before update on public.environments
for each row execute function public.prevent_record_identity_change();

alter table public.works enable row level security;
alter table public.stages enable row level security;
alter table public.categories enable row level security;
alter table public.environments enable row level security;

create policy works_owner_select on public.works for select to authenticated using (owner_id = (select auth.uid()));
create policy works_owner_insert on public.works for insert to authenticated
with check (owner_id = (select auth.uid()) and created_by = (select auth.uid()));
create policy works_owner_update on public.works for update to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create policy stages_owner_select on public.stages for select to authenticated using (public.owns_work(work_id));
create policy stages_owner_insert on public.stages for insert to authenticated
with check (public.owns_work(work_id) and created_by = (select auth.uid()));
create policy stages_owner_update on public.stages for update to authenticated
using (public.owns_work(work_id)) with check (public.owns_work(work_id));
create policy categories_owner_select on public.categories for select to authenticated using (public.owns_work(work_id));
create policy categories_owner_insert on public.categories for insert to authenticated
with check (public.owns_work(work_id) and created_by = (select auth.uid()));
create policy categories_owner_update on public.categories for update to authenticated
using (public.owns_work(work_id)) with check (public.owns_work(work_id));
create policy environments_owner_select on public.environments for select to authenticated using (public.owns_work(work_id));
create policy environments_owner_insert on public.environments for insert to authenticated
with check (public.owns_work(work_id) and created_by = (select auth.uid()));
create policy environments_owner_update on public.environments for update to authenticated
using (public.owns_work(work_id)) with check (public.owns_work(work_id));

revoke all on table public.works, public.stages, public.categories, public.environments from public, anon;
grant select, insert, update on table public.works, public.stages, public.categories, public.environments to authenticated;
grant select, delete on table public.works to service_role;
grant usage on schema public to authenticated;
