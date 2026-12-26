-- Itens de produto da auditoria. Nenhuma linha é alterada; as assinaturas existentes ficam iguais,
-- então a versão anterior do app segue funcionando durante o deploy.

-- 1. Editar despesa e produtos numa transação só: ou grava tudo, ou nada.
create function public.update_expense_with_items(
  p_work_id uuid,
  p_expense_id uuid,
  p_row jsonb,
  p_items jsonb
) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  update public.expenses
  set category_id = (p_row->>'category_id')::uuid,
      occurred_on = (p_row->>'occurred_on')::date,
      amount_cents = (p_row->>'amount_cents')::bigint,
      description = p_row->>'description',
      counterparty = p_row->>'counterparty',
      notes = p_row->>'notes',
      paid = (p_row->>'paid')::boolean,
      partial = (p_row->>'partial')::boolean,
      due_on = (p_row->>'due_on')::date
  where id = p_expense_id and work_id = p_work_id;
  if not found then raise exception 'Expense not found' using errcode = 'P0002'; end if;
  perform public.save_expense_items(p_work_id, p_expense_id, p_items);
end $$;
revoke all on function public.update_expense_with_items(uuid, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.update_expense_with_items(uuid, uuid, jsonb, jsonb) to authenticated;

-- 2. Produto + situação em compra parcelada: soma só a parte paga (ou a pagar) de cada parcela.
create or replace function public.list_expenses_filtered(
  p_work_id uuid,
  p_month text default null,
  p_category_id uuid default null,
  p_situation text default null,
  p_product_id uuid default null,
  p_page integer default 1,
  p_search text default null
) returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  month_start date;
  words text[];
  result jsonb;
begin
  if p_work_id is null or p_page is null
    or (p_month is not null and p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
    or (p_situation is not null and p_situation not in ('pagas', 'a-pagar'))
    or length(p_search) > 100 then
    raise exception 'Invalid expense page filters' using errcode = '22023';
  end if;
  if p_month is not null then
    month_start := (p_month || '-01')::date;
  end if;
  if btrim(coalesce(p_search, '')) <> '' then
    words := string_to_array(app_private.normalize_product_name(p_search), ' ');
  end if;

  with product_purchases as materialized (
    -- Os itens ficam na parcela 1, mas o produto pertence à compra inteira.
    select h.id as holder_id, coalesce(h.installment_group, h.id) as purchase_id, sum(ei.total_cents) as items_cents,
      (select sum(g.amount_cents) from public.expenses g where g.id = h.id or g.installment_group = h.installment_group) as amount_cents
    from public.expense_items ei
    join public.expenses h on h.id = ei.expense_id
    where p_product_id is not null and ei.product_id = p_product_id and h.work_id = p_work_id
    group by h.id
  ), filtered as materialized (
    select e.id, e.occurred_on, e.amount_cents, e.description, e.counterparty,
      e.category_id, e.paid, e.due_on, e.partial, e.paid_cents, e.created_at,
      -- Parte do produto nesta linha: tudo sem situação; com situação, proporcional ao pago ou ao saldo da parcela.
      pp.items_cents * case p_situation
        when 'pagas' then e.paid_cents
        when 'a-pagar' then e.amount_cents - e.paid_cents
        else pp.amount_cents end / pp.amount_cents as product_share
    from public.expenses e
    left join product_purchases pp on pp.purchase_id = coalesce(e.installment_group, e.id)
      and (p_situation is not null or pp.holder_id = e.id)
    where e.work_id = p_work_id
      and (month_start is null or (e.occurred_on >= month_start and e.occurred_on < month_start + interval '1 month'))
      and (p_category_id is null or e.category_id = p_category_id)
      and (p_situation is null
        or (p_situation = 'pagas' and (e.paid or e.paid_cents > 0))
        or (p_situation = 'a-pagar' and not e.paid))
      and (p_product_id is null or pp.holder_id is not null)
      -- strpos, e não like: o texto digitado nunca vira curinga.
      and (words is null or not exists (
        select 1
        from (
          select app_private.normalize_product_name(concat_ws(' ', e.description, e.counterparty, e.notes, (
            select string_agg(wp.name, ' ')
            from public.expense_items ei
            join public.work_products wp on wp.id = ei.product_id
            where ei.expense_id = e.id
          ))) as body
        ) haystack
        cross join unnest(words) as word
        where strpos(haystack.body, word) = 0
      ))
  ), totals as (
    select count(*) as count,
      coalesce(round(sum(case
        when p_product_id is not null then product_share
        else case p_situation
          when 'pagas' then paid_cents
          when 'a-pagar' then amount_cents - paid_cents
          else amount_cents end
      end)), 0) as total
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
        (to_jsonb(r) - 'created_at' - 'product_share')
        || jsonb_build_object('product_total_cents', round(r.product_share), 'items', coalesce(pi.items, '[]'::jsonb))
        order by case when p_situation = 'a-pagar' then r.due_on end asc nulls last,
          r.occurred_on desc, r.created_at desc, r.id desc
      )
      from page_rows r
      left join page_items pi on pi.expense_id = r.id
    ), '[]'::jsonb)
  ) into result from bounds b;
  return result;
