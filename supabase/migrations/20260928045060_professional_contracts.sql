-- Professional records reuse the existing finance command log. Approval calls
-- record_expense inside this transaction, so recognition and the payable are atomic.
create table public.professional_profiles (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  counterparty_id uuid not null,
  specialty text not null check (length(btrim(specialty)) between 1 and 120),
  phone text check (phone is null or length(phone) <= 32),
  email text check (email is null or length(email) <= 254),
  notes text check (notes is null or length(notes) <= 2000),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  unique (work_id, id),
  unique (work_id, counterparty_id),
  foreign key (work_id, counterparty_id) references public.counterparties(work_id, id) on delete restrict
);
create index professional_profiles_work_specialty_idx on public.professional_profiles(work_id, specialty, id);
create trigger professional_profiles_touch_updated_at before update on public.professional_profiles
for each row execute function public.set_updated_at();

create table public.professional_contracts (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  counterparty_id uuid not null,
  status text not null default 'active' check (status in ('active', 'closed', 'cancelled')),
  current_version_number integer not null default 0 check (current_version_number >= 0),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  unique (work_id, id),
  foreign key (work_id, counterparty_id) references public.counterparties(work_id, id) on delete restrict
);
create index professional_contracts_work_status_idx on public.professional_contracts(work_id, status, updated_at desc);
create trigger professional_contracts_touch_updated_at before update on public.professional_contracts
for each row execute function public.set_updated_at();

create table public.professional_contract_versions (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  contract_id uuid not null,
  version_number integer not null check (version_number > 0),
  valid_from date not null,
  valid_until date,
  payment_trigger text not null default 'approved_measurement' check (payment_trigger = 'approved_measurement'),
  payment_terms text not null check (length(btrim(payment_terms)) between 1 and 500),
  reason text not null check (length(btrim(reason)) between 1 and 500),
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  unique (work_id, id),
  unique (work_id, contract_id, version_number),
  foreign key (work_id, contract_id) references public.professional_contracts(work_id, id) on delete restrict,
  check (valid_until is null or valid_until >= valid_from)
);
create index professional_contract_versions_latest_idx on public.professional_contract_versions(work_id, contract_id, version_number desc);

create table public.professional_contract_lines (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  contract_id uuid not null,
  contract_version_id uuid not null,
  line_key uuid not null,
  scope_item_id uuid not null,
  scope_name text not null check (length(btrim(scope_name)) between 1 and 160),
  pricing_mode text not null check (pricing_mode in ('unit', 'daily', 'fixed')),
  unit text not null check (length(btrim(unit)) between 1 and 32),
  contracted_quantity numeric(18,6) not null check (contracted_quantity > 0),
  unit_price numeric(18,6) not null check (unit_price > 0),
  line_total_cents bigint generated always as (round(contracted_quantity * unit_price * 100)::bigint) stored,
  notes text check (notes is null or length(notes) <= 1000),
  created_at timestamptz not null default now(),
  unique (work_id, id),
  unique (work_id, contract_version_id, line_key),
  unique (work_id, contract_version_id, scope_item_id),
  foreign key (work_id, contract_id) references public.professional_contracts(work_id, id) on delete restrict,
  foreign key (work_id, contract_version_id) references public.professional_contract_versions(work_id, id) on delete restrict,
  foreign key (work_id, scope_item_id) references public.scope_items(work_id, id) on delete restrict,
  check (pricing_mode <> 'fixed' or contracted_quantity = 1),
  check (pricing_mode <> 'daily' or contracted_quantity = trunc(contracted_quantity))
);
create index professional_contract_lines_version_idx on public.professional_contract_lines(work_id, contract_version_id, id);
create index professional_contract_lines_identity_idx on public.professional_contract_lines(work_id, contract_id, line_key);

create table public.professional_measurements (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  contract_id uuid not null,
  contract_version_id uuid not null,
  measured_on date not null,
  status text not null default 'draft' check (status in ('draft', 'approved', 'cancelled')),
  revision integer not null default 1 check (revision > 0),
  due_on date,
  amount_cents bigint,
  operation_id uuid,
  obligation_id uuid,
  approval_event_id uuid,
  approval_key uuid,
  approved_by uuid references auth.users(id) on delete restrict,
  approved_at timestamptz,
  cancellation_event_id uuid,
  cancellation_key uuid,
  cancelled_by uuid references auth.users(id) on delete restrict,
  cancelled_at timestamptz,
  cancellation_reason text check (cancellation_reason is null or length(btrim(cancellation_reason)) between 1 and 1000),
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  updated_at timestamptz not null default now(),
  unique (work_id, id),
  foreign key (work_id, contract_id) references public.professional_contracts(work_id, id) on delete restrict,
  foreign key (work_id, contract_version_id) references public.professional_contract_versions(work_id, id) on delete restrict,
  foreign key (work_id, operation_id) references public.operations(work_id, id) on delete restrict,
  foreign key (work_id, obligation_id) references public.obligations(work_id, id) on delete restrict,
  foreign key (work_id, approval_event_id) references public.finance_events(work_id, id) on delete restrict,
  foreign key (work_id, cancellation_event_id) references public.finance_events(work_id, id) on delete restrict,
  check (
    (status = 'draft' and amount_cents is null and operation_id is null and obligation_id is null and approval_event_id is null and approved_at is null and approved_by is null and due_on is null)
    or (status = 'approved' and amount_cents is not null and amount_cents > 0 and operation_id is not null and obligation_id is not null and approval_event_id is not null and approved_at is not null and approved_by is not null and due_on is not null and cancellation_event_id is null and cancelled_at is null and cancelled_by is null and cancellation_reason is null)
    or (status = 'cancelled' and amount_cents is not null and amount_cents > 0 and operation_id is not null and obligation_id is not null and approval_event_id is not null and approved_at is not null and approved_by is not null and due_on is not null and cancellation_event_id is not null and cancelled_at is not null and cancelled_by is not null and cancellation_reason is not null)
  )
);
create index professional_measurements_work_status_idx on public.professional_measurements(work_id, status, measured_on desc, id);
create index professional_measurements_contract_idx on public.professional_measurements(work_id, contract_id, status, measured_on desc);
create unique index professional_measurements_approval_key_idx on public.professional_measurements(work_id, approval_key) where approval_key is not null;
create unique index professional_measurements_cancel_key_idx on public.professional_measurements(work_id, cancellation_key) where cancellation_key is not null;
create trigger professional_measurements_touch_updated_at before update on public.professional_measurements
for each row execute function public.set_updated_at();

create table public.professional_measurement_lines (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  measurement_id uuid not null,
  contract_line_id uuid not null,
  quantity numeric(18,6) not null check (quantity > 0),
  created_at timestamptz not null default now(),
  unique (work_id, id),
  unique (work_id, measurement_id, contract_line_id),
  foreign key (work_id, measurement_id) references public.professional_measurements(work_id, id) on delete restrict,
  foreign key (work_id, contract_line_id) references public.professional_contract_lines(work_id, id) on delete restrict
);
create index professional_measurement_lines_line_idx on public.professional_measurement_lines(work_id, contract_line_id, measurement_id);

create table public.professional_measurement_revisions (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  measurement_id uuid not null,
  revision integer not null check (revision > 0),
  actor_id uuid not null references auth.users(id) on delete restrict,
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  created_at timestamptz not null default now(),
  unique (work_id, id),
  unique (work_id, measurement_id, revision),
  foreign key (work_id, measurement_id) references public.professional_measurements(work_id, id) on delete restrict
);
create index professional_measurement_revisions_history_idx on public.professional_measurement_revisions(work_id, measurement_id, revision desc);

