alter table public.cost_reference_versions
  add column source_worksheet_name text not null default ''
  check (length(source_worksheet_name) <= 120 and source_worksheet_name !~ '[[:cntrl:]]');

alter table public.cost_reference_versions
  drop constraint if exists cost_reference_versions_dataset_id_source_sha256_competence_key,
  drop constraint if exists cost_reference_versions_work_id_dataset_id_version_label_co_key,
  add constraint cost_reference_versions_source_sheet_identity_key
    unique (dataset_id, source_sha256, competence, region_code, desonerated, source_worksheet_name),
  add constraint cost_reference_versions_label_sheet_identity_key
    unique (work_id, dataset_id, version_label, competence, region_code, desonerated, source_worksheet_name);
create or replace function public.import_cost_reference_version(p_work_id uuid, p_dataset_id uuid, p_payload jsonb)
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
  v_existing_item_count integer;
  v_competence date;
  v_items jsonb;
  v_item jsonb;
  v_item_count integer;
  v_imported integer := 0;
  v_worksheet_name text;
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
       'competence','regionCode','desonerated','filename','sha256Hex','sourceStoragePath','sourceSizeBytes','items','worksheetName'
     ]) <> '{}'::jsonb
     or not (p_payload ?& array[
       'kind','datasetName','versionLabel','sourceTitle','sourcePublisher','licenseEvidence','sourceUrl',
       'competence','regionCode','desonerated','filename','sha256Hex','sourceStoragePath','sourceSizeBytes','items'
     ]) then
    raise exception using errcode = '22023', message = 'invalid reference import payload';
  end if;

  v_kind := p_payload ->> 'kind';
  v_name := btrim(p_payload ->> 'datasetName');
  v_worksheet_name := btrim(coalesce(p_payload ->> 'worksheetName',''));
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
     or (p_payload ? 'worksheetName' and jsonb_typeof(p_payload -> 'worksheetName') not in ('string','null'))
     or p_payload ->> 'versionLabel' !~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$'
     or length(btrim(p_payload ->> 'sourceTitle')) not between 1 and 180
     or p_payload ->> 'sourceTitle' ~ '[[:cntrl:]]'
     or length(btrim(p_payload ->> 'sourcePublisher')) not between 1 and 120
     or p_payload ->> 'sourcePublisher' ~ '[[:cntrl:]]'
     or length(btrim(p_payload ->> 'licenseEvidence')) not between 1 and 300
     or p_payload ->> 'licenseEvidence' ~ '[[:cntrl:]]'
     or length(v_worksheet_name) > 120 or v_worksheet_name ~ '[[:cntrl:]]'
     or (p_payload ->> 'sourceUrl') is not null and p_payload ->> 'sourceUrl' <> ''
       and (p_payload ->> 'sourceUrl' !~ '^https://' or length(p_payload ->> 'sourceUrl') > 2000
            or p_payload ->> 'sourceUrl' ~ '[[:cntrl:]]')
     or p_payload ->> 'competence' !~ '^\d{4}-(0[1-9]|1[0-2])$'
     or p_payload ->> 'regionCode' not in (
       'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA',
       'PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'
     )
     or jsonb_typeof(p_payload -> 'desonerated') <> 'boolean'
     or (p_payload ? 'worksheetName' and jsonb_typeof(p_payload -> 'worksheetName') not in ('string','null'))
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

  if p_dataset_id is not null then
    select d.id into v_dataset_id
    from public.cost_reference_datasets as d
    where d.work_id = p_work_id and d.id = p_dataset_id and d.kind = v_kind and d.name = v_name;
    if not found then
      raise exception using errcode = '42501', message = 'cost reference dataset not found';
    end if;
  end if;

  select v.id, v.dataset_id, v.item_count
    into v_version_id, v_dataset_id, v_existing_item_count
  from public.cost_reference_versions as v
  join public.cost_reference_datasets as d
    on d.work_id = v.work_id and d.id = v.dataset_id
  where v.work_id = p_work_id
    and v.source_sha256 = decode(p_payload ->> 'sha256Hex', 'hex')
    and v.competence = v_competence
    and v.region_code = p_payload ->> 'regionCode'
    and v.desonerated = (p_payload ->> 'desonerated')::boolean
    and v.source_worksheet_name = v_worksheet_name
    and ((p_dataset_id is null and d.kind = v_kind and d.name = v_name)
      or (p_dataset_id is not null and v.dataset_id = p_dataset_id))
  order by v.imported_at desc, v.id
  limit 1;
  if found then
    return pg_catalog.jsonb_build_object(
      'datasetId', v_dataset_id,
      'versionId', v_version_id,
      'itemCount', v_existing_item_count,
      'reused', true
    );
  end if;

  if p_dataset_id is null then
    select d.id into v_dataset_id
    from public.cost_reference_datasets as d
    where d.work_id = p_work_id and d.kind = v_kind and d.name = v_name
    order by d.created_at, d.id
    limit 1;
    if not found then
      insert into public.cost_reference_datasets (work_id, kind, name, created_by)
      values (p_work_id, v_kind, v_name, v_actor)
      returning id into v_dataset_id;
    end if;
  end if;

  insert into public.cost_reference_versions (
    work_id, dataset_id, kind, version_label, source_title, source_publisher, license_evidence, source_url,
    competence, region_code, desonerated, source_worksheet_name, source_filename, source_storage_path, source_size_bytes,
    source_sha256, item_count, imported_by
  ) values (
    p_work_id, v_dataset_id, v_kind, p_payload ->> 'versionLabel', btrim(p_payload ->> 'sourceTitle'),
    btrim(p_payload ->> 'sourcePublisher'), btrim(p_payload ->> 'licenseEvidence'), nullif(p_payload ->> 'sourceUrl',''),
    v_competence, p_payload ->> 'regionCode', (p_payload ->> 'desonerated')::boolean, v_worksheet_name,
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
    'itemCount', v_imported,
    'reused', false
  );
end;
$$;

grant create on schema public to construlink_finance_executor;
alter function public.import_cost_reference_version(uuid, uuid, jsonb) owner to construlink_finance_executor;
revoke create on schema public from construlink_finance_executor;
revoke all on function public.import_cost_reference_version(uuid, uuid, jsonb) from public, anon, service_role;
grant execute on function public.import_cost_reference_version(uuid, uuid, jsonb) to authenticated;

create or replace function public.list_cost_reference_items(
  p_work_id uuid,
  p_version_id uuid,
  p_query text default null,
  p_offset integer default 0
)
returns table (
  id uuid,
  code text,
  description text,
  unit text,
  unit_price_cents text
)
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_work_id is null or p_version_id is null
     or p_offset is null or p_offset < 0 or p_offset > 10000
     or p_query is not null and pg_catalog.length(pg_catalog.btrim(p_query)) > 120 then
    raise exception using errcode = '22023', message = 'invalid cost reference item query';
  end if;

  return query
  select i.id, i.code, i.description, i.unit, i.unit_price_cents::text
  from public.cost_reference_items as i
  where i.work_id = p_work_id and i.version_id = p_version_id
    and (p_query is null or pg_catalog.btrim(p_query) = ''
      or pg_catalog.strpos(
        pg_catalog.lower(i.code || ' ' || i.description),
        pg_catalog.lower(pg_catalog.btrim(p_query))
      ) > 0)
  order by i.code, i.id
  offset p_offset
  limit 101;
end;
$$;

revoke all on function public.list_cost_reference_items(uuid, uuid, text, integer) from public, anon, service_role;
grant execute on function public.list_cost_reference_items(uuid, uuid, text, integer) to authenticated;

