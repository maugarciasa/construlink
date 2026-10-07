-- Construlink simples: controle pessoal de gastos de obra.

create function public.set_updated_at() returns trigger
language plpgsql set search_path = ''
as $$ begin new.updated_at = now(); return new; end $$;

create table public.works (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 80),
  kind text not null check (kind in ('material', 'labor', 'other')),
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  unique (work_id, name),
  unique (id, work_id),
  unique (id, owner_id)
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  category_id uuid not null,
  occurred_on date not null default current_date,
  amount_cents bigint not null check (amount_cents > 0),
  description text not null check (length(btrim(description)) between 1 and 200),
  counterparty text check (counterparty is null or length(counterparty) <= 150),
  notes text check (notes is null or length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  foreign key (category_id, work_id) references public.categories (id, work_id) on delete restrict,
  unique (id, owner_id)
);
create index expenses_work_date_idx on public.expenses (work_id, occurred_on desc);
create index expenses_work_category_idx on public.expenses (work_id, category_id);

create table public.budget_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  category_id uuid not null,
  planned_cents bigint not null check (planned_cents >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  foreign key (category_id, work_id) references public.categories (id, work_id) on delete cascade,
  unique (work_id, category_id)
);

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  expense_id uuid not null,
  storage_path text not null,
  mime_type text not null,
  size_bytes int not null check (size_bytes > 0),
  created_at timestamptz not null default now(),
  foreign key (expense_id, owner_id) references public.expenses (id, owner_id) on delete cascade
);
create index receipts_expense_idx on public.receipts (expense_id);

do $$
declare t text;
begin
  foreach t in array array['works', 'categories', 'expenses', 'budget_items', 'receipts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', t || '_owner', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
  foreach t in array array['works', 'categories', 'expenses', 'budget_items'] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated_at', t);
  end loop;
end $$;

create view public.work_category_totals with (security_invoker = true) as
select c.work_id, c.id as category_id, c.name, c.kind, c.position,
  coalesce((select sum(e.amount_cents) from public.expenses e where e.category_id = c.id), 0)::bigint as spent_cents,
  coalesce((select b.planned_cents from public.budget_items b where b.category_id = c.id), 0)::bigint as planned_cents
from public.categories c;

create view public.work_month_totals with (security_invoker = true) as
select work_id, date_trunc('month', occurred_on)::date as month,
  sum(amount_cents)::bigint as spent_cents, count(*)::int as expense_count
from public.expenses
group by work_id, date_trunc('month', occurred_on);

grant select on public.work_category_totals, public.work_month_totals to authenticated;

insert into storage.buckets (id, name, public) values ('receipts', 'receipts', false);

create policy receipts_select on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy receipts_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy receipts_update on storage.objects for update to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy receipts_delete on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