create table public.professional_advances (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  contract_id uuid not null,
  finance_event_id uuid not null,
  payment_id uuid not null,
  credit_effect_id uuid not null,
  amount_cents bigint not null check (amount_cents > 0),
  occurred_on date not null,
  reason text not null check (length(btrim(reason)) between 1 and 500),
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  unique (work_id, id),
  unique (work_id, finance_event_id),
  foreign key (work_id, contract_id) references public.professional_contracts(work_id, id) on delete restrict,
  foreign key (work_id, finance_event_id) references public.finance_events(work_id, id) on delete restrict,
  foreign key (work_id, payment_id) references public.payments(work_id, id) on delete restrict,
  foreign key (work_id, credit_effect_id) references public.supplier_credit_effects(work_id, id) on delete restrict
);
create index professional_advances_contract_idx on public.professional_advances(work_id, contract_id, occurred_on desc);

create table public.professional_contract_credits (
  work_id uuid not null references public.works(id) on delete restrict,
  contract_id uuid not null,
  credit_effect_id uuid not null,
  source_event_id uuid not null,
  source_type text not null check (source_type in ('advance', 'measurement_return')),
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  primary key (work_id, credit_effect_id),
  foreign key (work_id, contract_id) references public.professional_contracts(work_id, id) on delete restrict,
  foreign key (work_id, credit_effect_id) references public.supplier_credit_effects(work_id, id) on delete restrict,
  foreign key (work_id, source_event_id) references public.finance_events(work_id, id) on delete restrict
);
create index professional_contract_credits_contract_idx on public.professional_contract_credits(work_id, contract_id, created_at desc);

create or replace function public.prevent_professional_history_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = '23514', message = 'professional contract and revision history is immutable';
end;
$$;
revoke all on function public.prevent_professional_history_mutation() from public, anon, authenticated;
create trigger professional_contract_versions_immutable before update or delete on public.professional_contract_versions
for each row execute function public.prevent_professional_history_mutation();
create trigger professional_contract_lines_immutable before update or delete on public.professional_contract_lines
for each row execute function public.prevent_professional_history_mutation();
create trigger professional_measurement_revisions_immutable before update or delete on public.professional_measurement_revisions
for each row execute function public.prevent_professional_history_mutation();
create trigger professional_advances_immutable before update or delete on public.professional_advances
for each row execute function public.prevent_professional_history_mutation();
create trigger professional_contract_credits_immutable before update or delete on public.professional_contract_credits
for each row execute function public.prevent_professional_history_mutation();

alter table public.professional_profiles enable row level security;
alter table public.professional_contracts enable row level security;
alter table public.professional_contract_versions enable row level security;
alter table public.professional_contract_lines enable row level security;
alter table public.professional_measurements enable row level security;
alter table public.professional_measurement_lines enable row level security;
alter table public.professional_measurement_revisions enable row level security;
alter table public.professional_advances enable row level security;
alter table public.professional_contract_credits enable row level security;

create policy professional_profiles_owner_read on public.professional_profiles for select to authenticated using ((select public.owns_work(work_id)));
create policy professional_contracts_owner_read on public.professional_contracts for select to authenticated using ((select public.owns_work(work_id)));
create policy professional_contract_versions_owner_read on public.professional_contract_versions for select to authenticated using ((select public.owns_work(work_id)));
create policy professional_contract_lines_owner_read on public.professional_contract_lines for select to authenticated using ((select public.owns_work(work_id)));
create policy professional_measurements_owner_read on public.professional_measurements for select to authenticated using ((select public.owns_work(work_id)));
create policy professional_measurement_lines_owner_read on public.professional_measurement_lines for select to authenticated using ((select public.owns_work(work_id)));
create policy professional_measurement_revisions_owner_read on public.professional_measurement_revisions for select to authenticated using ((select public.owns_work(work_id)));
create policy professional_advances_owner_read on public.professional_advances for select to authenticated using ((select public.owns_work(work_id)));
create policy professional_contract_credits_owner_read on public.professional_contract_credits for select to authenticated using ((select public.owns_work(work_id)));

revoke all on public.professional_profiles, public.professional_contracts, public.professional_contract_versions,
  public.professional_contract_lines, public.professional_measurements, public.professional_measurement_lines,
  public.professional_measurement_revisions, public.professional_advances, public.professional_contract_credits from public, anon, authenticated;
grant select on public.professional_profiles, public.professional_contracts, public.professional_contract_versions,
  public.professional_contract_lines, public.professional_measurements, public.professional_measurement_lines,
  public.professional_measurement_revisions, public.professional_advances, public.professional_contract_credits to authenticated;

create function app_private.replace_professional_measurement_lines(
  p_work_id uuid, p_measurement_id uuid, p_contract_id uuid,
  p_contract_version_id uuid, p_lines jsonb, p_actor_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_record jsonb;
  v_line public.professional_contract_lines%rowtype;
  v_line_id uuid;
  v_quantity numeric(18,6);
  v_accepted numeric(18,6);
  v_rows jsonb;
begin
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 100 then
    raise exception using errcode = '22023', message = 'measurement requires one to one hundred scope lines';
  end if;
  if (select count(*) from jsonb_array_elements(p_lines)) <>
     (select count(distinct value->>'contractLineId') from jsonb_array_elements(p_lines)) then
    raise exception using errcode = '22023', message = 'measurement lines cannot repeat a contract line';
  end if;

  delete from public.professional_measurement_lines where work_id = p_work_id and measurement_id = p_measurement_id;
  for v_record in select value from jsonb_array_elements(p_lines) as rows(value) loop
    if jsonb_typeof(v_record) is distinct from 'object'
       or (select array_agg(key order by key) from jsonb_object_keys(v_record) as keys(key))
         is distinct from array['contractLineId','quantity']::text[]
       or jsonb_typeof(v_record->'contractLineId') is distinct from 'string'
       or jsonb_typeof(v_record->'quantity') is distinct from 'string'
       or coalesce(v_record->>'quantity','') !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$' then
      raise exception using errcode = '22023', message = 'measurement line values are invalid';
    end if;
    begin
      v_line_id := (v_record->>'contractLineId')::uuid;
      v_quantity := (v_record->>'quantity')::numeric(18,6);
    exception when others then
      raise exception using errcode = '22023', message = 'measurement line values exceed supported precision';
    end;
    if v_quantity <= 0 then raise exception using errcode = '22023', message = 'measurement quantity must be positive'; end if;
    select * into v_line from public.professional_contract_lines
    where work_id = p_work_id and id = v_line_id and contract_id = p_contract_id
      and contract_version_id = p_contract_version_id;
    if not found then raise exception using errcode = '23503', message = 'contract line is not part of this contract version'; end if;
    -- Cancelled measurements no longer consume production allowance.
    select coalesce(sum(ml.quantity),0)::numeric into v_accepted
    from public.professional_measurement_lines as ml
    join public.professional_measurements as m on m.work_id = ml.work_id and m.id = ml.measurement_id
    join public.professional_contract_lines as prior_line on prior_line.work_id = ml.work_id and prior_line.id = ml.contract_line_id
    where ml.work_id = p_work_id and m.contract_id = p_contract_id and m.status = 'approved'
      and prior_line.line_key = v_line.line_key;
    if v_quantity + v_accepted > v_line.contracted_quantity then
      raise exception using errcode = '23514', message = 'measurement exceeds the remaining contract line quantity';
    end if;
    insert into public.professional_measurement_lines(work_id,measurement_id,contract_line_id,quantity)
    values(p_work_id,p_measurement_id,v_line_id,v_quantity);
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object(
    'contractLineId', l.id::text, 'scopeItemId', l.scope_item_id::text, 'scopeName',l.scope_name, 'pricingMode', l.pricing_mode,
    'unit', l.unit, 'quantity', ml.quantity::text, 'unitPrice', l.unit_price::text,
    'amountCents', round(ml.quantity * l.unit_price * 100)::bigint::text
  ) order by l.id), '[]'::jsonb) into v_rows
  from public.professional_measurement_lines as ml
  join public.professional_contract_lines as l on l.work_id=ml.work_id and l.id=ml.contract_line_id
  where ml.work_id=p_work_id and ml.measurement_id=p_measurement_id;
  return v_rows;