end $$;

-- 3. A visão "Por produto" usa a mesma conta, para bater com a lista.
create or replace function public.list_work_product_summary(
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
    select e.id, e.category_id, e.occurred_on, e.amount_cents, e.paid_cents, e.installment_group
    from public.expenses e
    where e.work_id = p_work_id
      and (month_start is null or (e.occurred_on >= month_start and e.occurred_on < month_start + interval '1 month'))
      and (p_category_id is null or e.category_id = p_category_id)
      and (p_situation is null
        or (p_situation = 'pagas' and (e.paid or e.paid_cents > 0))
        or (p_situation = 'a-pagar' and not e.paid))
  ), purchases as (
    select coalesce(e.installment_group, e.id) as purchase_id, sum(e.amount_cents) as amount_cents
    from public.expenses e
    where e.work_id = p_work_id
    group by 1
  ), matched as (
    select coalesce(me.installment_group, me.id) as purchase_id,
      sum(case p_situation when 'pagas' then me.paid_cents else me.amount_cents - me.paid_cents end) as situation_cents
    from matching_expenses me
    group by 1
  ), item_rows as (
    -- Os itens ficam na parcela 1. Com situação, o valor é proporcional ao pago ou ao saldo da compra; a quantidade é a da compra.
    select ei.product_id, ei.expense_id, ei.quantity, ei.unit, ei.unit_price_cents, ei.total_cents,
      case when p_situation is null then ei.total_cents else ei.total_cents * m.situation_cents / p.amount_cents end as situation_cents,
      h.category_id, h.occurred_on, ei.created_at
    from public.expense_items ei
    join public.expenses h on h.id = ei.expense_id and h.work_id = p_work_id
    join purchases p on p.purchase_id = coalesce(h.installment_group, h.id)
    join matched m on m.purchase_id = p.purchase_id
    where p_situation is not null or h.id in (select id from matching_expenses)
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
      round(sum(ir.situation_cents))::bigint as total_cents,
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

-- 4. "Exportar meus dados" passa a incluir links públicos (sem o token, que dá acesso) e preferências de aviso.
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
    'work_public_links', coalesce((select jsonb_agg(to_jsonb(t) - 'token') from public.work_public_links t where t.owner_id = auth.uid()), '[]'),
    'notification_prefs', coalesce((select jsonb_agg(to_jsonb(t)) from public.notification_prefs t where t.user_id = auth.uid()), '[]'),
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

-- 5. Miniatura do diário (<arquivo>.thumb.webp): quem lê a foto lê a miniatura dela.
alter policy work_files_viewer_select on storage.objects
  using (bucket_id = 'work-files' and exists (
    select 1 from public.work_files f
    where f.storage_path = regexp_replace(objects.name, '\.thumb\.webp$', '') and app_private.is_work_viewer(f.work_id)));
alter policy work_files_launcher_select_obj on storage.objects
  using (bucket_id = 'work-files' and exists (
    select 1 from public.work_files f
    where f.storage_path = regexp_replace(objects.name, '\.thumb\.webp$', '')
      and f.kind = 'diary' and f.created_by = (select auth.uid()) and app_private.is_work_launcher(f.work_id))
    and objects.owner_id = (select auth.uid())::text);
