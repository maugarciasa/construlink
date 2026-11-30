-- Otimizações da auditoria de performance (P0/P1):
-- 1. Índices faltantes: partial index em expenses(installment_group), índice de ordenação da galeria de recibos,
--    e índice composto para consulta de último preço unitário por produto.
-- 2. RPC enxuta list_work_product_catalog para Nova/Editar Despesa (1 roundtrip e sem erro 42501 para lançador).
-- 3. RPC agregada list_work_spent_totals para a lista de obras (1 linha por obra em vez de 1 linha por obra×mês).

create index if not exists expenses_installment_group_idx
  on public.expenses (installment_group)
  where installment_group is not null;

create index if not exists receipts_created_id_idx
  on public.receipts (created_at desc, id desc);

create index if not exists expense_items_work_product_created_idx
  on public.expense_items (work_id, product_id, created_at desc);

create function public.list_work_product_catalog(
  p_work_id uuid,
  p_include_last_price boolean default false
)
returns table (
  id uuid,
  name text,
  default_unit text,
  default_category_id uuid,
  last_unit_price_cents bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_include_price boolean := false;
begin
  if auth.uid() is null or p_work_id is null then
    return;
  end if;

  -- Lançador não vê preços: evita erro 42501 e pula o lateral em expense_items/expenses.
  v_include_price := coalesce(p_include_last_price, false) and not app_private.is_work_launcher(p_work_id);

  if v_include_price then
    return query
    select
      wp.id,
      wp.name,
      wp.default_unit,
      wp.default_category_id,
      lp.last_unit_price_cents
    from public.work_products wp
    left join lateral (
      select ei.unit_price_cents::bigint as last_unit_price_cents
      from public.expense_items ei
      join public.expenses e on e.id = ei.expense_id
      where ei.work_id = p_work_id
        and ei.product_id = wp.id
      order by e.occurred_on desc, ei.created_at desc
      limit 1
    ) lp on true
    where wp.work_id = p_work_id
    order by wp.name asc, wp.id asc;
  else
    return query
    select
      wp.id,
      wp.name,
      wp.default_unit,
      wp.default_category_id,
      null::bigint as last_unit_price_cents
    from public.work_products wp
    where wp.work_id = p_work_id
    order by wp.name asc, wp.id asc;
  end if;
end;
$$;
revoke all on function public.list_work_product_catalog(uuid, boolean) from public, anon;
grant execute on function public.list_work_product_catalog(uuid, boolean) to authenticated;

create function public.list_work_spent_totals()
returns table (
  work_id uuid,
  spent_cents bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    wmt.work_id,
    coalesce(sum(wmt.spent_cents), 0)::bigint as spent_cents
  from public.work_month_totals wmt
  group by wmt.work_id;
$$;
revoke all on function public.list_work_spent_totals() from public, anon;
grant execute on function public.list_work_spent_totals() to authenticated;
