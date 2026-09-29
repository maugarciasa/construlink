-- User-supplied SINAPI/CUB snapshots. Reference imports never update budget or finance books.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'cost-reference-files',
  'cost-reference-files',
  false,
  15728640,
  array['text/csv','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']::text[]
)
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1 from storage.buckets
    where id = 'cost-reference-files'
      and public is false
      and file_size_limit = 15728640
      and allowed_mime_types = array[
        'text/csv','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      ]::text[]
  ) then
    raise exception 'cost-reference-files bucket exists with an unsafe or incompatible configuration';
  end if;
end;
$$;

create policy cost_reference_source_owner_select on storage.objects
for select to authenticated
using (
  bucket_id = 'cost-reference-files'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1 from public.works as w
    where w.id::text = (storage.foldername(name))[2]
      and w.owner_id = (select auth.uid())
  )
);
create policy cost_reference_source_owner_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'cost-reference-files'
  and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.](csv|xlsx)$'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and case
    when coalesce(metadata ->> 'size', '') ~ '^[0-9]+$'
      then (metadata ->> 'size')::bigint between 1 and 15728640
    else false
  end
  and (
    (name ~* '[.]csv$' and metadata ->> 'mimetype' = 'text/csv')
    or (name ~* '[.]xlsx$' and metadata ->> 'mimetype' = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  )
  and exists (
    select 1 from public.works as w
    where w.id::text = (storage.foldername(name))[2]
      and w.owner_id = (select auth.uid())
  )
);
create policy cost_reference_source_executor_select on storage.objects
for select to construlink_finance_executor
using (
  bucket_id = 'cost-reference-files'
  and exists (
    select 1 from public.works as w
    where w.id::text = (storage.foldername(name))[2]
      and public.owns_work(w.id)
  )
);
grant select on storage.objects to construlink_finance_executor;

create table public.cost_reference_datasets (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  kind text not null check (kind in ('sinapi', 'cub')),
  name text not null check (length(btrim(name)) between 1 and 120 and name !~ '[[:cntrl:]]'),
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id) on delete restrict,
  unique (work_id, id),
  unique (work_id, id, kind)
);
create index cost_reference_datasets_work_idx on public.cost_reference_datasets (work_id, created_at desc, id);

create table public.cost_reference_versions (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null,
  dataset_id uuid not null,
  kind text not null check (kind in ('sinapi', 'cub')),
  version_label text not null check (version_label ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$'),
  source_title text not null check (length(btrim(source_title)) between 1 and 180 and source_title !~ '[[:cntrl:]]'),
  source_publisher text not null check (length(btrim(source_publisher)) between 1 and 120 and source_publisher !~ '[[:cntrl:]]'),
  license_evidence text not null check (length(btrim(license_evidence)) between 1 and 300 and license_evidence !~ '[[:cntrl:]]'),
  source_url text check (source_url is null or (source_url ~ '^https://' and length(source_url) <= 2000 and source_url !~ '[[:cntrl:]]')),
  competence date not null check (extract(day from competence) = 1),
  region_code text not null check (region_code in (
    'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA',
    'PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'
  )),
  desonerated boolean not null,
  source_origin text not null default 'user_uploaded' check (source_origin = 'user_uploaded'),
  source_filename text not null check (
    length(source_filename) between 5 and 255
    and source_filename !~ '[/\\]'
    and source_filename !~ '[[:cntrl:]]'
    and source_filename ~* '[.](csv|xlsx)$'
  ),
  source_storage_path text not null check (source_storage_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.](csv|xlsx)$'),
  source_size_bytes bigint not null check (source_size_bytes between 1 and 15728640),
  source_sha256 bytea not null check (octet_length(source_sha256) = 32),
  item_count integer not null check (item_count between 1 and 10000),
  imported_at timestamptz not null default now(),
  imported_by uuid not null references auth.users(id) on delete restrict,
  unique (work_id, id),
  unique (work_id, dataset_id, version_label, competence, region_code, desonerated),
  unique (dataset_id, source_sha256, competence, region_code, desonerated),
  unique (source_storage_path),
  constraint cost_reference_versions_dataset_fk foreign key (work_id, dataset_id, kind)
    references public.cost_reference_datasets(work_id, id, kind) on delete restrict
);
create index cost_reference_versions_history_idx
  on public.cost_reference_versions (work_id, dataset_id, competence desc, imported_at desc, id);

create policy cost_reference_source_delete_orphan on storage.objects
for delete to authenticated
using (
  bucket_id = 'cost-reference-files'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1 from public.works as w
    where w.id::text = (storage.foldername(name))[2]
      and w.owner_id = (select auth.uid())
  )
  and not exists (
    select 1 from public.cost_reference_versions as v
    where v.source_storage_path = storage.objects.name
  )
);

