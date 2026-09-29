-- Logical library metadata and immutable file versions reuse the private T10 documents bucket.
create table public.document_library_items (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  title text not null check (length(btrim(title)) between 1 and 160),
  category text not null check (category in ('project', 'contract', 'invoice', 'receipt', 'photo', 'warranty', 'other')),
  description text check (description is null or length(description) <= 1000),
  warranty_provider text check (warranty_provider is null or length(btrim(warranty_provider)) between 1 and 160),
  warranty_reference text check (warranty_reference is null or length(btrim(warranty_reference)) between 1 and 120),
  warranty_starts_on date,
  warranty_expires_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id) on delete restrict,
  unique (work_id, id),
  check (warranty_expires_on is null or warranty_starts_on is null or warranty_expires_on >= warranty_starts_on),
  check (
    category = 'warranty'
    or (warranty_provider is null and warranty_reference is null and warranty_starts_on is null and warranty_expires_on is null)
  )
);
create index document_library_items_work_updated_idx
  on public.document_library_items (work_id, updated_at desc, id);
create index document_library_items_created_by_idx on public.document_library_items (created_by);
create trigger document_library_items_touch_updated_at before update on public.document_library_items
for each row execute function public.set_updated_at();

create table public.document_library_versions (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null,
  library_item_id uuid not null,
  document_id uuid not null,
  version_number integer not null check (version_number > 0),
  version_note text check (version_note is null or length(version_note) <= 500),
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id) on delete restrict,
  unique (work_id, library_item_id, version_number),
  unique (document_id),
  unique (work_id, document_id),
  constraint document_library_versions_item_work_fk foreign key (work_id, library_item_id)
    references public.document_library_items(work_id, id) on delete restrict,
  constraint document_library_versions_document_work_fk foreign key (work_id, document_id)
    references public.documents(work_id, id) on delete restrict
);
create index document_library_versions_work_item_idx
  on public.document_library_versions (work_id, library_item_id, version_number desc);
create index document_library_versions_work_document_idx
  on public.document_library_versions (work_id, document_id);
create index document_library_versions_created_by_idx on public.document_library_versions (created_by);

create function public.guard_document_library_version_history()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    raise exception using errcode = '55000', message = 'document library versions are immutable';
  end if;
  if tg_op = 'DELETE' and current_user <> 'service_role' then
    raise exception using errcode = '55000', message = 'document library versions cannot be deleted';
  end if;
  return old;
end;
$$;
revoke all on function public.guard_document_library_version_history() from public, anon, authenticated, service_role;
create trigger document_library_versions_immutable
  before update or delete on public.document_library_versions
  for each row execute function public.guard_document_library_version_history();

alter table public.document_library_items enable row level security;
alter table public.document_library_items force row level security;
alter table public.document_library_versions enable row level security;
alter table public.document_library_versions force row level security;
create policy document_library_items_owner_select on public.document_library_items
  for select to authenticated, construlink_finance_executor using (public.owns_work(work_id));
create policy document_library_items_executor_insert on public.document_library_items
  for insert to construlink_finance_executor
  with check (public.owns_work(work_id) and created_by = (select public.current_actor_id()));
create policy document_library_items_executor_update on public.document_library_items
  for update to construlink_finance_executor
  using (public.owns_work(work_id)) with check (public.owns_work(work_id));
create policy document_library_versions_owner_select on public.document_library_versions
  for select to authenticated, construlink_finance_executor using (public.owns_work(work_id));
create policy document_library_versions_executor_insert on public.document_library_versions
  for insert to construlink_finance_executor
  with check (public.owns_work(work_id) and created_by = (select public.current_actor_id()));

revoke all on public.document_library_items, public.document_library_versions from public, anon, authenticated, service_role;
grant select on public.document_library_items, public.document_library_versions to authenticated;
grant select, insert, update on public.document_library_items to construlink_finance_executor;
grant select, insert on public.document_library_versions to construlink_finance_executor;
-- Privileged local cleanup remains possible; no application action uses this service role.
grant select, delete on public.document_library_items, public.document_library_versions to service_role;

grant create on schema public to construlink_finance_executor;

create function public.create_document_library_item(
  p_work_id uuid,
  p_document_id uuid,
  p_title text,
  p_category text,
  p_description text,
  p_warranty_provider text,
  p_warranty_reference text,
  p_warranty_starts_on date,
  p_warranty_expires_on date,
  p_version_note text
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
    or (p_warranty_expires_on is not null and p_warranty_starts_on is not null and p_warranty_expires_on < p_warranty_starts_on)
    or (p_category <> 'warranty' and (p_warranty_provider is not null or p_warranty_reference is not null or p_warranty_starts_on is not null or p_warranty_expires_on is not null))
  then
    raise exception using errcode = '22023', message = 'invalid document library metadata';
  end if;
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
        and item.warranty_starts_on is not distinct from p_warranty_starts_on
        and item.warranty_expires_on is not distinct from p_warranty_expires_on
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
    warranty_starts_on, warranty_expires_on, created_by
  ) values (
    v_item_id, p_work_id, btrim(p_title), p_category, nullif(btrim(p_description), ''),
    nullif(btrim(p_warranty_provider), ''), nullif(btrim(p_warranty_reference), ''),
    p_warranty_starts_on, p_warranty_expires_on, v_actor_id
  );
  insert into public.document_library_versions (
    work_id, library_item_id, document_id, version_number, version_note, created_by
  ) values (
    p_work_id, v_item_id, p_document_id, 1, nullif(btrim(p_version_note), ''), v_actor_id
  );
  return v_item_id;
