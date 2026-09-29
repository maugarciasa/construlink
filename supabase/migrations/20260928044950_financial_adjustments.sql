-- Financial adjustments are additive ledger events. Paid obligations and source
-- events remain immutable; a correction is always represented by new rows.

create table public.supplier_credit_claims (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  finance_event_id uuid not null,
  operation_id uuid not null,
  counterparty_id uuid not null,
  payment_id uuid not null,
  amount_cents bigint not null check (amount_cents > 0),
  reason text not null check (length(btrim(reason)) between 1 and 1000),
  created_at timestamptz not null default now(),
  unique (work_id, id),
  constraint supplier_credit_claim_event_work_fk foreign key (work_id, finance_event_id)
    references public.finance_events(work_id, id) on delete restrict,
  constraint supplier_credit_claim_operation_work_fk foreign key (work_id, operation_id)
    references public.operations(work_id, id) on delete restrict,
  constraint supplier_credit_claim_counterparty_work_fk foreign key (work_id, counterparty_id)
    references public.counterparties(work_id, id) on delete restrict,
  constraint supplier_credit_claim_payment_work_fk foreign key (work_id, payment_id)
    references public.payments(work_id, id) on delete restrict
);
create index supplier_credit_claim_payment_idx on public.supplier_credit_claims (work_id, payment_id, operation_id, created_at, id);
create index supplier_credit_claim_event_idx on public.supplier_credit_claims (work_id, finance_event_id, id);

create table public.supplier_credit_claim_decisions (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  claim_id uuid not null,
  finance_event_id uuid not null,
  decision text not null check (decision in ('accept', 'reject')),
  amount_cents bigint not null check (amount_cents > 0),
  reason text not null check (length(btrim(reason)) between 1 and 1000),
  created_at timestamptz not null default now(),
  unique (work_id, id),
  constraint supplier_credit_claim_decision_claim_work_fk foreign key (work_id, claim_id)
    references public.supplier_credit_claims(work_id, id) on delete restrict,
  constraint supplier_credit_claim_decision_event_work_fk foreign key (work_id, finance_event_id)
    references public.finance_events(work_id, id) on delete restrict
);
create index supplier_credit_claim_decision_claim_idx on public.supplier_credit_claim_decisions (work_id, claim_id, created_at, id);
create index supplier_credit_claim_decision_event_idx on public.supplier_credit_claim_decisions (work_id, finance_event_id, id);

create trigger supplier_credit_claims_immutable before update or delete on public.supplier_credit_claims
for each row execute function public.prevent_financial_history_mutation();
create trigger supplier_credit_claim_decisions_immutable before update or delete on public.supplier_credit_claim_decisions
for each row execute function public.prevent_financial_history_mutation();

alter table public.supplier_credit_claims enable row level security;
alter table public.supplier_credit_claim_decisions enable row level security;
create policy supplier_credit_claims_owner_select on public.supplier_credit_claims
for select to authenticated, construlink_finance_executor using (public.owns_work(work_id));
create policy supplier_credit_claim_decisions_owner_select on public.supplier_credit_claim_decisions
for select to authenticated, construlink_finance_executor using (public.owns_work(work_id));
create policy supplier_credit_claims_executor_insert on public.supplier_credit_claims
for insert to construlink_finance_executor with check (
  public.owns_work(work_id) and exists (
    select 1 from public.finance_events as event
    where event.work_id = supplier_credit_claims.work_id
      and event.id = supplier_credit_claims.finance_event_id
      and event.actor_id = (select public.current_actor_id())
  )
);
create policy supplier_credit_claim_decisions_executor_insert on public.supplier_credit_claim_decisions
for insert to construlink_finance_executor with check (
  public.owns_work(work_id) and exists (
    select 1 from public.finance_events as event
    where event.work_id = supplier_credit_claim_decisions.work_id
      and event.id = supplier_credit_claim_decisions.finance_event_id
      and event.actor_id = (select public.current_actor_id())
  )
);
revoke all on table public.supplier_credit_claims, public.supplier_credit_claim_decisions from public, anon;
grant select on table public.supplier_credit_claims, public.supplier_credit_claim_decisions to authenticated;
grant select, insert on table public.supplier_credit_claims, public.supplier_credit_claim_decisions to construlink_finance_executor;

-- A discount can change money without changing received/committed quantity.
alter table public.commitment_effects drop constraint commitment_effects_quantity_delta_check;
alter table public.commitment_effects drop constraint commitment_effects_amount_delta_cents_check;
alter table public.commitment_effects add constraint commitment_effects_nonzero_check
  check (quantity_delta <> 0 or amount_delta_cents <> 0);
alter table public.recognition_effects drop constraint recognition_effects_quantity_delta_check;
alter table public.recognition_effects drop constraint recognition_effects_amount_delta_cents_check;
alter table public.recognition_effects add constraint recognition_effects_nonzero_check
  check (quantity_delta <> 0 or amount_delta_cents <> 0);

-- A correction of a cash event must be distinguishable from a real refund.
alter table public.cash_entries drop constraint cash_entries_entry_type_check;
alter table public.cash_entries add constraint cash_entries_entry_type_check
  check (entry_type in ('opening', 'payment', 'refund', 'reversal', 'funding', 'loan_disbursement', 'loan_repayment', 'transfer'));
alter table public.cash_entries drop constraint cash_entries_check;
alter table public.cash_entries add constraint cash_entries_reference_shape_check check (
  (entry_type = 'opening' and payment_id is null and funding_source_id is null and loan_id is null and transfer_key is null)
  or (entry_type in ('payment','refund','reversal') and payment_id is not null and funding_source_id is null and loan_id is null and transfer_key is null)
  or (entry_type = 'funding' and payment_id is null and funding_source_id is not null and loan_id is null and transfer_key is null)
  or (entry_type in ('loan_disbursement','loan_repayment') and payment_id is null and funding_source_id is null and loan_id is not null and transfer_key is null)
  or (entry_type = 'transfer' and payment_id is null and funding_source_id is null and loan_id is null and transfer_key is not null)
);

