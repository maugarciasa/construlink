-- Produtos padronizados por obra e itens estruturados nas despesas.
-- Permite controlar quantidade, unidade de medida, valor unitário e valor total por produto,
-- evitando duplicidades por variações de grafia/acentos/espaços e preservando a integridade financeira.

-- 1. Função determinística de normalização de nomes de produtos (evita duplicidades por maiúsculas, acentos, hífens e espaços).
create function app_private.normalize_product_name(p_name text) returns text
language plpgsql immutable strict set search_path = ''
as $$
declare
  v_clean text;
begin
  v_clean := lower(btrim(p_name));
  v_clean := translate(
    v_clean,
    'áàâãäéèêëíìîïóòôõöúùûüçñýÿÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑÝ',
    'aaaaaeeeeiiiiooooouuuucnyyaaaaaeeeeiiiiooooouuuucny'
  );
  v_clean := btrim(regexp_replace(v_clean, '[^a-z0-9]+', ' ', 'g'));
  if v_clean = '' then
    return lower(btrim(p_name));
  end if;
  return v_clean;
end $$;
revoke all on function app_private.normalize_product_name(text) from public, anon;
grant execute on function app_private.normalize_product_name(text) to authenticated;

-- 2. Catálogo de produtos padronizados da obra.
create table public.work_products (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 120),
  normalized_name text not null,
  default_unit text not null default 'un' check (length(btrim(default_unit)) between 1 and 20),
  default_category_id uuid,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  foreign key (default_category_id, work_id) references public.categories (id, work_id) on delete set null (default_category_id),
  unique (work_id, normalized_name),
  unique (id, work_id)
);

create index work_products_work_name_idx on public.work_products (work_id, name);
create index work_products_default_cat_idx on public.work_products (default_category_id) where default_category_id is not null;
create index work_products_created_by_idx on public.work_products (created_by) where created_by is not null;

create function app_private.sync_work_product_fields() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.name := regexp_replace(btrim(new.name), '\s+', ' ', 'g');
  new.default_unit := btrim(new.default_unit);
  new.normalized_name := app_private.normalize_product_name(new.name);
  if tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;
  return new;
end $$;
revoke all on function app_private.sync_work_product_fields() from public, anon, authenticated;

create trigger work_products_sync_fields before insert or update on public.work_products
  for each row execute function app_private.sync_work_product_fields();

alter table public.work_products enable row level security;
create policy work_products_owner on public.work_products
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy work_products_viewer_select on public.work_products
  for select to authenticated
  using (app_private.is_work_viewer(work_id));
create policy work_products_launcher_select on public.work_products
  for select to authenticated
  using (app_private.is_work_launcher(work_id));
create policy work_products_launcher_insert on public.work_products
  for insert to authenticated
  with check (
    app_private.is_work_launcher(work_id)
    and created_by = (select auth.uid())
    and owner_id = (select w.owner_id from public.works w where w.id = work_id)
  );
grant select, insert, update, delete on public.work_products to authenticated;

-- 3. Itens de produto vinculados a uma despesa (1..N por compra; em compras parceladas, ficam na parcela 1).
create table public.expense_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  expense_id uuid not null,
  product_id uuid not null,
  position integer not null default 0 check (position >= 0),
  quantity numeric(12,3) not null check (quantity > 0),
  unit text not null check (length(btrim(unit)) between 1 and 20),
  unit_price_cents bigint not null check (unit_price_cents >= 0 and unit_price_cents <= 99999999999),
  total_cents bigint not null check (total_cents > 0 and total_cents <= 99999999999),
  created_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  foreign key (expense_id, work_id) references public.expenses (id, work_id) on delete cascade,
  foreign key (product_id, work_id) references public.work_products (id, work_id) on delete no action
);

create index expense_items_expense_pos_idx on public.expense_items (expense_id, position);
create index expense_items_product_idx on public.expense_items (product_id);
create index expense_items_work_product_idx on public.expense_items (work_id, product_id);

-- Lançador não altera itens de despesa já paga ou com pagamentos parciais.
create function app_private.lock_paid_expense_items_for_non_owner() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_expense_id uuid := case tg_op when 'DELETE' then old.expense_id else new.expense_id end;
  v_expense public.expenses%rowtype;
