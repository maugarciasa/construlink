-- Link público de transparência. A leitura anônima passa SÓ por get_public_summary: anon não ganha
-- nenhum privilégio em tabela.

create table public.work_public_links (
  token uuid primary key default gen_random_uuid(),
  work_id uuid not null,
  owner_id uuid not null default auth.uid(),
  title text check (title is null or length(btrim(title)) between 1 and 80),
  show_totals boolean not null default true,
  show_categories boolean not null default true,
  show_budget boolean not null default false,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade
);
create index work_public_links_work_idx on public.work_public_links (work_id);
alter table public.work_public_links enable row level security;
create policy work_public_links_owner on public.work_public_links for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
grant select, insert, delete on public.work_public_links to authenticated;

create function public.get_public_summary(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_link public.work_public_links%rowtype;
  v_work public.works%rowtype;
  v_result jsonb;
begin
  select * into v_link from public.work_public_links l
    where l.token = p_token and (l.expires_at is null or l.expires_at > now());
  if not found then return null; end if;
  select * into v_work from public.works w where w.id = v_link.work_id;
  v_result := jsonb_build_object(
    'title', v_link.title, 'workName', v_work.name, 'status', v_work.status, 'expectedEndOn', v_work.expected_end_on);
  if v_link.show_totals then
    v_result := v_result || jsonb_build_object('totals', (
      select jsonb_build_object(
        'spentCents', coalesce(sum(e.amount_cents), 0),
        'paidCents', coalesce(sum(e.amount_cents) filter (where e.paid), 0),
        'pendingCents', coalesce(sum(e.amount_cents) filter (where not e.paid), 0))
      from public.expenses e where e.work_id = v_link.work_id));
  end if;
  if v_link.show_budget then
    v_result := v_result || jsonb_build_object('budget', jsonb_build_object(
      'plannedCents', (select coalesce(sum(b.planned_cents), 0) from public.budget_items b where b.work_id = v_link.work_id)));
  end if;
  if v_link.show_categories then
    v_result := v_result || jsonb_build_object('categories', coalesce((
      select jsonb_agg(
        case when v_link.show_budget
          then jsonb_build_object('name', c.name, 'spentCents', c.spent, 'plannedCents', c.planned)
          else jsonb_build_object('name', c.name, 'spentCents', c.spent) end
        order by c.position)
      from (
        select cat.name, cat.position,
          coalesce((select sum(e.amount_cents) from public.expenses e where e.work_id = cat.work_id and e.category_id = cat.id), 0) as spent,
          coalesce((select b.planned_cents from public.budget_items b where b.work_id = cat.work_id and b.category_id = cat.id), 0) as planned
        from public.categories cat where cat.work_id = v_link.work_id
      ) c
    ), '[]'::jsonb));
  end if;
  return v_result;
end $$;
revoke all on function public.get_public_summary(uuid) from public;
grant execute on function public.get_public_summary(uuid) to anon, authenticated;