create table public.cost_reference_items (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null,
  version_id uuid not null,
  code text not null check (code ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$'),
  description text not null check (
    length(btrim(description)) between 1 and 320
    and description !~ '[[:cntrl:]]'
    and description !~ '^[[:space:][:cntrl:]]*[=+@-]'
  ),
  unit text not null check (unit ~ '^[[:alpha:][:digit:]²³./%_-]{1,24}$'),
  unit_price_cents bigint not null check (unit_price_cents > 0),
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id) on delete restrict,
  unique (work_id, version_id, id),
  constraint cost_reference_items_version_fk foreign key (work_id, version_id)
    references public.cost_reference_versions(work_id, id) on delete restrict
);
create unique index cost_reference_items_code_idx on public.cost_reference_items (version_id, upper(code));
create index cost_reference_items_search_idx on public.cost_reference_items (work_id, version_id, code, id);

alter table public.cost_reference_datasets enable row level security;
alter table public.cost_reference_versions enable row level security;
alter table public.cost_reference_items enable row level security;

create policy cost_reference_datasets_owner_select on public.cost_reference_datasets
for select to authenticated, construlink_finance_executor using (public.owns_work(work_id));
create policy cost_reference_datasets_executor_insert on public.cost_reference_datasets
for insert to construlink_finance_executor
with check (public.owns_work(work_id) and created_by = (select public.current_actor_id()));
create policy cost_reference_versions_owner_select on public.cost_reference_versions
for select to authenticated, construlink_finance_executor using (public.owns_work(work_id));
create policy cost_reference_versions_executor_insert on public.cost_reference_versions
for insert to construlink_finance_executor
with check (public.owns_work(work_id) and imported_by = (select public.current_actor_id()));
create policy cost_reference_items_owner_select on public.cost_reference_items
for select to authenticated, construlink_finance_executor using (public.owns_work(work_id));
create policy cost_reference_items_executor_insert on public.cost_reference_items
for insert to construlink_finance_executor
with check (public.owns_work(work_id) and created_by = (select public.current_actor_id()));

revoke all on table public.cost_reference_datasets, public.cost_reference_versions, public.cost_reference_items
  from public, anon, authenticated, service_role;
grant select on table public.cost_reference_datasets, public.cost_reference_items to authenticated;
grant select (
  id, work_id, dataset_id, kind, version_label, source_title, source_publisher, license_evidence, source_url,
  competence, region_code, desonerated, source_origin, source_filename, source_size_bytes,
  source_sha256, item_count, imported_at, imported_by
) on table public.cost_reference_versions to authenticated;
grant select, insert on table public.cost_reference_datasets, public.cost_reference_versions, public.cost_reference_items
  to construlink_finance_executor;

create function app_private.reject_cost_reference_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception using errcode = '23514', message = 'cost reference snapshots are append-only';
end;
$$;
revoke all on function app_private.reject_cost_reference_mutation() from public, anon, authenticated, service_role;
create trigger cost_reference_datasets_immutable before update or delete on public.cost_reference_datasets
for each row execute function app_private.reject_cost_reference_mutation();
create trigger cost_reference_versions_immutable before update or delete on public.cost_reference_versions
for each row execute function app_private.reject_cost_reference_mutation();
create trigger cost_reference_items_immutable before update or delete on public.cost_reference_items
for each row execute function app_private.reject_cost_reference_mutation();

