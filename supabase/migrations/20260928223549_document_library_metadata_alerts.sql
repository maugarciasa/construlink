-- Add searchable work-scoped metadata without changing private file storage or immutable versions.
alter table public.document_library_items
  add column stage_id uuid,
  add column environment_id uuid,
  add column counterparty_id uuid,
  add column tags text[] not null default '{}'::text[],
  add column effective_on date,
  add column expires_on date,
  add constraint document_library_items_dates_check
    check (expires_on is null or effective_on is null or expires_on >= effective_on),
  add constraint document_library_items_tags_check
    check (cardinality(tags) <= 10 and array_position(tags, null) is null),
  add constraint document_library_items_stage_work_fk
    foreign key (work_id, stage_id) references public.stages(work_id, id) on delete restrict,
  add constraint document_library_items_environment_work_fk
    foreign key (work_id, environment_id) references public.environments(work_id, id) on delete restrict,
  add constraint document_library_items_counterparty_work_fk
    foreign key (work_id, counterparty_id) references public.counterparties(work_id, id) on delete restrict;

update public.document_library_items
set effective_on = warranty_starts_on,
    expires_on = warranty_expires_on
where category = 'warranty';

create index document_library_items_stage_idx
  on public.document_library_items (work_id, stage_id, updated_at desc) where stage_id is not null;
create index document_library_items_environment_idx
  on public.document_library_items (work_id, environment_id, updated_at desc) where environment_id is not null;
create index document_library_items_counterparty_idx
  on public.document_library_items (work_id, counterparty_id, updated_at desc) where counterparty_id is not null;
create index document_library_items_tags_gin_idx
  on public.document_library_items using gin (tags);

create table public.document_library_settings (
  work_id uuid primary key references public.works(id) on delete cascade,
  warranty_notice_window_days smallint not null default 30
    check (warranty_notice_window_days between 0 and 365),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id) on delete restrict
);
create trigger document_library_settings_touch_updated_at before update on public.document_library_settings
for each row execute function public.set_updated_at();

insert into public.document_library_settings (work_id, created_by)
select id, owner_id from public.works
on conflict (work_id) do nothing;

alter table public.document_library_settings enable row level security;
alter table public.document_library_settings force row level security;
create policy document_library_settings_owner_select on public.document_library_settings
  for select to authenticated, construlink_finance_executor using (public.owns_work(work_id));
create policy document_library_settings_executor_insert on public.document_library_settings
  for insert to construlink_finance_executor
  with check (public.owns_work(work_id) and created_by = (select public.current_actor_id()));
create policy document_library_settings_executor_update on public.document_library_settings
  for update to construlink_finance_executor
  using (public.owns_work(work_id)) with check (public.owns_work(work_id));
revoke all on public.document_library_settings from public, anon, authenticated, service_role;
grant select on public.document_library_settings to authenticated;
grant select, insert, update on public.document_library_settings to construlink_finance_executor;

-- PostgreSQL requires the new function owner to have CREATE on its schema.
grant create on schema public to construlink_finance_executor;

