-- Normalized finance books. User clients are read-only; transactional writes
-- are reserved for the non-login, non-bypass executor used by Task 7 commands.
do $$
declare
  v_executor record;
begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'construlink_finance_executor') then
    create role construlink_finance_executor nologin nosuperuser nocreatedb nocreaterole noreplication noinherit nobypassrls;
  else
    select rolsuper, rolcreaterole, rolcreatedb, rolcanlogin, rolreplication, rolinherit, rolbypassrls
    into v_executor from pg_catalog.pg_roles where rolname = 'construlink_finance_executor';
    if v_executor.rolsuper or v_executor.rolcreaterole or v_executor.rolcreatedb
       or v_executor.rolcanlogin or v_executor.rolreplication or v_executor.rolinherit or v_executor.rolbypassrls then
      raise exception 'pre-existing construlink_finance_executor role does not have the required least-privilege flags';
    end if;
  end if;
end;
$$;
create schema if not exists app_private authorization postgres;
revoke all on schema app_private from public, anon, authenticated;
grant usage on schema app_private to construlink_finance_executor;
grant usage on schema public to construlink_finance_executor;
create function public.current_actor_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid();
$$;
revoke all on function public.current_actor_id() from public, anon;
grant execute on function public.current_actor_id() to construlink_finance_executor;
grant execute on function public.owns_work(uuid) to construlink_finance_executor;
grant select on public.works to construlink_finance_executor;
create policy works_finance_executor_select on public.works
for select to construlink_finance_executor using (owner_id = (select public.current_actor_id()));

create policy stages_finance_executor_select on public.stages
for select to construlink_finance_executor using (public.owns_work(work_id));
create policy categories_finance_executor_select on public.categories
for select to construlink_finance_executor using (public.owns_work(work_id));
create policy environments_finance_executor_select on public.environments
for select to construlink_finance_executor using (public.owns_work(work_id));
create policy scope_items_finance_executor_select on public.scope_items
for select to construlink_finance_executor using (public.owns_work(work_id));
create policy budget_versions_finance_executor_select on public.budget_versions
for select to construlink_finance_executor using (public.owns_work(work_id));
create policy budget_lines_finance_executor_select on public.budget_lines
for select to construlink_finance_executor using (public.owns_work(work_id));
grant select on public.stages, public.categories, public.environments, public.scope_items,
  public.budget_versions, public.budget_lines to construlink_finance_executor;

create table public.counterparties (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 160),
  tax_identifier text check (tax_identifier is null or length(btrim(tax_identifier)) between 5 and 32),
  notes text check (notes is null or length(notes) <= 2000),
  archived_at timestamptz,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  unique (work_id, id)
);
create unique index counterparties_work_tax_identifier_idx on public.counterparties (work_id, tax_identifier)
where tax_identifier is not null;
create index counterparties_work_name_idx on public.counterparties (work_id, name, id);
create trigger counterparties_touch_updated_at before update on public.counterparties
for each row execute function public.set_updated_at();

create table public.financial_accounts (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 120),
  account_type text not null check (account_type in ('checking', 'savings', 'cash', 'credit_card', 'other')),
  institution text check (institution is null or length(institution) <= 120),
  identifier_suffix text check (identifier_suffix is null or length(identifier_suffix) <= 8),
  currency char(3) not null default 'BRL' check (currency = 'BRL'),
  archived_at timestamptz,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  unique (work_id, id),
  unique (work_id, name)
);
create index financial_accounts_work_idx on public.financial_accounts (work_id, archived_at, id);
create trigger financial_accounts_touch_updated_at before update on public.financial_accounts
for each row execute function public.set_updated_at();

create table public.funding_sources (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 120),
  source_type text not null check (source_type in ('own', 'gift', 'loan', 'other')),
  counterparty_id uuid,
  archived_at timestamptz,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  unique (work_id, id),
  constraint funding_sources_counterparty_work_fk foreign key (work_id, counterparty_id)
    references public.counterparties(work_id, id) on delete restrict
);
create index funding_sources_work_type_idx on public.funding_sources (work_id, source_type, id);
create index funding_sources_counterparty_idx on public.funding_sources (work_id, counterparty_id) where counterparty_id is not null;
create trigger funding_sources_touch_updated_at before update on public.funding_sources
for each row execute function public.set_updated_at();

