-- Medição: avanço acumulado do serviço de um combinado; liberar uma medição vira uma despesa "a pagar".
alter table public.professional_agreements add constraint professional_agreements_id_work_key unique (id, work_id);

create table public.work_measurements (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  agreement_id uuid not null,
  measured_on date not null default (now() at time zone 'America/Sao_Paulo')::date,
  percent_cumulative smallint not null check (percent_cumulative between 1 and 100),
  amount_cents bigint not null check (amount_cents >= 0),
  note text check (note is null or length(note) <= 500),
  expense_id uuid,
  released_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  foreign key (agreement_id, work_id) references public.professional_agreements (id, work_id) on delete cascade,
  foreign key (expense_id, owner_id) references public.expenses (id, owner_id) on delete set null (expense_id),
  unique (agreement_id, percent_cumulative)
);
create index work_measurements_work_idx on public.work_measurements (work_id, agreement_id, percent_cumulative);
-- apagar uma despesa não varre a tabela de medições
create index work_measurements_expense_idx on public.work_measurements (expense_id) where expense_id is not null;

-- O acumulado só cresce: a nova medição precisa passar de todas as anteriores do combinado.
-- Não é security definer: roda com a RLS de quem grava (só o dono insere e enxerga as próprias linhas).
-- O lock por combinado serializa duas abas gravando ao mesmo tempo (a segunda já vê a primeira).
create function app_private.check_measurement_progress() returns trigger
language plpgsql set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('work_measurements:' || new.agreement_id::text, 0));
  if exists (
    select 1 from public.work_measurements m
    where m.agreement_id = new.agreement_id and m.percent_cumulative >= new.percent_cumulative
  ) then
    raise exception 'A medição precisa ter percentual maior que a anterior.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app_private.check_measurement_progress() from public, anon, authenticated;
create trigger work_measurements_progress before insert on public.work_measurements
  for each row execute function app_private.check_measurement_progress();

alter table public.work_measurements enable row level security;
create policy work_measurements_owner on public.work_measurements for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy work_measurements_viewer_select on public.work_measurements for select to authenticated
  using (app_private.is_work_viewer(work_id));
grant select, insert, update, delete on public.work_measurements to authenticated;