end;
$$;
revoke all on function app_private.replace_professional_measurement_lines(uuid,uuid,uuid,uuid,jsonb,uuid) from public, anon, authenticated;
grant execute on function app_private.replace_professional_measurement_lines(uuid,uuid,uuid,uuid,jsonb,uuid) to postgres;

create function public.save_professional_contract(
  p_work_id uuid, p_counterparty_id uuid, p_professional_name text, p_specialty text,
  p_phone text, p_email text, p_profile_notes text, p_contract_id uuid,
  p_expected_version integer, p_valid_from date, p_valid_until date,
  p_payment_terms text, p_reason text, p_lines jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_counterparty_id uuid := p_counterparty_id;
  v_contract public.professional_contracts%rowtype;
  v_version_id uuid;
  v_version_number integer;
  v_scope_id uuid;
  v_scope_name text;
  v_line_key uuid;
  v_mode text;
  v_quantity numeric(18,6);
  v_price numeric(18,6);
  v_unit text;
  v_old_line public.professional_contract_lines%rowtype;
  v_produced numeric(18,6);
  v_total numeric;
  v_record jsonb;
begin
  if v_actor is null or p_work_id is null or not coalesce(public.owns_work(p_work_id),false) then
    raise exception using errcode='42501', message='work not found';
  end if;
  if length(btrim(coalesce(p_specialty,''))) not between 1 and 120
     or length(btrim(coalesce(p_professional_name,''))) not between 1 and 160
     or length(btrim(coalesce(p_payment_terms,''))) not between 1 and 500
     or length(btrim(coalesce(p_reason,''))) not between 1 and 500
     or p_valid_from is null or (p_valid_until is not null and p_valid_until < p_valid_from)
     or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 100 then
    raise exception using errcode='22023', message='professional contract fields are invalid';
  end if;
  perform 1 from public.works where id=p_work_id for update;
  if not found then raise exception using errcode='42501', message='work not found'; end if;

  if v_counterparty_id is null then
    insert into public.counterparties(work_id,name,created_by)
    values(p_work_id,btrim(p_professional_name),v_actor) returning id into v_counterparty_id;
  else
    perform 1 from public.counterparties where work_id=p_work_id and id=v_counterparty_id and archived_at is null for update;
    if not found then raise exception using errcode='23503', message='professional does not belong to this work'; end if;
    if not exists (select 1 from public.counterparties where work_id=p_work_id and id=v_counterparty_id
       and name=btrim(p_professional_name)) then
      raise exception using errcode='23514', message='existing professional name is immutable; create a new profile to change identity';
    end if;
  end if;
  insert into public.professional_profiles(work_id,counterparty_id,specialty,phone,email,notes,created_by)
  values(p_work_id,v_counterparty_id,btrim(p_specialty),nullif(btrim(p_phone),''),nullif(btrim(p_email),''),nullif(btrim(p_profile_notes),''),v_actor)
  on conflict(work_id,counterparty_id) do update set specialty=excluded.specialty,phone=excluded.phone,email=excluded.email,
    notes=excluded.notes,version=professional_profiles.version+1;

  if p_contract_id is null then
    if p_expected_version is not null then raise exception using errcode='22023', message='new contract cannot have an expected version'; end if;
    insert into public.professional_contracts(work_id,counterparty_id,created_by)
    values(p_work_id,v_counterparty_id,v_actor) returning * into v_contract;
  else
    select * into v_contract from public.professional_contracts where work_id=p_work_id and id=p_contract_id for update;
    if not found or v_contract.counterparty_id <> v_counterparty_id or v_contract.status <> 'active' then
      raise exception using errcode='23503', message='active contract for this professional not found';
    end if;
    if p_expected_version is null or p_expected_version <> v_contract.current_version_number then
      raise exception using errcode='40001', message='contract changed; reload before creating an amendment';
    end if;
    if exists (select 1 from public.professional_measurements where work_id=p_work_id and contract_id=v_contract.id and status='draft') then
      raise exception using errcode='23514', message='approve draft measurements before creating a contract amendment';
    end if;
  end if;
  v_version_number := v_contract.current_version_number + 1;
  insert into public.professional_contract_versions(work_id,contract_id,version_number,valid_from,valid_until,
    payment_terms,reason,created_by)
  values(p_work_id,v_contract.id,v_version_number,p_valid_from,p_valid_until,btrim(p_payment_terms),btrim(p_reason),v_actor)
  returning id into v_version_id;

  if (select count(*) from jsonb_array_elements(p_lines)) <>
     (select count(distinct value->>'scopeItemId') from jsonb_array_elements(p_lines)) then
    raise exception using errcode='22023', message='a scope item can appear only once in a contract version';
  end if;
  for v_record in select value from jsonb_array_elements(p_lines) as rows(value) loop
    if jsonb_typeof(v_record) is distinct from 'object'
       or not (v_record ?& array['scopeItemId','pricingMode','quantity','unitPrice'])
       or exists (select 1 from jsonb_object_keys(v_record) as keys(key)
         where key not in ('scopeItemId','pricingMode','quantity','unitPrice','lineKey','notes'))
       or jsonb_typeof(v_record->'scopeItemId') is distinct from 'string'
       or jsonb_typeof(v_record->'pricingMode') is distinct from 'string'
       or jsonb_typeof(v_record->'quantity') is distinct from 'string'
       or jsonb_typeof(v_record->'unitPrice') is distinct from 'string'
       or coalesce(v_record->>'quantity','') !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$'
       or coalesce(v_record->>'unitPrice','') !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$'
       or coalesce(v_record->>'pricingMode','') not in ('unit','daily','fixed') then
      raise exception using errcode='22023', message='contract scope line is invalid';
    end if;
    begin
      v_scope_id := (v_record->>'scopeItemId')::uuid;
      v_quantity := (v_record->>'quantity')::numeric(18,6);
      v_price := (v_record->>'unitPrice')::numeric(18,6);
      v_line_key := nullif(v_record->>'lineKey','')::uuid;
    exception when others then
      raise exception using errcode='22023', message='contract scope values exceed supported precision';
    end;
    v_mode := v_record->>'pricingMode';
    if v_quantity <= 0 or v_price <= 0
       or (v_mode='fixed' and v_quantity <> 1)
       or (v_mode='daily' and v_quantity <> trunc(v_quantity)) then
      raise exception using errcode='22023', message='contract quantity or price is invalid for its pricing mode';
    end if;
    select si.name,si.unit into v_scope_name,v_unit from public.scope_items as si
    where si.work_id=p_work_id and si.id=v_scope_id and si.archived_at is null;
    if not found then raise exception using errcode='23503', message='scope item not found in this work'; end if;
    if v_contract.current_version_number > 0 then
      select * into v_old_line from public.professional_contract_lines
      where work_id=p_work_id and contract_id=v_contract.id and contract_version_id=(
        select id from public.professional_contract_versions where work_id=p_work_id and contract_id=v_contract.id
        and version_number=v_contract.current_version_number)
        and scope_item_id=v_scope_id;
      if found then
        if v_line_key is not null and v_line_key <> v_old_line.line_key then
          raise exception using errcode='23514', message='amendment must keep the scope line identity';
        end if;
        v_line_key := v_old_line.line_key;
      else
        v_line_key := coalesce(v_line_key,gen_random_uuid());
      end if;
    else
      v_line_key := coalesce(v_line_key,gen_random_uuid());
    end if;
    select coalesce(sum(ml.quantity),0)::numeric into v_produced
    from public.professional_measurement_lines as ml
    join public.professional_measurements as m on m.work_id=ml.work_id and m.id=ml.measurement_id
    join public.professional_contract_lines as prior_line on prior_line.work_id=ml.work_id and prior_line.id=ml.contract_line_id
    where ml.work_id=p_work_id and m.contract_id=v_contract.id and m.status='approved'
      and prior_line.line_key=v_line_key;
    if v_produced > 0 and (v_mode <> coalesce(v_old_line.pricing_mode,v_mode)
       or v_unit <> coalesce(v_old_line.unit,v_unit) or v_quantity < v_produced) then
      raise exception using errcode='23514', message='amendment cannot change measured unit or reduce below accepted production';
    end if;
    insert into public.professional_contract_lines(work_id,contract_id,contract_version_id,line_key,scope_item_id,
      scope_name,pricing_mode,unit,contracted_quantity,unit_price,notes)
    values(p_work_id,v_contract.id,v_version_id,v_line_key,v_scope_id,v_scope_name,v_mode,v_unit,v_quantity,v_price,nullif(btrim(v_record->>'notes'),''));
  end loop;
  if exists (
    select 1 from public.professional_contract_lines as old_line
    join public.professional_contract_versions as old_version on old_version.work_id=old_line.work_id and old_version.id=old_line.contract_version_id
    where old_line.work_id=p_work_id and old_version.contract_id=v_contract.id and old_version.version_number=v_contract.current_version_number
      and exists (
        select 1 from public.professional_measurement_lines as ml
        join public.professional_measurements as m on m.work_id=ml.work_id and m.id=ml.measurement_id
        where ml.work_id=p_work_id and m.contract_id=v_contract.id and m.status='approved' and ml.contract_line_id=old_line.id
      )
      and not exists (select 1 from public.professional_contract_lines new_line where new_line.work_id=p_work_id
        and new_line.contract_version_id=v_version_id and new_line.line_key=old_line.line_key)
  ) then
    raise exception using errcode='23514', message='amendment cannot remove a line with accepted production';
  end if;
  select coalesce(sum(line_total_cents),0)::numeric into v_total from public.professional_contract_lines
  where work_id=p_work_id and contract_version_id=v_version_id;
  if v_total <= 0 or v_total > 9223372036854775807 then
    raise exception using errcode='22003', message='contract total exceeds supported cents';
  end if;
  update public.professional_contracts set current_version_number=v_version_number, version=version+1
  where work_id=p_work_id and id=v_contract.id;
  return jsonb_build_object('contractId',v_contract.id::text,'contractVersionId',v_version_id::text,
    'counterpartyId',v_counterparty_id::text,'versionNumber',v_version_number,'contractedCents',v_total::text);
end;
$$;

create function public.create_professional_measurement(
  p_work_id uuid, p_contract_id uuid, p_measured_on date, p_lines jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_contract public.professional_contracts%rowtype;
  v_version public.professional_contract_versions%rowtype;
  v_measurement_id uuid;
  v_lines jsonb;
begin
  if v_actor is null or p_work_id is null or not coalesce(public.owns_work(p_work_id),false) then
    raise exception using errcode='42501', message='work not found';
  end if;
  if p_measured_on is null then raise exception using errcode='22023', message='measurement date is required'; end if;
  perform 1 from public.works where id=p_work_id for update;
  select * into v_contract from public.professional_contracts
  where work_id=p_work_id and id=p_contract_id for update;
  if not found or v_contract.status <> 'active' then raise exception using errcode='23503', message='active contract not found'; end if;
  select * into v_version from public.professional_contract_versions
  where work_id=p_work_id and contract_id=v_contract.id and version_number=v_contract.current_version_number;
  if not found or p_measured_on < v_version.valid_from or (v_version.valid_until is not null and p_measured_on > v_version.valid_until) then
    raise exception using errcode='23514', message='measurement date is outside the current contract term';
  end if;
  insert into public.professional_measurements(work_id,contract_id,contract_version_id,measured_on,created_by)
  values(p_work_id,v_contract.id,v_version.id,p_measured_on,v_actor) returning id into v_measurement_id;
  v_lines := app_private.replace_professional_measurement_lines(p_work_id,v_measurement_id,v_contract.id,v_version.id,p_lines,v_actor);
  insert into public.professional_measurement_revisions(work_id,measurement_id,revision,actor_id,snapshot)
  values(p_work_id,v_measurement_id,1,v_actor,jsonb_build_object('measuredOn',p_measured_on::text,'lines',v_lines));
  return jsonb_build_object('measurementId',v_measurement_id::text,'revision',1,'status','draft');
end;
$$;

create function public.update_professional_measurement(
  p_work_id uuid, p_measurement_id uuid, p_expected_revision integer, p_measured_on date, p_lines jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_measurement public.professional_measurements%rowtype;
  v_contract public.professional_contracts%rowtype;
  v_version public.professional_contract_versions%rowtype;
  v_lines jsonb;
begin
  if v_actor is null or p_work_id is null or not coalesce(public.owns_work(p_work_id),false) then
    raise exception using errcode='42501', message='work not found';
  end if;
  if p_expected_revision is null or p_expected_revision < 1 or p_measured_on is null then
    raise exception using errcode='22023', message='measurement revision and date are required';
  end if;
  perform 1 from public.works where id=p_work_id for update;
  select * into v_measurement from public.professional_measurements
  where work_id=p_work_id and id=p_measurement_id for update;
  if not found or v_measurement.status <> 'draft' then raise exception using errcode='23514', message='only draft measurements can be edited'; end if;
  if v_measurement.revision <> p_expected_revision then raise exception using errcode='40001', message='measurement draft changed; reload before editing'; end if;
  select * into v_contract from public.professional_contracts where work_id=p_work_id and id=v_measurement.contract_id for update;
  select * into v_version from public.professional_contract_versions where work_id=p_work_id and id=v_measurement.contract_version_id;
  if v_contract.status <> 'active' or v_contract.current_version_number <> v_version.version_number
     or p_measured_on < v_version.valid_from or (v_version.valid_until is not null and p_measured_on > v_version.valid_until) then
    raise exception using errcode='40001', message='contract version changed or measurement date is outside its term';
  end if;
  if p_expected_revision = 2147483647 then raise exception using errcode='22003', message='measurement revision exhausted'; end if;
  update public.professional_measurements set revision=revision+1,measured_on=p_measured_on,updated_at=now()
  where work_id=p_work_id and id=p_measurement_id;
  v_lines := app_private.replace_professional_measurement_lines(p_work_id,p_measurement_id,v_contract.id,v_version.id,p_lines,v_actor);
  insert into public.professional_measurement_revisions(work_id,measurement_id,revision,actor_id,snapshot)
  values(p_work_id,p_measurement_id,p_expected_revision+1,v_actor,jsonb_build_object('measuredOn',p_measured_on::text,'lines',v_lines));
  return jsonb_build_object('measurementId',p_measurement_id::text,'revision',p_expected_revision+1,'status','draft');
end;
$$;

create function public.approve_professional_measurement(
  p_work_id uuid, p_measurement_id uuid, p_expected_revision integer, p_due_on date, p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_measurement public.professional_measurements%rowtype;
  v_contract public.professional_contracts%rowtype;
  v_version public.professional_contract_versions%rowtype;
  v_amount numeric;
  v_items jsonb;
  v_command jsonb;
  v_result jsonb;
  v_event_id uuid;
  v_operation_id uuid;
  v_obligation_id uuid;
begin
  if v_actor is null or p_work_id is null or not coalesce(public.owns_work(p_work_id),false) then
    raise exception using errcode='42501', message='work not found';
  end if;
  if p_idempotency_key is null or p_due_on is null then raise exception using errcode='22023', message='idempotency key and explicit payment due date are required'; end if;
  perform 1 from public.works where id=p_work_id for update;
  select * into v_measurement from public.professional_measurements
  where work_id=p_work_id and id=p_measurement_id for update;
  if not found then raise exception using errcode='23503', message='measurement not found'; end if;
  if v_measurement.status in ('approved','cancelled') and v_measurement.approval_key=p_idempotency_key then
    if p_expected_revision is distinct from v_measurement.revision or p_due_on is distinct from v_measurement.due_on then
      raise exception using errcode='23505', message='approval idempotency key was reused with different values';
    end if;
    return jsonb_build_object('measurementId',v_measurement.id::text,'status',v_measurement.status,
      'eventId',v_measurement.approval_event_id::text,'operationId',v_measurement.operation_id::text,
      'obligationId',v_measurement.obligation_id::text,'amountCents',v_measurement.amount_cents::text);
  end if;
  if v_measurement.status <> 'draft' then raise exception using errcode='23514', message='measurement is not an approvable draft'; end if;
  if v_measurement.revision <> p_expected_revision then raise exception using errcode='40001', message='measurement draft changed; reload before approval'; end if;
  select * into v_contract from public.professional_contracts where work_id=p_work_id and id=v_measurement.contract_id for update;
  select * into v_version from public.professional_contract_versions where work_id=p_work_id and id=v_measurement.contract_version_id;
  if v_contract.status <> 'active' or v_contract.current_version_number <> v_version.version_number
     or v_version.payment_trigger <> 'approved_measurement' then
    raise exception using errcode='40001', message='active contract version or supported payment trigger not found';
  end if;
  select sum(round(ml.quantity * line.unit_price * 100))::numeric,
    jsonb_agg(jsonb_build_object('scopeItemId',line.scope_item_id::text,'quantity',ml.quantity::text,
      'unitPrice',line.unit_price::text,'recognizedQuantity',ml.quantity::text) order by line.scope_item_id)
  into v_amount,v_items
  from public.professional_measurement_lines as ml
  join public.professional_contract_lines as line on line.work_id=ml.work_id and line.id=ml.contract_line_id
  where ml.work_id=p_work_id and ml.measurement_id=p_measurement_id;
  if v_amount is null or v_amount <= 0 or v_amount > 9223372036854775807 then
    raise exception using errcode='23514', message='measurement total must fit positive signed cents';
  end if;
  if exists (select 1 from public.professional_measurement_lines ml
    join public.professional_contract_lines line on line.work_id=ml.work_id and line.id=ml.contract_line_id
    where ml.work_id=p_work_id and ml.measurement_id=p_measurement_id
      and round(ml.quantity * line.unit_price * 100) <= 0) then
    raise exception using errcode='23514', message='each accepted line must recognize at least one cent';
  end if;
  v_command := jsonb_build_object(
    'version',1,'type','record_expense','occurredOn',v_measurement.measured_on::text,
    'counterpartyId',(select c.counterparty_id::text from public.professional_contracts c where c.work_id=p_work_id and c.id=v_contract.id),
    'description','Medição profissional · ' || (select cp.name from public.counterparties cp where cp.work_id=p_work_id and cp.id=v_contract.counterparty_id),
    'totalAmountCents',v_amount::text,'items',v_items,
    'installments',jsonb_build_array(jsonb_build_object('dueOn',p_due_on::text,'amount',v_amount::text))
  );
  v_result := public.execute_financial_command(p_work_id,p_idempotency_key,v_command);
  v_event_id := (v_result->>'eventId')::uuid;
  v_operation_id := (v_result->>'operationId')::uuid;
  v_obligation_id := (v_result->>'obligationId')::uuid;
  update public.professional_measurements set status='approved',due_on=p_due_on,amount_cents=v_amount::bigint,
    operation_id=v_operation_id,obligation_id=v_obligation_id,approval_event_id=v_event_id,approval_key=p_idempotency_key,
    approved_by=v_actor,approved_at=now(),updated_at=now()
  where work_id=p_work_id and id=p_measurement_id;
  return jsonb_build_object('measurementId',p_measurement_id::text,'status','approved','eventId',v_event_id::text,
    'operationId',v_operation_id::text,'obligationId',v_obligation_id::text,'amountCents',v_amount::text);
end;
$$;

create function public.record_professional_advance(
  p_work_id uuid, p_contract_id uuid, p_account_id uuid, p_amount_cents text,
  p_occurred_on date, p_reason text, p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_contract public.professional_contracts%rowtype;
  v_result jsonb;
  v_command jsonb;
  v_event_id uuid;
  v_payment_id uuid;
  v_credit_id uuid;
begin
  if v_actor is null or p_work_id is null or not coalesce(public.owns_work(p_work_id),false) then
    raise exception using errcode='42501', message='work not found';
  end if;
  if p_idempotency_key is null or p_account_id is null or p_occurred_on is null
     or coalesce(p_amount_cents,'') !~ '^[1-9][0-9]{0,18}$'
     or length(btrim(coalesce(p_reason,''))) not between 1 and 500 then
    raise exception using errcode='22023', message='professional advance fields are invalid';
  end if;
  perform 1 from public.works where id=p_work_id for update;
  select * into v_contract from public.professional_contracts
  where work_id=p_work_id and id=p_contract_id for update;
  if not found or v_contract.status <> 'active' then raise exception using errcode='23503', message='active contract not found'; end if;
  v_command := jsonb_build_object('version',1,'type','advance','occurredOn',p_occurred_on::text,
    'counterpartyId',v_contract.counterparty_id::text,'accountId',p_account_id::text,
    'amount',p_amount_cents,'reason',btrim(p_reason));
  v_result := public.execute_financial_command(p_work_id,p_idempotency_key,v_command);
  v_event_id := (v_result->>'eventId')::uuid;
  v_payment_id := (v_result->>'paymentId')::uuid;
  v_credit_id := (v_result->>'creditEffectId')::uuid;
  if not exists (select 1 from public.professional_advances where work_id=p_work_id and finance_event_id=v_event_id) then
    insert into public.professional_advances(work_id,contract_id,finance_event_id,payment_id,credit_effect_id,
      amount_cents,occurred_on,reason,created_by)
    values(p_work_id,v_contract.id,v_event_id,v_payment_id,v_credit_id,p_amount_cents::bigint,p_occurred_on,btrim(p_reason),v_actor);
    insert into public.professional_contract_credits(work_id,contract_id,credit_effect_id,source_event_id,source_type,created_by)
    values(p_work_id,v_contract.id,v_credit_id,v_event_id,'advance',v_actor);
  end if;
  return jsonb_build_object('contractId',v_contract.id::text,'eventId',v_event_id::text,
    'paymentId',v_payment_id::text,'creditEffectId',v_credit_id::text,'amountCents',p_amount_cents,
    'creditGrantedCents',v_result->>'creditGrantedCents');
end;
$$;

create function public.apply_professional_credit(
  p_work_id uuid, p_contract_id uuid, p_credit_effect_id uuid, p_installment_id uuid,
  p_amount_cents text, p_occurred_on date, p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_credit public.supplier_credit_effects%rowtype;
  v_result jsonb;
begin
  if v_actor is null or p_work_id is null or not coalesce(public.owns_work(p_work_id),false) then
    raise exception using errcode='42501', message='work not found';
  end if;
  if p_idempotency_key is null or p_installment_id is null or p_occurred_on is null
     or coalesce(p_amount_cents,'') !~ '^[1-9][0-9]{0,18}$' then
    raise exception using errcode='22023', message='professional credit application fields are invalid';
  end if;
  perform 1 from public.works where id=p_work_id for update;
  if not exists (select 1 from public.professional_contracts where work_id=p_work_id and id=p_contract_id) then
    raise exception using errcode='23503', message='contract not found';
  end if;
  select credit.* into v_credit from public.professional_contract_credits as source
  join public.supplier_credit_effects as credit on credit.work_id=source.work_id and credit.id=source.credit_effect_id
  where source.work_id=p_work_id and source.contract_id=p_contract_id and source.credit_effect_id=p_credit_effect_id
    and credit.effect_type='grant' and credit.delta_cents > 0;
  if not found then raise exception using errcode='23503', message='available professional credit not found'; end if;
  if not exists (
    select 1 from public.installments as installment
    join public.obligations as obligation on obligation.work_id=installment.work_id and obligation.id=installment.obligation_id
    join public.professional_measurements as measurement on measurement.work_id=obligation.work_id and measurement.obligation_id=obligation.id
    where installment.work_id=p_work_id and installment.id=p_installment_id and measurement.contract_id=p_contract_id
      and measurement.status='approved' and obligation.counterparty_id=v_credit.counterparty_id
  ) then raise exception using errcode='23503', message='installment is not an approved obligation for this contract'; end if;
  v_result := public.execute_financial_command(p_work_id,p_idempotency_key,jsonb_build_object(
    'version',1,'type','apply_credit','occurredOn',p_occurred_on::text,'creditEffectId',p_credit_effect_id::text,
    'allocations',jsonb_build_array(jsonb_build_object('installmentId',p_installment_id::text,'amount',p_amount_cents))
  ));
  return jsonb_build_object('contractId',p_contract_id::text,'eventId',v_result->>'eventId',
    'creditEffectId',v_result->>'creditEffectId','allocatedAmountCents',v_result->>'allocatedAmountCents',
    'remainingCreditCents',v_result->>'remainingCreditCents');
end;
$$;

create function public.cancel_professional_measurement(
  p_work_id uuid, p_measurement_id uuid, p_expected_revision integer,
  p_cancelled_on date, p_reason text, p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_measurement public.professional_measurements%rowtype;
  v_operation public.operations%rowtype;
  v_installment public.installments%rowtype;
  v_open numeric;
  v_open_left numeric;
  v_line record;
  v_payment record;
  v_line_amount numeric;
  v_left numeric;
  v_take numeric;
  v_adjustments jsonb;
  v_credits jsonb;
  v_items jsonb := '[]'::jsonb;
  v_command jsonb;
  v_result jsonb;
  v_event_id uuid;
  v_credit record;
begin
  if v_actor is null or p_work_id is null or not coalesce(public.owns_work(p_work_id),false) then
    raise exception using errcode='42501', message='work not found';
  end if;
  if p_idempotency_key is null or p_cancelled_on is null
     or length(btrim(coalesce(p_reason,''))) not between 1 and 1000 then
    raise exception using errcode='22023', message='cancellation reason, date and idempotency key are required';
  end if;
  perform 1 from public.works where id=p_work_id for update;
  select * into v_measurement from public.professional_measurements
  where work_id=p_work_id and id=p_measurement_id for update;
  if not found then raise exception using errcode='23503', message='measurement not found'; end if;
  if v_measurement.status='cancelled' and v_measurement.cancellation_key=p_idempotency_key then
    if p_expected_revision is distinct from v_measurement.revision or not exists (
      select 1 from public.finance_events event where event.work_id=p_work_id
        and event.id=v_measurement.cancellation_event_id and event.occurred_on=p_cancelled_on
        and event.reason=btrim(p_reason)
    ) then
      raise exception using errcode='23505', message='cancellation idempotency key was reused with different values';
    end if;
    return jsonb_build_object('measurementId',v_measurement.id::text,'status','cancelled',
      'eventId',v_measurement.cancellation_event_id::text,'amountCents',v_measurement.amount_cents::text);
  end if;
  if v_measurement.status <> 'approved' or v_measurement.revision <> p_expected_revision then
    raise exception using errcode='40001', message='only the current approved measurement can be cancelled';
  end if;
  select * into v_operation from public.operations where work_id=p_work_id and id=v_measurement.operation_id for update;
  if not found or v_operation.status <> 'confirmed' or v_operation.discount_cents <> 0 or v_operation.freight_cents <> 0 then
    raise exception using errcode='23514', message='measurement operation has later financial adjustments; use the finance correction workflow';
  end if;
  if exists (select 1 from public.payment_allocations pa
    join public.installments i on i.work_id=pa.work_id and i.id=pa.installment_id
    where pa.work_id=p_work_id and i.obligation_id=v_measurement.obligation_id and pa.credit_effect_id is not null) then
    raise exception using errcode='23514', message='applied advance must be reversed through finance before cancelling this measurement';
  end if;
  select count(*), min(id) into v_open, v_installment.id from public.installments
  where work_id=p_work_id and obligation_id=v_measurement.obligation_id;
  if v_open <> 1 then raise exception using errcode='23514', message='measurement obligation must have one installment for safe cancellation'; end if;
  select * into v_installment from public.installments where work_id=p_work_id and id=v_installment.id for update;
  select v_installment.original_amount_cents + coalesce(sum(adj.amount_delta_cents),0)::numeric
    - coalesce((select sum(pa.amount_cents)::numeric from public.payment_allocations pa
      where pa.work_id=p_work_id and pa.installment_id=v_installment.id),0)
    into v_open from public.installment_adjustments adj where adj.work_id=p_work_id and adj.installment_id=v_installment.id;
  if v_open < 0 then raise exception using errcode='23514', message='measurement payable has an invalid negative balance'; end if;
  v_open_left := v_open;

  for v_line in
    select oi.id as operation_item_id, oi.quantity, oi.unit_price,
      round(oi.quantity * oi.unit_price * 100)::bigint as amount_cents,
      coalesce(sum(re.quantity_delta),0)::numeric as recognized_quantity,
      coalesce(sum(re.amount_delta_cents),0)::numeric as recognized_amount,
      ml.quantity as measurement_quantity
    from public.operation_items oi
    join public.professional_measurement_lines ml on ml.work_id=oi.work_id
      and ml.measurement_id=p_measurement_id
      and ml.contract_line_id in (select cl.id from public.professional_contract_lines cl
        where cl.work_id=p_work_id and cl.scope_item_id=oi.scope_item_id)
    left join public.recognition_effects re on re.work_id=oi.work_id and re.operation_item_id=oi.id
    where oi.work_id=p_work_id and oi.operation_id=v_operation.id
    group by oi.id,oi.quantity,oi.unit_price,ml.quantity
    order by oi.id
  loop
    if v_line.recognized_quantity <> v_line.measurement_quantity or v_line.recognized_amount <> v_line.amount_cents then
      raise exception using errcode='23514', message='measurement has later recognition changes; use the finance correction workflow';
    end if;
    v_line_amount := v_line.amount_cents;
    v_left := v_line_amount;
    v_adjustments := '[]'::jsonb;
    v_credits := '[]'::jsonb;
    if v_open_left > 0 then
      v_take := least(v_left,v_open_left);
      if v_take > 0 then
        v_adjustments := jsonb_build_array(jsonb_build_object('installmentId',v_installment.id::text,'amountCents',v_take::bigint::text));
        v_left := v_left-v_take;
        v_open_left := v_open_left-v_take;
      end if;
    end if;
    for v_payment in
      select pay.id,
        coalesce((select sum(pa.amount_cents)::numeric from public.payment_allocations pa
          where pa.work_id=p_work_id and pa.installment_id=v_installment.id and pa.payment_id=pay.id),0)
        - coalesce((select sum(cl.amount_cents)::numeric from public.supplier_credit_claims cl
          where cl.work_id=p_work_id and cl.operation_id=v_operation.id and cl.payment_id=pay.id),0) as available_cents
      from public.payments pay
      where pay.work_id=p_work_id and pay.counterparty_id=v_operation.counterparty_id
        and exists (select 1 from public.payment_allocations pa where pa.work_id=p_work_id
          and pa.installment_id=v_installment.id and pa.payment_id=pay.id)
      order by pay.created_at,pay.id
    loop
      exit when v_left <= 0;
      if v_payment.available_cents > 0 then
        v_take := least(v_left,v_payment.available_cents);
        v_credits := v_credits || jsonb_build_array(jsonb_build_object('paymentId',v_payment.id::text,'amountCents',v_take::bigint::text));
        v_left := v_left-v_take;
      end if;
    end loop;
    if v_left <> 0 then raise exception using errcode='23514', message='settled amount is already tied to another credit decision; reverse it before cancellation'; end if;
    v_items := v_items || jsonb_build_array(jsonb_build_object('operationItemId',v_line.operation_item_id::text,
      'quantity',v_line.measurement_quantity::text,'amountCents',v_line_amount::bigint::text,
      'obligationAdjustments',v_adjustments,'creditAllocations',v_credits));
  end loop;
  if jsonb_array_length(v_items)=0 then raise exception using errcode='23514', message='approved measurement has no finance lines'; end if;
  v_command := jsonb_build_object('version',1,'type','return','occurredOn',p_cancelled_on::text,
    'operationId',v_operation.id::text,'expectedVersion',v_operation.version,'reason',btrim(p_reason),
    'creditStatus','accepted','items',v_items);
  v_result := public.execute_financial_command(p_work_id,p_idempotency_key,v_command);
  v_event_id := (v_result->>'eventId')::uuid;
  update public.professional_measurements set status='cancelled',cancellation_event_id=v_event_id,
    cancellation_key=p_idempotency_key,cancelled_by=v_actor,cancelled_at=now(),cancellation_reason=btrim(p_reason),updated_at=now()
  where work_id=p_work_id and id=p_measurement_id;
  for v_credit in select id from public.supplier_credit_effects
    where work_id=p_work_id and finance_event_id=v_event_id and effect_type='grant' and delta_cents > 0
  loop
    insert into public.professional_contract_credits(work_id,contract_id,credit_effect_id,source_event_id,source_type,created_by)
    values(p_work_id,v_measurement.contract_id,v_credit.id,v_event_id,'measurement_return',v_actor);
  end loop;
  return jsonb_build_object('measurementId',p_measurement_id::text,'status','cancelled','eventId',v_event_id::text,
    'amountCents',v_measurement.amount_cents::text,'creditCents',coalesce(v_result->>'acceptedCreditCents','0'));
end;
$$;

create function public.professional_overview(p_work_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if auth.uid() is null or not coalesce(public.owns_work(p_work_id),false) then
    raise exception using errcode='42501', message='work not found';
  end if;
  select jsonb_build_object(
    'professionals',coalesce((
      select jsonb_agg(row_value order by name,counterparty_id)
      from (
        select jsonb_build_object('counterpartyId',cp.id::text,'name',cp.name,'specialty',profile.specialty,
          'phone',profile.phone,'email',profile.email,'notes',profile.notes) as row_value,
          cp.name as name, cp.id as counterparty_id
        from public.professional_profiles profile
        join public.counterparties cp on cp.work_id=profile.work_id and cp.id=profile.counterparty_id
        where profile.work_id=p_work_id and cp.archived_at is null
        order by cp.name,cp.id limit 500
      ) limited
    ),'[]'::jsonb),
    'contracts',coalesce((
      select jsonb_agg(row_value order by professional_name,updated_at desc,contract_id)
      from (
        select jsonb_build_object('id',contract.id::text,'counterpartyId',contract.counterparty_id::text,
        'professionalName',cp.name,'specialty',profile.specialty,'phone',profile.phone,'email',profile.email,
        'profileNotes',profile.notes,'status',contract.status,
        'currentVersionNumber',contract.current_version_number,'versionId',version.id::text,
        'validFrom',version.valid_from::text,'validUntil',version.valid_until::text,
        'paymentTerms',version.payment_terms,'reason',version.reason,
        'contractedCents',coalesce(lines.total_cents,0)::text,'lines',coalesce(lines.items,'[]'::jsonb),
        'versions',coalesce(versions.items,'[]'::jsonb)) as row_value,
        cp.name as professional_name,contract.updated_at as updated_at,contract.id as contract_id
      from public.professional_contracts contract
      join public.counterparties cp on cp.work_id=contract.work_id and cp.id=contract.counterparty_id
      join public.professional_profiles profile on profile.work_id=contract.work_id and profile.counterparty_id=contract.counterparty_id
      left join public.professional_contract_versions version on version.work_id=contract.work_id
        and version.contract_id=contract.id and version.version_number=contract.current_version_number
      left join lateral (
        select sum(line.line_total_cents)::numeric as total_cents,
          jsonb_agg(jsonb_build_object('id',line.id::text,'lineKey',line.line_key::text,
            'scopeItemId',line.scope_item_id::text,'scopeName',line.scope_name,'pricingMode',line.pricing_mode,
            'unit',line.unit,'quantity',line.contracted_quantity::text,'unitPrice',line.unit_price::text,
            'amountCents',line.line_total_cents::text,'producedQuantity',coalesce(produced.quantity,0)::text,
            'remainingQuantity',(line.contracted_quantity-coalesce(produced.quantity,0))::text,'notes',line.notes)
            order by line.scope_name,line.id) as items
        from public.professional_contract_lines line
        left join lateral (
          select sum(ml.quantity)::numeric as quantity
          from public.professional_measurement_lines ml
          join public.professional_measurements m on m.work_id=ml.work_id and m.id=ml.measurement_id
          join public.professional_contract_lines prior_line on prior_line.work_id=ml.work_id and prior_line.id=ml.contract_line_id
          where ml.work_id=line.work_id and m.contract_id=line.contract_id and m.status='approved'
            and prior_line.line_key=line.line_key
        ) produced on true
        where line.work_id=contract.work_id and line.contract_version_id=version.id
      ) lines on true
      left join lateral (
        select jsonb_agg(jsonb_build_object('versionNumber',history.version_number,
          'validFrom',history.valid_from::text,'validUntil',history.valid_until::text,
          'paymentTerms',history.payment_terms,'reason',history.reason,'createdAt',history.created_at::text,
          'contractedCents',coalesce(version_lines.total_cents,0)::text,
          'lines',coalesce(version_lines.items,'[]'::jsonb)) order by history.version_number desc) as items
        from public.professional_contract_versions history
        left join lateral (
          select sum(line.line_total_cents)::numeric as total_cents,
            jsonb_agg(jsonb_build_object('scopeItemId',line.scope_item_id::text,'scopeName',line.scope_name,
              'pricingMode',line.pricing_mode,'unit',line.unit,'quantity',line.contracted_quantity::text,
              'unitPrice',line.unit_price::text,'amountCents',line.line_total_cents::text,'notes',line.notes)
              order by line.scope_name,line.id) as items
          from public.professional_contract_lines line
          where line.work_id=history.work_id and line.contract_version_id=history.id
        ) version_lines on true
        where history.work_id=contract.work_id and history.contract_id=contract.id
      ) versions on true
      where contract.work_id=p_work_id
      order by cp.name,contract.updated_at desc,contract.id limit 500
      ) limited_contracts
    ),'[]'::jsonb),
    'measurements',coalesce((
      select jsonb_agg(row_value order by created_at desc,measurement_id)
      from (
        select jsonb_build_object('id',measurement.id::text,'contractId',measurement.contract_id::text,
        'professionalName',cp.name,'status',measurement.status,'revision',measurement.revision,
        'measuredOn',measurement.measured_on::text,'dueOn',measurement.due_on::text,
        'amountCents',measurement.amount_cents::text,'approvalEventId',measurement.approval_event_id::text,
        'operationId',measurement.operation_id::text,'obligationId',measurement.obligation_id::text,
        'approvedBy',measurement.approved_by::text,'approvedAt',measurement.approved_at::text,
        'cancelledBy',measurement.cancelled_by::text,'cancelledAt',measurement.cancelled_at::text,
        'cancellationReason',measurement.cancellation_reason,'revisionHistory',revisions.history,
        'lines',measurement_lines.items) as row_value,measurement.created_at as created_at,measurement.id as measurement_id
      from public.professional_measurements measurement
      join public.professional_contracts contract on contract.work_id=measurement.work_id and contract.id=measurement.contract_id
      join public.counterparties cp on cp.work_id=contract.work_id and cp.id=contract.counterparty_id
      left join lateral (
         select jsonb_agg(jsonb_build_object('contractLineId',line.id::text,'scopeName',line.scope_name,
          'pricingMode',line.pricing_mode,'unit',line.unit,'quantity',ml.quantity::text,
          'unitPrice',line.unit_price::text,'amountCents',round(ml.quantity*line.unit_price*100)::bigint::text)
           order by line.scope_name,line.id) as items
        from public.professional_measurement_lines ml
        join public.professional_contract_lines line on line.work_id=ml.work_id and line.id=ml.contract_line_id
        where ml.work_id=measurement.work_id and ml.measurement_id=measurement.id
      ) measurement_lines on true
      left join lateral (
        select jsonb_agg(jsonb_build_object('revision',history.revision,'actorId',history.actor_id::text,
          'snapshot',history.snapshot,'createdAt',history.created_at::text) order by history.revision) as history
        from public.professional_measurement_revisions history
        where history.work_id=measurement.work_id and history.measurement_id=measurement.id
      ) revisions on true
      where measurement.work_id=p_work_id
      order by measurement.created_at desc,measurement.id limit 500
      ) limited_measurements
    ),'[]'::jsonb),
    'advances',coalesce((
      select jsonb_agg(row_value order by occurred_on desc,advance_id)
      from (
        select jsonb_build_object('id',advance.id::text,'contractId',advance.contract_id::text,
        'professionalName',cp.name,'occurredOn',advance.occurred_on::text,'amountCents',advance.amount_cents::text,
        'reason',advance.reason,'financeEventId',advance.finance_event_id::text,'creditEffectId',advance.credit_effect_id::text,
        'availableCents',(credit.delta_cents+coalesce(consumed.amount_cents,0))::text) as row_value,
        advance.occurred_on as occurred_on,advance.id as advance_id
      from public.professional_advances advance
      join public.professional_contracts contract on contract.work_id=advance.work_id and contract.id=advance.contract_id
      join public.counterparties cp on cp.work_id=contract.work_id and cp.id=contract.counterparty_id
      join public.supplier_credit_effects credit on credit.work_id=advance.work_id and credit.id=advance.credit_effect_id
      left join lateral (select sum(child.delta_cents)::numeric as amount_cents from public.supplier_credit_effects child
        where child.work_id=credit.work_id and child.source_effect_id=credit.id) consumed on true
      where advance.work_id=p_work_id
      order by advance.occurred_on desc,advance.id limit 500
      ) limited_advances
    ),'[]'::jsonb),
    'credits',coalesce((
      select jsonb_agg(row_value order by created_at,credit_effect_id)
      from (
        select jsonb_build_object('contractId',source.contract_id::text,'creditEffectId',credit.id::text,
        'sourceType',source.source_type,'amountCents',credit.delta_cents::text,
        'availableCents',(credit.delta_cents+coalesce(consumed.amount_cents,0))::text) as row_value,
        source.created_at as created_at,source.credit_effect_id as credit_effect_id
      from public.professional_contract_credits source
      join public.supplier_credit_effects credit on credit.work_id=source.work_id and credit.id=source.credit_effect_id
      left join lateral (select sum(child.delta_cents)::numeric as amount_cents from public.supplier_credit_effects child
        where child.work_id=credit.work_id and child.source_effect_id=credit.id) consumed on true
      where source.work_id=p_work_id and credit.delta_cents > 0
      order by source.created_at,source.credit_effect_id limit 500
      ) limited_credits
    ),'[]'::jsonb),
    'payables',coalesce((
      select jsonb_agg(row_value order by due_on,installment_id)
      from (
        select jsonb_build_object('contractId',measurement.contract_id::text,'measurementId',measurement.id::text,
        'professionalName',cp.name,'installmentId',installment.id::text,'dueOn',coalesce(latest_due.new_due_on,installment.due_on)::text,
        'originalCents',installment.original_amount_cents::text,'adjustedCents',coalesce(adj.amount_cents,0)::text,
        'settledCents',coalesce(alloc.amount_cents,0)::text,
        'remainingCents',(installment.original_amount_cents+coalesce(adj.amount_cents,0)-coalesce(alloc.amount_cents,0))::text) as row_value,
        coalesce(latest_due.new_due_on,installment.due_on) as due_on,installment.id as installment_id
      from public.professional_measurements measurement
      join public.professional_contracts contract on contract.work_id=measurement.work_id and contract.id=measurement.contract_id
      join public.counterparties cp on cp.work_id=contract.work_id and cp.id=contract.counterparty_id
      join public.installments installment on installment.work_id=measurement.work_id
        and installment.obligation_id=measurement.obligation_id
      left join lateral (select sum(amount_delta_cents)::numeric as amount_cents from public.installment_adjustments a
        where a.work_id=installment.work_id and a.installment_id=installment.id) adj on true
      left join lateral (select sum(amount_cents)::numeric as amount_cents from public.payment_allocations a
        where a.work_id=installment.work_id and a.installment_id=installment.id) alloc on true
      left join lateral (select new_due_on from public.installment_adjustments a
        where a.work_id=installment.work_id and a.installment_id=installment.id and a.new_due_on is not null
        order by a.created_at desc,a.id desc limit 1) latest_due on true
      where measurement.work_id=p_work_id and measurement.status in ('approved','cancelled')
      order by coalesce(latest_due.new_due_on,installment.due_on),installment.id limit 500
      ) limited_payables
    ),'[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

alter function public.save_professional_contract(uuid,uuid,text,text,text,text,text,uuid,integer,date,date,text,text,jsonb) owner to postgres;
alter function public.create_professional_measurement(uuid,uuid,date,jsonb) owner to postgres;
alter function public.update_professional_measurement(uuid,uuid,integer,date,jsonb) owner to postgres;
alter function public.approve_professional_measurement(uuid,uuid,integer,date,uuid) owner to postgres;
alter function public.record_professional_advance(uuid,uuid,uuid,text,date,text,uuid) owner to postgres;
alter function public.apply_professional_credit(uuid,uuid,uuid,uuid,text,date,uuid) owner to postgres;
alter function public.cancel_professional_measurement(uuid,uuid,integer,date,text,uuid) owner to postgres;
alter function public.professional_overview(uuid) owner to postgres;

revoke all on function public.save_professional_contract(uuid,uuid,text,text,text,text,text,uuid,integer,date,date,text,text,jsonb) from public,anon;
revoke all on function public.create_professional_measurement(uuid,uuid,date,jsonb) from public,anon;
revoke all on function public.update_professional_measurement(uuid,uuid,integer,date,jsonb) from public,anon;
revoke all on function public.approve_professional_measurement(uuid,uuid,integer,date,uuid) from public,anon;
revoke all on function public.record_professional_advance(uuid,uuid,uuid,text,date,text,uuid) from public,anon;
revoke all on function public.apply_professional_credit(uuid,uuid,uuid,uuid,text,date,uuid) from public,anon;
revoke all on function public.cancel_professional_measurement(uuid,uuid,integer,date,text,uuid) from public,anon;
revoke all on function public.professional_overview(uuid) from public,anon;
grant execute on function public.save_professional_contract(uuid,uuid,text,text,text,text,text,uuid,integer,date,date,text,text,jsonb) to authenticated;
grant execute on function public.create_professional_measurement(uuid,uuid,date,jsonb) to authenticated;
grant execute on function public.update_professional_measurement(uuid,uuid,integer,date,jsonb) to authenticated;
grant execute on function public.approve_professional_measurement(uuid,uuid,integer,date,uuid) to authenticated;
grant execute on function public.record_professional_advance(uuid,uuid,uuid,text,date,text,uuid) to authenticated;
grant execute on function public.apply_professional_credit(uuid,uuid,uuid,uuid,text,date,uuid) to authenticated;
grant execute on function public.cancel_professional_measurement(uuid,uuid,integer,date,text,uuid) to authenticated;
grant execute on function public.professional_overview(uuid) to authenticated;