create function public.import_cost_reference_version(p_work_id uuid, p_dataset_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public.current_actor_id();
  v_kind text;
  v_name text;
  v_dataset_id uuid;
  v_version_id uuid;
  v_competence date;
  v_items jsonb;
  v_item jsonb;
  v_item_count integer;
  v_imported integer := 0;
begin
  if v_actor is null or p_work_id is null or not coalesce(public.owns_work(p_work_id), false) then
    raise exception using errcode = '42501', message = 'cost reference owner access denied';
  end if;
  if not app_private.has_document_verifier_credential() then
    raise exception using errcode = '42501', message = 'reference import verifier credential is invalid';
  end if;

  perform 1 from public.works where id = p_work_id for update;
  if not found then raise exception using errcode = '42501', message = 'work not found'; end if;

  if p_payload is null or jsonb_typeof(p_payload) <> 'object'
     or (p_payload - array[
       'kind','datasetName','versionLabel','sourceTitle','sourcePublisher','licenseEvidence','sourceUrl',
       'competence','regionCode','desonerated','filename','sha256Hex','sourceStoragePath','sourceSizeBytes','items'
     ]) <> '{}'::jsonb
     or not (p_payload ?& array[
       'kind','datasetName','versionLabel','sourceTitle','sourcePublisher','licenseEvidence','sourceUrl',
       'competence','regionCode','desonerated','filename','sha256Hex','sourceStoragePath','sourceSizeBytes','items'
     ]) then
    raise exception using errcode = '22023', message = 'invalid reference import payload';
  end if;

  v_kind := p_payload ->> 'kind';
  v_name := btrim(p_payload ->> 'datasetName');
  if v_kind is null or v_kind not in ('sinapi','cub')
     or v_name is null or length(v_name) not between 1 and 120 or v_name ~ '[[:cntrl:]]'
     or jsonb_typeof(p_payload -> 'kind') <> 'string'
     or jsonb_typeof(p_payload -> 'datasetName') <> 'string'
     or jsonb_typeof(p_payload -> 'versionLabel') <> 'string'
     or jsonb_typeof(p_payload -> 'sourceTitle') <> 'string'
     or jsonb_typeof(p_payload -> 'sourcePublisher') <> 'string'
     or jsonb_typeof(p_payload -> 'licenseEvidence') <> 'string'
     or jsonb_typeof(p_payload -> 'sourceUrl') not in ('string','null')
     or jsonb_typeof(p_payload -> 'competence') <> 'string'
     or jsonb_typeof(p_payload -> 'regionCode') <> 'string'
     or jsonb_typeof(p_payload -> 'filename') <> 'string'
     or jsonb_typeof(p_payload -> 'sha256Hex') <> 'string'
     or jsonb_typeof(p_payload -> 'sourceStoragePath') <> 'string'
     or jsonb_typeof(p_payload -> 'sourceSizeBytes') <> 'string'
     or jsonb_typeof(p_payload -> 'desonerated') <> 'boolean'
     or p_payload ->> 'versionLabel' !~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$'
     or length(btrim(p_payload ->> 'sourceTitle')) not between 1 and 180
     or p_payload ->> 'sourceTitle' ~ '[[:cntrl:]]'
     or length(btrim(p_payload ->> 'sourcePublisher')) not between 1 and 120
     or p_payload ->> 'sourcePublisher' ~ '[[:cntrl:]]'
     or length(btrim(p_payload ->> 'licenseEvidence')) not between 1 and 300
     or p_payload ->> 'licenseEvidence' ~ '[[:cntrl:]]'
     or (p_payload ->> 'sourceUrl') is not null and p_payload ->> 'sourceUrl' <> ''
       and (p_payload ->> 'sourceUrl' !~ '^https://' or length(p_payload ->> 'sourceUrl') > 2000
            or p_payload ->> 'sourceUrl' ~ '[[:cntrl:]]')
     or p_payload ->> 'competence' !~ '^\d{4}-(0[1-9]|1[0-2])$'
     or p_payload ->> 'regionCode' not in (
       'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA',
       'PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'
     )
     or jsonb_typeof(p_payload -> 'desonerated') <> 'boolean'
     or p_payload ->> 'filename' !~* '^[^/\\]{1,250}[.](csv|xlsx)$'
     or p_payload ->> 'filename' ~ '[[:cntrl:]]'
     or p_payload ->> 'sha256Hex' !~* '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'invalid reference version metadata';
  end if;
  if p_payload ->> 'sourceSizeBytes' !~ '^[1-9][0-9]{0,7}$'
     or (p_payload ->> 'sourceSizeBytes')::bigint > 15728640
     or p_payload ->> 'sourceStoragePath' !~ (
       '^' || v_actor::text || '/' || p_work_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.](csv|xlsx)$'
     )
     or right(lower(p_payload ->> 'filename'), 4) <> right(lower(p_payload ->> 'sourceStoragePath'), 4) then
    raise exception using errcode = '22023', message = 'invalid reference source file metadata';
  end if;
  if not exists (
    select 1 from storage.objects as object
    where object.bucket_id = 'cost-reference-files'
      and object.name = p_payload ->> 'sourceStoragePath'
      and case
        when coalesce(object.metadata ->> 'size', '') ~ '^[0-9]+$'
          then (object.metadata ->> 'size')::bigint = (p_payload ->> 'sourceSizeBytes')::bigint
        else false
      end
      and object.metadata ->> 'mimetype' = case
        when p_payload ->> 'sourceStoragePath' ~* '[.]csv$' then 'text/csv'
        else 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      end
  ) then
    raise exception using errcode = '23503', message = 'reference source file was not uploaded';
  end if;

  v_competence := ((p_payload ->> 'competence') || '-01')::date;
  v_items := p_payload -> 'items';
  if jsonb_typeof(v_items) <> 'array' then
    raise exception using errcode = '22023', message = 'reference items must be an array';
  end if;
  v_item_count := jsonb_array_length(v_items);
  if v_item_count < 1 or v_item_count > 10000 then
    raise exception using errcode = '22023', message = 'reference item count is outside supported limits';
  end if;

  if exists (
    select 1 from jsonb_array_elements(v_items) as rows(item)
    where jsonb_typeof(item) <> 'object'
       or (item - array['code','description','unit','unitPriceCents']) <> '{}'::jsonb
       or not (item ?& array['code','description','unit','unitPriceCents'])
       or jsonb_typeof(item -> 'code') <> 'string'
       or jsonb_typeof(item -> 'description') <> 'string'
       or jsonb_typeof(item -> 'unit') <> 'string'
       or jsonb_typeof(item -> 'unitPriceCents') <> 'string'
       or item ->> 'code' !~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$'
       or length(btrim(item ->> 'description')) not between 1 and 320
       or item ->> 'description' ~ '[[:cntrl:]]'
       or item ->> 'description' ~ '^[[:space:][:cntrl:]]*[=+@-]'
       or item ->> 'unit' !~ '^[[:alpha:][:digit:]²³./%_-]{1,24}$'
       or item ->> 'unit' ~ '^[[:space:][:cntrl:]]*[=+@-]'
       or item ->> 'unitPriceCents' !~ '^[1-9][0-9]{0,18}$'
  ) then
    raise exception using errcode = '22023', message = 'invalid cost reference item';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_items) as rows(item)
    group by upper(item ->> 'code') having count(*) > 1
  ) then
    raise exception using errcode = '23505', message = 'duplicate reference item code';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_items) as rows(item)
    where (item ->> 'unitPriceCents')::numeric > 9223372036854775807
  ) then
    raise exception using errcode = '22003', message = 'reference price exceeds integer cents range';
  end if;

  if p_dataset_id is null then
    insert into public.cost_reference_datasets (work_id, kind, name, created_by)
    values (p_work_id, v_kind, v_name, v_actor)
    returning id into v_dataset_id;
  else
    select d.id into v_dataset_id
    from public.cost_reference_datasets as d
    where d.work_id = p_work_id and d.id = p_dataset_id and d.kind = v_kind and d.name = v_name;
    if not found then
      raise exception using errcode = '42501', message = 'cost reference dataset not found';
    end if;
  end if;

  insert into public.cost_reference_versions (
    work_id, dataset_id, kind, version_label, source_title, source_publisher, license_evidence, source_url,
    competence, region_code, desonerated, source_filename, source_storage_path, source_size_bytes,
    source_sha256, item_count, imported_by
  ) values (
    p_work_id, v_dataset_id, v_kind, p_payload ->> 'versionLabel', btrim(p_payload ->> 'sourceTitle'),
    btrim(p_payload ->> 'sourcePublisher'), btrim(p_payload ->> 'licenseEvidence'), nullif(p_payload ->> 'sourceUrl',''),
    v_competence, p_payload ->> 'regionCode', (p_payload ->> 'desonerated')::boolean,
    p_payload ->> 'filename', p_payload ->> 'sourceStoragePath', (p_payload ->> 'sourceSizeBytes')::bigint,
    decode(p_payload ->> 'sha256Hex','hex'), v_item_count, v_actor
  ) returning id into v_version_id;

  for v_item in select value from jsonb_array_elements(v_items)
  loop
    insert into public.cost_reference_items (
      work_id, version_id, code, description, unit, unit_price_cents, created_by
    ) values (
      p_work_id, v_version_id, v_item ->> 'code', btrim(v_item ->> 'description'),
      v_item ->> 'unit', (v_item ->> 'unitPriceCents')::bigint, v_actor
    );
    v_imported := v_imported + 1;
  end loop;

  return pg_catalog.jsonb_build_object(
    'datasetId', v_dataset_id,
    'versionId', v_version_id,
    'itemCount', v_imported
  );