end;
$$;
revoke all on function public.create_document_library_item(uuid, uuid, text, text, text, text, text, date, date, text) from public, anon, service_role;
grant execute on function public.create_document_library_item(uuid, uuid, text, text, text, text, text, date, date, text) to authenticated;
alter function public.create_document_library_item(uuid, uuid, text, text, text, text, text, date, date, text) owner to construlink_finance_executor;

create function public.append_document_library_version(
  p_work_id uuid,
  p_library_item_id uuid,
  p_document_id uuid,
  p_version_note text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := public.current_actor_id();
  v_next_version integer;
  v_existing_version integer;
  v_existing_note text;
begin
  if v_actor_id is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'document library owner access denied';
  end if;
  if p_version_note is not null and length(p_version_note) > 500 then
    raise exception using errcode = '22023', message = 'version note is too long';
  end if;
  perform 1 from public.document_library_items as item
    where item.id = p_library_item_id and item.work_id = p_work_id for update;
  if not found then
    raise exception using errcode = '42501', message = 'document library item not found';
  end if;
  perform 1 from public.documents as document
    where document.id = p_document_id and document.work_id = p_work_id
      and document.status = 'ready' and document.created_by = v_actor_id;
  if not found then
    raise exception using errcode = '42501', message = 'confirmed document not found in this work';
  end if;
  select version.version_number, version.version_note
    into v_existing_version, v_existing_note
    from public.document_library_versions as version
    where version.work_id = p_work_id
      and version.library_item_id = p_library_item_id
      and version.document_id = p_document_id;
  if found then
    if v_existing_note is not distinct from nullif(btrim(p_version_note), '') then
      return v_existing_version;
    end if;
    raise exception using errcode = '23505', message = 'document is already attached with a different version note';
  end if;
  select coalesce(max(version.version_number), 0) + 1 into v_next_version
    from public.document_library_versions as version
    where version.work_id = p_work_id and version.library_item_id = p_library_item_id;
  insert into public.document_library_versions (
    work_id, library_item_id, document_id, version_number, version_note, created_by
  ) values (
    p_work_id, p_library_item_id, p_document_id, v_next_version, nullif(btrim(p_version_note), ''), v_actor_id
  );
  update public.document_library_items set updated_at = pg_catalog.now()
    where id = p_library_item_id and work_id = p_work_id;
  return v_next_version;
end;
$$;
revoke all on function public.append_document_library_version(uuid, uuid, uuid, text) from public, anon, service_role;
grant execute on function public.append_document_library_version(uuid, uuid, uuid, text) to authenticated;
alter function public.append_document_library_version(uuid, uuid, uuid, text) owner to construlink_finance_executor;

create function public.update_document_library_item(
  p_work_id uuid,
  p_library_item_id uuid,
  p_title text,
  p_category text,
  p_description text,
  p_warranty_provider text,
  p_warranty_reference text,
  p_warranty_starts_on date,
  p_warranty_expires_on date
)
returns uuid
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
  if p_title is null or length(btrim(p_title)) not between 1 and 160
    or p_category is null or p_category not in ('project', 'contract', 'invoice', 'receipt', 'photo', 'warranty', 'other')
    or (p_description is not null and length(p_description) > 1000)
    or (p_warranty_provider is not null and length(btrim(p_warranty_provider)) not between 1 and 160)
    or (p_warranty_reference is not null and length(btrim(p_warranty_reference)) not between 1 and 120)
    or (p_warranty_expires_on is not null and p_warranty_starts_on is not null and p_warranty_expires_on < p_warranty_starts_on)
    or (p_category <> 'warranty' and (p_warranty_provider is not null or p_warranty_reference is not null or p_warranty_starts_on is not null or p_warranty_expires_on is not null))
  then
    raise exception using errcode = '22023', message = 'invalid document library metadata';
  end if;
  update public.document_library_items as item set
    title = btrim(p_title), category = p_category, description = nullif(btrim(p_description), ''),
    warranty_provider = nullif(btrim(p_warranty_provider), ''), warranty_reference = nullif(btrim(p_warranty_reference), ''),
    warranty_starts_on = p_warranty_starts_on, warranty_expires_on = p_warranty_expires_on
  where item.id = p_library_item_id and item.work_id = p_work_id;
  if not found then
    raise exception using errcode = '42501', message = 'document library item not found';
  end if;
  return p_library_item_id;
end;
$$;
revoke all on function public.update_document_library_item(uuid, uuid, text, text, text, text, text, date, date) from public, anon, service_role;
grant execute on function public.update_document_library_item(uuid, uuid, text, text, text, text, text, date, date) to authenticated;
alter function public.update_document_library_item(uuid, uuid, text, text, text, text, text, date, date) owner to construlink_finance_executor;

create function public.document_library_snapshot(p_work_id uuid)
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
      'createdAt', item.created_at,
      'updatedAt', item.updated_at,
      'versions', coalesce(versions.entries, '[]'::jsonb)
    ) order by item.updated_at desc, item.id
  ), '[]'::jsonb)
  into v_snapshot
  from public.document_library_items as item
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

revoke create on schema public from construlink_finance_executor;
