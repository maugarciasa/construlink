-- Physical progress is a separate, owner-reported book. It never writes financial tables.

create table public.stage_progress_heads (
  work_id uuid not null,
  stage_id uuid not null,
  revision integer not null default 0 check (revision >= 0),
  percentage numeric(5,2) not null default 0 check (percentage between 0 and 100),
  note text check (note is null or length(note) <= 1000),
  progress_on date,
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id) on delete restrict,
  updated_at timestamptz not null default now(),
  updated_by uuid not null references auth.users(id) on delete restrict,
  primary key (work_id, stage_id),
  constraint stage_progress_heads_stage_work_fk foreign key (work_id, stage_id)
    references public.stages(work_id, id) on delete restrict
);

create table public.stage_progress_revisions (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null,
  stage_id uuid not null,
  revision integer not null check (revision > 0),
  percentage numeric(5,2) not null check (percentage between 0 and 100),
  note text check (note is null or length(note) <= 1000),
  progress_on date not null,
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id) on delete restrict,
  unique (work_id, stage_id, revision),
  constraint stage_progress_revisions_head_fk foreign key (work_id, stage_id)
    references public.stage_progress_heads(work_id, stage_id) on delete restrict
);
create index stage_progress_revisions_history_idx
  on public.stage_progress_revisions (work_id, stage_id, revision desc);

create table public.construction_journal_entries (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  stage_id uuid,
  entry_type text not null check (entry_type in ('diary', 'occurrence')),
  occurred_on date not null,
  title text not null check (length(btrim(title)) between 1 and 160),
  body text not null check (length(btrim(body)) between 1 and 4000),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  weather text check (weather is null or length(btrim(weather)) <= 120),
  field_conditions text check (field_conditions is null or length(btrim(field_conditions)) <= 2000),
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  unique (work_id, id),
  constraint construction_journal_stage_work_fk foreign key (work_id, stage_id)
    references public.stages(work_id, id) on delete restrict,
  check ((entry_type = 'occurrence') or priority = 'normal')
);
create index construction_journal_work_date_idx
  on public.construction_journal_entries (work_id, occurred_on desc, created_at desc, id);
create index construction_journal_stage_date_idx
  on public.construction_journal_entries (work_id, stage_id, occurred_on desc, id)
  where stage_id is not null;

create table public.construction_occurrence_resolutions (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null,
  entry_id uuid not null,
  resolved_on date not null,
  note text not null check (length(btrim(note)) between 1 and 2000),
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id) on delete restrict,
  unique (work_id, entry_id),
  constraint construction_occurrence_resolution_work_fk foreign key (work_id, entry_id)
    references public.construction_journal_entries(work_id, id) on delete restrict
);
create index construction_occurrence_resolutions_work_date_idx
  on public.construction_occurrence_resolutions (work_id, resolved_on desc, id);

-- Photo blobs use the existing private documents workflow. This table stores only
-- user-supplied metadata; it never reads EXIF or exposes a public storage path.
create table public.construction_photo_details (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null,
  document_id uuid not null,
  stage_id uuid,
  journal_entry_id uuid,
  captured_at timestamptz,
  description text check (description is null or length(btrim(description)) <= 1000),
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id) on delete restrict,
  unique (work_id, document_id),
  constraint construction_photo_document_work_fk foreign key (work_id, document_id)
    references public.documents(work_id, id) on delete restrict,
  constraint construction_photo_stage_work_fk foreign key (work_id, stage_id)
    references public.stages(work_id, id) on delete restrict,
  constraint construction_photo_journal_work_fk foreign key (work_id, journal_entry_id)
    references public.construction_journal_entries(work_id, id) on delete restrict
);
create index construction_photo_work_created_idx
  on public.construction_photo_details (work_id, created_at desc, id);