create table public.operations (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  counterparty_id uuid,
  description text not null check (length(btrim(description)) between 1 and 300),
  cost_domain text not null default 'construction' check (cost_domain in ('construction', 'land', 'documentation', 'financing', 'other')),
  status text not null default 'draft' check (status in ('draft', 'confirmed', 'closed', 'cancelled')),
  freight_cents bigint not null default 0 check (freight_cents >= 0),
  discount_cents bigint not null default 0 check (discount_cents >= 0),
  confirmed_total_cents bigint check (confirmed_total_cents is null or confirmed_total_cents >= 0),
  expected_on date,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  unique (work_id, id),
  constraint operations_counterparty_work_fk foreign key (work_id, counterparty_id)
    references public.counterparties(work_id, id) on delete restrict,
  check (confirmed_total_cents is null or confirmed_total_cents >= discount_cents)
);
create index operations_work_status_idx on public.operations (work_id, status, created_at desc, id);
create index operations_counterparty_idx on public.operations (work_id, counterparty_id, id) where counterparty_id is not null;
create trigger operations_touch_updated_at before update on public.operations
for each row execute function public.set_updated_at();

create table public.operation_items (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  operation_id uuid not null,
  scope_item_id uuid,
  description text not null check (length(btrim(description)) between 1 and 300),
  item_type text not null check (item_type in ('material', 'labor', 'service', 'land', 'documentation', 'financing', 'other')),
  quantity numeric(18,6) not null check (quantity > 0),
  unit text not null check (length(btrim(unit)) between 1 and 32),
  unit_price numeric(18,6) not null check (unit_price >= 0),
  line_total_cents bigint generated always as (round(quantity * unit_price * 100)::bigint) stored,
  notes text check (notes is null or length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  unique (work_id, id),
  constraint operation_items_operation_work_fk foreign key (work_id, operation_id)
    references public.operations(work_id, id) on delete restrict,
  constraint operation_items_scope_work_fk foreign key (work_id, scope_item_id)
    references public.scope_items(work_id, id) on delete restrict
);
create index operation_items_work_operation_idx on public.operation_items (work_id, operation_id, id);
create index operation_items_work_scope_idx on public.operation_items (work_id, scope_item_id, operation_id) where scope_item_id is not null;
create trigger operation_items_touch_updated_at before update on public.operation_items
for each row execute function public.set_updated_at();

create table public.finance_events (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  actor_id uuid not null references auth.users(id) on delete restrict,
  type text not null check (type in ('record_expense', 'confirm_commitment', 'create_obligation', 'recognize', 'pay', 'advance', 'apply_credit', 'adjust', 'cancel', 'return', 'refund', 'reverse', 'transfer', 'fund', 'draw_loan', 'repay_loan')),
  occurred_on date not null,
  recorded_at timestamptz not null default now(),
  reason text not null check (length(btrim(reason)) between 1 and 1000),
  source_event_id uuid,
  idempotency_key uuid not null,
  command_version integer not null check (command_version > 0),
  unique (work_id, id),
  unique (work_id, actor_id, idempotency_key),
  constraint finance_events_source_work_fk foreign key (work_id, source_event_id)
    references public.finance_events(work_id, id) on delete restrict
);
create index finance_events_work_occurred_idx on public.finance_events (work_id, occurred_on desc, id);
create index finance_events_actor_idx on public.finance_events (work_id, actor_id, recorded_at desc, id);
create index finance_events_source_idx on public.finance_events (work_id, source_event_id) where source_event_id is not null;

create table public.commitment_effects (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  finance_event_id uuid not null,
  operation_item_id uuid not null,
  quantity_delta numeric(18,6) not null,
  amount_delta_cents bigint not null check (amount_delta_cents <> 0),
  occurred_on date not null,
  created_at timestamptz not null default now(),
  unique (work_id, id),
  constraint commitment_effects_event_work_fk foreign key (work_id, finance_event_id)
    references public.finance_events(work_id, id) on delete restrict,
  constraint commitment_effects_item_work_fk foreign key (work_id, operation_item_id)
    references public.operation_items(work_id, id) on delete restrict,
  check (quantity_delta <> 0)
);
create index commitment_effects_work_occurred_idx on public.commitment_effects (work_id, occurred_on, id);
create index commitment_effects_item_idx on public.commitment_effects (work_id, operation_item_id, occurred_on, id);
create index commitment_effects_event_idx on public.commitment_effects (work_id, finance_event_id, id);

create table public.recognition_effects (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  finance_event_id uuid not null,
  operation_item_id uuid not null,
  quantity_delta numeric(18,6) not null,
  amount_delta_cents bigint not null check (amount_delta_cents <> 0),
  occurred_on date not null,
  created_at timestamptz not null default now(),
  unique (work_id, id),
  constraint recognition_effects_event_work_fk foreign key (work_id, finance_event_id)
    references public.finance_events(work_id, id) on delete restrict,
  constraint recognition_effects_item_work_fk foreign key (work_id, operation_item_id)
    references public.operation_items(work_id, id) on delete restrict,
  check (quantity_delta <> 0)
);
create index recognition_effects_work_occurred_idx on public.recognition_effects (work_id, occurred_on, id);
create index recognition_effects_item_idx on public.recognition_effects (work_id, operation_item_id, occurred_on, id);
create index recognition_effects_event_idx on public.recognition_effects (work_id, finance_event_id, id);

create table public.loans (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  counterparty_id uuid not null,
  funding_source_id uuid,
  name text not null check (length(btrim(name)) between 1 and 160),
  contracted_principal_cents bigint not null check (contracted_principal_cents > 0),
  contracted_on date,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  unique (work_id, id),
  constraint loans_counterparty_work_fk foreign key (work_id, counterparty_id)
    references public.counterparties(work_id, id) on delete restrict,
  constraint loans_funding_source_work_fk foreign key (work_id, funding_source_id)
    references public.funding_sources(work_id, id) on delete restrict
);
create index loans_work_created_idx on public.loans (work_id, created_at desc, id);
create index loans_counterparty_idx on public.loans (work_id, counterparty_id, id);
create index loans_funding_source_idx on public.loans (work_id, funding_source_id) where funding_source_id is not null;

create table public.obligations (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  operation_id uuid,
  loan_id uuid,
  counterparty_id uuid not null,
  obligation_type text not null check (obligation_type in ('commercial', 'loan_principal', 'loan_fee', 'other')),
  description text not null check (length(btrim(description)) between 1 and 300),
  original_amount_cents bigint not null check (original_amount_cents > 0),
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  unique (work_id, id),
  constraint obligations_operation_work_fk foreign key (work_id, operation_id)
    references public.operations(work_id, id) on delete restrict,
  constraint obligations_loan_work_fk foreign key (work_id, loan_id)
    references public.loans(work_id, id) on delete restrict,
  constraint obligations_counterparty_work_fk foreign key (work_id, counterparty_id)
    references public.counterparties(work_id, id) on delete restrict,
  check ((operation_id is not null) <> (loan_id is not null)),
  check ((obligation_type = 'loan_principal' or obligation_type = 'loan_fee') = (loan_id is not null))
);
create index obligations_work_counterparty_idx on public.obligations (work_id, counterparty_id, id);
create index obligations_work_operation_idx on public.obligations (work_id, operation_id, id) where operation_id is not null;
create index obligations_work_loan_idx on public.obligations (work_id, loan_id, id) where loan_id is not null;

create table public.installments (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  obligation_id uuid not null,
  installment_number integer not null check (installment_number > 0),
  due_on date not null,
  original_amount_cents bigint not null check (original_amount_cents > 0),
  created_at timestamptz not null default now(),
  unique (work_id, id),
  unique (work_id, obligation_id, installment_number),
  constraint installments_obligation_work_fk foreign key (work_id, obligation_id)
    references public.obligations(work_id, id) on delete restrict
);
create index installments_work_due_idx on public.installments (work_id, due_on, id);
create index installments_obligation_idx on public.installments (work_id, obligation_id, installment_number, id);

create table public.installment_adjustments (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  installment_id uuid not null,
  finance_event_id uuid not null,
  amount_delta_cents bigint,
  new_due_on date,
  reason text not null check (length(btrim(reason)) between 1 and 500),
  created_at timestamptz not null default now(),
  unique (work_id, id),
  constraint installment_adjustments_installment_work_fk foreign key (work_id, installment_id)
    references public.installments(work_id, id) on delete restrict,
  constraint installment_adjustments_event_work_fk foreign key (work_id, finance_event_id)
    references public.finance_events(work_id, id) on delete restrict,
  check ((amount_delta_cents is not null and amount_delta_cents <> 0) or new_due_on is not null)
);
create index installment_adjustments_installment_idx on public.installment_adjustments (work_id, installment_id, created_at, id);
create index installment_adjustments_event_idx on public.installment_adjustments (work_id, finance_event_id, id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  finance_event_id uuid not null,
  counterparty_id uuid not null,
  source_kind text not null check (source_kind in ('cash', 'bank_direct')),
  financial_account_id uuid,
  paid_on date not null,
  amount_cents bigint not null check (amount_cents > 0),
  reference text check (reference is null or length(reference) <= 160),
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  unique (work_id, id),
  constraint payments_event_work_fk foreign key (work_id, finance_event_id)
    references public.finance_events(work_id, id) on delete restrict,
  constraint payments_counterparty_work_fk foreign key (work_id, counterparty_id)
    references public.counterparties(work_id, id) on delete restrict,
  constraint payments_account_work_fk foreign key (work_id, financial_account_id)
    references public.financial_accounts(work_id, id) on delete restrict,
  check ((source_kind = 'cash' and financial_account_id is not null)
      or (source_kind = 'bank_direct' and financial_account_id is null))
);
create index payments_work_paid_idx on public.payments (work_id, paid_on desc, id);
create index payments_counterparty_idx on public.payments (work_id, counterparty_id, paid_on desc, id);
create index payments_event_idx on public.payments (work_id, finance_event_id, id);
create index payments_account_idx on public.payments (work_id, financial_account_id, paid_on desc, id) where financial_account_id is not null;

create table public.supplier_credit_effects (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  finance_event_id uuid not null,
  counterparty_id uuid not null,
  payment_id uuid,
  source_effect_id uuid,
  effect_type text not null check (effect_type in ('grant', 'apply', 'refund', 'writeoff', 'reverse')),
  delta_cents bigint not null check (delta_cents <> 0),
  reason text not null check (length(btrim(reason)) between 1 and 500),
  created_at timestamptz not null default now(),
  unique (work_id, id),
  constraint supplier_credit_event_work_fk foreign key (work_id, finance_event_id)
    references public.finance_events(work_id, id) on delete restrict,
  constraint supplier_credit_counterparty_work_fk foreign key (work_id, counterparty_id)
    references public.counterparties(work_id, id) on delete restrict,
  constraint supplier_credit_payment_work_fk foreign key (work_id, payment_id)
    references public.payments(work_id, id) on delete restrict,
  constraint supplier_credit_source_work_fk foreign key (work_id, source_effect_id)
    references public.supplier_credit_effects(work_id, id) on delete restrict,
  check ((payment_id is not null) <> (source_effect_id is not null))
);
create index supplier_credit_counterparty_idx on public.supplier_credit_effects (work_id, counterparty_id, created_at, id);
create index supplier_credit_event_idx on public.supplier_credit_effects (work_id, finance_event_id, id);
create index supplier_credit_payment_idx on public.supplier_credit_effects (work_id, payment_id, id) where payment_id is not null;
create index supplier_credit_source_idx on public.supplier_credit_effects (work_id, source_effect_id, id) where source_effect_id is not null;

create table public.payment_allocations (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  finance_event_id uuid not null,
  installment_id uuid not null,
  payment_id uuid,
  credit_effect_id uuid,
  amount_cents bigint not null check (amount_cents <> 0),
  created_at timestamptz not null default now(),
  unique (work_id, id),
  constraint payment_allocations_event_work_fk foreign key (work_id, finance_event_id)
    references public.finance_events(work_id, id) on delete restrict,
  constraint payment_allocations_installment_work_fk foreign key (work_id, installment_id)
    references public.installments(work_id, id) on delete restrict,
  constraint payment_allocations_payment_work_fk foreign key (work_id, payment_id)
    references public.payments(work_id, id) on delete restrict,
  constraint payment_allocations_credit_work_fk foreign key (work_id, credit_effect_id)
    references public.supplier_credit_effects(work_id, id) on delete restrict,
  check ((payment_id is not null) <> (credit_effect_id is not null))
);
create index payment_allocations_installment_idx on public.payment_allocations (work_id, installment_id, created_at, id);
create index payment_allocations_payment_idx on public.payment_allocations (work_id, payment_id, id) where payment_id is not null;
create index payment_allocations_credit_idx on public.payment_allocations (work_id, credit_effect_id, id) where credit_effect_id is not null;
create index payment_allocations_event_idx on public.payment_allocations (work_id, finance_event_id, id);

create table public.cash_entries (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  finance_event_id uuid not null,
  financial_account_id uuid not null,
  entry_type text not null check (entry_type in ('opening', 'payment', 'refund', 'funding', 'loan_disbursement', 'loan_repayment', 'transfer')),
  amount_cents bigint not null check (amount_cents <> 0),
  payment_id uuid,
  funding_source_id uuid,
  loan_id uuid,
  transfer_key uuid,
  occurred_on date not null,
  created_at timestamptz not null default now(),
  unique (work_id, id),
  constraint cash_entries_event_work_fk foreign key (work_id, finance_event_id)
    references public.finance_events(work_id, id) on delete restrict,
  constraint cash_entries_account_work_fk foreign key (work_id, financial_account_id)
    references public.financial_accounts(work_id, id) on delete restrict,
  constraint cash_entries_payment_work_fk foreign key (work_id, payment_id)
    references public.payments(work_id, id) on delete restrict,
  constraint cash_entries_source_work_fk foreign key (work_id, funding_source_id)
    references public.funding_sources(work_id, id) on delete restrict,
  constraint cash_entries_loan_work_fk foreign key (work_id, loan_id)
    references public.loans(work_id, id) on delete restrict,
  check (
    (entry_type = 'opening' and payment_id is null and funding_source_id is null and loan_id is null and transfer_key is null)
    or (entry_type in ('payment','refund') and payment_id is not null and funding_source_id is null and loan_id is null and transfer_key is null)
    or (entry_type = 'funding' and payment_id is null and funding_source_id is not null and loan_id is null and transfer_key is null)
    or (entry_type in ('loan_disbursement','loan_repayment') and payment_id is null and funding_source_id is null and loan_id is not null and transfer_key is null)
    or (entry_type = 'transfer' and payment_id is null and funding_source_id is null and loan_id is null and transfer_key is not null)
  )
);
create index cash_entries_work_date_idx on public.cash_entries (work_id, occurred_on desc, id);
create index cash_entries_account_date_idx on public.cash_entries (work_id, financial_account_id, occurred_on desc, id);
create index cash_entries_event_idx on public.cash_entries (work_id, finance_event_id, id);
create index cash_entries_payment_idx on public.cash_entries (work_id, payment_id, id) where payment_id is not null;
create index cash_entries_source_idx on public.cash_entries (work_id, funding_source_id, id) where funding_source_id is not null;
create index cash_entries_loan_idx on public.cash_entries (work_id, loan_id, id) where loan_id is not null;
create unique index cash_entries_transfer_leg_idx on public.cash_entries (work_id, transfer_key, financial_account_id)
where transfer_key is not null;

create table public.loan_effects (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  finance_event_id uuid not null,
  loan_id uuid not null,
  effect_type text not null check (effect_type in ('disbursement', 'principal_repayment', 'adjustment')),
  delta_cents bigint not null check (delta_cents <> 0),
  occurred_on date not null,
  created_at timestamptz not null default now(),
  unique (work_id, id),
  constraint loan_effects_event_work_fk foreign key (work_id, finance_event_id)
    references public.finance_events(work_id, id) on delete restrict,
  constraint loan_effects_loan_work_fk foreign key (work_id, loan_id)
    references public.loans(work_id, id) on delete restrict
);
create index loan_effects_work_date_idx on public.loan_effects (work_id, occurred_on desc, id);
create index loan_effects_loan_idx on public.loan_effects (work_id, loan_id, occurred_on, id);
create index loan_effects_event_idx on public.loan_effects (work_id, finance_event_id, id);

create function public.validate_transfer_pair()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_count bigint;
  v_accounts bigint;
  v_total numeric;
begin
  if new.entry_type <> 'transfer' then return new; end if;
  select count(*), count(distinct c.financial_account_id), coalesce(sum(c.amount_cents), 0)
  into v_count, v_accounts, v_total
  from public.cash_entries as c
  where c.work_id = new.work_id and c.transfer_key = new.transfer_key;
  if v_count <> 2 or v_accounts <> 2 or v_total <> 0 then
    raise exception using errcode = '23514', message = 'cash transfer requires two equal and opposite account entries';
  end if;
  return new;
end;
$$;
revoke all on function public.validate_transfer_pair() from public, anon, authenticated;
create constraint trigger cash_entries_transfer_pair
after insert on public.cash_entries deferrable initially deferred
for each row execute function public.validate_transfer_pair();

create function public.prevent_financial_history_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception using errcode = '23514', message = 'financial history is append-only; record a compensating event';
end;
$$;
revoke all on function public.prevent_financial_history_mutation() from public, anon, authenticated;

create function public.guard_operation_draft()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception using errcode = '23514', message = 'operations must start as drafts';
    end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception using errcode = '23514', message = 'confirmed operations cannot be deleted';
    end if;
    return old;
  end if;
  if (new.id, new.work_id, new.created_by, new.created_at)
       is distinct from (old.id, old.work_id, old.created_by, old.created_at) then
    raise exception using errcode = '23514', message = 'only draft operations can be edited or confirmed';
  end if;
  if old.status = 'draft' then
    if new.status not in ('draft', 'confirmed') then
      raise exception using errcode = '23514', message = 'draft operations can only be confirmed';
    end if;
    return new;
  end if;
  if old.status = 'confirmed'
     and new.status in ('closed', 'cancelled')
     and current_user = 'construlink_finance_executor'
     and current_setting('construlink.operation_transition', true) = 'on'
     and (to_jsonb(new) - array['status','version','updated_at'])
         = (to_jsonb(old) - array['status','version','updated_at']) then
    return new;
  end if;
  raise exception using errcode = '23514', message = 'confirmed operation closure or cancellation requires the finance command';
end;
$$;
revoke all on function public.guard_operation_draft() from public, anon, authenticated;
create trigger operations_draft_guard before insert or update or delete on public.operations
for each row execute function public.guard_operation_draft();

create function public.guard_operation_item_draft()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_work_id uuid;
  v_operation_id uuid;
  v_status text;
begin
  if tg_op = 'DELETE' then
    v_work_id := old.work_id;
    v_operation_id := old.operation_id;
  else
    v_work_id := new.work_id;
    v_operation_id := new.operation_id;
  end if;
  select o.status into v_status
  from public.operations as o
  where o.work_id = v_work_id and o.id = v_operation_id
  for update;
  if v_status is distinct from 'draft' then
    raise exception using errcode = '23514', message = 'only draft operations can contain editable items';
  end if;
  if tg_op = 'UPDATE' and (new.id, new.work_id, new.operation_id, new.created_by, new.created_at)
       is distinct from (old.id, old.work_id, old.operation_id, old.created_by, old.created_at) then
    raise exception using errcode = '23514', message = 'operation item identity is immutable';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.guard_operation_item_draft() from public, anon, authenticated;
create trigger operation_items_draft_guard before insert or update or delete on public.operation_items
for each row execute function public.guard_operation_item_draft();

create trigger finance_events_immutable before update or delete on public.finance_events
for each row execute function public.prevent_financial_history_mutation();
create trigger commitment_effects_immutable before update or delete on public.commitment_effects
for each row execute function public.prevent_financial_history_mutation();
create trigger recognition_effects_immutable before update or delete on public.recognition_effects
for each row execute function public.prevent_financial_history_mutation();
create trigger obligations_immutable before update or delete on public.obligations
for each row execute function public.prevent_financial_history_mutation();
create trigger installments_immutable before update or delete on public.installments
for each row execute function public.prevent_financial_history_mutation();
create trigger installment_adjustments_immutable before update or delete on public.installment_adjustments
for each row execute function public.prevent_financial_history_mutation();
create trigger payments_immutable before update or delete on public.payments
for each row execute function public.prevent_financial_history_mutation();
create trigger payment_allocations_immutable before update or delete on public.payment_allocations
for each row execute function public.prevent_financial_history_mutation();
create trigger supplier_credit_effects_immutable before update or delete on public.supplier_credit_effects
for each row execute function public.prevent_financial_history_mutation();
create trigger cash_entries_immutable before update or delete on public.cash_entries
for each row execute function public.prevent_financial_history_mutation();
create trigger loan_effects_immutable before update or delete on public.loan_effects
for each row execute function public.prevent_financial_history_mutation();

do $$
declare
  v_table text;
  v_financial_tables text[] := array[
    'counterparties', 'financial_accounts', 'funding_sources', 'operations', 'operation_items',
    'finance_events', 'commitment_effects', 'recognition_effects', 'loans', 'loan_effects',
    'obligations', 'installments', 'installment_adjustments', 'payments', 'supplier_credit_effects',
    'payment_allocations', 'cash_entries'
  ];
  v_with_check text;
begin
  foreach v_table in array v_financial_tables loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format(
      'create policy %I on public.%I for select to authenticated, construlink_finance_executor using (public.owns_work(work_id))',
      v_table || '_owner_select', v_table
    );
    if v_table in ('finance_events') then
      v_with_check := 'public.owns_work(work_id) and actor_id = (select public.current_actor_id())';
    elsif v_table in ('commitment_effects','recognition_effects','installment_adjustments','supplier_credit_effects','payment_allocations','cash_entries','loan_effects') then
      v_with_check := 'public.owns_work(work_id) and exists (select 1 from public.finance_events as e where e.work_id = ' || quote_ident(v_table) || '.work_id and e.id = ' || quote_ident(v_table) || '.finance_event_id and e.actor_id = (select public.current_actor_id()))';
    elsif v_table in ('counterparties','financial_accounts','funding_sources','operations','operation_items','loans','obligations','payments') then
      v_with_check := 'public.owns_work(work_id) and created_by = (select public.current_actor_id())';
    else
      v_with_check := 'public.owns_work(work_id)';
    end if;
    if v_table not in ('operations', 'operation_items') then
      execute format('create policy %I on public.%I for insert to construlink_finance_executor with check (%s)',
        v_table || '_executor_insert', v_table, v_with_check);
    end if;
    execute format('revoke all on table public.%I from public, anon, authenticated', v_table);
    execute format('grant select on table public.%I to authenticated', v_table);
    execute format('grant select, insert on table public.%I to construlink_finance_executor', v_table);
  end loop;
end;
$$;

create policy operations_executor_insert on public.operations for insert to construlink_finance_executor
with check (public.owns_work(work_id) and created_by = (select public.current_actor_id()) and status = 'draft');
create policy operations_executor_update on public.operations for update to construlink_finance_executor
using (public.owns_work(work_id))
with check (public.owns_work(work_id));
create policy operations_executor_delete on public.operations for delete to construlink_finance_executor
using (public.owns_work(work_id) and status = 'draft');
create policy operation_items_executor_insert on public.operation_items for insert to construlink_finance_executor
with check (public.owns_work(work_id) and created_by = (select public.current_actor_id()) and exists (
  select 1 from public.operations as o where o.work_id = operation_items.work_id
    and o.id = operation_items.operation_id and o.status = 'draft'
));
create policy operation_items_executor_update on public.operation_items for update to construlink_finance_executor
using (public.owns_work(work_id) and exists (
  select 1 from public.operations as o where o.work_id = operation_items.work_id
    and o.id = operation_items.operation_id and o.status = 'draft'
))
with check (public.owns_work(work_id) and exists (
  select 1 from public.operations as o where o.work_id = operation_items.work_id
    and o.id = operation_items.operation_id and o.status = 'draft'
));
create policy operation_items_executor_delete on public.operation_items for delete to construlink_finance_executor
using (public.owns_work(work_id) and exists (
  select 1 from public.operations as o where o.work_id = operation_items.work_id
    and o.id = operation_items.operation_id and o.status = 'draft'
));
grant update, delete on public.operations, public.operation_items to construlink_finance_executor;
