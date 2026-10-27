-- Lease no aviso de vencimento: reclamar não basta, é preciso confirmar o envio. Se o processo cair depois do
-- claim (deploy durante o cron), a linha fica sem sent_at e outra execução a reclama de novo após 15 minutos.
alter table app_private.notification_log
  add column claimed_at timestamptz not null default now(),
  add column sent_at timestamptz;
-- Tudo que já estava na tabela foi tratado pela versão anterior (enviado ou liberado): não reenviar.
update app_private.notification_log set sent_at = claimed_at where sent_at is null;

-- Mesmo corpo da versão de 20261016000000, só o CTE "fresh" muda: em conflito, reclama de novo se não foi enviado
-- e o claim anterior tem mais de 15 minutos.
create or replace function public.claim_due_alerts(p_secret text)
returns table (o_user_id uuid, o_work_id uuid, o_work_name text, o_kind text, o_count integer, o_total_cents bigint, o_endpoints jsonb, o_days_before smallint, o_expense_ids uuid[])
language plpgsql security definer set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  perform app_private.assert_job_secret('vencimentos', p_secret);
  return query
  with candidates as (
    select e.id, e.owner_id, e.work_id, e.amount_cents - e.paid_cents as amount_cents, coalesce(p.days_before, 3::smallint) as days_before,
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
    insert into app_private.notification_log as n (expense_id, kind, sent_on, claimed_at)
    select c.id, c.kind, v_today, now() from candidates c where c.kind is not null
    on conflict (expense_id, kind, sent_on) do update set claimed_at = now()
      where n.sent_at is null and n.claimed_at < now() - interval '15 minutes'
    returning n.expense_id, n.kind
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

-- Confirma o envio do grupo (pelo menos um aparelho recebeu, ou não há mais a quem enviar).
create function public.mark_due_alerts_sent(p_secret text, p_expense_ids uuid[], p_kind text) returns integer
language plpgsql security definer set search_path = ''
as $$
declare v_count integer;
begin
  perform app_private.assert_job_secret('vencimentos', p_secret);
  update app_private.notification_log n set sent_at = now()
    where n.expense_id = any (p_expense_ids) and n.kind = p_kind and n.sent_at is null
      and n.sent_on = (now() at time zone 'America/Sao_Paulo')::date;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke all on function public.mark_due_alerts_sent(text, uuid[], text) from public;
grant execute on function public.mark_due_alerts_sent(text, uuid[], text) to anon, authenticated;