create function public.bump_stage_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if row(new.name, new.sort_order, new.status, new.planned_start_on, new.planned_end_on,
         new.actual_start_on, new.actual_end_on, new.archived_at)
     is distinct from
     row(old.name, old.sort_order, old.status, old.planned_start_on, old.planned_end_on,
         old.actual_start_on, old.actual_end_on, old.archived_at) then
    if old.version = 2147483647 then
      raise exception using errcode = '22003', message = 'stage version exceeds supported range';
    end if;
    new.version := old.version + 1;
  else
    new.version := old.version;
  end if;
  return new;
end;
$$;
revoke all on function public.bump_stage_version() from public, anon, authenticated;
create trigger stages_version_bump before update on public.stages
for each row execute function public.bump_stage_version();

create function public.require_explicit_stage_dates()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if row(new.actual_start_on, new.actual_end_on) is distinct from row(old.actual_start_on, old.actual_end_on)
     and pg_catalog.current_setting('construlink.stage_schedule_action', true) is distinct from 'on' then
    raise exception using errcode = '42501', message = 'actual stage dates require an explicit schedule action';
  end if;
  return new;
end;
$$;
revoke all on function public.require_explicit_stage_dates() from public, anon, authenticated;
create trigger stages_actual_dates_explicit before update on public.stages
for each row execute function public.require_explicit_stage_dates();

create function app_private.prevent_construction_history_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception using errcode = '55000', message = 'construction history is immutable';
end;
$$;
revoke all on function app_private.prevent_construction_history_mutation() from public, anon, authenticated;

create function app_private.guard_stage_progress_head()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '55000', message = 'stage progress head cannot be deleted';
  end if;
  if tg_op = 'UPDATE' then
    if new.work_id is distinct from old.work_id
       or new.stage_id is distinct from old.stage_id
       or new.created_at is distinct from old.created_at
       or new.created_by is distinct from old.created_by
       or new.revision <> old.revision + 1
       or new.updated_by is distinct from public.current_actor_id() then
      raise exception using errcode = '23514', message = 'invalid stage progress revision transition';
    end if;
  elsif new.created_by is distinct from public.current_actor_id()
     or new.updated_by is distinct from public.current_actor_id()
     or new.revision <> 0 then
    raise exception using errcode = '23514', message = 'invalid stage progress head';
  end if;
  return new;
end;
$$;
revoke all on function app_private.guard_stage_progress_head() from public, anon, authenticated;
create trigger stage_progress_heads_guard before insert or update or delete on public.stage_progress_heads
for each row execute function app_private.guard_stage_progress_head();
create trigger stage_progress_revisions_immutable before update or delete on public.stage_progress_revisions
for each row execute function app_private.prevent_construction_history_mutation();
create trigger construction_journal_entries_immutable before update or delete on public.construction_journal_entries
for each row execute function app_private.prevent_construction_history_mutation();
create trigger construction_occurrence_resolutions_immutable before update or delete on public.construction_occurrence_resolutions
for each row execute function app_private.prevent_construction_history_mutation();
create trigger construction_photo_details_immutable before update or delete on public.construction_photo_details
for each row execute function app_private.prevent_construction_history_mutation();

alter table public.stage_progress_heads enable row level security;
alter table public.stage_progress_revisions enable row level security;
alter table public.construction_journal_entries enable row level security;
alter table public.construction_occurrence_resolutions enable row level security;
alter table public.construction_photo_details enable row level security;

create policy stage_progress_heads_owner_select on public.stage_progress_heads for select to authenticated
using (public.owns_work(work_id));
create policy stage_progress_heads_executor_select on public.stage_progress_heads for select to construlink_finance_executor
using (public.owns_work(work_id));
create policy stage_progress_heads_executor_insert on public.stage_progress_heads for insert to construlink_finance_executor
with check (public.owns_work(work_id) and created_by = (select public.current_actor_id()) and updated_by = (select public.current_actor_id()));
create policy stage_progress_heads_executor_update on public.stage_progress_heads for update to construlink_finance_executor
using (public.owns_work(work_id))
with check (public.owns_work(work_id) and updated_by = (select public.current_actor_id()));