begin
  if v_actor is null then
    return case tg_op when 'DELETE' then old else new end;
  end if;
  select * into v_expense from public.expenses where id = v_expense_id;
  if not found then
    return case tg_op when 'DELETE' then old else new end;
  end if;
  if v_actor is distinct from v_expense.owner_id and (v_expense.paid or v_expense.paid_cents > 0) then
    raise exception 'Only the owner can change items of a paid expense' using errcode = '42501', hint = 'paid_locked';
  end if;
  return case tg_op when 'DELETE' then old else new end;
end $$;
revoke all on function app_private.lock_paid_expense_items_for_non_owner() from public, anon, authenticated;

create trigger expense_items_lock_paid before insert or update or delete on public.expense_items
  for each row execute function app_private.lock_paid_expense_items_for_non_owner();

alter table public.expense_items enable row level security;
create policy expense_items_owner on public.expense_items
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy expense_items_viewer_select on public.expense_items
  for select to authenticated
  using (app_private.is_work_viewer(work_id));
create policy expense_items_launcher_select on public.expense_items
  for select to authenticated
  using (exists (
    select 1 from public.expenses e
    where e.id = expense_items.expense_id
      and e.created_by = (select auth.uid())
      and app_private.is_work_launcher(e.work_id)
  ));
create policy expense_items_launcher_insert on public.expense_items
  for insert to authenticated
  with check (exists (
    select 1 from public.expenses e
    where e.id = expense_items.expense_id
      and e.owner_id = expense_items.owner_id
      and e.created_by = (select auth.uid())
      and app_private.is_work_launcher(e.work_id)
      and not e.paid and e.paid_cents = 0
  ));
create policy expense_items_launcher_update on public.expense_items
  for update to authenticated
  using (exists (
    select 1 from public.expenses e
    where e.id = expense_items.expense_id
      and e.created_by = (select auth.uid())
      and app_private.is_work_launcher(e.work_id)
      and not e.paid and e.paid_cents = 0
  ))
  with check (exists (
    select 1 from public.expenses e
    where e.id = expense_items.expense_id
      and e.owner_id = expense_items.owner_id
      and e.created_by = (select auth.uid())
      and app_private.is_work_launcher(e.work_id)
      and not e.paid and e.paid_cents = 0
  ));
create policy expense_items_launcher_delete on public.expense_items
  for delete to authenticated
  using (exists (
    select 1 from public.expenses e
    where e.id = expense_items.expense_id
      and e.created_by = (select auth.uid())
      and app_private.is_work_launcher(e.work_id)
      and not e.paid and e.paid_cents = 0
  ));
grant select, insert, update, delete on public.expense_items to authenticated;

-- 4. Helper interno para resolver/padronizar produto e gravar os itens de uma despesa.
create function app_private.upsert_expense_items(
  p_owner uuid,
  p_actor uuid,
  p_work uuid,
  p_expense uuid,
  p_category uuid,
  p_items jsonb
) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  v_item jsonb;
  v_pos integer := 0;
  v_product_id uuid;
  v_product_name text;
  v_unit text;
  v_qty numeric(12,3);
  v_unit_price bigint;
  v_total bigint;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Invalid expense items payload' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'Too many expense items' using errcode = '22023';
  end if;

  delete from public.expense_items where expense_id = p_expense and work_id = p_work;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_product_id := null;
    if coalesce(v_item->>'product_id', '') <> '' then
      select id into v_product_id
      from public.work_products
      where id = (v_item->>'product_id')::uuid and work_id = p_work;
    end if;

    v_product_name := regexp_replace(btrim(coalesce(v_item->>'product_name', '')), '\s+', ' ', 'g');
    v_unit := btrim(coalesce(v_item->>'unit', 'un'));
    if v_unit = '' then v_unit := 'un'; end if;

    if v_product_id is null then
      if v_product_name = '' then
        raise exception 'Product name is required' using errcode = '22023';
      end if;
      insert into public.work_products (owner_id, work_id, name, default_unit, default_category_id, created_by)
      values (p_owner, p_work, v_product_name, v_unit, p_category, p_actor)
      on conflict (work_id, normalized_name) do nothing
      returning id into v_product_id;

      if v_product_id is null then
        select id into v_product_id
        from public.work_products
        where work_id = p_work
          and normalized_name = app_private.normalize_product_name(v_product_name);
      end if;
    end if;

    v_qty := (v_item->>'quantity')::numeric(12,3);
    v_unit_price := (v_item->>'unit_price_cents')::bigint;
    v_total := (v_item->>'total_cents')::bigint;

    insert into public.expense_items (
      owner_id, work_id, expense_id, product_id, position, quantity, unit, unit_price_cents, total_cents
    ) values (
      p_owner, p_work, p_expense, v_product_id, v_pos, v_qty, v_unit, v_unit_price, v_total
    );
    v_pos := v_pos + 1;
  end loop;
