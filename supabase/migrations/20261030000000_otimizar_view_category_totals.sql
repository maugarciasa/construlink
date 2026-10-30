-- Otimização da view work_category_totals: substitui 3 subqueries correlacionadas por linha
-- por agregação agrupada única via LEFT JOIN, reduzindo o custo de N * 3 varreduras para 1.
-- Mantém estritamente o contrato de colunas, ordenação, tipos (bigint) e security_invoker = true.

create or replace view public.work_category_totals with (security_invoker = true) as
select
  c.work_id,
  c.id as category_id,
  c.name,
  c.kind,
  c.position,
  coalesce(e.spent_cents, 0)::bigint as spent_cents,
  coalesce(b.planned_cents, 0)::bigint as planned_cents,
  coalesce(e.paid_cents, 0)::bigint as paid_cents,
  coalesce(e.pending_cents, 0)::bigint as pending_cents
from public.categories c
left join (
  select
    work_id,
    category_id,
    sum(amount_cents)::bigint as spent_cents,
    sum(paid_cents)::bigint as paid_cents,
    sum(amount_cents - paid_cents)::bigint as pending_cents
  from public.expenses
  where category_id is not null
  group by work_id, category_id
) e on e.work_id = c.work_id and e.category_id = c.id
left join (
  select
    work_id,
    category_id,
    planned_cents
  from public.budget_items
) b on b.work_id = c.work_id and b.category_id = c.id;

-- Reafirma privilégio SELECT exclusivo para authenticated
revoke all on public.work_category_totals from public, anon;
grant select on public.work_category_totals to authenticated;
