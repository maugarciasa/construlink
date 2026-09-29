-- Streamable owner export: one SQL statement creates a coherent snapshot and
-- converts PostgreSQL numeric values to text before JSON crosses PostgREST.
create or replace function app_private.export_jsonb_preserve_numbers(p_value jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
begin
  case pg_catalog.jsonb_typeof(p_value)
    when 'number' then return pg_catalog.to_jsonb(p_value::text);
    when 'array' then
      return coalesce((
        select pg_catalog.jsonb_agg(app_private.export_jsonb_preserve_numbers(element.value) order by element.ordinality)
        from pg_catalog.jsonb_array_elements(p_value) with ordinality as element(value, ordinality)
      ), '[]'::jsonb);
    when 'object' then
      return coalesce((
        select pg_catalog.jsonb_object_agg(pair.key, app_private.export_jsonb_preserve_numbers(pair.value) order by pair.key)
        from pg_catalog.jsonb_each(p_value) as pair(key, value)
      ), '{}'::jsonb);
    else return p_value;
  end case;
end;
$$;
revoke all on function app_private.export_jsonb_preserve_numbers(jsonb) from public, anon, service_role;
grant execute on function app_private.export_jsonb_preserve_numbers(jsonb) to authenticated;
grant usage on schema app_private to authenticated;

create function public.work_export_payload(p_work_id uuid)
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
    if not v_table.relrowsecurity
       or not pg_catalog.has_table_privilege('authenticated', v_table.oid, 'select') then
      raise exception using errcode = '42501', message = 'work export schema is not owner-scoped';
    end if;

    select coalesce(pg_catalog.jsonb_agg(column_name order by ordinal_position), '[]'::jsonb),
      coalesce(pg_catalog.jsonb_agg(column_name order by ordinal_position)
        filter (where data_type in ('bigint', 'integer', 'smallint', 'numeric', 'decimal', 'real', 'double precision')), '[]'::jsonb)
      into v_columns, v_numeric_columns
    from information_schema.columns
    where table_schema = 'public' and table_name = v_table.relname;

    v_filter_column := case when v_table.relname = 'works' then 'id' else 'work_id' end;
    v_selects := pg_catalog.array_append(v_selects, pg_catalog.format(
      'select %L::text as table_name, %L::jsonb as columns, %L::jsonb as numeric_columns, '
      || 'coalesce((select pg_catalog.jsonb_agg(app_private.export_jsonb_preserve_numbers(pg_catalog.to_jsonb(r)) '
      || 'order by pg_catalog.to_jsonb(r)::text) from public.%I as r where r.%I = $1), ''[]''::jsonb) as rows',
      v_table.relname, v_columns::text, v_numeric_columns::text, v_table.relname, v_filter_column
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
revoke all on function public.work_export_payload(uuid) from public, anon, service_role;
grant execute on function public.work_export_payload(uuid) to authenticated;
