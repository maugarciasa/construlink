-- Idempotency and immutable audit records committed with each finance command.
create table public.command_requests (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  actor_id uuid not null references auth.users(id) on delete restrict,
  idempotency_key uuid not null,
  payload_hash bytea not null check (octet_length(payload_hash) = 32),
  command_type text not null check (command_type in ('record_expense', 'confirm_commitment', 'create_obligation', 'recognize', 'pay', 'advance', 'apply_credit', 'adjust', 'cancel', 'return', 'refund', 'reverse', 'transfer', 'fund', 'draw_loan', 'repay_loan')),
  command_version integer not null check (command_version > 0),
  finance_event_id uuid not null,
  result jsonb not null check (jsonb_typeof(result) = 'object'),
  created_at timestamptz not null default now(),
  unique (work_id, id),
  unique (work_id, actor_id, idempotency_key),
  constraint command_requests_event_work_fk foreign key (work_id, finance_event_id)
    references public.finance_events(work_id, id) on delete restrict
);
create index command_requests_event_idx on public.command_requests (work_id, finance_event_id, id);
create index command_requests_actor_created_idx on public.command_requests (work_id, actor_id, created_at desc, id);

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  finance_event_id uuid not null,
  actor_id uuid not null references auth.users(id) on delete restrict,
  command_type text not null check (command_type in ('record_expense', 'confirm_commitment', 'create_obligation', 'recognize', 'pay', 'advance', 'apply_credit', 'adjust', 'cancel', 'return', 'refund', 'reverse', 'transfer', 'fund', 'draw_loan', 'repay_loan')),
  source text not null default 'app' check (source in ('app', 'import', 'system')),
  reason text not null check (length(btrim(reason)) between 1 and 1000),
  before_values jsonb not null default '{}'::jsonb check (jsonb_typeof(before_values) = 'object'),
  after_values jsonb not null default '{}'::jsonb check (jsonb_typeof(after_values) = 'object'),
  created_at timestamptz not null default now(),
  unique (work_id, id),
  constraint audit_log_event_work_fk foreign key (work_id, finance_event_id)
    references public.finance_events(work_id, id) on delete restrict
);
create index audit_log_work_created_idx on public.audit_log (work_id, created_at desc, id);
create index audit_log_event_idx on public.audit_log (work_id, finance_event_id, id);
create index audit_log_actor_idx on public.audit_log (work_id, actor_id, created_at desc, id);

create trigger command_requests_immutable before update or delete on public.command_requests
for each row execute function public.prevent_financial_history_mutation();
create trigger audit_log_immutable before update or delete on public.audit_log
for each row execute function public.prevent_financial_history_mutation();

alter table public.command_requests enable row level security;
alter table public.audit_log enable row level security;
create policy command_requests_owner_select on public.command_requests
for select to authenticated, construlink_finance_executor using (public.owns_work(work_id));
create policy command_requests_executor_insert on public.command_requests
for insert to construlink_finance_executor
with check (public.owns_work(work_id) and actor_id = (select public.current_actor_id()));
create policy audit_log_owner_select on public.audit_log
for select to authenticated, construlink_finance_executor using (public.owns_work(work_id));
create policy audit_log_executor_insert on public.audit_log
for insert to construlink_finance_executor
with check (public.owns_work(work_id) and actor_id = (select public.current_actor_id()) and exists (
  select 1 from public.finance_events as e
  where e.work_id = audit_log.work_id and e.id = audit_log.finance_event_id
    and e.actor_id = (select public.current_actor_id())
));
revoke all on table public.command_requests, public.audit_log from public, anon, authenticated;
grant select on table public.command_requests, public.audit_log to authenticated;
grant select, insert on table public.command_requests, public.audit_log to construlink_finance_executor;
