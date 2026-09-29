-- Claims are serialized by the locked parent document row. Reading the claim
-- must not require UPDATE privileges merely to acquire an unnecessary row lock.
create or replace function public.claim_private_document_upload(
  p_work_id uuid,
  p_document_id uuid,
  p_sha256_hex text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := public.current_actor_id();
  v_document public.documents%rowtype;
  v_claim app_private.document_upload_claims%rowtype;
begin
  if v_actor_id is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'document owner access denied';
  end if;
  if not app_private.has_document_verifier_credential() then
    raise exception using errcode = '42501', message = 'document verifier credential is invalid';
  end if;
  if p_sha256_hex is null or p_sha256_hex !~ '^[0-9a-fA-F]{64}$' then
    raise exception using errcode = '22023', message = 'invalid document hash';
  end if;

  -- Locking the document serializes claim, confirmation and retries for it.
  select d.* into v_document
  from public.documents d
  where d.id = p_document_id and d.work_id = p_work_id and d.created_by = v_actor_id
  for update;
  if not found then raise exception using errcode = '42501', message = 'document reservation not found'; end if;
  if v_document.status = 'ready' then
    if v_document.sha256 = decode(p_sha256_hex, 'hex') then return p_document_id; end if;
    raise exception using errcode = '23505', message = 'document was already confirmed with different content';
  end if;
  if v_document.status <> 'pending' then
    raise exception using errcode = '55000', message = 'document reservation is not pending';
  end if;

  insert into app_private.document_upload_claims(work_id, document_id, actor_id, sha256)
  values (p_work_id, p_document_id, v_actor_id, decode(p_sha256_hex, 'hex'))
  on conflict (work_id, document_id) do nothing;
  select c.* into v_claim from app_private.document_upload_claims c
  where c.work_id = p_work_id and c.document_id = p_document_id;
  if not found or v_claim.actor_id <> v_actor_id or v_claim.sha256 <> decode(p_sha256_hex, 'hex') then
    raise exception using errcode = '23514', message = 'reservation is bound to different upload content';
  end if;
  return p_document_id;
end;
$$;

-- Export only columns the invoker can read; private columns such as
-- documents.storage_path remain omitted from the portable snapshot.
create or replace function public.work_export_payload(p_work_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_table record;
  v_columns jsonb;
  v_numeric_columns jsonb;
  v_row_expression text;
  v_has_select boolean;
  v_selects text[] := array[]::text[];
  v_filter_column text;
  v_sql text;
  v_payload jsonb;
begin
  if auth.uid() is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;

  for v_table in
    select c.oid, c.relname, c.relrowsecurity
    from pg_catalog.pg_class as c
    join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and c.relname <> 'export_snapshots'
      and (
        c.relname = 'works'
        or exists (
          select 1 from pg_catalog.pg_attribute as a
          where a.attrelid = c.oid and a.attname = 'work_id'
            and a.atttypid = 'uuid'::regtype and a.attnum > 0 and not a.attisdropped
        )
      )
    order by c.relname
  loop
    select
      coalesce(pg_catalog.bool_or(pg_catalog.has_column_privilege(v_table.oid, a.attnum, 'select')), false),
      coalesce(pg_catalog.jsonb_agg(a.attname order by a.attnum)
        filter (where pg_catalog.has_column_privilege(v_table.oid, a.attnum, 'select')), '[]'::jsonb),
      coalesce(pg_catalog.jsonb_agg(a.attname order by a.attnum)
        filter (where pg_catalog.has_column_privilege(v_table.oid, a.attnum, 'select')
          and a.atttypid in ('bigint'::regtype, 'integer'::regtype, 'smallint'::regtype,
            'numeric'::regtype, 'real'::regtype, 'double precision'::regtype)), '[]'::jsonb),
      pg_catalog.string_agg(
        pg_catalog.format('%L, pg_catalog.to_jsonb(r.%I)', a.attname, a.attname),
        ', ' order by a.attnum
      ) filter (where pg_catalog.has_column_privilege(v_table.oid, a.attnum, 'select'))
    into v_has_select, v_columns, v_numeric_columns, v_row_expression
    from pg_catalog.pg_attribute as a
    where a.attrelid = v_table.oid and a.attnum > 0 and not a.attisdropped;

    if not v_table.relrowsecurity or not v_has_select or v_row_expression is null then
      raise exception using errcode = '42501', message = 'work export schema is not owner-scoped';
    end if;

    v_filter_column := case when v_table.relname = 'works' then 'id' else 'work_id' end;
    v_selects := pg_catalog.array_append(v_selects, pg_catalog.format(
      'select %L::text as table_name, %L::jsonb as columns, %L::jsonb as numeric_columns, '
      || 'coalesce((select pg_catalog.jsonb_agg(app_private.export_jsonb_preserve_numbers('
      || 'pg_catalog.jsonb_build_object(%s)) order by pg_catalog.jsonb_build_object(%s)::text) '
      || 'from public.%I as r where r.%I = $1), ''[]''::jsonb) as rows',
      v_table.relname, v_columns::text, v_numeric_columns::text,
      v_row_expression, v_row_expression, v_table.relname, v_filter_column
    ));
  end loop;

  if pg_catalog.cardinality(v_selects) = 0 then
    raise exception using errcode = '22023', message = 'work export contains no accessible tables';
  end if;

  v_sql := 'with exported_tables as (' || pg_catalog.array_to_string(v_selects, ' union all ') || ') '
    || 'select pg_catalog.jsonb_build_object('
    || '''schemaVersion'', 1, ''workId'', $1::text, '
    || '''exportedAt'', pg_catalog.statement_timestamp()::text, '
    || '''tables'', coalesce(pg_catalog.jsonb_object_agg(table_name, '
    || 'pg_catalog.jsonb_build_object(''columns'', columns, ''numericColumns'', numeric_columns, ''rows'', rows) order by table_name), ''{}''::jsonb)) '
    || 'from exported_tables';
  execute v_sql into v_payload using p_work_id;
  return v_payload;
end;
$$;

comment on function public.work_export_payload(uuid) is
  'Owner-scoped export snapshot; returns only columns accessible to the invoker, preserving private column grants.';