create function public.create_document_library_item_with_metadata(
  p_work_id uuid,
  p_document_id uuid,
  p_title text,
  p_category text,
  p_description text,
  p_warranty_provider text,
  p_warranty_reference text,
  p_version_note text,
  p_stage_id uuid,
  p_environment_id uuid,
  p_counterparty_id uuid,
  p_tags text[],
  p_effective_on date,
  p_expires_on date
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := public.current_actor_id();
  v_item_id uuid := pg_catalog.gen_random_uuid();
  v_existing_item_id uuid;
  v_tags text[];
begin
  if v_actor_id is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'document library owner access denied';
  end if;
  if p_title is null or length(btrim(p_title)) not between 1 and 160
    or p_category is null or p_category not in ('project', 'contract', 'invoice', 'receipt', 'photo', 'warranty', 'other')
    or (p_description is not null and length(p_description) > 1000)
    or (p_warranty_provider is not null and length(btrim(p_warranty_provider)) not between 1 and 160)
    or (p_warranty_reference is not null and length(btrim(p_warranty_reference)) not between 1 and 120)
    or (p_version_note is not null and length(p_version_note) > 500)
    or (p_expires_on is not null and p_effective_on is not null and p_expires_on < p_effective_on)
    or (p_category <> 'warranty' and (p_warranty_provider is not null or p_warranty_reference is not null))
    or p_tags is null or cardinality(p_tags) > 10 or array_position(p_tags, null) is not null
    or exists (select 1 from pg_catalog.unnest(p_tags) as tag(value)
      where length(tag.value) not between 1 and 32 or tag.value <> pg_catalog.lower(pg_catalog.btrim(tag.value)))
    or (p_stage_id is not null and not exists (
      select 1 from public.stages as stage where stage.work_id = p_work_id and stage.id = p_stage_id
    ))
    or (p_environment_id is not null and not exists (
      select 1 from public.environments as environment where environment.work_id = p_work_id and environment.id = p_environment_id
    ))
    or (p_counterparty_id is not null and not exists (
      select 1 from public.counterparties as counterparty where counterparty.work_id = p_work_id and counterparty.id = p_counterparty_id
    ))
  then
    raise exception using errcode = '22023', message = 'invalid document library metadata';
  end if;
  select coalesce(pg_catalog.array_agg(distinct tag.value order by tag.value), '{}'::text[])
  into v_tags
  from pg_catalog.unnest(p_tags) as tag(value);

  perform 1 from public.documents as document
    where document.id = p_document_id and document.work_id = p_work_id
      and document.status = 'ready' and document.created_by = v_actor_id;
  if not found then
    raise exception using errcode = '42501', message = 'confirmed document not found in this work';
  end if;

  select item.id into v_existing_item_id
  from public.document_library_versions as version
  join public.document_library_items as item
    on item.work_id = version.work_id and item.id = version.library_item_id
  where version.work_id = p_work_id and version.document_id = p_document_id;
  if found then
    if exists (
      select 1 from public.document_library_items as item
      join public.document_library_versions as version
        on version.work_id = item.work_id and version.library_item_id = item.id
      where item.id = v_existing_item_id and item.work_id = p_work_id
        and item.title = btrim(p_title)
        and item.category = p_category
        and item.description is not distinct from nullif(btrim(p_description), '')
        and item.warranty_provider is not distinct from nullif(btrim(p_warranty_provider), '')
        and item.warranty_reference is not distinct from nullif(btrim(p_warranty_reference), '')
        and item.stage_id is not distinct from p_stage_id
        and item.environment_id is not distinct from p_environment_id
        and item.counterparty_id is not distinct from p_counterparty_id
        and item.tags = v_tags
        and item.effective_on is not distinct from p_effective_on
        and item.expires_on is not distinct from p_expires_on
        and version.document_id = p_document_id
        and version.version_number = 1
        and version.version_note is not distinct from nullif(btrim(p_version_note), '')
    ) then
      return v_existing_item_id;
    end if;
    raise exception using errcode = '23505', message = 'document is already attached with different library metadata';
  end if;

  insert into public.document_library_items (
    id, work_id, title, category, description, warranty_provider, warranty_reference,
    warranty_starts_on, warranty_expires_on, stage_id, environment_id, counterparty_id,
    tags, effective_on, expires_on, created_by
  ) values (
    v_item_id, p_work_id, btrim(p_title), p_category, nullif(btrim(p_description), ''),
    nullif(btrim(p_warranty_provider), ''), nullif(btrim(p_warranty_reference), ''),
    case when p_category = 'warranty' then p_effective_on else null end,
    case when p_category = 'warranty' then p_expires_on else null end,
    p_stage_id, p_environment_id, p_counterparty_id, v_tags, p_effective_on, p_expires_on, v_actor_id
  );
  insert into public.document_library_versions (
    work_id, library_item_id, document_id, version_number, version_note, created_by
  ) values (
    p_work_id, v_item_id, p_document_id, 1, nullif(btrim(p_version_note), ''), v_actor_id
  );
  return v_item_id;
end;
$$;
revoke all on function public.create_document_library_item_with_metadata(uuid, uuid, text, text, text, text, text, text, uuid, uuid, uuid, text[], date, date) from public, anon, service_role;
grant execute on function public.create_document_library_item_with_metadata(uuid, uuid, text, text, text, text, text, text, uuid, uuid, uuid, text[], date, date) to authenticated;
alter function public.create_document_library_item_with_metadata(uuid, uuid, text, text, text, text, text, text, uuid, uuid, uuid, text[], date, date) owner to construlink_finance_executor;

create function public.update_document_library_item_with_metadata(
  p_work_id uuid,
  p_library_item_id uuid,
  p_title text,
  p_category text,
  p_description text,
  p_warranty_provider text,
  p_warranty_reference text,
  p_stage_id uuid,
  p_environment_id uuid,
  p_counterparty_id uuid,
  p_tags text[],
  p_effective_on date,
  p_expires_on date
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := public.current_actor_id();
  v_tags text[];
begin
  if v_actor_id is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'document library owner access denied';
  end if;
  if p_title is null or length(btrim(p_title)) not between 1 and 160
    or p_category is null or p_category not in ('project', 'contract', 'invoice', 'receipt', 'photo', 'warranty', 'other')
    or (p_description is not null and length(p_description) > 1000)
    or (p_warranty_provider is not null and length(btrim(p_warranty_provider)) not between 1 and 160)
    or (p_warranty_reference is not null and length(btrim(p_warranty_reference)) not between 1 and 120)
    or (p_expires_on is not null and p_effective_on is not null and p_expires_on < p_effective_on)
    or (p_category <> 'warranty' and (p_warranty_provider is not null or p_warranty_reference is not null))
    or p_tags is null or cardinality(p_tags) > 10 or array_position(p_tags, null) is not null
    or exists (select 1 from pg_catalog.unnest(p_tags) as tag(value)
      where length(tag.value) not between 1 and 32 or tag.value <> pg_catalog.lower(pg_catalog.btrim(tag.value)))
    or (p_stage_id is not null and not exists (
      select 1 from public.stages as stage where stage.work_id = p_work_id and stage.id = p_stage_id
    ))
    or (p_environment_id is not null and not exists (
      select 1 from public.environments as environment where environment.work_id = p_work_id and environment.id = p_environment_id
    ))
    or (p_counterparty_id is not null and not exists (
      select 1 from public.counterparties as counterparty where counterparty.work_id = p_work_id and counterparty.id = p_counterparty_id
    ))
  then
    raise exception using errcode = '22023', message = 'invalid document library metadata';
  end if;
  select coalesce(pg_catalog.array_agg(distinct tag.value order by tag.value), '{}'::text[])
  into v_tags
  from pg_catalog.unnest(p_tags) as tag(value);

  update public.document_library_items as item set
    title = btrim(p_title), category = p_category, description = nullif(btrim(p_description), ''),
    warranty_provider = nullif(btrim(p_warranty_provider), ''), warranty_reference = nullif(btrim(p_warranty_reference), ''),
    warranty_starts_on = case when p_category = 'warranty' then p_effective_on else null end,
    warranty_expires_on = case when p_category = 'warranty' then p_expires_on else null end,
    stage_id = p_stage_id, environment_id = p_environment_id, counterparty_id = p_counterparty_id,
    tags = v_tags, effective_on = p_effective_on, expires_on = p_expires_on
  where item.id = p_library_item_id and item.work_id = p_work_id;
  if not found then
    raise exception using errcode = '42501', message = 'document library item not found';
  end if;
  return p_library_item_id;
end;
$$;
revoke all on function public.update_document_library_item_with_metadata(uuid, uuid, text, text, text, text, text, uuid, uuid, uuid, text[], date, date) from public, anon, service_role;
grant execute on function public.update_document_library_item_with_metadata(uuid, uuid, text, text, text, text, text, uuid, uuid, uuid, text[], date, date) to authenticated;
alter function public.update_document_library_item_with_metadata(uuid, uuid, text, text, text, text, text, uuid, uuid, uuid, text[], date, date) owner to construlink_finance_executor;

create or replace function public.document_library_snapshot(p_work_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_snapshot jsonb;
begin
  if public.current_actor_id() is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'document library owner access denied';
  end if;
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', item.id,
      'title', item.title,
      'category', item.category,
      'description', item.description,
      'warrantyProvider', item.warranty_provider,
      'warrantyReference', item.warranty_reference,
      'warrantyStartsOn', item.warranty_starts_on,
      'warrantyExpiresOn', item.warranty_expires_on,
      'stageId', item.stage_id,
      'stageName', stage.name,
      'environmentId', item.environment_id,
      'environmentName', environment.name,
      'counterpartyId', item.counterparty_id,
      'counterpartyName', counterparty.name,
      'tags', item.tags,
      'effectiveOn', case when item.category = 'warranty' then coalesce(item.warranty_starts_on, item.effective_on) else item.effective_on end,
      'expiresOn', case when item.category = 'warranty' then coalesce(item.warranty_expires_on, item.expires_on) else item.expires_on end,
      'createdAt', item.created_at,
      'updatedAt', item.updated_at,
      'versions', coalesce(versions.entries, '[]'::jsonb)
    ) order by item.updated_at desc, item.id
  ), '[]'::jsonb)
  into v_snapshot
  from public.document_library_items as item
  left join public.stages as stage on stage.work_id = item.work_id and stage.id = item.stage_id
  left join public.environments as environment on environment.work_id = item.work_id and environment.id = item.environment_id
  left join public.counterparties as counterparty on counterparty.work_id = item.work_id and counterparty.id = item.counterparty_id
  left join lateral (
    select jsonb_agg(jsonb_build_object(
      'id', version.id,
      'documentId', document.id,
      'versionNumber', version.version_number,
      'versionNote', version.version_note,
      'createdAt', version.created_at,
      'filename', document.original_filename,
      'mimeType', document.mime_type,
      'sizeBytes', document.file_size_bytes,
      'documentCreatedAt', document.created_at
    ) order by version.version_number desc) as entries
    from public.document_library_versions as version
    join public.documents as document
      on document.work_id = version.work_id and document.id = version.document_id and document.status = 'ready'
    where version.work_id = item.work_id and version.library_item_id = item.id
  ) as versions on true
  where item.work_id = p_work_id;
  return v_snapshot;