end $$;
revoke all on function app_private.upsert_expense_items(uuid, uuid, uuid, uuid, uuid, jsonb) from public, anon;
grant execute on function app_private.upsert_expense_items(uuid, uuid, uuid, uuid, uuid, jsonb) to authenticated;

-- 5. Atualiza create_expense_once_unlinked para persistir itens na parcela 1 (ou compra única) atomicamente.
create or replace function app_private.create_expense_once_unlinked(p_creation_key uuid, p_rows jsonb) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_owner uuid;
  v_previous public.expense_creation_requests%rowtype;
  v_row jsonb;
  v_count integer;
  v_position integer := 0;
  v_group uuid;
  v_id uuid;
  v_first_id uuid;
  v_work uuid;
  v_category uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_creation_key is null or p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Invalid creation command' using errcode = '22023';
  end if;
  v_count := jsonb_array_length(p_rows);
  if v_count < 1 or v_count > 24 then raise exception 'Invalid installment count' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_actor::text || ':' || p_creation_key::text, 0));
  perform app_private.purge_expense_creation_requests();
  select * into v_previous from public.expense_creation_requests
    where owner_id = v_actor and creation_key = p_creation_key;
  if found then
    if v_previous.payload is distinct from p_rows or v_previous.expense_id is null then
      raise exception 'Creation command already used' using errcode = '22023';
    end if;
    return v_previous.expense_id;
  end if;
  v_work := (p_rows->0->>'work_id')::uuid;
  select w.owner_id into v_owner from public.works w where w.id = v_work;
  if v_owner is null then raise exception 'Work not found' using errcode = '23503'; end if;
  if v_count > 1 then v_group := gen_random_uuid(); end if;
  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_position := v_position + 1;
    if (v_row->>'work_id')::uuid is distinct from v_work then
      raise exception 'Mixed works in creation command' using errcode = '22023';
    end if;
    v_category := (v_row->>'category_id')::uuid;
    insert into public.expenses (
      owner_id, work_id, category_id, occurred_on, amount_cents, description,
      counterparty, notes, paid, due_on, installment_group, installment_number, installment_count, partial
    ) values (
      v_owner, v_work, v_category, (v_row->>'occurred_on')::date,
      (v_row->>'amount_cents')::bigint, v_row->>'description', v_row->>'counterparty', v_row->>'notes',
      (v_row->>'paid')::boolean, (v_row->>'due_on')::date, v_group,
      case when v_count > 1 then v_position end, case when v_count > 1 then v_count end,
      coalesce((v_row->>'partial')::boolean, false)
    ) returning id into v_id;
    if v_position = 1 then
      v_first_id := v_id;
      if (v_row ? 'items') and jsonb_typeof(v_row->'items') = 'array' and jsonb_array_length(v_row->'items') > 0 then
        perform app_private.upsert_expense_items(v_owner, v_actor, v_work, v_id, v_category, v_row->'items');
      end if;
    end if;
  end loop;
  insert into public.expense_creation_requests(owner_id, creation_key, work_id, payload, expense_id)
    values (v_actor, p_creation_key, v_work, p_rows, v_first_id);
  return v_first_id;
end;
$$;
revoke all on function app_private.create_expense_once_unlinked(uuid, jsonb) from public, anon;
grant execute on function app_private.create_expense_once_unlinked(uuid, jsonb) to authenticated;

-- 6. RPC para atualizar/substituir os itens de produto de uma despesa existente (ou criada sem creationKey).
create function public.save_expense_items(
  p_work_id uuid,
  p_expense_id uuid,
  p_items jsonb
) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_expense public.expenses%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select * into v_expense from public.expenses where id = p_expense_id and work_id = p_work_id for update;
  if not found then raise exception 'Expense not found' using errcode = '23503'; end if;
  if v_expense.installment_number is not null and v_expense.installment_number > 1 then
    raise exception 'Items belong to installment 1' using errcode = '22023';
  end if;
  if v_actor is distinct from v_expense.owner_id and (v_expense.paid or v_expense.paid_cents > 0) then
    raise exception 'Only the owner can change items of a paid expense' using errcode = '42501', hint = 'paid_locked';
  end if;
  perform app_private.upsert_expense_items(v_expense.owner_id, v_actor, p_work_id, p_expense_id, v_expense.category_id, p_items);
