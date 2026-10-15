-- Correções da auditoria de 2026-10-15 (bugs 1, 2, 3, 5 e 8 do relatório).

-- 1. Medição: UPDATE também passa pelo gatilho. Antes só o INSERT era checado, então o dono
-- podia mudar percentual ou valor depois de gravar, e uma medição já liberada podia divergir da despesa.
create or replace function app_private.check_measurement_progress() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_agreed bigint;
  v_measured bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('work_measurements:' || new.agreement_id::text, 0));
  -- Liberação (released_at, expense_id) não muda percentual nem combinado: o valor gravado fica.
  if tg_op = 'UPDATE' and new.agreement_id = old.agreement_id and new.percent_cumulative = old.percent_cumulative then
    new.amount_cents := old.amount_cents;
    return new;
  end if;
  if tg_op = 'UPDATE' and old.released_at is not null then
    raise exception 'Medição liberada não pode mudar de combinado ou percentual.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.work_measurements m
    where m.agreement_id = new.agreement_id and m.id <> new.id and m.percent_cumulative >= new.percent_cumulative
  ) then
    raise exception 'A medição precisa ter percentual maior que a anterior.' using errcode = 'P0001';
  end if;
  select a.agreed_cents into v_agreed from public.professional_agreements a where a.id = new.agreement_id;
  if v_agreed is null then return new; end if; -- combinado inexistente ou alheio: a FK recusa
  select coalesce(sum(m.amount_cents), 0) into v_measured from public.work_measurements m
    where m.agreement_id = new.agreement_id and m.id <> new.id;
  -- mesmo arredondamento de measurementAmount (meio para cima, valores não negativos)
  new.amount_cents := (v_agreed * new.percent_cumulative + 50) / 100 - v_measured;
  if new.amount_cents < 0 then
    raise exception 'O valor combinado ficou menor que o já medido.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app_private.check_measurement_progress() from public, anon, authenticated;

drop trigger work_measurements_progress on public.work_measurements;
create trigger work_measurements_progress before insert or update on public.work_measurements
  for each row execute function app_private.check_measurement_progress();

-- 2. Alerta: o aviso só fica marcado como enviado se algum aparelho recebeu. A função de claim passa a
-- devolver os ids das despesas, para o cron desmarcar quando todos os envios falharem.
drop function public.claim_due_alerts(text);
create function public.claim_due_alerts(p_secret text)
returns table (o_user_id uuid, o_work_id uuid, o_work_name text, o_kind text, o_count integer, o_total_cents bigint, o_endpoints jsonb, o_days_before smallint, o_expense_ids uuid[])
language plpgsql security definer set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  perform app_private.assert_job_secret('vencimentos', p_secret);
  return query
  with candidates as (
    select e.id, e.owner_id, e.work_id, e.amount_cents, coalesce(p.days_before, 3::smallint) as days_before,
      case
        when e.due_on = v_today then 'hoje'
        when coalesce(p.days_before, 3) > 0 and e.due_on = v_today + coalesce(p.days_before, 3)::integer then 'antes'
        when e.due_on < v_today and v_today - e.due_on <= 3 then 'vencida'
      end as kind
    from public.expenses e
    join public.works w on w.id = e.work_id and w.status = 'active'
    left join public.notification_prefs p on p.user_id = e.owner_id
    where not e.paid and e.due_on is not null and coalesce(p.enabled, true)
      and e.due_on between v_today - 3 and v_today + 14
      and exists (select 1 from public.push_subscriptions s where s.user_id = e.owner_id)
  ), fresh as (
    insert into app_private.notification_log (expense_id, kind, sent_on)
    select c.id, c.kind, v_today from candidates c where c.kind is not null
    on conflict do nothing
    returning app_private.notification_log.expense_id, app_private.notification_log.kind
  )
  select c.owner_id, c.work_id, w.name, c.kind, count(*)::integer, sum(c.amount_cents)::bigint,
    (select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
       from public.push_subscriptions s where s.user_id = c.owner_id),
    c.days_before,
    array_agg(c.id)
  from candidates c
  join fresh f on f.expense_id = c.id and f.kind = c.kind
  join public.works w on w.id = c.work_id
  group by c.owner_id, c.work_id, w.name, c.kind, c.days_before;
end $$;
revoke all on function public.claim_due_alerts(text) from public;
grant execute on function public.claim_due_alerts(text) to anon, authenticated;

-- Desmarca o aviso do dia (só o dia de hoje) para a próxima execução tentar de novo.
create function public.release_due_alerts(p_secret text, p_expense_ids uuid[], p_kind text) returns integer
language plpgsql security definer set search_path = ''
as $$
declare v_count integer;
begin
  perform app_private.assert_job_secret('vencimentos', p_secret);
  delete from app_private.notification_log n
    where n.expense_id = any (p_expense_ids) and n.kind = p_kind
      and n.sent_on = (now() at time zone 'America/Sao_Paulo')::date;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke all on function public.release_due_alerts(text, uuid[], text) from public;
grant execute on function public.release_due_alerts(text, uuid[], text) to anon, authenticated;

-- 3. Convite: o papel do convite vence, inclusive para quem já é membro (antes ficava o papel antigo).
create or replace function public.accept_work_invite(p_token uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_invite public.work_invites;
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
  insert into public.work_members (work_id, user_id, role)
    values (v_invite.work_id, v_user, v_invite.role)
    on conflict (work_id, user_id) do update set role = excluded.role;
  update public.work_invites set accepted_by = v_user where token = p_token;
  return v_invite.work_id;
end $$;
revoke all on function public.accept_work_invite(uuid) from public, anon;
grant execute on function public.accept_work_invite(uuid) to authenticated;

-- 5. Lançador não marca despesa como paga: quem paga é o dono (markExpensePaid já supõe isso).
-- service_role e o SQL editor (sem auth.uid()) continuam podendo.
create function app_private.reject_non_owner_paid_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and (select auth.uid()) <> old.owner_id then
    raise exception 'Only the owner can mark an expense as paid' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function app_private.reject_non_owner_paid_change() from public, anon, authenticated;
create trigger expenses_reject_non_owner_paid_change before update on public.expenses
  for each row when (new.paid is distinct from old.paid)
  execute function app_private.reject_non_owner_paid_change();

-- 8. Trocar a inscrição de um aparelho: apagar e inserir numa única chamada, na mesma transação.
-- Antes eram duas chamadas separadas; se a segunda falhasse, o aparelho ficava sem inscrição.
create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  delete from public.push_subscriptions where endpoint = p_endpoint;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
    values ((select auth.uid()), p_endpoint, p_p256dh, p_auth);
end $$;
revoke all on function public.save_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;
