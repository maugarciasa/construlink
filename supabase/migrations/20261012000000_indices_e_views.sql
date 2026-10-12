-- Pass 2 da auditoria de 2026-10-12: índices que faltavam e views só de leitura.
-- Segurança de rollback: só acrescenta (índice, revoke de privilégio que nenhum código usa e um
-- raise warning), então a imagem anterior segue funcionando sobre este schema.

-- FKs compostas (work_id, owner_id) apagam em cascata e as consultas filtram por obra: sem índice
-- com work_id na frente, cada leitura por obra e cada exclusão de obra varre a tabela.
create index work_stock_moves_work_idx on public.work_stock_moves (work_id, moved_on desc);
create index work_quote_offers_work_idx on public.work_quote_offers (work_id);
create index expense_creation_requests_work_idx on public.expense_creation_requests (work_id);

-- A RLS e a lista de obras filtram por owner_id, e excluir a conta varre as FKs para auth.users
-- com "on delete set null": sem índice, cada exclusão lê a tabela inteira.
create index works_owner_idx on public.works (owner_id);
create index expenses_created_by_only_idx on public.expenses (created_by) where created_by is not null;
create index work_diary_entries_created_by_idx on public.work_diary_entries (created_by) where created_by is not null;
create index work_files_created_by_idx on public.work_files (created_by) where created_by is not null;

-- Views agregadas só leem: o único privilégio que fica é SELECT.
revoke all on public.work_category_totals, public.work_month_totals from public, anon, authenticated;
grant select on public.work_category_totals, public.work_month_totals to authenticated;

-- get_work_summary segue devolvendo null no bloco que falhar (a página mostra o resto), mas agora
-- o erro vai para o log do Postgres em vez de sumir. Corpo igual ao da 20261011180000.
-- A single round trip; every read keeps the caller's RLS and current membership.
create or replace function public.get_work_summary(p_work_id uuid)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  w record;
  work_role text;
  categories jsonb;
  months jsonb;
  payables jsonb;
  members jsonb;
  invites jsonb;
  links jsonb;
begin
  select id, name, status, expected_end_on, owner_id into w
  from public.works where id = p_work_id;
  if not found or auth.uid() is null then return null; end if;
  if w.owner_id = auth.uid() then work_role := 'owner';
  else
    select role into work_role from public.work_members
    where work_id = p_work_id and user_id = auth.uid();
    if work_role is null then return null; end if;
  end if;

  if work_role <> 'launcher' then
    begin
      select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) into categories
      from (select category_id, name, spent_cents, planned_cents, position
        from public.work_category_totals where work_id = p_work_id order by position limit 1000) r;
    exception when others then
      raise warning 'get_work_summary %: %', sqlstate, sqlerrm;
      categories := null;
    end;
    begin
      select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) into months
      from (select month, spent_cents, paid_cents, pending_cents
        from public.work_month_totals where work_id = p_work_id limit 1000) r;
    exception when others then
      raise warning 'get_work_summary %: %', sqlstate, sqlerrm;
      months := null;
    end;
    begin
      -- This collection was previously paginated: never apply the API row cap.
      select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) into payables
      from (select id, description, amount_cents, due_on
        from public.expenses where work_id = p_work_id and paid = false order by id) r;
    exception when others then
      raise warning 'get_work_summary %: %', sqlstate, sqlerrm;
      payables := null;
    end;
  end if;

  if work_role = 'owner' then
    begin
      select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) into members
      from (select user_id as "userId", role, created_at as "joinedAt"
        from public.work_members where work_id = p_work_id order by created_at limit 1000) r;
    exception when others then
      raise warning 'get_work_summary %: %', sqlstate, sqlerrm;
      members := null;
    end;
    begin
      select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) into invites
      from (select token, expires_at as "expiresAt" from public.work_invites
        where work_id = p_work_id and accepted_by is null and expires_at > now()
        order by created_at desc limit 1000) r;
    exception when others then
      raise warning 'get_work_summary %: %', sqlstate, sqlerrm;
      invites := null;
    end;
    begin
      select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) into links
      from (select token, title, show_totals as "showTotals", show_categories as "showCategories",
        show_budget as "showBudget", show_progress as "showProgress", expires_at as "expiresAt"
        from (select * from public.work_public_links where work_id = p_work_id
          order by created_at desc limit 1000) capped
        where expires_at is null or expires_at > now()) r;
    exception when others then
      raise warning 'get_work_summary %: %', sqlstate, sqlerrm;
      links := null;
    end;
  end if;
  return jsonb_build_object('work', to_jsonb(w), 'role', work_role,
    'categories', categories, 'months', months, 'payables', payables,
    'members', members, 'invites', invites, 'publicLinks', links);
end;
$$;
revoke all on function public.get_work_summary(uuid) from public, anon;
grant execute on function public.get_work_summary(uuid) to authenticated;
