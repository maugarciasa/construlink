-- Private, owner-scoped export snapshots; dashboards aggregate source books separately.
create table public.export_snapshots (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  actor_id uuid not null references auth.users(id) on delete restrict,
  snapshot_at timestamptz not null default now(),
  expires_at timestamptz,
  filters jsonb not null default '{}'::jsonb check (jsonb_typeof(filters) = 'object'),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  created_at timestamptz not null default now(),
  unique (work_id, id),
  check (expires_at is null or expires_at > snapshot_at)
);
create index export_snapshots_work_created_idx on public.export_snapshots (work_id, created_at desc, id);
create index export_snapshots_actor_expiry_idx on public.export_snapshots (work_id, actor_id, expires_at)
where expires_at is not null;
create trigger export_snapshots_immutable before update or delete on public.export_snapshots
for each row execute function public.prevent_financial_history_mutation();

alter table public.export_snapshots enable row level security;
create policy export_snapshots_owner_select on public.export_snapshots
for select to authenticated, construlink_finance_executor using (public.owns_work(work_id));
create policy export_snapshots_executor_insert on public.export_snapshots
for insert to construlink_finance_executor
with check (public.owns_work(work_id) and actor_id = (select public.current_actor_id()));
revoke all on table public.export_snapshots from public, anon, authenticated;
grant select on table public.export_snapshots to authenticated;
grant select, insert on table public.export_snapshots to construlink_finance_executor;
