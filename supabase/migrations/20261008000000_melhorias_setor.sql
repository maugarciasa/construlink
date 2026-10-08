-- Melhorias do setor: pago/a pagar e parcelas, previsão de término, acordos com
-- profissionais e compartilhamento somente leitura por convite.

alter table public.expenses
  add column paid boolean not null default true,
  add column due_on date,
  add column installment_group uuid,
  add column installment_number smallint,
  add column installment_count smallint,
  add constraint expenses_paid_due_check check (paid or due_on is not null),
  add constraint expenses_installment_check check (
    (installment_group is null and installment_number is null and installment_count is null)
    or (installment_group is not null and installment_number is not null and installment_count is not null
      and installment_number between 1 and installment_count)
  );
create index expenses_work_paid_due_idx on public.expenses (work_id, paid, due_on);

alter table public.works add column expected_end_on date;

create table public.professional_agreements (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  work_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 150),
  agreed_cents bigint not null check (agreed_cents >= 0),
  kind text not null check (kind in ('diaria', 'empreitada')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  unique (work_id, name)
);
alter table public.professional_agreements enable row level security;
create policy professional_agreements_owner on public.professional_agreements for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
grant select, insert, update, delete on public.professional_agreements to authenticated;
create trigger professional_agreements_updated_at before update on public.professional_agreements
  for each row execute function public.set_updated_at();

create table public.work_members (
  work_id uuid not null references public.works (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'viewer' check (role = 'viewer'),
  created_at timestamptz not null default now(),
  primary key (work_id, user_id)
);
create index work_members_user_idx on public.work_members (user_id);

create table public.work_invites (
  token uuid primary key default gen_random_uuid(),
  work_id uuid not null,
  owner_id uuid not null default auth.uid(),
  role text not null default 'viewer' check (role = 'viewer'),
  expires_at timestamptz not null default now() + interval '7 days',
  -- Sem FK: com "on delete set null" um convite usado voltaria a valer se a conta fosse apagada.
  accepted_by uuid,
  created_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade
);
create index work_invites_work_idx on public.work_invites (work_id);

-- A policy de membro em works não pode consultar work_members via RLS: a policy de
-- work_members consulta works e o Postgres acusaria recursão infinita. Esta função
-- (definer) só responde se o próprio usuário é membro da obra.
create schema if not exists app_private;
revoke all on schema app_private from public;
grant usage on schema app_private to authenticated;

create function app_private.is_work_member(p_work_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.work_members m
    where m.work_id = p_work_id and m.user_id = (select auth.uid())
  )
$$;
revoke all on function app_private.is_work_member(uuid) from public, anon;
grant execute on function app_private.is_work_member(uuid) to authenticated;

alter table public.work_members enable row level security;
create policy work_members_select on public.work_members for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.works w where w.id = work_members.work_id and w.owner_id = (select auth.uid()))
  );
create policy work_members_insert on public.work_members for insert to authenticated
  with check (exists (select 1 from public.works w where w.id = work_members.work_id and w.owner_id = (select auth.uid())));
create policy work_members_delete on public.work_members for delete to authenticated
  using (exists (select 1 from public.works w where w.id = work_members.work_id and w.owner_id = (select auth.uid())));
grant select, insert, delete on public.work_members to authenticated;

alter table public.work_invites enable row level security;
create policy work_invites_owner on public.work_invites for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
grant select, insert, delete on public.work_invites to authenticated;

-- Membro só lê (policies apenas FOR SELECT; escrita segue exigindo owner_id = auth.uid()).
create policy works_member_select on public.works for select to authenticated
  using (app_private.is_work_member(id));
do $$
declare t text;
begin
  foreach t in array array['categories', 'expenses', 'budget_items', 'professional_agreements'] loop
    execute format('create policy %I on public.%I for select to authenticated using (app_private.is_work_member(work_id))', t || '_member_select', t);
  end loop;
end $$;
create policy receipts_member_select on public.receipts for select to authenticated
  using (exists (
    select 1 from public.expenses e
    where e.id = receipts.expense_id and app_private.is_work_member(e.work_id)
  ));

-- Pasta do objeto: <ownerId>/<expenseId>/<arquivo>. Comparação em texto para não
-- quebrar com nomes que não sejam uuid. O nome não começa com "receipts_" de propósito.
create policy member_receipts_select on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and exists (
    select 1 from public.expenses e
    where e.id::text = (storage.foldername(name))[2]
      and e.owner_id::text = (storage.foldername(name))[1]
      and app_private.is_work_member(e.work_id)
  ));

create function public.accept_work_invite(p_token uuid) returns uuid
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
    on conflict do nothing;
  update public.work_invites set accepted_by = v_user where token = p_token;
  return v_invite.work_id;
end $$;
revoke all on function public.accept_work_invite(uuid) from public, anon;
grant execute on function public.accept_work_invite(uuid) to authenticated;

-- spent_cents continua somando tudo (pago + a pagar); colunas novas vão ao fim.
create or replace view public.work_category_totals with (security_invoker = true) as
select c.work_id, c.id as category_id, c.name, c.kind, c.position,
  coalesce((select sum(e.amount_cents) from public.expenses e where e.category_id = c.id), 0)::bigint as spent_cents,
  coalesce((select b.planned_cents from public.budget_items b where b.category_id = c.id), 0)::bigint as planned_cents,
  coalesce((select sum(e.amount_cents) from public.expenses e where e.category_id = c.id and e.paid), 0)::bigint as paid_cents,
  coalesce((select sum(e.amount_cents) from public.expenses e where e.category_id = c.id and not e.paid), 0)::bigint as pending_cents
from public.categories c;

create or replace view public.work_month_totals with (security_invoker = true) as
select work_id, date_trunc('month', occurred_on)::date as month,
  sum(amount_cents)::bigint as spent_cents, count(*)::int as expense_count,
  coalesce(sum(amount_cents) filter (where paid), 0)::bigint as paid_cents,
  coalesce(sum(amount_cents) filter (where not paid), 0)::bigint as pending_cents
from public.expenses
group by work_id, date_trunc('month', occurred_on);

grant select on public.work_category_totals, public.work_month_totals to authenticated;