end $$;
revoke all on function public.save_expense_items(uuid, uuid, jsonb) from public, anon;
grant execute on function public.save_expense_items(uuid, uuid, jsonb) to authenticated;

-- 7. Padronização pelo dono: renomear/ajustar unidade e unificar produtos duplicados.
create function public.rename_work_product(
  p_work_id uuid,
  p_product_id uuid,
  p_name text,
  p_default_unit text,
  p_default_category_id uuid default null
) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_updated integer;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  update public.work_products
  set name = p_name,
      default_unit = p_default_unit,
      default_category_id = p_default_category_id
  where id = p_product_id and work_id = p_work_id and owner_id = v_actor;
  get diagnostics v_updated = row_count;
  if v_updated = 0 then raise exception 'Product not found' using errcode = '23503'; end if;
end $$;
revoke all on function public.rename_work_product(uuid, uuid, text, text, uuid) from public, anon;
grant execute on function public.rename_work_product(uuid, uuid, text, text, uuid) to authenticated;

create function public.merge_work_products(
  p_work_id uuid,
  p_source_id uuid,
  p_target_id uuid
) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_source public.work_products%rowtype;
  v_target public.work_products%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_source_id is null or p_target_id is null or p_source_id = p_target_id then
    raise exception 'Invalid merge products' using errcode = '22023';
  end if;
  select * into v_source from public.work_products where id = p_source_id and work_id = p_work_id and owner_id = v_actor for update;
  if not found then raise exception 'Source product not found' using errcode = '23503'; end if;
  select * into v_target from public.work_products where id = p_target_id and work_id = p_work_id and owner_id = v_actor for update;
  if not found then raise exception 'Target product not found' using errcode = '23503'; end if;

  update public.expense_items
  set product_id = p_target_id
  where work_id = p_work_id and product_id = p_source_id;

  delete from public.work_products
  where id = p_source_id and work_id = p_work_id and owner_id = v_actor;
end $$;
revoke all on function public.merge_work_products(uuid, uuid, uuid) from public, anon;
grant execute on function public.merge_work_products(uuid, uuid, uuid) to authenticated;

-- 8. Listagem paginada com suporte opcional a filtro por produto (mantendo list_expenses_page 5-args intacta).
create function public.list_expenses_filtered(
  p_work_id uuid,
  p_month text default null,
  p_category_id uuid default null,
  p_situation text default null,
  p_product_id uuid default null,
  p_page integer default 1
) returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  month_start date;
  result jsonb;
