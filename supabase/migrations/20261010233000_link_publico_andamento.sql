-- Link público: andamento da obra (último percentual do diário). Ligado por padrão; o texto do diário nunca sai.
alter table public.work_public_links add column show_progress boolean not null default true;

-- Recria a função inteira (Postgres não faz "patch"): a da migration 20261010020000 mais o bloco "progress".
create or replace function public.get_public_summary(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_link public.work_public_links%rowtype;
  v_work public.works%rowtype;
  v_result jsonb;
  v_progress record;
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
  if v_link.show_progress then
    -- só o percentual e a data da entrada mais recente que tem percentual; a nota do diário não sai
    select d.progress_pct, d.entry_on into v_progress
    from public.work_diary_entries d
    where d.work_id = v_link.work_id and d.progress_pct is not null
    order by d.entry_on desc, d.created_at desc limit 1;
    if found then
      v_result := v_result || jsonb_build_object('progress', jsonb_build_object('percent', v_progress.progress_pct, 'asOf', v_progress.entry_on));
    end if;
  end if;
  return v_result;
end $$;
revoke all on function public.get_public_summary(uuid) from public;
grant execute on function public.get_public_summary(uuid) to anon, authenticated;
