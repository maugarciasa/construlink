-- Each budget version owns its source snapshot. Only an explicit draft command
-- may change the selected item; imported source rows remain immutable.
alter table public.budget_lines
  add column reference_item_id uuid,
  add column reference_version_id uuid,
  add column reference_snapshot jsonb,
  add constraint budget_reference_pair_check check (
    (reference_item_id is null and reference_version_id is null and reference_snapshot is null)
    or (reference_item_id is not null and reference_version_id is not null and reference_snapshot is not null)
  ),
  add constraint budget_reference_item_fk foreign key (work_id, reference_version_id, reference_item_id)
    references public.cost_reference_items(work_id, version_id, id) on delete restrict;

create index budget_lines_reference_item_idx on public.budget_lines (work_id, reference_version_id, reference_item_id)
  where reference_item_id is not null;

create function public.snapshot_budget_reference()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_item public.cost_reference_items%rowtype;
  v_dataset_id uuid;
  v_worksheet text;
begin
  if new.reference_item_id is null then
    if tg_op = 'UPDATE' and old.reference_item_id is not null then
      raise exception using errcode = '23514', message = 'remove the draft line to discard its reference';
    end if;
    new.reference_version_id := null;
    new.reference_snapshot := null;
    return new;
  end if;
  select item.* into v_item from public.cost_reference_items as item
  where item.work_id = new.work_id and item.version_id = new.reference_version_id
    and item.id = new.reference_item_id;
  if not found then
    raise exception using errcode = '23503', message = 'reference item not found in this work and version';
  end if;
  select version.dataset_id, version.source_worksheet_name into v_dataset_id, v_worksheet
  from public.cost_reference_versions as version
  where version.work_id = new.work_id and version.id = v_item.version_id;
  if not found or v_item.unit <> new.unit then
    raise exception using errcode = '23514', message = 'reference unit differs from budget line';
  end if;
  new.reference_snapshot := jsonb_build_object(
    'item_id', v_item.id::text, 'dataset_id', v_dataset_id::text,
    'version_id', v_item.version_id::text, 'worksheet', v_worksheet,
    'code', v_item.code, 'description', v_item.description, 'unit', v_item.unit,
    'unit_price_cents', v_item.unit_price_cents::text
  );
  return new;
end;
$$;
revoke all on function public.snapshot_budget_reference() from public, anon, authenticated;
create trigger budget_lines_01_reference before insert or update on public.budget_lines
for each row execute function public.snapshot_budget_reference();

create function public.set_budget_line_reference(
  p_work_id uuid, p_draft_id uuid, p_line_id uuid, p_expected_version integer,
  p_item_id uuid, p_apply_price boolean default false
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_draft public.budget_versions%rowtype;
  v_line public.budget_lines%rowtype;
  v_item public.cost_reference_items%rowtype;
  v_dataset_id uuid;
  v_imported_at timestamptz;
  v_old_imported_at timestamptz;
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
  select * into v_line from public.budget_lines
  where work_id = p_work_id and budget_version_id = p_draft_id and id = p_line_id for update;
  if not found then
    raise exception using errcode = '23503', message = 'budget line not found in this draft';
  end if;
  select * into v_item from public.cost_reference_items
  where work_id = p_work_id and id = p_item_id;
  if not found then
    raise exception using errcode = '23503', message = 'reference item not found in this work';
  end if;
  select dataset_id, imported_at into v_dataset_id, v_imported_at from public.cost_reference_versions
  where work_id = p_work_id and id = v_item.version_id;
  if not found or v_item.unit <> v_line.unit then
    raise exception using errcode = '23514', message = 'reference unit differs from budget line';
  end if;
  if p_apply_price then
    if v_line.reference_snapshot is null
       or v_dataset_id::text <> v_line.reference_snapshot->>'dataset_id'
       or upper(v_item.code) <> upper(v_line.reference_snapshot->>'code')
       or v_item.unit <> v_line.reference_snapshot->>'unit' then
      raise exception using errcode = '23514', message = 'new reference must match dataset, code and unit';
    end if;
    select imported_at into v_old_imported_at from public.cost_reference_versions
    where work_id = p_work_id and id = (v_line.reference_snapshot->>'version_id')::uuid;
    if v_old_imported_at is null or v_imported_at <= v_old_imported_at then
      raise exception using errcode = '23514', message = 'reference version is not newer';
    end if;
  end if;
  update public.budget_lines
  set reference_item_id = v_item.id,
      reference_version_id = v_item.version_id,
      unit_price = case when p_apply_price then v_item.unit_price_cents::numeric / 100 else unit_price end
  where work_id = p_work_id and budget_version_id = p_draft_id and id = p_line_id;
  return (select version from public.budget_versions where work_id = p_work_id and id = p_draft_id);
end;
$$;
revoke all on function public.set_budget_line_reference(uuid, uuid, uuid, integer, uuid, boolean) from public, anon;
grant execute on function public.set_budget_line_reference(uuid, uuid, uuid, integer, uuid, boolean) to authenticated;

create function public.find_budget_reference_code(p_work_id uuid, p_version_id uuid, p_code text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'id', item.id::text, 'code', item.code, 'description', item.description,
    'unit', item.unit, 'unitPriceCents', item.unit_price_cents::text
  )
  from public.cost_reference_items as item
  where auth.uid() is not null and public.owns_work(p_work_id)
    and item.work_id = p_work_id and item.version_id = p_version_id
    and upper(item.code) = upper(p_code)
  limit 1;
$$;
revoke all on function public.find_budget_reference_code(uuid, uuid, text) from public, anon;
grant execute on function public.find_budget_reference_code(uuid, uuid, text) to authenticated;

create or replace function public.create_budget_draft(p_work_id uuid, p_reason text)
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
    insert into public.budget_lines (
      work_id, budget_version_id, scope_item_id, quantity, unit, unit_price, notes,
      reference_item_id, reference_version_id, created_by
    )
    select line.work_id, v_draft_id, line.scope_item_id, line.quantity, line.unit, line.unit_price, line.notes,
      line.reference_item_id, line.reference_version_id, auth.uid()
    from public.budget_lines as line
    where line.work_id = p_work_id and line.budget_version_id = v_current_id
    order by line.id;
  end if;
  return v_draft_id;
end;
$$;

-- Expose each line's frozen source so the draft UI can show and compare it.
create or replace function public.budget_snapshot(p_work_id uuid)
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
        'line_total_cents', line.line_total_cents::text, 'notes', line.notes,
        'reference', line.reference_snapshot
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
      'line_total_cents', line.line_total_cents::text, 'notes', line.notes,
        'reference', line.reference_snapshot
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
