-- Busca por texto na lista de despesas: descrição, fornecedor, observações e produtos da nota.
-- Ignora acento e maiúscula; com várias palavras, todas precisam aparecer.
-- p_search tem default: a versão anterior do app continua chamando sem ele durante o deploy.
drop function public.list_expenses_filtered(uuid, text, uuid, text, uuid, integer);
create function public.list_expenses_filtered(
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
revoke all on function public.list_expenses_filtered(uuid, text, uuid, text, uuid, integer, text) from public, anon;
grant execute on function public.list_expenses_filtered(uuid, text, uuid, text, uuid, integer, text) to authenticated;