end;
$$;
revoke all on function public.document_library_snapshot(uuid) from public, anon, service_role;
grant execute on function public.document_library_snapshot(uuid) to authenticated;
alter function public.document_library_snapshot(uuid) owner to construlink_finance_executor;

create function public.document_library_settings_snapshot(p_work_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_snapshot jsonb;
begin
  if public.current_actor_id() is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'document library owner access denied';
  end if;
  select jsonb_build_object(
    'warrantyNoticeWindowDays', coalesce(settings.warranty_notice_window_days, 30),
    'asOfDate', (pg_catalog.timezone(work.timezone, pg_catalog.now()))::date
  )
  into v_snapshot
  from public.works as work
  left join public.document_library_settings as settings on settings.work_id = work.id
  where work.id = p_work_id;
  return v_snapshot;
end;
$$;
revoke all on function public.document_library_settings_snapshot(uuid) from public, anon, service_role;
grant execute on function public.document_library_settings_snapshot(uuid) to authenticated;
alter function public.document_library_settings_snapshot(uuid) owner to construlink_finance_executor;

create function public.set_document_library_notice_window(p_work_id uuid, p_notice_window_days smallint)
returns smallint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := public.current_actor_id();
begin
  if v_actor_id is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'document library owner access denied';
  end if;
  if p_notice_window_days is null or p_notice_window_days not between 0 and 365 then
    raise exception using errcode = '22023', message = 'notice window must be between 0 and 365 days';
  end if;
  insert into public.document_library_settings (work_id, warranty_notice_window_days, created_by)
  values (p_work_id, p_notice_window_days, v_actor_id)
  on conflict (work_id) do update set warranty_notice_window_days = excluded.warranty_notice_window_days;
  return p_notice_window_days;
end;
$$;
revoke all on function public.set_document_library_notice_window(uuid, smallint) from public, anon, service_role;
grant execute on function public.set_document_library_notice_window(uuid, smallint) to authenticated;
alter function public.set_document_library_notice_window(uuid, smallint) owner to construlink_finance_executor;

revoke create on schema public from construlink_finance_executor;