begin
  if p_work_id is null or p_page is null
    or (p_month is not null and p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
    or (p_situation is not null and p_situation not in ('pagas', 'a-pagar')) then
    raise exception 'Invalid expense page filters' using errcode = '22023';
  end if;
  if p_month is not null then
    month_start := (p_month || '-01')::date;
  end if;

  with filtered as materialized (
    select e.id, e.occurred_on, e.amount_cents, e.description, e.counterparty,
      e.category_id, e.paid, e.due_on, e.partial, e.paid_cents, e.created_at,
      -- Valor específico do produto quando filtrado por produto (útil em notas com vários itens).
      case when p_product_id is not null then (
        select coalesce(sum(ei.total_cents), 0)::bigint
        from public.expense_items ei
        where ei.expense_id = e.id and ei.product_id = p_product_id
      ) end as product_total_cents
    from public.expenses e
    where e.work_id = p_work_id
      and (month_start is null or (e.occurred_on >= month_start and e.occurred_on < month_start + interval '1 month'))
      and (p_category_id is null or e.category_id = p_category_id)
      and (p_situation is null
        or (p_situation = 'pagas' and (e.paid or e.paid_cents > 0))
        or (p_situation = 'a-pagar' and not e.paid))
      and (p_product_id is null or exists (
        select 1 from public.expense_items ei
        where ei.expense_id = e.id and ei.product_id = p_product_id
      ))
  ), totals as (
    select count(*) as count,
      coalesce(sum(case
        when p_product_id is not null then product_total_cents
        else case p_situation
          when 'pagas' then paid_cents
          when 'a-pagar' then amount_cents - paid_cents
          else amount_cents end
      end), 0) as total
    from filtered
  ), bounds as (
    select *, least(greatest(p_page::bigint, 1), greatest(1, (count + 49) / 50)) as page from totals
  ), page_rows as (
    select * from filtered
    order by case when p_situation = 'a-pagar' then due_on end asc nulls last,
      occurred_on desc, created_at desc, id desc
    limit 50 offset (select (page - 1) * 50 from bounds)
  ), page_items as (
    select ei.expense_id,
      jsonb_agg(jsonb_build_object(
        'productId', ei.product_id,
        'productName', wp.name,
        'quantity', ei.quantity,
        'unit', ei.unit,
        'unitPriceCents', ei.unit_price_cents,
        'totalCents', ei.total_cents
      ) order by ei.position) as items
    from public.expense_items ei
    join public.work_products wp on wp.id = ei.product_id
    where ei.expense_id in (select id from page_rows)
    group by ei.expense_id
  )
  select jsonb_build_object(
    'count', b.count,
    'totalCents', b.total,
    'page', b.page,
    'expenses', coalesce((
      select jsonb_agg(
        (to_jsonb(r) - 'created_at')
        || jsonb_build_object('items', coalesce(pi.items, '[]'::jsonb))
        order by case when p_situation = 'a-pagar' then r.due_on end asc nulls last,
          r.occurred_on desc, r.created_at desc, r.id desc
      )
      from page_rows r
      left join page_items pi on pi.expense_id = r.id
    ), '[]'::jsonb)
  ) into result from bounds b;
  return result;
end $$;
revoke all on function public.list_expenses_filtered(uuid, text, uuid, text, uuid, integer) from public, anon;
grant execute on function public.list_expenses_filtered(uuid, text, uuid, text, uuid, integer) to authenticated;

-- 9. Consolidação de gastos por produto ao longo da obra (respeita RLS e filtros de categoria/mês/situação).
-- Lançador não vê valores financeiros (bloqueado no app e aqui também devolvendo erro se papel for launcher).
create function public.list_work_product_summary(
  p_work_id uuid,
  p_month text default null,
  p_category_id uuid default null,
  p_situation text default null
) returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  month_start date;
  result jsonb;
begin
  if p_work_id is null
    or (p_month is not null and p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
    or (p_situation is not null and p_situation not in ('pagas', 'a-pagar')) then
    raise exception 'Invalid product summary filters' using errcode = '22023';
  end if;
  if app_private.is_work_launcher(p_work_id) then
    raise exception 'Not authorized to view product totals' using errcode = '42501';
  end if;
  if p_month is not null then
    month_start := (p_month || '-01')::date;
  end if;

  with matching_expenses as materialized (
    select e.id, e.category_id, e.occurred_on, e.amount_cents, e.installment_group
    from public.expenses e
    where e.work_id = p_work_id
      and (month_start is null or (e.occurred_on >= month_start and e.occurred_on < month_start + interval '1 month'))
      and (p_category_id is null or e.category_id = p_category_id)
      and (p_situation is null
        or (p_situation = 'pagas' and (e.paid or e.paid_cents > 0))
        or (p_situation = 'a-pagar' and not e.paid))
  ), item_rows as (
    select ei.product_id, ei.expense_id, ei.quantity, ei.unit, ei.unit_price_cents, ei.total_cents,
      me.category_id, me.occurred_on, ei.created_at
    from public.expense_items ei
    join matching_expenses me on me.id = ei.expense_id
  ), by_unit as (
    select product_id, unit,
      sum(quantity)::numeric(14,3) as qty,
      sum(total_cents)::bigint as total_cents
    from item_rows
    group by product_id, unit
  ), unit_agg as (
    select product_id,
      jsonb_agg(jsonb_build_object('unit', unit, 'qty', qty, 'totalCents', total_cents) order by total_cents desc, unit) as units
    from by_unit
    group by product_id
  ), prod_agg as (
    select ir.product_id,
      count(distinct ir.expense_id)::integer as purchase_count,
      sum(ir.total_cents)::bigint as total_cents,
      min(ir.unit_price_cents)::bigint as min_unit_price_cents,
      max(ir.unit_price_cents)::bigint as max_unit_price_cents,
      max(ir.occurred_on) as last_purchased_on,
      (array_agg(ir.unit_price_cents order by ir.occurred_on desc, ir.created_at desc))[1]::bigint as last_unit_price_cents,
      array_agg(distinct ir.category_id) as category_ids
    from item_rows ir
    group by ir.product_id
  ), unitemized as (
    select count(*)::integer as count,
      coalesce(sum(me.amount_cents), 0)::bigint as total_cents
    from matching_expenses me
    where not exists (
      select 1 from public.expense_items ei
      where ei.expense_id = me.id
    )
    and not exists (
      select 1 from public.expenses e1
      join public.expense_items ei1 on ei1.expense_id = e1.id
      where me.installment_group is not null
        and e1.installment_group = me.installment_group
    )
  )
  select jsonb_build_object(
    'products', coalesce((
      select jsonb_agg(jsonb_build_object(
        'productId', wp.id,
        'name', wp.name,
        'defaultUnit', wp.default_unit,
        'defaultCategoryId', wp.default_category_id,
        'purchaseCount', coalesce(pa.purchase_count, 0),
        'totalCents', coalesce(pa.total_cents, 0),
        'minUnitPriceCents', pa.min_unit_price_cents,
        'maxUnitPriceCents', pa.max_unit_price_cents,
        'lastUnitPriceCents', pa.last_unit_price_cents,
        'lastPurchasedOn', pa.last_purchased_on,
        'categoryIds', coalesce(to_jsonb(pa.category_ids), '[]'::jsonb),
        'units', coalesce(ua.units, '[]'::jsonb)
      ) order by coalesce(pa.total_cents, 0) desc, wp.name asc)
      from public.work_products wp
      left join prod_agg pa on pa.product_id = wp.id
      left join unit_agg ua on ua.product_id = wp.id
      where wp.work_id = p_work_id
        and (
          pa.product_id is not null
          or (p_month is null and p_situation is null and (p_category_id is null or wp.default_category_id = p_category_id))
        )
    ), '[]'::jsonb),
    'totalProductsCents', coalesce((select sum(total_cents) from prod_agg), 0)::bigint,
    'unitemizedCount', (select count from unitemized),
    'unitemizedCents', (select total_cents from unitemized)
  ) into result;
  return result;
end $$;
revoke all on function public.list_work_product_summary(uuid, text, uuid, text) from public, anon;
grant execute on function public.list_work_product_summary(uuid, text, uuid, text) to authenticated;

-- 10. Atualiza export_my_data (LGPD) para incluir work_products e expense_items.
create or replace function public.export_my_data() returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'exported_at', now(),
    'works', coalesce((select jsonb_agg(to_jsonb(t)) from public.works t where t.owner_id = auth.uid()), '[]'),
    'categories', coalesce((select jsonb_agg(to_jsonb(t)) from public.categories t where t.owner_id = auth.uid()), '[]'),
    'expenses', coalesce((select jsonb_agg(to_jsonb(t)) from public.expenses t where t.owner_id = auth.uid() or t.created_by = auth.uid()), '[]'),
    'work_products', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_products t where t.owner_id = auth.uid() or t.created_by = auth.uid()), '[]'),
    'expense_items', coalesce((select jsonb_agg(to_jsonb(t)) from public.expense_items t
      where t.owner_id = auth.uid()
        or exists (select 1 from public.expenses e where e.id = t.expense_id and e.created_by = auth.uid())), '[]'),
    'expense_payments', coalesce((select jsonb_agg(to_jsonb(t)) from public.expense_payments t where t.owner_id = auth.uid()), '[]'),
    'budget_items', coalesce((select jsonb_agg(to_jsonb(t)) from public.budget_items t where t.owner_id = auth.uid()), '[]'),
    'receipts', coalesce((select jsonb_agg(to_jsonb(t)) from public.receipts t where t.owner_id = auth.uid()), '[]'),
    'professional_agreements', coalesce((select jsonb_agg(to_jsonb(t)) from public.professional_agreements t where t.owner_id = auth.uid()), '[]'),
    'work_members', coalesce((select jsonb_agg(to_jsonb(m)) from public.work_members m
      where m.user_id = auth.uid() or exists (select 1 from public.works w where w.id = m.work_id and w.owner_id = auth.uid())), '[]'),
    'work_invites', coalesce((select jsonb_agg(to_jsonb(t) - 'token') from public.work_invites t where t.owner_id = auth.uid()), '[]'),
    'work_diary_entries', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_diary_entries t where t.owner_id = auth.uid() or t.created_by = auth.uid()), '[]'),
    'work_files', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_files t where t.owner_id = auth.uid() or t.created_by = auth.uid()), '[]'),
    'work_phases', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_phases t where t.owner_id = auth.uid()), '[]'),
    'work_measurements', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_measurements t where t.owner_id = auth.uid()), '[]'),
    'work_quotes', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_quotes t where t.owner_id = auth.uid()), '[]'),
    'work_quote_offers', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_quote_offers t where t.owner_id = auth.uid()), '[]'),
    'work_stock_items', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_stock_items t where t.owner_id = auth.uid()), '[]'),
    'work_stock_moves', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_stock_moves t where t.owner_id = auth.uid()), '[]')
  );
$$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