create policy stage_progress_revisions_owner_select on public.stage_progress_revisions for select to authenticated
using (public.owns_work(work_id));
create policy stage_progress_revisions_executor_select on public.stage_progress_revisions for select to construlink_finance_executor
using (public.owns_work(work_id));
create policy stage_progress_revisions_executor_insert on public.stage_progress_revisions for insert to construlink_finance_executor
with check (public.owns_work(work_id) and created_by = (select public.current_actor_id()));

create policy construction_journal_owner_select on public.construction_journal_entries for select to authenticated
using (public.owns_work(work_id));
create policy construction_journal_executor_select on public.construction_journal_entries for select to construlink_finance_executor
using (public.owns_work(work_id));
create policy construction_journal_executor_insert on public.construction_journal_entries for insert to construlink_finance_executor
with check (public.owns_work(work_id) and created_by = (select public.current_actor_id()));

create policy construction_resolutions_owner_select on public.construction_occurrence_resolutions for select to authenticated
using (public.owns_work(work_id));
create policy construction_resolutions_executor_select on public.construction_occurrence_resolutions for select to construlink_finance_executor
using (public.owns_work(work_id));
create policy construction_resolutions_executor_insert on public.construction_occurrence_resolutions for insert to construlink_finance_executor
with check (public.owns_work(work_id) and created_by = (select public.current_actor_id()));

create policy construction_photos_owner_select on public.construction_photo_details for select to authenticated
using (public.owns_work(work_id));
create policy construction_photos_executor_select on public.construction_photo_details for select to construlink_finance_executor
using (public.owns_work(work_id));
create policy construction_photos_executor_insert on public.construction_photo_details for insert to construlink_finance_executor
with check (public.owns_work(work_id) and created_by = (select public.current_actor_id()));

revoke all on table public.stage_progress_heads, public.stage_progress_revisions,
  public.construction_journal_entries, public.construction_occurrence_resolutions,
  public.construction_photo_details from public, anon, authenticated;
grant select on table public.stage_progress_heads, public.stage_progress_revisions,
  public.construction_journal_entries, public.construction_occurrence_resolutions,
  public.construction_photo_details to authenticated;
grant select, insert, update on table public.stage_progress_heads to construlink_finance_executor;
grant select, insert on table public.stage_progress_revisions,
  public.construction_journal_entries, public.construction_occurrence_resolutions,
  public.construction_photo_details to construlink_finance_executor;
grant select, update (planned_start_on, planned_end_on, actual_start_on, actual_end_on)
  on public.stages to construlink_finance_executor;
create policy stages_progress_executor_update on public.stages for update to construlink_finance_executor
using (public.owns_work(work_id)) with check (public.owns_work(work_id));

