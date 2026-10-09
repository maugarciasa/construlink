-- Alerta de vencimento (Web Push). O disparo diário vem de fora (cron do host) sem sessão de usuário:
-- as duas funções públicas só respondem a quem prova conhecer o segredo do job.

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  endpoint text not null check (endpoint like 'https://%' and length(endpoint) <= 2000),
  p256dh text not null check (length(p256dh) between 20 and 200),
  auth text not null check (length(auth) between 8 and 100),
  created_at timestamptz not null default now(),
  unique (user_id, endpoint)
);
alter table public.push_subscriptions enable row level security;
create policy push_subscriptions_owner on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, delete on public.push_subscriptions to authenticated;

create table public.notification_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade default auth.uid(),
  enabled boolean not null default true,
  days_before smallint not null default 3 check (days_before between 0 and 14),
  updated_at timestamptz not null default now()
);
alter table public.notification_prefs enable row level security;
create policy notification_prefs_owner on public.notification_prefs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update on public.notification_prefs to authenticated;
create trigger notification_prefs_updated_at before update on public.notification_prefs
  for each row execute function public.set_updated_at();

-- Quem já foi avisado de quê, por dia. Ninguém lê nem escreve pela API.
create table app_private.notification_log (
  expense_id uuid not null references public.expenses (id) on delete cascade,
  kind text not null check (kind in ('antes', 'hoje', 'vencida')),
  sent_on date not null,
  primary key (expense_id, kind, sent_on)
);
alter table app_private.notification_log enable row level security;
revoke all on app_private.notification_log from public, anon, authenticated;

-- SHA-256 (hex) do segredo de cada job. O dono grava a linha depois do deploy (docs/operations/deploy.md).
create table app_private.job_secrets (
  name text primary key,
  secret_sha256 text not null check (secret_sha256 ~ '^[0-9a-f]{64}$')
);
alter table app_private.job_secrets enable row level security;
revoke all on app_private.job_secrets from public, anon, authenticated;

create function app_private.assert_job_secret(p_name text, p_secret text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_secret is null or length(p_secret) < 16 or not exists (
    select 1 from app_private.job_secrets j
    where j.name = p_name and j.secret_sha256 = encode(sha256(convert_to(p_secret, 'UTF8')), 'hex')
  ) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
end $$;
revoke all on function app_private.assert_job_secret(text, text) from public, anon, authenticated;

-- Escolhe, marca como avisado e devolve o que enviar. "Marcar" e "devolver" acontecem na mesma
-- transação: uma segunda chamada no mesmo dia não encontra nada novo.
create function public.claim_due_alerts(p_secret text)
returns table (o_user_id uuid, o_work_id uuid, o_work_name text, o_kind text, o_count integer, o_total_cents bigint, o_endpoints jsonb, o_days_before smallint)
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
    c.days_before
  from candidates c
  join fresh f on f.expense_id = c.id and f.kind = c.kind
  join public.works w on w.id = c.work_id
  group by c.owner_id, c.work_id, w.name, c.kind, c.days_before;
end $$;
revoke all on function public.claim_due_alerts(text) from public;
grant execute on function public.claim_due_alerts(text) to anon, authenticated;

create function public.drop_dead_subscriptions(p_secret text, p_endpoints text[]) returns integer
language plpgsql security definer set search_path = ''
as $$
declare v_count integer;
begin
  perform app_private.assert_job_secret('vencimentos', p_secret);
  delete from public.push_subscriptions where endpoint = any (p_endpoints);
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke all on function public.drop_dead_subscriptions(text, text[]) from public;
grant execute on function public.drop_dead_subscriptions(text, text[]) to anon, authenticated;