end;
$$;

grant create on schema public to construlink_finance_executor;
alter function public.import_cost_reference_version(uuid, uuid, jsonb) owner to construlink_finance_executor;
revoke create on schema public from construlink_finance_executor;
revoke all on function public.import_cost_reference_version(uuid, uuid, jsonb) from public, anon, service_role;
grant execute on function public.import_cost_reference_version(uuid, uuid, jsonb) to authenticated;

create function public.cost_reference_source_record(p_work_id uuid, p_version_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_path text;
begin
  if public.current_actor_id() is null
     or not coalesce(public.owns_work(p_work_id), false)
     or not app_private.has_document_verifier_credential() then
    raise exception using errcode = '42501', message = 'cost reference source access denied';
  end if;
  select v.source_storage_path into v_path
  from public.cost_reference_versions as v
  where v.work_id = p_work_id and v.id = p_version_id;
  if not found then raise exception using errcode = '42501', message = 'cost reference version not found'; end if;
  return v_path;
end;
$$;
grant create on schema public to construlink_finance_executor;
alter function public.cost_reference_source_record(uuid, uuid) owner to construlink_finance_executor;
revoke create on schema public from construlink_finance_executor;
revoke all on function public.cost_reference_source_record(uuid, uuid) from public, anon, service_role;
grant execute on function public.cost_reference_source_record(uuid, uuid) to authenticated;