create function app_private.record_stage_progress(
  p_work_id uuid,
  p_stage_id uuid,
  p_expected_revision integer,
  p_percentage numeric,
  p_note text,
  p_progress_on date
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
  v_head public.stage_progress_heads%rowtype;
  v_next_revision integer;
begin
  if v_actor is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'construction progress access denied';
  end if;
  if p_expected_revision is null or p_expected_revision < 0
     or p_percentage is null or p_percentage < 0 or p_percentage > 100
     or p_percentage <> pg_catalog.round(p_percentage, 2)
     or (p_note is not null and length(p_note) > 1000) then
    raise exception using errcode = '22023', message = 'invalid stage progress';
  end if;
  select w.timezone into v_timezone from public.works as w where w.id = p_work_id;
  select (pg_catalog.now() at time zone v_timezone)::date into v_today;
  if p_progress_on is not null and p_progress_on > v_today then
    raise exception using errcode = '22023', message = 'progress date cannot be in the future';
  end if;
  if not exists (
    select 1 from public.stages as s
    where s.work_id = p_work_id and s.id = p_stage_id and s.archived_at is null
  ) then
    raise exception using errcode = '42501', message = 'active stage not found';
  end if;

  insert into public.stage_progress_heads (work_id, stage_id, created_by, updated_by)
  values (p_work_id, p_stage_id, v_actor, v_actor)
  on conflict (work_id, stage_id) do nothing;
  select h.* into v_head
  from public.stage_progress_heads as h
  where h.work_id = p_work_id and h.stage_id = p_stage_id
  for update;
  if v_head.revision <> p_expected_revision then
    raise exception using errcode = '40001', message = 'stage progress changed; refresh before saving';
  end if;
  if v_head.revision = 2147483647 then
    raise exception using errcode = '22003', message = 'stage progress revision exceeds supported range';
  end if;
  v_next_revision := v_head.revision + 1;

  update public.stage_progress_heads
  set revision = v_next_revision,
      percentage = p_percentage,
      note = nullif(btrim(p_note), ''),
      progress_on = coalesce(p_progress_on, v_today),
      updated_at = pg_catalog.now(),
      updated_by = v_actor
  where work_id = p_work_id and stage_id = p_stage_id;
  insert into public.stage_progress_revisions (
    work_id, stage_id, revision, percentage, note, progress_on, created_by
  ) values (
    p_work_id, p_stage_id, v_next_revision, p_percentage, nullif(btrim(p_note), ''),
    coalesce(p_progress_on, v_today), v_actor
  );
  return pg_catalog.jsonb_build_object(
    'work_id', p_work_id, 'stage_id', p_stage_id, 'revision', v_next_revision,
    'percentage', p_percentage, 'note', nullif(btrim(p_note), ''), 'progress_on', coalesce(p_progress_on, v_today)
  );
end;
$$;
grant create on schema app_private to construlink_finance_executor;
grant construlink_finance_executor to postgres with set true;
alter function app_private.record_stage_progress(uuid, uuid, integer, numeric, text, date) owner to construlink_finance_executor;
revoke all on function app_private.record_stage_progress(uuid, uuid, integer, numeric, text, date) from public, anon;
grant execute on function app_private.record_stage_progress(uuid, uuid, integer, numeric, text, date) to authenticated;

create function public.record_stage_progress(
  p_work_id uuid, p_stage_id uuid, p_expected_revision integer,
  p_percentage numeric, p_note text, p_progress_on date
)
returns jsonb language sql security invoker set search_path = ''
as $$ select app_private.record_stage_progress($1, $2, $3, $4, $5, $6); $$;
revoke all on function public.record_stage_progress(uuid, uuid, integer, numeric, text, date) from public, anon;
grant execute on function public.record_stage_progress(uuid, uuid, integer, numeric, text, date) to authenticated;

create function app_private.update_stage_schedule(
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
  perform pg_catalog.set_config('construlink.stage_schedule_action', 'off', true);
  if not found then
    raise exception using errcode = '40001', message = 'stage changed; refresh before saving';
  end if;
  return pg_catalog.jsonb_build_object('stage_id', p_stage_id, 'version', v_next_version);
end;
$$;
alter function app_private.update_stage_schedule(uuid, uuid, integer, date, date, date, date) owner to construlink_finance_executor;
revoke all on function app_private.update_stage_schedule(uuid, uuid, integer, date, date, date, date) from public, anon;
grant execute on function app_private.update_stage_schedule(uuid, uuid, integer, date, date, date, date) to authenticated;
create function public.update_stage_schedule(
  p_work_id uuid, p_stage_id uuid, p_expected_version integer,
  p_planned_start_on date, p_planned_end_on date, p_actual_start_on date, p_actual_end_on date
)
returns jsonb language sql security invoker set search_path = ''
as $$ select app_private.update_stage_schedule($1, $2, $3, $4, $5, $6, $7); $$;
revoke all on function public.update_stage_schedule(uuid, uuid, integer, date, date, date, date) from public, anon;
grant execute on function public.update_stage_schedule(uuid, uuid, integer, date, date, date, date) to authenticated;

create function app_private.stage_progress_overview(p_work_id uuid)
returns table (
  work_id uuid, stage_id uuid, stage_name text, stage_version integer,
  planned_start_on date, planned_end_on date, actual_start_on date, actual_end_on date,
  percentage numeric, progress_revision integer, progress_note text, progress_on date,
  derived_status text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public.current_actor_id();
begin
  if v_actor is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'construction progress access denied';
  end if;
  return query
  select s.work_id, s.id, s.name, s.version,
         s.planned_start_on, s.planned_end_on, s.actual_start_on, s.actual_end_on,
         coalesce(h.percentage, 0)::numeric, coalesce(h.revision, 0), h.note, h.progress_on,
         case
           when coalesce(h.percentage, 0) >= 100 or s.actual_end_on is not null or s.status = 'completed' then 'completed'
           when s.status = 'paused' then 'paused'
           when s.planned_end_on < (pg_catalog.now() at time zone w.timezone)::date then 'delayed'
           when s.actual_start_on is not null or coalesce(h.percentage, 0) > 0 or s.status = 'in_progress' then 'in_progress'
           else 'not_started'
         end
  from public.stages as s
  join public.works as w on w.id = s.work_id
  left join public.stage_progress_heads as h on h.work_id = s.work_id and h.stage_id = s.id
  where s.work_id = p_work_id and s.archived_at is null
  order by s.sort_order, s.id;
end;
$$;
alter function app_private.stage_progress_overview(uuid) owner to construlink_finance_executor;
revoke all on function app_private.stage_progress_overview(uuid) from public, anon;
grant execute on function app_private.stage_progress_overview(uuid) to authenticated;
create function public.stage_progress_overview(p_work_id uuid)
returns table (
  work_id uuid, stage_id uuid, stage_name text, stage_version integer,
  planned_start_on date, planned_end_on date, actual_start_on date, actual_end_on date,
  percentage numeric, progress_revision integer, progress_note text, progress_on date,
  derived_status text
)
language sql security invoker set search_path = ''
as $$ select * from app_private.stage_progress_overview($1); $$;
revoke all on function public.stage_progress_overview(uuid) from public, anon;
grant execute on function public.stage_progress_overview(uuid) to authenticated;

create function app_private.stage_progress_history(p_work_id uuid, p_stage_id uuid)
returns table (revision integer, percentage numeric, note text, progress_on date, created_at timestamptz, created_by uuid)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if public.current_actor_id() is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'construction progress access denied';
  end if;
  if not exists (select 1 from public.stages where work_id = p_work_id and id = p_stage_id) then
    raise exception using errcode = '23503', message = 'stage not found in this work';
  end if;
  return query
  select r.revision, r.percentage, r.note, r.progress_on, r.created_at, r.created_by
  from public.stage_progress_revisions as r
  where r.work_id = p_work_id and r.stage_id = p_stage_id
  order by r.revision desc;
end;
$$;
alter function app_private.stage_progress_history(uuid, uuid) owner to construlink_finance_executor;
revoke all on function app_private.stage_progress_history(uuid, uuid) from public, anon;
grant execute on function app_private.stage_progress_history(uuid, uuid) to authenticated;
create function public.stage_progress_history(p_work_id uuid, p_stage_id uuid)
returns table (revision integer, percentage numeric, note text, progress_on date, created_at timestamptz, created_by uuid)
language sql security invoker set search_path = ''
as $$ select * from app_private.stage_progress_history($1, $2); $$;
revoke all on function public.stage_progress_history(uuid, uuid) from public, anon;
grant execute on function public.stage_progress_history(uuid, uuid) to authenticated;

create function app_private.stage_progress_timeline(p_work_id uuid)
returns table (stage_id uuid, revision integer, percentage numeric, note text, progress_on date, created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if public.current_actor_id() is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'construction progress access denied';
  end if;
  return query
  select r.stage_id, r.revision, r.percentage, r.note, r.progress_on, r.created_at
  from public.stage_progress_revisions as r
  where r.work_id = p_work_id
  order by r.stage_id, r.revision desc;
end;
$$;
alter function app_private.stage_progress_timeline(uuid) owner to construlink_finance_executor;
revoke all on function app_private.stage_progress_timeline(uuid) from public, anon;
grant execute on function app_private.stage_progress_timeline(uuid) to authenticated;
create function public.stage_progress_timeline(p_work_id uuid)
returns table (stage_id uuid, revision integer, percentage numeric, note text, progress_on date, created_at timestamptz)
language sql security invoker set search_path = ''
as $$ select * from app_private.stage_progress_timeline($1); $$;
revoke all on function public.stage_progress_timeline(uuid) from public, anon;
grant execute on function public.stage_progress_timeline(uuid) to authenticated;

create function app_private.create_construction_journal_entry(
  p_work_id uuid, p_stage_id uuid, p_entry_type text, p_occurred_on date,
  p_title text, p_body text, p_priority text, p_weather text, p_field_conditions text
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := public.current_actor_id();
  v_timezone text;
  v_today date;
  v_entry public.construction_journal_entries%rowtype;
begin
  if v_actor is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'construction journal access denied';
  end if;
  if p_entry_type is null or p_entry_type not in ('diary', 'occurrence')
     or p_title is null or length(btrim(p_title)) not between 1 and 160
     or p_body is null or length(btrim(p_body)) not between 1 and 4000
     or p_priority is null
     or (p_entry_type = 'occurrence' and p_priority not in ('low', 'normal', 'high', 'urgent'))
     or (p_entry_type = 'diary' and p_priority is distinct from 'normal')
     or (p_weather is not null and length(btrim(p_weather)) > 120)
     or (p_field_conditions is not null and length(btrim(p_field_conditions)) > 2000) then
    raise exception using errcode = '22023', message = 'invalid construction journal entry';
  end if;
  select w.timezone into v_timezone from public.works as w where w.id = p_work_id;
  select (pg_catalog.now() at time zone v_timezone)::date into v_today;
  if p_occurred_on is not null and p_occurred_on > v_today then
    raise exception using errcode = '22023', message = 'journal date cannot be in the future';
  end if;
  if p_stage_id is not null and not exists (
    select 1 from public.stages where work_id = p_work_id and id = p_stage_id
  ) then
    raise exception using errcode = '23503', message = 'stage not found in this work';
  end if;
  insert into public.construction_journal_entries (
    work_id, stage_id, entry_type, occurred_on, title, body, priority, weather, field_conditions, created_by
  ) values (
    p_work_id, p_stage_id, p_entry_type, coalesce(p_occurred_on, v_today), btrim(p_title), btrim(p_body),
    coalesce(p_priority, 'normal'), nullif(btrim(p_weather), ''), nullif(btrim(p_field_conditions), ''), v_actor
  ) returning * into v_entry;
  return pg_catalog.jsonb_build_object(
    'id', v_entry.id, 'work_id', v_entry.work_id, 'stage_id', v_entry.stage_id,
    'entry_type', v_entry.entry_type, 'occurred_on', v_entry.occurred_on,
    'title', v_entry.title, 'priority', v_entry.priority
  );
end;
$$;
alter function app_private.create_construction_journal_entry(uuid, uuid, text, date, text, text, text, text, text) owner to construlink_finance_executor;
revoke all on function app_private.create_construction_journal_entry(uuid, uuid, text, date, text, text, text, text, text) from public, anon;
grant execute on function app_private.create_construction_journal_entry(uuid, uuid, text, date, text, text, text, text, text) to authenticated;
create function public.create_construction_journal_entry(
  p_work_id uuid, p_stage_id uuid, p_entry_type text, p_occurred_on date,
  p_title text, p_body text, p_priority text, p_weather text, p_field_conditions text
)
returns jsonb language sql security invoker set search_path = ''
as $$ select app_private.create_construction_journal_entry($1, $2, $3, $4, $5, $6, $7, $8, $9); $$;
revoke all on function public.create_construction_journal_entry(uuid, uuid, text, date, text, text, text, text, text) from public, anon;
grant execute on function public.create_construction_journal_entry(uuid, uuid, text, date, text, text, text, text, text) to authenticated;

create function app_private.resolve_construction_occurrence(p_work_id uuid, p_entry_id uuid, p_note text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := public.current_actor_id();
  v_timezone text;
  v_today date;
  v_existing public.construction_occurrence_resolutions%rowtype;
begin
  if v_actor is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'construction journal access denied';
  end if;
  if p_note is null or length(btrim(p_note)) not between 1 and 2000 then
    raise exception using errcode = '22023', message = 'resolution note is required';
  end if;
  select w.timezone into v_timezone from public.works as w where w.id = p_work_id;
  select (pg_catalog.now() at time zone v_timezone)::date into v_today;
  if not exists (
    select 1 from public.construction_journal_entries
    where work_id = p_work_id and id = p_entry_id and entry_type = 'occurrence'
  ) then
    raise exception using errcode = '23503', message = 'occurrence not found in this work';
  end if;
  insert into public.construction_occurrence_resolutions (work_id, entry_id, resolved_on, note, created_by)
  values (p_work_id, p_entry_id, v_today, btrim(p_note), v_actor)
  on conflict (work_id, entry_id) do nothing;
  select r.* into v_existing from public.construction_occurrence_resolutions as r
  where r.work_id = p_work_id and r.entry_id = p_entry_id;
  return pg_catalog.jsonb_build_object(
    'id', v_existing.id, 'entry_id', v_existing.entry_id,
    'resolved_on', v_existing.resolved_on, 'note', v_existing.note
  );
end;
$$;
alter function app_private.resolve_construction_occurrence(uuid, uuid, text) owner to construlink_finance_executor;
revoke all on function app_private.resolve_construction_occurrence(uuid, uuid, text) from public, anon;
grant execute on function app_private.resolve_construction_occurrence(uuid, uuid, text) to authenticated;
create function public.resolve_construction_occurrence(p_work_id uuid, p_entry_id uuid, p_note text)
returns jsonb language sql security invoker set search_path = ''
as $$ select app_private.resolve_construction_occurrence($1, $2, $3); $$;
revoke all on function public.resolve_construction_occurrence(uuid, uuid, text) from public, anon;
grant execute on function public.resolve_construction_occurrence(uuid, uuid, text) to authenticated;

create function app_private.construction_journal_timeline(p_work_id uuid)
returns table (
  entry_id uuid, stage_id uuid, entry_type text, occurred_on date, title text, body text,
  priority text, weather text, field_conditions text, created_at timestamptz, created_by uuid,
  resolved_on date, resolution_note text
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if public.current_actor_id() is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'construction journal access denied';
  end if;
  return query
  select e.id, e.stage_id, e.entry_type, e.occurred_on, e.title, e.body, e.priority, e.weather,
         e.field_conditions, e.created_at, e.created_by, r.resolved_on, r.note
  from public.construction_journal_entries as e
  left join public.construction_occurrence_resolutions as r on r.work_id = e.work_id and r.entry_id = e.id
  where e.work_id = p_work_id
  order by e.occurred_on desc, e.created_at desc, e.id desc;
end;
$$;
alter function app_private.construction_journal_timeline(uuid) owner to construlink_finance_executor;
revoke all on function app_private.construction_journal_timeline(uuid) from public, anon;
grant execute on function app_private.construction_journal_timeline(uuid) to authenticated;
create function public.construction_journal_timeline(p_work_id uuid)
returns table (
  entry_id uuid, stage_id uuid, entry_type text, occurred_on date, title text, body text,
  priority text, weather text, field_conditions text, created_at timestamptz, created_by uuid,
  resolved_on date, resolution_note text
)
language sql security invoker set search_path = ''
as $$ select * from app_private.construction_journal_timeline($1); $$;
revoke all on function public.construction_journal_timeline(uuid) from public, anon;
grant execute on function public.construction_journal_timeline(uuid) to authenticated;

create function app_private.register_construction_photo(
  p_work_id uuid, p_document_id uuid, p_stage_id uuid, p_journal_entry_id uuid,
  p_captured_at timestamptz, p_description text
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := public.current_actor_id();
  v_mime_type text;
  v_document_creator uuid;
  v_journal_stage uuid;
  v_id uuid;
begin
  if v_actor is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'construction photo access denied';
  end if;
  if (p_description is not null and length(btrim(p_description)) > 1000)
     or (p_captured_at is not null and p_captured_at > pg_catalog.now()) then
    raise exception using errcode = '22023', message = 'invalid construction photo metadata';
  end if;
  select d.mime_type, d.created_by into v_mime_type, v_document_creator
  from public.documents as d
  where d.work_id = p_work_id and d.id = p_document_id and d.status = 'ready';
  if not found or v_document_creator is distinct from v_actor
     or v_mime_type not in ('image/jpeg', 'image/png', 'image/webp') then
    raise exception using errcode = '42501', message = 'ready owned photo not found';
  end if;
  if p_stage_id is not null and not exists (
    select 1 from public.stages where work_id = p_work_id and id = p_stage_id
  ) then
    raise exception using errcode = '23503', message = 'stage not found in this work';
  end if;
  if p_journal_entry_id is not null then
    select e.stage_id into v_journal_stage
    from public.construction_journal_entries as e
    where e.work_id = p_work_id and e.id = p_journal_entry_id;
    if not found then raise exception using errcode = '23503', message = 'journal entry not found in this work'; end if;
    if p_stage_id is not null and v_journal_stage is not null and p_stage_id <> v_journal_stage then
      raise exception using errcode = '23514', message = 'photo stage differs from journal stage';
    end if;
  end if;
  insert into public.construction_photo_details (
    work_id, document_id, stage_id, journal_entry_id, captured_at, description, created_by
  ) values (
    p_work_id, p_document_id, p_stage_id, p_journal_entry_id, p_captured_at, nullif(btrim(p_description), ''), v_actor
  ) returning id into v_id;
  return v_id;
end;
$$;
alter function app_private.register_construction_photo(uuid, uuid, uuid, uuid, timestamptz, text) owner to construlink_finance_executor;
revoke all on function app_private.register_construction_photo(uuid, uuid, uuid, uuid, timestamptz, text) from public, anon;
grant execute on function app_private.register_construction_photo(uuid, uuid, uuid, uuid, timestamptz, text) to authenticated;
create function public.register_construction_photo(
  p_work_id uuid, p_document_id uuid, p_stage_id uuid, p_journal_entry_id uuid,
  p_captured_at timestamptz, p_description text
)
returns uuid language sql security invoker set search_path = ''
as $$ select app_private.register_construction_photo($1, $2, $3, $4, $5, $6); $$;
revoke all on function public.register_construction_photo(uuid, uuid, uuid, uuid, timestamptz, text) from public, anon;
grant execute on function public.register_construction_photo(uuid, uuid, uuid, uuid, timestamptz, text) to authenticated;

create function app_private.construction_photo_timeline(p_work_id uuid)
returns table (
  photo_id uuid, document_id uuid, stage_id uuid, journal_entry_id uuid,
  captured_at timestamptz, description text, created_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if public.current_actor_id() is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'construction photo access denied';
  end if;
  return query
  select p.id, p.document_id, p.stage_id, p.journal_entry_id, p.captured_at, p.description, p.created_at
  from public.construction_photo_details as p
  join public.documents as d on d.work_id = p.work_id and d.id = p.document_id and d.status = 'ready'
  where p.work_id = p_work_id
  order by p.created_at desc, p.id desc;
end;
$$;
alter function app_private.construction_photo_timeline(uuid) owner to construlink_finance_executor;
revoke all on function app_private.construction_photo_timeline(uuid) from public, anon;
grant execute on function app_private.construction_photo_timeline(uuid) to authenticated;
create function public.construction_photo_timeline(p_work_id uuid)
returns table (
  photo_id uuid, document_id uuid, stage_id uuid, journal_entry_id uuid,
  captured_at timestamptz, description text, created_at timestamptz
)
language sql security invoker set search_path = ''
as $$ select * from app_private.construction_photo_timeline($1); $$;
revoke all on function public.construction_photo_timeline(uuid) from public, anon;
grant execute on function public.construction_photo_timeline(uuid) to authenticated;

revoke create on schema app_private from construlink_finance_executor;
grant usage on schema app_private to authenticated;