create function app_private.execute_financial_adjustment_command(
  p_work_id uuid,
  p_key uuid,
  p_command jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid;
  v_type text;
  v_hash bytea;
  v_request public.command_requests%rowtype;
  v_source public.finance_events%rowtype;
  v_event_id uuid;
  v_source_event_id uuid;
  v_operation public.operations%rowtype;
  v_item public.operation_items%rowtype;
  v_obligation public.obligations%rowtype;
  v_installment public.installments%rowtype;
  v_payment public.payments%rowtype;
  v_claim public.supplier_credit_claims%rowtype;
  v_credit public.supplier_credit_effects%rowtype;
  v_account public.financial_accounts%rowtype;
  v_item_record jsonb;
  v_alloc_record jsonb;
  v_result jsonb;
  v_reason text;
  v_date_text text;
  v_today date;
  v_date date;
  v_quantity numeric(18,6);
  v_committed_quantity numeric;
  v_recognized_quantity numeric;
  v_committed_amount numeric;
  v_recognized_amount numeric;
  v_amount bigint;
  v_line_amount bigint;
  v_expected_amount bigint;
  v_total numeric := 0;
  v_allocated numeric;
  v_credit_total numeric;
  v_open numeric;
  v_available numeric;
  v_decided numeric;
  v_claim_id uuid;
  v_payment_id uuid;
  v_credit_effect_id uuid;
  v_cash_account_id uuid;
  v_operation_version integer;
  v_operation_item_id uuid;
  v_installment_id uuid;
  v_status text;
  v_mode text;
  v_claim_ids uuid[] := array[]::uuid[];
  v_accepted_credit numeric := 0;
begin
  v_actor_id := public.current_actor_id();
  if v_actor_id is null or p_work_id is null or p_key is null
     or not coalesce(public.owns_work(p_work_id), false) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  -- Every adjustment serializes on the same work row before idempotency or balances.
  perform 1 from public.works where id = p_work_id for update;
  if not found then raise exception using errcode = '42501', message = 'work not found'; end if;

  if p_command is null or jsonb_typeof(p_command) is distinct from 'object'
     or jsonb_typeof(p_command->'version') is distinct from 'number'
     or p_command->>'version' is distinct from '1'
     or jsonb_typeof(p_command->'type') is distinct from 'string' then
    raise exception using errcode = '22023', message = 'financial command envelope is invalid';
  end if;
  v_type := p_command->>'type';
  if v_type not in ('adjust', 'cancel', 'return', 'refund', 'reverse') then
    raise exception using errcode = '22023', message = 'adjustment command type is not available';
  end if;
  v_hash := extensions.digest(pg_catalog.convert_to(p_command::text, 'UTF8'), 'sha256');
  select * into v_request from public.command_requests
  where work_id = p_work_id and actor_id = v_actor_id and idempotency_key = p_key;
  if found then
    if v_request.payload_hash is distinct from v_hash then
      raise exception using errcode = '23505', message = 'idempotency key was already used with another payload';
    end if;
    return v_request.result;
  end if;

  v_date_text := p_command->>'occurredOn';
  if jsonb_typeof(p_command->'occurredOn') is distinct from 'string'
     or coalesce(v_date_text, '') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception using errcode = '22023', message = 'occurredOn must be a valid civil date';
  end if;
  begin
    v_date := v_date_text::date;
    select (pg_catalog.now() at time zone work.timezone)::date into v_today
    from public.works as work where work.id = p_work_id;
  exception when others then
    raise exception using errcode = '22023', message = 'occurredOn or work timezone is invalid';
  end;
  if v_date::text <> v_date_text or v_date > v_today then
    raise exception using errcode = '22023', message = 'occurredOn must be a valid non-future date';
  end if;
  v_reason := btrim(coalesce(p_command->>'reason', ''));
  if length(v_reason) not between 1 and 1000 then
    raise exception using errcode = '22023', message = 'reason is required';
  end if;

  if v_type in ('cancel', 'return') or (v_type = 'adjust' and p_command->>'mode' = 'discount') then
    -- Operation-item adjustments share the same explicit item -> installment/payment rateio.
    v_mode := coalesce(p_command->>'mode', v_type);
    if v_type in ('cancel','return') then
      if v_type = 'cancel' and
         (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
           is distinct from array['expectedVersion','items','occurredOn','operationId','reason','type','version']::text[] then
        raise exception using errcode = '22023', message = 'adjustment command fields are invalid';
      elsif v_type = 'return' and
         (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
           is distinct from array['creditStatus','expectedVersion','items','occurredOn','operationId','reason','type','version']::text[] then
        raise exception using errcode = '22023', message = 'adjustment command fields are invalid';
      end if;
    else
      if (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
           is distinct from array['expectedVersion','items','mode','occurredOn','operationId','reason','type','version']::text[] then
        raise exception using errcode = '22023', message = 'discount command fields are invalid';
      end if;
    end if;
    if jsonb_typeof(p_command->'items') is distinct from 'array'
       or jsonb_array_length(p_command->'items') < 1
       or jsonb_array_length(p_command->'items') > 100 then
      raise exception using errcode = '22023', message = 'adjustment items must be a non-empty array';
    end if;
    if (select count(*) from jsonb_array_elements(p_command->'items'))
       <> (select count(distinct value->>'operationItemId') from jsonb_array_elements(p_command->'items')) then
      raise exception using errcode = '22023', message = 'duplicate operation items are not allowed';
    end if;
    v_operation_item_id := null;
    begin
      v_operation_item_id := (p_command->>'operationId')::uuid;
      v_operation_version := (p_command->>'expectedVersion')::integer;
    exception when others then
      raise exception using errcode = '22023', message = 'operation identity or version is invalid';
    end;
    select * into v_operation from public.operations
    where work_id = p_work_id and id = v_operation_item_id for update;
    if not found or v_operation.status <> 'confirmed' then
      raise exception using errcode = '23503', message = 'confirmed operation not found in this work';
    end if;
    if v_operation.version is distinct from v_operation_version then
      raise exception using errcode = '40001', message = 'operation changed; reload before adjusting';
    end if;
    if v_operation.discount_cents > 0 and v_type in ('cancel','return','adjust') then
      raise exception using errcode='23514', message='aggregate operation discount has no item-level rateio';
    end if;
    if v_operation.freight_cents > 0 and v_type = 'cancel' then
      raise exception using errcode='23514', message='cancellation with aggregate freight has no safe item-level rateio';
    end if;
    if v_operation.version = 2147483647 then
      raise exception using errcode = '22003', message = 'operation version exceeds supported range';
    end if;
    if v_type='return' and coalesce(p_command->>'creditStatus','') not in ('claimed','accepted') then
      raise exception using errcode='22023', message='creditStatus must be claimed or accepted';
    end if;
    v_type := case when v_mode = 'discount' then 'adjust' else v_type end;
    insert into public.finance_events (work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
    values (p_work_id, v_actor_id, v_type, v_date, v_reason, p_key, 1)
    returning id into v_event_id;

    for v_item_record in select value from jsonb_array_elements(p_command->'items') as rows(value) loop
      if v_type = 'cancel' then
        if jsonb_typeof(v_item_record) is distinct from 'object'
           or (select array_agg(key order by key) from jsonb_object_keys(v_item_record) as keys(key))
              is distinct from array['amountCents','obligationAdjustments','operationItemId','quantity']::text[] then
          raise exception using errcode = '22023', message = 'cancel item is invalid';
        end if;
      elsif v_type = 'return' then
        if jsonb_typeof(v_item_record) is distinct from 'object'
           or (select array_agg(key order by key) from jsonb_object_keys(v_item_record) as keys(key))
              is distinct from array['amountCents','creditAllocations','obligationAdjustments','operationItemId','quantity']::text[] then
          raise exception using errcode = '22023', message = 'return item is invalid';
        end if;
      else
        if jsonb_typeof(v_item_record) is distinct from 'object'
           or (select array_agg(key order by key) from jsonb_object_keys(v_item_record) as keys(key))
              is distinct from array['amountCents','creditAllocations','obligationAdjustments','operationItemId']::text[] then
          raise exception using errcode = '22023', message = 'discount item is invalid';
        end if;
      end if;
      if jsonb_typeof(v_item_record->'operationItemId') is distinct from 'string'
         or jsonb_typeof(v_item_record->'amountCents') is distinct from 'string'
         or coalesce(v_item_record->>'amountCents','') !~ '^[1-9][0-9]*$'
         or jsonb_typeof(v_item_record->'obligationAdjustments') is distinct from 'array'
         or (v_type <> 'cancel' and jsonb_typeof(v_item_record->'creditAllocations') is distinct from 'array') then
        raise exception using errcode = '22023', message = 'adjustment item values are invalid';
      end if;
      begin
        v_operation_item_id := (v_item_record->>'operationItemId')::uuid;
        v_line_amount := (v_item_record->>'amountCents')::bigint;
        if v_type <> 'adjust' then v_quantity := (v_item_record->>'quantity')::numeric(18,6); end if;
      exception when others then
        raise exception using errcode = '22023', message = 'adjustment item values are invalid';
      end;
      if v_line_amount <= 0 or (v_type <> 'adjust' and v_quantity <= 0) then
        raise exception using errcode = '22023', message = 'adjustment amount and quantity must be positive';
      end if;
      select * into v_item from public.operation_items
      where work_id = p_work_id and id = v_operation_item_id and operation_id = v_operation.id;
      if not found then raise exception using errcode = '23503', message = 'operation item not found in this commitment'; end if;
      select coalesce(sum(quantity_delta), 0)::numeric, coalesce(sum(amount_delta_cents), 0)::numeric
        into v_committed_quantity, v_committed_amount from public.commitment_effects
      where work_id = p_work_id and operation_item_id = v_item.id;
      select coalesce(sum(quantity_delta), 0)::numeric, coalesce(sum(amount_delta_cents), 0)::numeric
        into v_recognized_quantity, v_recognized_amount from public.recognition_effects
      where work_id = p_work_id and operation_item_id = v_item.id;
      if v_type = 'cancel' then
        if v_quantity > v_committed_quantity - v_recognized_quantity then
          raise exception using errcode = '23514', message = 'cancel can only remove unrecognized commitment quantity';
        end if;
        v_expected_amount := pg_catalog.round((v_committed_quantity - v_recognized_quantity) * v_item.unit_price * 100)
          - pg_catalog.round((v_committed_quantity - v_recognized_quantity - v_quantity) * v_item.unit_price * 100);
      elsif v_type = 'return' then
        if v_quantity > v_recognized_quantity or v_quantity > v_committed_quantity then
          raise exception using errcode = '23514', message = 'return quantity exceeds accepted received quantity';
        end if;
        if exists (select 1 from public.recognition_effects where work_id = p_work_id
                   and operation_item_id = v_item.id and quantity_delta = 0) then
          raise exception using errcode = '23514', message = 'return after a price discount needs an explicit item valuation';
        end if;
        v_expected_amount := pg_catalog.round(v_recognized_quantity * v_item.unit_price * 100)
          - pg_catalog.round((v_recognized_quantity - v_quantity) * v_item.unit_price * 100);
      else
        if v_line_amount > v_recognized_amount or v_line_amount > v_committed_amount then
          raise exception using errcode = '23514', message = 'discount exceeds recognized cost or commitment';
        end if;
        v_expected_amount := v_line_amount;
      end if;
      if v_line_amount is distinct from v_expected_amount or v_expected_amount <= 0 then
        raise exception using errcode = '23514', message = 'item cents do not match the deterministic item amount';
      end if;
      if jsonb_typeof(v_item_record->'obligationAdjustments') is distinct from 'array' then
        raise exception using errcode = '22023', message = 'obligationAdjustments must be an array';
      end if;
      v_allocated := 0;
      if (select count(*) from jsonb_array_elements(v_item_record->'obligationAdjustments'))
         <> (select count(distinct value->>'installmentId') from jsonb_array_elements(v_item_record->'obligationAdjustments')) then
        raise exception using errcode='22023', message='duplicate installment allocations are not allowed';
      end if;
      for v_alloc_record in select value from jsonb_array_elements(v_item_record->'obligationAdjustments') as rows(value) loop
        if jsonb_typeof(v_alloc_record) is distinct from 'object'
           or (select array_agg(key order by key) from jsonb_object_keys(v_alloc_record) as keys(key))
              is distinct from array['amountCents','installmentId']::text[]
           or jsonb_typeof(v_alloc_record->'installmentId') is distinct from 'string'
           or jsonb_typeof(v_alloc_record->'amountCents') is distinct from 'string'
           or coalesce(v_alloc_record->>'amountCents','') !~ '^[1-9][0-9]*$' then
          raise exception using errcode = '22023', message = 'installment adjustment allocation is invalid';
        end if;
        begin
          v_installment_id := (v_alloc_record->>'installmentId')::uuid;
          v_amount := (v_alloc_record->>'amountCents')::bigint;
        exception when others then
          raise exception using errcode = '22023', message = 'installment adjustment allocation is invalid';
        end;
        select installment.* into v_installment
        from public.installments as installment join public.obligations as obligation
          on obligation.work_id = installment.work_id and obligation.id = installment.obligation_id
        where installment.work_id = p_work_id and installment.id = v_installment_id
          and obligation.operation_id = v_operation.id;
        if not found then raise exception using errcode = '23503', message = 'installment is not for this operation'; end if;
        select coalesce(sum(amount_delta_cents), 0)::numeric into v_total
        from public.installment_adjustments where work_id = p_work_id and installment_id = v_installment.id;
        select coalesce(sum(amount_cents), 0)::numeric into v_open
        from public.payment_allocations where work_id = p_work_id and installment_id = v_installment.id;
        v_open := v_installment.original_amount_cents + v_total - v_open;
        if v_amount > v_open then raise exception using errcode = '23514', message = 'adjustment exceeds unpaid installment balance'; end if;
        v_allocated := v_allocated + v_amount;
      end loop;
      v_credit_total := 0;
      if v_type <> 'cancel' then
        if (select count(*) from jsonb_array_elements(v_item_record->'creditAllocations'))
           <> (select count(distinct value->>'paymentId') from jsonb_array_elements(v_item_record->'creditAllocations')) then
          raise exception using errcode='22023', message='duplicate source payment allocations are not allowed';
        end if;
        for v_alloc_record in select value from jsonb_array_elements(v_item_record->'creditAllocations') as rows(value) loop
          if jsonb_typeof(v_alloc_record) is distinct from 'object'
             or (select array_agg(key order by key) from jsonb_object_keys(v_alloc_record) as keys(key))
               is distinct from array['amountCents','paymentId']::text[]
             or jsonb_typeof(v_alloc_record->'paymentId') is distinct from 'string'
             or jsonb_typeof(v_alloc_record->'amountCents') is distinct from 'string'
             or coalesce(v_alloc_record->>'amountCents','') !~ '^[1-9][0-9]*$' then
            raise exception using errcode='22023', message='credit allocation is invalid';
          end if;
          v_credit_total := v_credit_total + (v_alloc_record->>'amountCents')::numeric;
        end loop;
      end if;
      if v_type = 'cancel' and v_allocated <> v_expected_amount then
        raise exception using errcode = '23514', message = 'cancel must allocate its full amount to open installments';
      end if;
      if v_type in ('return','adjust') and v_allocated + v_credit_total <> v_line_amount then
        raise exception using errcode='23514', message='open installment and paid credit allocations must equal the item adjustment';
      end if;
    end loop;

    -- Check combined allocations before any immutable effects are written.
    for v_item_record in
      select jsonb_build_object('installmentId', item.value->>'installmentId', 'amountCents', sum((item.value->>'amountCents')::numeric)::text) as value
      from jsonb_array_elements(p_command->'items') as lines(value)
      cross join lateral jsonb_array_elements(lines.value->'obligationAdjustments') as item(value)
      group by item.value->>'installmentId'
    loop
      v_installment_id := (v_item_record->>'installmentId')::uuid;
      v_amount := (v_item_record->>'amountCents')::bigint;
      select installment.* into v_installment from public.installments as installment
      join public.obligations as obligation on obligation.work_id=installment.work_id and obligation.id=installment.obligation_id
      where installment.work_id=p_work_id and installment.id=v_installment_id and obligation.operation_id=v_operation.id;
      if not found then raise exception using errcode='23503', message='installment is not for this operation'; end if;
      select coalesce(sum(amount_delta_cents),0)::numeric into v_allocated from public.installment_adjustments
        where work_id=p_work_id and installment_id=v_installment.id;
      select coalesce(sum(amount_cents),0)::numeric into v_open from public.payment_allocations
        where work_id=p_work_id and installment_id=v_installment.id;
      if v_amount > v_installment.original_amount_cents + v_allocated - v_open then
        raise exception using errcode='23514', message='combined item adjustments exceed unpaid installment balance';
      end if;
    end loop;
    for v_item_record in
      select jsonb_build_object('paymentId', credit.value->>'paymentId', 'amountCents', sum((credit.value->>'amountCents')::numeric)::text) as value
      from jsonb_array_elements(p_command->'items') as lines(value)
      cross join lateral jsonb_array_elements(coalesce(lines.value->'creditAllocations','[]'::jsonb)) as credit(value)
      group by credit.value->>'paymentId'
    loop
      v_payment_id := (v_item_record->>'paymentId')::uuid;
      v_amount := (v_item_record->>'amountCents')::bigint;
      select payment.* into v_payment from public.payments as payment
      where payment.work_id=p_work_id and payment.id=v_payment_id and payment.counterparty_id=v_operation.counterparty_id;
      if not found then raise exception using errcode='23503', message='credit source payment is not for this operation supplier'; end if;
      select coalesce(sum(allocation.amount_cents),0)::numeric into v_available
      from public.payment_allocations as allocation join public.installments as installment
        on installment.work_id=allocation.work_id and installment.id=allocation.installment_id
      join public.obligations as obligation on obligation.work_id=installment.work_id and obligation.id=installment.obligation_id
      where allocation.work_id=p_work_id and allocation.payment_id=v_payment.id and obligation.operation_id=v_operation.id;
      select coalesce(sum(claim.amount_cents),0)::numeric into v_decided
      from public.supplier_credit_claims as claim
      where claim.work_id=p_work_id and claim.payment_id=v_payment.id and claim.operation_id=v_operation.id;
      if v_amount > v_available - v_decided then
        raise exception using errcode='23514', message='credit claim exceeds unreversed paid amount';
      end if;
    end loop;

    perform pg_catalog.set_config('construlink.operation_version_update', 'on', true);
    update public.operations set version=version+1
      where work_id=p_work_id and id=v_operation.id and version=v_operation_version
      returning version into v_operation_version;
    perform pg_catalog.set_config('construlink.operation_version_update', 'off', true);
    if not found then raise exception using errcode='40001', message='operation changed while adjusting'; end if;
    v_total := 0;
    for v_item_record in select value from jsonb_array_elements(p_command->'items') as rows(value) loop
      v_operation_item_id := (v_item_record->>'operationItemId')::uuid;
      v_line_amount := (v_item_record->>'amountCents')::bigint;
      v_amount := v_line_amount;
      if v_type = 'cancel' then
        v_quantity := (v_item_record->>'quantity')::numeric(18,6);
        insert into public.commitment_effects(work_id,finance_event_id,operation_item_id,quantity_delta,amount_delta_cents,occurred_on)
        values(p_work_id,v_event_id,v_operation_item_id,-v_quantity,-v_amount,v_date);
      elsif v_type = 'return' then
        v_quantity := (v_item_record->>'quantity')::numeric(18,6);
        insert into public.recognition_effects(work_id,finance_event_id,operation_item_id,quantity_delta,amount_delta_cents,occurred_on)
        values(p_work_id,v_event_id,v_operation_item_id,-v_quantity,-v_amount,v_date);
        insert into public.commitment_effects(work_id,finance_event_id,operation_item_id,quantity_delta,amount_delta_cents,occurred_on)
        values(p_work_id,v_event_id,v_operation_item_id,-v_quantity,-v_amount,v_date);
      else
        insert into public.recognition_effects(work_id,finance_event_id,operation_item_id,quantity_delta,amount_delta_cents,occurred_on)
        values(p_work_id,v_event_id,v_operation_item_id,0,-v_amount,v_date);
        insert into public.commitment_effects(work_id,finance_event_id,operation_item_id,quantity_delta,amount_delta_cents,occurred_on)
        values(p_work_id,v_event_id,v_operation_item_id,0,-v_amount,v_date);
      end if;
      for v_alloc_record in select value from jsonb_array_elements(v_item_record->'obligationAdjustments') as rows(value) loop
        insert into public.installment_adjustments(work_id,installment_id,finance_event_id,amount_delta_cents,reason)
        values(p_work_id,(v_alloc_record->>'installmentId')::uuid,v_event_id,-(v_alloc_record->>'amountCents')::bigint,v_reason);
      end loop;
      if v_type in ('return','adjust') then
        for v_alloc_record in select value from jsonb_array_elements(v_item_record->'creditAllocations') as rows(value) loop
          insert into public.supplier_credit_claims(work_id,finance_event_id,operation_id,counterparty_id,payment_id,amount_cents,reason)
          values(p_work_id,v_event_id,v_operation.id,v_operation.counterparty_id,(v_alloc_record->>'paymentId')::uuid,
            (v_alloc_record->>'amountCents')::bigint,v_reason)
          returning id into v_claim_id;
          v_claim_ids := array_append(v_claim_ids,v_claim_id);
          if v_type = 'adjust' or p_command->>'creditStatus' = 'accepted' then
            insert into public.supplier_credit_claim_decisions(work_id,claim_id,finance_event_id,decision,amount_cents,reason)
            values(p_work_id,v_claim_id,v_event_id,'accept',(v_alloc_record->>'amountCents')::bigint,v_reason);
            insert into public.supplier_credit_effects(work_id,finance_event_id,counterparty_id,payment_id,effect_type,delta_cents,reason)
            values(p_work_id,v_event_id,v_operation.counterparty_id,(v_alloc_record->>'paymentId')::uuid,'grant',
              (v_alloc_record->>'amountCents')::bigint,v_reason);
            v_accepted_credit := v_accepted_credit + (v_alloc_record->>'amountCents')::numeric;
          end if;
        end loop;
      end if;
      v_total := v_total + v_line_amount;
    end loop;
    if v_total > 9223372036854775807 or v_accepted_credit > 9223372036854775807 then
      raise exception using errcode='22003', message='adjustment total exceeds supported cents';
    end if;
    if v_type = 'cancel' and not exists (
      select 1 from public.operation_items as item
      where item.work_id=p_work_id and item.operation_id=v_operation.id
        and coalesce((select sum(effect.quantity_delta) from public.commitment_effects as effect
          where effect.work_id=item.work_id and effect.operation_item_id=item.id),0) > 0
    ) and not exists (
      select 1 from public.operation_items as item
      where item.work_id=p_work_id and item.operation_id=v_operation.id
        and coalesce((select sum(effect.quantity_delta) from public.recognition_effects as effect
          where effect.work_id=item.work_id and effect.operation_item_id=item.id),0) > 0
    ) then
      perform pg_catalog.set_config('construlink.operation_transition','on',true);
      update public.operations set status='cancelled',version=version
        where work_id=p_work_id and id=v_operation.id;
      perform pg_catalog.set_config('construlink.operation_transition','off',true);
    end if;
    if v_type = 'cancel' then
      v_result := pg_catalog.jsonb_build_object('type','cancel','eventId',v_event_id::text,'operationId',v_operation.id::text,
        'adjustedAmountCents',v_total::text,'operationVersion',v_operation_version);
    elsif v_type = 'return' then
      v_result := pg_catalog.jsonb_build_object('type','return','eventId',v_event_id::text,'operationId',v_operation.id::text,
        'returnedAmountCents',v_total::text,'creditClaimIds',to_jsonb(v_claim_ids),'acceptedCreditCents',v_accepted_credit::text,
        'operationVersion',v_operation_version);
    else
      v_result := pg_catalog.jsonb_build_object('type','adjust','mode','discount','eventId',v_event_id::text,
        'operationId',v_operation.id::text,'decidedAmountCents',v_total::text,'operationVersion',v_operation_version,
        'creditClaimIds',to_jsonb(v_claim_ids));
    end if;

  elsif v_type = 'adjust' then
    if (coalesce(p_command->>'mode','') not in ('accept_credit','reject_credit')
       or (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
         is distinct from array['amountCents','claimId','mode','occurredOn','reason','type','version']::text[]
       or jsonb_typeof(p_command->'amountCents') is distinct from 'string'
       or coalesce(p_command->>'amountCents','') !~ '^[1-9][0-9]*$') then
      raise exception using errcode='22023', message='credit decision command is invalid';
    end if;
    begin
      v_claim_id := (p_command->>'claimId')::uuid;
      v_amount := (p_command->>'amountCents')::bigint;
    exception when others then raise exception using errcode='22023', message='credit claim or amount is invalid';
    end;
    select * into v_claim from public.supplier_credit_claims where work_id=p_work_id and id=v_claim_id;
    if not found then raise exception using errcode='23503', message='supplier credit claim not found in this work'; end if;
    select coalesce(sum(amount_cents),0)::numeric into v_decided from public.supplier_credit_claim_decisions
    where work_id=p_work_id and claim_id=v_claim.id;
    if v_amount > v_claim.amount_cents - v_decided then
      raise exception using errcode='23514', message='credit decision exceeds undecided claim balance';
    end if;
    v_mode := p_command->>'mode';
    v_reason := btrim(p_command->>'reason');
    v_source_event_id := v_claim.finance_event_id;
    insert into public.finance_events(work_id,actor_id,type,occurred_on,reason,source_event_id,idempotency_key,command_version)
    values(p_work_id,v_actor_id,'adjust',v_date,v_reason,v_source_event_id,p_key,1) returning id into v_event_id;
    insert into public.supplier_credit_claim_decisions(work_id,claim_id,finance_event_id,decision,amount_cents,reason)
    values(p_work_id,v_claim.id,v_event_id,case when v_mode='accept_credit' then 'accept' else 'reject' end,v_amount,v_reason);
    if v_mode='accept_credit' then
      insert into public.supplier_credit_effects(work_id,finance_event_id,counterparty_id,payment_id,effect_type,delta_cents,reason)
      values(p_work_id,v_event_id,v_claim.counterparty_id,v_claim.payment_id,'grant',v_amount,v_reason);
    end if;
    v_result := pg_catalog.jsonb_build_object('type','adjust','eventId',v_event_id::text,'mode',v_mode,
      'claimId',v_claim.id::text,'decision',case when v_mode='accept_credit' then 'accept' else 'reject' end,
      'decidedAmountCents',v_amount::text);

  elsif v_type = 'refund' then
    if (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
         is distinct from array['accountId','amountCents','creditEffectId','occurredOn','reason','type','version']::text[]
       or jsonb_typeof(p_command->'amountCents') is distinct from 'string'
       or coalesce(p_command->>'amountCents','') !~ '^[1-9][0-9]*$' then
      raise exception using errcode='22023', message='refund command is invalid';
    end if;
    begin
      v_credit_effect_id := (p_command->>'creditEffectId')::uuid;
      v_cash_account_id := (p_command->>'accountId')::uuid;
      v_amount := (p_command->>'amountCents')::bigint;
    exception when others then raise exception using errcode='22023', message='refund references or amount are invalid';
    end;
    select * into v_credit from public.supplier_credit_effects
    where work_id=p_work_id and id=v_credit_effect_id and effect_type='grant' and delta_cents>0;
    if not found then raise exception using errcode='23503', message='accepted supplier credit not found'; end if;
    select coalesce(sum(child.delta_cents),0)::numeric into v_available from public.supplier_credit_effects as child
    where child.work_id=p_work_id and child.source_effect_id=v_credit.id;
    v_available := v_credit.delta_cents + v_available;
    if v_amount > v_available then raise exception using errcode='23514', message='refund exceeds free accepted supplier credit'; end if;
    select * into v_account from public.financial_accounts
    where work_id=p_work_id and id=v_cash_account_id and archived_at is null;
    if not found then raise exception using errcode='23503', message='active refund account not found in this work'; end if;
    v_reason := btrim(p_command->>'reason');
    insert into public.finance_events(work_id,actor_id,type,occurred_on,reason,source_event_id,idempotency_key,command_version)
    values(p_work_id,v_actor_id,'refund',v_date,v_reason,v_credit.finance_event_id,p_key,1) returning id into v_event_id;
    insert into public.payments(work_id,finance_event_id,counterparty_id,source_kind,financial_account_id,paid_on,amount_cents,created_by)
    values(p_work_id,v_event_id,v_credit.counterparty_id,'cash',v_account.id,v_date,v_amount,v_actor_id)
    returning id into v_payment_id;
    insert into public.cash_entries(work_id,finance_event_id,financial_account_id,entry_type,amount_cents,payment_id,occurred_on)
    values(p_work_id,v_event_id,v_account.id,'refund',v_amount,v_payment_id,v_date);
    insert into public.supplier_credit_effects(work_id,finance_event_id,counterparty_id,source_effect_id,effect_type,delta_cents,reason)
    values(p_work_id,v_event_id,v_credit.counterparty_id,v_credit.id,'refund',-v_amount,v_reason)
    returning id into v_credit_effect_id;
    v_result := pg_catalog.jsonb_build_object('type','refund','eventId',v_event_id::text,'paymentId',v_payment_id::text,
      'creditEffectId',v_credit_effect_id::text,'amountCents',v_amount::text);

  elsif v_type = 'reverse' then
    if (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
         is distinct from array['allocations','amountCents','occurredOn','paymentId','reason','sourceEventId','type','version']::text[]
       or jsonb_typeof(p_command->'amountCents') is distinct from 'string'
       or coalesce(p_command->>'amountCents','') !~ '^[1-9][0-9]*$'
       or jsonb_typeof(p_command->'allocations') is distinct from 'array' then
      raise exception using errcode='22023', message='reverse command is invalid';
    end if;
    begin
      v_source_event_id := (p_command->>'sourceEventId')::uuid;
      v_payment_id := (p_command->>'paymentId')::uuid;
      v_amount := (p_command->>'amountCents')::bigint;
    exception when others then raise exception using errcode='22023', message='reverse references or amount are invalid';
    end;
    select * into v_payment from public.payments where work_id=p_work_id and id=v_payment_id;
    if not found or v_payment.finance_event_id <> v_source_event_id then
      raise exception using errcode='23503', message='payment does not belong to the source event in this work';
    end if;
    select * into v_source from public.finance_events where work_id=p_work_id and id=v_source_event_id;
    if not found then raise exception using errcode='23503', message='source event not found in this work'; end if;
    v_reason := btrim(p_command->>'reason');
    if v_source.type in ('pay','record_expense') then
      if v_payment.source_kind <> 'cash' or jsonb_array_length(p_command->'allocations') < 1 then
        raise exception using errcode='23514', message='only allocated cash payments can be reversed with installment allocations';
      end if;
      if (select count(*) from jsonb_array_elements(p_command->'allocations'))
         <> (select count(distinct value->>'installmentId') from jsonb_array_elements(p_command->'allocations')) then
        raise exception using errcode='22023', message='duplicate reverse installment allocations are not allowed';
      end if;
      v_allocated := 0;
      for v_alloc_record in select value from jsonb_array_elements(p_command->'allocations') as rows(value) loop
        if jsonb_typeof(v_alloc_record) is distinct from 'object'
           or (select array_agg(key order by key) from jsonb_object_keys(v_alloc_record) as keys(key))
             is distinct from array['amountCents','installmentId']::text[]
           or jsonb_typeof(v_alloc_record->'amountCents') is distinct from 'string'
           or coalesce(v_alloc_record->>'amountCents','') !~ '^[1-9][0-9]*$' then
          raise exception using errcode='22023', message='reverse installment allocation is invalid';
        end if;
        begin
          v_installment_id := (v_alloc_record->>'installmentId')::uuid;
          v_amount := (v_alloc_record->>'amountCents')::bigint;
        exception when others then raise exception using errcode='22023', message='reverse installment allocation is invalid';
        end;
        select * into v_installment from public.installments where work_id=p_work_id and id=v_installment_id;
        if not found then raise exception using errcode='23503', message='reverse installment not found in this work'; end if;
        select coalesce(sum(amount_cents),0)::numeric into v_available from public.payment_allocations
        where work_id=p_work_id and payment_id=v_payment.id and installment_id=v_installment.id;
        if v_amount > v_available then raise exception using errcode='23514', message='reverse exceeds unreversed payment allocation'; end if;
        v_allocated := v_allocated + v_amount;
      end loop;
      if v_allocated <> (p_command->>'amountCents')::numeric then
        raise exception using errcode='23514', message='reverse allocations must equal the reversal amount';
      end if;
      select coalesce(sum(amount_cents),0)::numeric into v_available
      from public.payment_allocations where work_id=p_work_id and payment_id=v_payment.id;
      select coalesce(sum(amount_cents),0)::numeric into v_decided
      from public.supplier_credit_claims where work_id=p_work_id and payment_id=v_payment.id;
      if v_allocated > v_available - v_decided then
        raise exception using errcode='23514', message='payment reversal would consume an amount already claimed as supplier credit';
      end if;
      select v_payment.financial_account_id into v_cash_account_id;
      if v_cash_account_id is null then raise exception using errcode='23514', message='cash account for reversal cannot be identified'; end if;
      insert into public.finance_events(work_id,actor_id,type,occurred_on,reason,source_event_id,idempotency_key,command_version)
      values(p_work_id,v_actor_id,'reverse',v_date,v_reason,v_source_event_id,p_key,1) returning id into v_event_id;
      for v_alloc_record in select value from jsonb_array_elements(p_command->'allocations') as rows(value) loop
        insert into public.payment_allocations(work_id,finance_event_id,installment_id,payment_id,amount_cents)
        values(p_work_id,v_event_id,(v_alloc_record->>'installmentId')::uuid,v_payment.id,-(v_alloc_record->>'amountCents')::bigint);
      end loop;
      insert into public.cash_entries(work_id,finance_event_id,financial_account_id,entry_type,amount_cents,payment_id,occurred_on)
      values(p_work_id,v_event_id,v_cash_account_id,'reversal',(p_command->>'amountCents')::bigint,v_payment.id,v_date);
    elsif v_source.type = 'advance' then
      if jsonb_array_length(p_command->'allocations') <> 0 then raise exception using errcode='22023', message='advance reversal has no installment allocations'; end if;
      select * into v_credit from public.supplier_credit_effects where work_id=p_work_id and finance_event_id=v_source_event_id
        and payment_id=v_payment.id and effect_type='grant';
      if not found then raise exception using errcode='23503', message='advance credit grant not found'; end if;
      select v_credit.delta_cents + coalesce(sum(child.delta_cents),0)::numeric into v_available
      from public.supplier_credit_effects as child where child.work_id=p_work_id and child.source_effect_id=v_credit.id;
      if v_amount > v_available then raise exception using errcode='23514', message='advance reversal exceeds unconsumed supplier credit'; end if;
      select v_payment.financial_account_id into v_cash_account_id;
      if v_cash_account_id is null then raise exception using errcode='23514', message='cash account for advance reversal cannot be identified'; end if;
      insert into public.finance_events(work_id,actor_id,type,occurred_on,reason,source_event_id,idempotency_key,command_version)
      values(p_work_id,v_actor_id,'reverse',v_date,v_reason,v_source_event_id,p_key,1) returning id into v_event_id;
      insert into public.supplier_credit_effects(work_id,finance_event_id,counterparty_id,source_effect_id,effect_type,delta_cents,reason)
      values(p_work_id,v_event_id,v_credit.counterparty_id,v_credit.id,'reverse',-v_amount,v_reason);
      insert into public.cash_entries(work_id,finance_event_id,financial_account_id,entry_type,amount_cents,payment_id,occurred_on)
      values(p_work_id,v_event_id,v_cash_account_id,'reversal',v_amount,v_payment.id,v_date);
    elsif v_source.type = 'refund' then
      if jsonb_array_length(p_command->'allocations') <> 0 then raise exception using errcode='22023', message='refund reversal has no installment allocations'; end if;
      select * into v_credit from public.supplier_credit_effects where work_id=p_work_id and finance_event_id=v_source_event_id
        and effect_type='refund' and source_effect_id is not null;
      if not found then raise exception using errcode='23503', message='refund credit consumption not found'; end if;
      select coalesce(-v_credit.delta_cents,0)::numeric - coalesce(sum(reversal.delta_cents),0)::numeric
        into v_available from public.supplier_credit_effects as reversal
        join public.finance_events as reverse_event on reverse_event.work_id=reversal.work_id
          and reverse_event.id=reversal.finance_event_id and reverse_event.source_event_id=v_source_event_id
        where reversal.work_id=p_work_id and reversal.source_effect_id=v_credit.source_effect_id
          and reversal.effect_type='reverse' and reversal.delta_cents>0;
      if v_amount > v_available then raise exception using errcode='23514', message='refund reversal exceeds unreversed refund amount'; end if;
      select v_payment.financial_account_id into v_cash_account_id;
      if v_cash_account_id is null then raise exception using errcode='23514', message='cash account for refund reversal cannot be identified'; end if;
      insert into public.finance_events(work_id,actor_id,type,occurred_on,reason,source_event_id,idempotency_key,command_version)
      values(p_work_id,v_actor_id,'reverse',v_date,v_reason,v_source_event_id,p_key,1) returning id into v_event_id;
      insert into public.supplier_credit_effects(work_id,finance_event_id,counterparty_id,source_effect_id,effect_type,delta_cents,reason)
      values(p_work_id,v_event_id,v_credit.counterparty_id,v_credit.source_effect_id,'reverse',v_amount,v_reason);
      insert into public.cash_entries(work_id,finance_event_id,financial_account_id,entry_type,amount_cents,payment_id,occurred_on)
      values(p_work_id,v_event_id,v_cash_account_id,'reversal',-v_amount,v_payment.id,v_date);
    else
      raise exception using errcode='23514', message='source event type cannot be safely reversed';
    end if;
    v_result := pg_catalog.jsonb_build_object('type','reverse','eventId',v_event_id::text,
      'sourceEventId',v_source_event_id::text,'paymentId',v_payment.id::text,'reversedAmountCents',(p_command->>'amountCents'));
  end if;

  insert into public.audit_log(work_id,finance_event_id,actor_id,command_type,reason,before_values,after_values)
  values(p_work_id,v_event_id,v_actor_id,v_type,v_reason,'{}'::jsonb,v_result);
  insert into public.command_requests(work_id,actor_id,idempotency_key,payload_hash,command_type,command_version,finance_event_id,result)
  values(p_work_id,v_actor_id,p_key,v_hash,v_type,1,v_event_id,v_result);
  return v_result;
end;
$$;

grant create on schema app_private to construlink_finance_executor;
grant construlink_finance_executor to postgres with set true;
alter function app_private.execute_financial_adjustment_command(uuid,uuid,jsonb) owner to construlink_finance_executor;
revoke all on function app_private.execute_financial_adjustment_command(uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function app_private.execute_financial_adjustment_command(uuid,uuid,jsonb) to postgres;

create or replace function app_private.execute_financial_command(p_work_id uuid,p_key uuid,p_command jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_type text;
begin
  if public.current_actor_id() is null or p_work_id is null or p_key is null
     or not coalesce(public.owns_work(p_work_id),false) then
    raise exception using errcode='42501', message='work not found';
  end if;
  perform 1 from public.works where id=p_work_id for update;
  if not found then raise exception using errcode='42501', message='work not found'; end if;
  if p_command is null or jsonb_typeof(p_command) is distinct from 'object'
     or jsonb_typeof(p_command->'version') is distinct from 'number'
     or p_command->>'version' is distinct from '1'
     or jsonb_typeof(p_command->'type') is distinct from 'string' then
    raise exception using errcode='22023', message='financial command envelope is invalid';
  end if;
  v_type:=p_command->>'type';
  if v_type in ('confirm_commitment','create_obligation','recognize') then
    return app_private.execute_commitment_command_legacy(p_work_id,p_key,p_command);
  elsif v_type in ('pay','advance','apply_credit','transfer','fund','record_expense','draw_loan','repay_loan') then
    return app_private.execute_payment_cash_command(p_work_id,p_key,p_command);
  elsif v_type in ('adjust','cancel','return','refund','reverse') then
    return app_private.execute_financial_adjustment_command(p_work_id,p_key,p_command);
  end if;
  raise exception using errcode='22023', message='financial command type is not available';
end;
$$;

alter function app_private.execute_financial_command(uuid,uuid,jsonb) owner to construlink_finance_executor;
revoke create on schema app_private from construlink_finance_executor;
revoke all on function app_private.execute_financial_command(uuid,uuid,jsonb) from public, anon;
grant execute on function app_private.execute_financial_command(uuid,uuid,jsonb) to postgres, authenticated;
