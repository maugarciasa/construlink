-- Convite opcionalmente amarrado a uma pessoa: se invitee_email estiver preenchido, só quem entrar com esse
-- e-mail aceita. accepted_at registra quando o convite foi usado.
alter table public.work_invites
  add column invitee_email text,
  add column accepted_at timestamptz,
  add constraint work_invites_invitee_email_check check (
    invitee_email is null or (
      invitee_email = lower(btrim(invitee_email))
      and length(invitee_email) between 3 and 254
      and invitee_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'));

-- Mesma função de 20261015000000, mais a checagem do e-mail (depois de "usado" e "expirado", antes de gastar o convite).
create or replace function public.accept_work_invite(p_token uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_invite public.work_invites;
  v_email text;
begin
  if v_user is null then
    raise exception 'Faça login para aceitar o convite.' using errcode = '28000';
  end if;
  select * into v_invite from public.work_invites where token = p_token for update;
  if not found then
    raise exception 'Convite não encontrado.' using errcode = 'P0002';
  end if;
  if v_invite.accepted_by is not null then
    raise exception 'Convite já foi usado.' using errcode = 'P0001';
  end if;
  if v_invite.expires_at <= now() then
    raise exception 'Convite expirado.' using errcode = 'P0001';
  end if;
  if v_invite.invitee_email is not null then
    select lower(btrim(u.email)) into v_email from auth.users u where u.id = v_user;
    if v_email is distinct from v_invite.invitee_email then
      raise exception 'Este convite foi enviado para outro e-mail.' using errcode = 'P0001', hint = 'invite_email_mismatch';
    end if;
  end if;
  insert into public.work_members (work_id, user_id, role)
    values (v_invite.work_id, v_user, v_invite.role)
    on conflict (work_id, user_id) do update set role = excluded.role;
  update public.work_invites set accepted_by = v_user, accepted_at = now() where token = p_token;
  return v_invite.work_id;
end $$;
revoke all on function public.accept_work_invite(uuid) from public, anon;
grant execute on function public.accept_work_invite(uuid) to authenticated;

-- get_work_summary: cópia de 20261016000000 (seção a) com inviteeEmail em members e invites.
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
      -- amount_cents aqui é o saldo a pagar (parcial já abatido)
      from (select id, description, amount_cents - paid_cents as amount_cents, due_on
        from public.expenses where work_id = p_work_id and paid = false order by id) r;
    exception when others then
      raise warning 'get_work_summary %: %', sqlstate, sqlerrm;
      payables := null;
    end;
  end if;

  if work_role = 'owner' then
    begin
      select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) into members
      from (select m.user_id as "userId", m.role, m.created_at as "joinedAt",
          (select i.invitee_email from public.work_invites i
            where i.work_id = m.work_id and i.accepted_by = m.user_id and i.invitee_email is not null
            order by i.accepted_at desc nulls last limit 1) as "inviteeEmail"
        from public.work_members m where m.work_id = p_work_id order by m.created_at limit 1000) r;
    exception when others then
      raise warning 'get_work_summary %: %', sqlstate, sqlerrm;
      members := null;
    end;
    begin
      select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) into invites
      from (select token, expires_at as "expiresAt", invitee_email as "inviteeEmail" from public.work_invites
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
