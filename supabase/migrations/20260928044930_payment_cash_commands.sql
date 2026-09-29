-- Extend the financial command router without rewriting the commitment handler.
alter function app_private.execute_financial_command(uuid, uuid, jsonb)
  rename to execute_commitment_command_legacy;
alter function public.execute_financial_command(uuid, uuid, jsonb)
  rename to execute_financial_command_legacy;
revoke all on function app_private.execute_commitment_command_legacy(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.execute_financial_command_legacy(uuid, uuid, jsonb) from public, anon, authenticated;

-- Accounts are user-owned reference data; ledger mutations remain RPC-only.
create policy financial_accounts_owner_insert on public.financial_accounts
for insert to authenticated
with check (public.owns_work(work_id) and created_by = (select auth.uid()));
grant insert on public.financial_accounts to authenticated;
grant usage on schema app_private to authenticated;

create function app_private.is_contract_uuid(p_value text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    p_value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
    false
  );
$$;
revoke all on function app_private.is_contract_uuid(text) from public, anon, authenticated;

create function app_private.execute_payment_cash_command(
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
  v_payload_hash bytea;
  v_request public.command_requests%rowtype;
  v_event_id uuid;
  v_payment_id uuid;
  v_effect_id uuid;
  v_source_effect_id uuid;
  v_funding_source_id uuid;
  v_cash_entry_id uuid;
  v_operation_id uuid;
  v_operation_item_id uuid;
  v_obligation_id uuid;
  v_installment_id uuid;
  v_installment_ids uuid[];
  v_new_installment_id uuid;
  v_loan_id uuid;
  v_loan_effect_id uuid;
  v_fee_operation_item_id uuid;
  v_principal_installment_id uuid;
  v_fee_installment_id uuid;
  v_transfer_key uuid;
  v_account_id uuid;
  v_to_account_id uuid;
  v_counterparty_id uuid;
  v_source_type text;
  v_source_name text;
  v_reason text;
  v_reference text;
  v_date_text text;
  v_occurred_on date;
  v_work_today date;
  v_amount bigint;
  v_installment_number integer;
  v_installment_count integer;
  v_operation public.operations%rowtype;
  v_operation_item public.operation_items%rowtype;
  v_scope_item public.scope_items%rowtype;
  v_fee_scope_item public.scope_items%rowtype;
  v_loan public.loans%rowtype;
  v_quantity numeric(18,6);
  v_unit_price numeric(18,6);
  v_recognized_quantity numeric(18,6);
  v_recognized_amount numeric;
  v_line_total numeric;
  v_installment_total numeric;
  v_payment_total numeric;
  v_principal_amount numeric;
  v_fee_amount numeric;
  v_loan_balance numeric;
  v_disbursed_total numeric;
  v_destination_kind text;
  v_source_kind text;
  v_recognized_total numeric;
  v_paid_total numeric;
  v_cost_domain text;
  v_total numeric := 0;
  v_balance numeric;
  v_open_amount numeric;
  v_adjustments numeric;
  v_allocated numeric := 0;
  v_available_credit numeric;
  v_result jsonb;
  v_record jsonb;
  v_account public.financial_accounts%rowtype;
  v_counterparty public.counterparties%rowtype;
  v_installment public.installments%rowtype;
  v_obligation public.obligations%rowtype;
  v_credit public.supplier_credit_effects%rowtype;
  v_max_bigint constant numeric := 9223372036854775807;
begin
  v_actor_id := public.current_actor_id();
  if v_actor_id is null or p_work_id is null or p_key is null then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  if not coalesce(public.owns_work(p_work_id), false) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  -- Shared protocol: work row lock precedes idempotency and all balance checks.
  perform 1 from public.works where id = p_work_id for update;
  if not found then raise exception using errcode = '42501', message = 'work not found'; end if;

  if p_command is null or jsonb_typeof(p_command) is distinct from 'object'
     or jsonb_typeof(p_command->'version') is distinct from 'number'
     or p_command->>'version' is distinct from '1'
     or jsonb_typeof(p_command->'type') is distinct from 'string'
     or p_command->>'type' is null then
    raise exception using errcode = '22023', message = 'financial command envelope is invalid';
  end if;
  v_type := p_command->>'type';
  if v_type not in ('pay', 'advance', 'apply_credit', 'transfer', 'fund', 'record_expense', 'draw_loan', 'repay_loan') then
    raise exception using errcode = '22023', message = 'payment command type is not available';
  end if;
  v_payload_hash := extensions.digest(pg_catalog.convert_to(p_command::text, 'UTF8'), 'sha256');

  select * into v_request
  from public.command_requests
  where work_id = p_work_id and actor_id = v_actor_id and idempotency_key = p_key;
  if found then
    if v_request.payload_hash is distinct from v_payload_hash then
      raise exception using errcode = '23505', message = 'idempotency key was already used with another payload';
    end if;
    return v_request.result;
  end if;

  if jsonb_typeof(p_command->'occurredOn') is distinct from 'string' then
    raise exception using errcode = '22023', message = 'occurredOn must be a valid civil date';
  end if;
  v_date_text := p_command->>'occurredOn';
  if v_date_text is null or v_date_text !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception using errcode = '22023', message = 'occurredOn must be a valid civil date';
  end if;
  begin
    v_occurred_on := v_date_text::date;
  exception when others then
    raise exception using errcode = '22023', message = 'occurredOn must be a valid civil date';
  end;
  if v_occurred_on::text <> v_date_text then
    raise exception using errcode = '22023', message = 'occurredOn must be a valid civil date';
  end if;
  select (pg_catalog.now() at time zone w.timezone)::date into v_work_today
  from public.works as w where w.id = p_work_id;
  if not found then raise exception using errcode = '42501', message = 'work not found'; end if;
  if v_occurred_on > v_work_today then
    raise exception using errcode = '22023', message = 'occurredOn cannot be a future date';
  end if;

  if v_type = 'pay' then
    v_source_type := p_command->>'sourceKind';
    if (v_source_type = 'cash' and
        (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
          is distinct from array['accountId','allocations','amount','counterpartyId','occurredOn','sourceKind','type','version']::text[])
       or (v_source_type = 'bank_direct' and
        (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
          is distinct from array['allocations','amount','counterpartyId','loanId','occurredOn','sourceKind','type','version']::text[])
       or v_source_type is null or v_source_type not in ('cash', 'bank_direct')
       or (v_source_type = 'cash' and (jsonb_typeof(p_command->'accountId') is distinct from 'string'
          or not app_private.is_contract_uuid(p_command->>'accountId')))
       or (v_source_type = 'bank_direct' and (jsonb_typeof(p_command->'loanId') is distinct from 'string'
          or not app_private.is_contract_uuid(p_command->>'loanId')))
       or jsonb_typeof(p_command->'counterpartyId') is distinct from 'string'
       or not app_private.is_contract_uuid(p_command->>'counterpartyId')
       or jsonb_typeof(p_command->'amount') is distinct from 'string'
       or jsonb_typeof(p_command->'allocations') is distinct from 'array'
       or jsonb_array_length(p_command->'allocations') not between 1 and 1200
       or coalesce(p_command->>'amount', '') !~ '^[1-9][0-9]{0,18}$' then
      raise exception using errcode = '22023', message = 'pay payload is invalid';
    end if;
    begin
      v_account_id := case when v_source_type = 'cash' then (p_command->>'accountId')::uuid else null end;
      v_loan_id := case when v_source_type = 'bank_direct' then (p_command->>'loanId')::uuid else null end;
      v_counterparty_id := (p_command->>'counterpartyId')::uuid;
      v_amount := (p_command->>'amount')::bigint;
    exception when others then
      raise exception using errcode = '22023', message = 'payment references or amount are invalid';
    end;
    if v_source_type = 'cash' then
      select * into v_account from public.financial_accounts
      where work_id = p_work_id and id = v_account_id and archived_at is null;
      if not found or v_account.account_type = 'credit_card' then
        raise exception using errcode = '23503', message = 'payment account is unavailable';
      end if;
      select coalesce(sum(amount_cents), 0)::numeric into v_balance
      from public.cash_entries
      where work_id = p_work_id and financial_account_id = v_account_id;
      if v_balance < v_amount then
        raise exception using errcode = '23514', message = 'financial account has insufficient available balance';
      end if;
    end if;
    select * into v_counterparty from public.counterparties
    where work_id = p_work_id and id = v_counterparty_id and archived_at is null;
    if not found then raise exception using errcode = '23503', message = 'counterparty not found in this work'; end if;
    if (select count(*) from jsonb_array_elements(p_command->'allocations'))
       <> (select count(distinct value->>'installmentId') from jsonb_array_elements(p_command->'allocations')) then
      raise exception using errcode = '22023', message = 'duplicate installment allocations are not allowed';
    end if;
    v_total := 0;
    for v_record in select value from jsonb_array_elements(p_command->'allocations') as rows(value) loop
      if jsonb_typeof(v_record) is distinct from 'object'
         or (select array_agg(key order by key) from jsonb_object_keys(v_record) as keys(key))
              is distinct from array['amount','installmentId']::text[]
         or jsonb_typeof(v_record->'installmentId') is distinct from 'string'
         or not app_private.is_contract_uuid(v_record->>'installmentId')
         or jsonb_typeof(v_record->'amount') is distinct from 'string'
         or coalesce(v_record->>'amount', '') !~ '^[1-9][0-9]{0,18}$' then
        raise exception using errcode = '22023', message = 'payment allocation is invalid';
      end if;
      begin
        v_installment_id := (v_record->>'installmentId')::uuid;
        v_amount := (v_record->>'amount')::bigint;
      exception when others then
        raise exception using errcode = '22023', message = 'payment allocation values are invalid';
      end;
      select i.* into v_installment
      from public.installments as i
      join public.obligations as o on o.work_id = i.work_id and o.id = i.obligation_id
      where i.work_id = p_work_id and i.id = v_installment_id;
      if not found then raise exception using errcode = '23503', message = 'installment not found in this work'; end if;
      select o.counterparty_id into v_counterparty_id
      from public.obligations as o where o.work_id = p_work_id and o.id = v_installment.obligation_id;
      if v_counterparty_id is distinct from (p_command->>'counterpartyId')::uuid then
        raise exception using errcode = '23503', message = 'installment creditor does not match payment creditor';
      end if;
      select coalesce(sum(amount_delta_cents), 0)::numeric into v_adjustments
      from public.installment_adjustments where work_id = p_work_id and installment_id = v_installment.id;
      select coalesce(sum(amount_cents), 0)::numeric into v_allocated
      from public.payment_allocations where work_id = p_work_id and installment_id = v_installment.id;
      v_open_amount := v_installment.original_amount_cents + v_adjustments - v_allocated;
      if v_open_amount < 0 then
        raise exception using errcode = '23514', message = 'installment balance is inconsistent';
      end if;
      if v_amount > v_open_amount then
        raise exception using errcode = '23514', message = 'payment exceeds the remaining installment balance';
      end if;
      v_total := v_total + v_amount;
      if v_total > v_max_bigint then raise exception using errcode = '22003', message = 'payment total exceeds supported cents'; end if;
    end loop;
    if v_total <> (p_command->>'amount')::bigint then
      raise exception using errcode = '23514', message = 'payment allocations must equal payment amount';
    end if;
    if v_source_type = 'bank_direct' then
      select * into v_loan from public.loans where work_id = p_work_id and id = v_loan_id;
      if not found then raise exception using errcode = '23503', message = 'direct payment loan not found in this work'; end if;
      select coalesce(sum(delta_cents),0)::numeric into v_disbursed_total
      from public.loan_effects where work_id=p_work_id and loan_id=v_loan_id and effect_type='disbursement';
      if v_disbursed_total + (p_command->>'amount')::numeric > v_loan.contracted_principal_cents then
        raise exception using errcode = '23514', message = 'direct payment exceeds remaining contracted principal';
      end if;
    end if;
    v_reason := 'Pagamento a ' || v_counterparty.name;
    insert into public.finance_events (work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
    values (p_work_id, v_actor_id, v_type, v_occurred_on, v_reason, p_key, 1)
    returning id into v_event_id;
    if v_source_type = 'bank_direct' then
      insert into public.loan_effects (work_id, finance_event_id, loan_id, effect_type, delta_cents, occurred_on)
      values (p_work_id, v_event_id, v_loan.id, 'disbursement', (p_command->>'amount')::bigint, v_occurred_on)
      returning id into v_loan_effect_id;
    end if;
    insert into public.payments (work_id, finance_event_id, counterparty_id, source_kind, financial_account_id, paid_on, amount_cents, created_by)
    values (p_work_id, v_event_id, v_counterparty.id, v_source_type, v_account_id, v_occurred_on, (p_command->>'amount')::bigint, v_actor_id)
    returning id into v_payment_id;
    for v_record in select value from jsonb_array_elements(p_command->'allocations') as rows(value) loop
      insert into public.payment_allocations (work_id, finance_event_id, installment_id, payment_id, amount_cents)
      values (p_work_id, v_event_id, (v_record->>'installmentId')::uuid, v_payment_id, (v_record->>'amount')::bigint);
    end loop;
    if v_source_type = 'cash' then
      insert into public.cash_entries (work_id, finance_event_id, financial_account_id, entry_type, amount_cents, payment_id, occurred_on)
      values (p_work_id, v_event_id, v_account.id, 'payment', -((p_command->>'amount')::bigint), v_payment_id, v_occurred_on);
    end if;
    v_result := pg_catalog.jsonb_build_object(
      'type', v_type, 'eventId', v_event_id::text, 'paymentId', v_payment_id::text,
      'allocatedAmountCents', v_total::text,
      'cashAmountCents', case when v_source_type = 'cash' then p_command->>'amount' else '0' end
    );

  elsif v_type = 'advance' then
    if (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
         is distinct from array['accountId','amount','counterpartyId','occurredOn','reason','type','version']::text[]
       or jsonb_typeof(p_command->'accountId') is distinct from 'string'
       or not app_private.is_contract_uuid(p_command->>'accountId')
       or jsonb_typeof(p_command->'counterpartyId') is distinct from 'string'
       or not app_private.is_contract_uuid(p_command->>'counterpartyId')
       or jsonb_typeof(p_command->'amount') is distinct from 'string'
       or jsonb_typeof(p_command->'reason') is distinct from 'string'
       or coalesce(p_command->>'amount', '') !~ '^[1-9][0-9]{0,18}$'
       or length(btrim(coalesce(p_command->>'reason', ''))) not between 1 and 500 then
      raise exception using errcode = '22023', message = 'advance payload is invalid';
    end if;
    begin
      v_account_id := (p_command->>'accountId')::uuid;
      v_counterparty_id := (p_command->>'counterpartyId')::uuid;
      v_amount := (p_command->>'amount')::bigint;
    exception when others then
      raise exception using errcode = '22023', message = 'advance references or amount are invalid';
    end;
    select * into v_account from public.financial_accounts
    where work_id = p_work_id and id = v_account_id and archived_at is null;
    if not found or v_account.account_type = 'credit_card' then
      raise exception using errcode = '23503', message = 'advance account is unavailable';
    end if;
    select coalesce(sum(amount_cents), 0)::numeric into v_balance
    from public.cash_entries where work_id = p_work_id and financial_account_id = v_account_id;
    if v_balance < v_amount then raise exception using errcode = '23514', message = 'financial account has insufficient available balance'; end if;
    select * into v_counterparty from public.counterparties
    where work_id = p_work_id and id = v_counterparty_id and archived_at is null;
    if not found then raise exception using errcode = '23503', message = 'counterparty not found in this work'; end if;
    v_reason := btrim(p_command->>'reason');
    insert into public.finance_events (work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
    values (p_work_id, v_actor_id, v_type, v_occurred_on, v_reason, p_key, 1)
    returning id into v_event_id;
    insert into public.payments (work_id, finance_event_id, counterparty_id, source_kind, financial_account_id, paid_on, amount_cents, created_by)
    values (p_work_id, v_event_id, v_counterparty.id, 'cash', v_account.id, v_occurred_on, (p_command->>'amount')::bigint, v_actor_id)
    returning id into v_payment_id;
    insert into public.cash_entries (work_id, finance_event_id, financial_account_id, entry_type, amount_cents, payment_id, occurred_on)
    values (p_work_id, v_event_id, v_account.id, 'payment', -((p_command->>'amount')::bigint), v_payment_id, v_occurred_on);
    insert into public.supplier_credit_effects (work_id, finance_event_id, counterparty_id, payment_id, effect_type, delta_cents, reason)
    values (p_work_id, v_event_id, v_counterparty.id, v_payment_id, 'grant', (p_command->>'amount')::bigint, v_reason)
    returning id into v_effect_id;
    v_result := pg_catalog.jsonb_build_object(
      'type', v_type, 'eventId', v_event_id::text, 'paymentId', v_payment_id::text,
      'creditEffectId', v_effect_id::text, 'amountCents', p_command->>'amount',
      'creditGrantedCents', p_command->>'amount'
    );

  elsif v_type = 'apply_credit' then
    if (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
         is distinct from array['allocations','creditEffectId','occurredOn','type','version']::text[]
       or jsonb_typeof(p_command->'creditEffectId') is distinct from 'string'
       or not app_private.is_contract_uuid(p_command->>'creditEffectId')
       or jsonb_typeof(p_command->'allocations') is distinct from 'array'
       or jsonb_array_length(p_command->'allocations') not between 1 and 1200 then
      raise exception using errcode = '22023', message = 'apply_credit payload is invalid';
    end if;
    begin
      v_source_effect_id := (p_command->>'creditEffectId')::uuid;
    exception when others then
      raise exception using errcode = '22023', message = 'credit effect ID is invalid';
    end;
    select * into v_credit from public.supplier_credit_effects
    where work_id = p_work_id and id = v_source_effect_id and effect_type = 'grant';
    if not found or v_credit.delta_cents <= 0 then
      raise exception using errcode = '23503', message = 'available supplier credit not found';
    end if;
    v_available_credit := v_credit.delta_cents + coalesce((
      select sum(child.delta_cents)::numeric
      from public.supplier_credit_effects as child
      where child.work_id = p_work_id and child.source_effect_id = v_credit.id
    ), 0);
    if v_available_credit <= 0 then raise exception using errcode = '23514', message = 'supplier credit is already exhausted'; end if;
    if (select count(*) from jsonb_array_elements(p_command->'allocations'))
       <> (select count(distinct value->>'installmentId') from jsonb_array_elements(p_command->'allocations')) then
      raise exception using errcode = '22023', message = 'duplicate installment allocations are not allowed';
    end if;
    v_total := 0;
    for v_record in select value from jsonb_array_elements(p_command->'allocations') as rows(value) loop
      if jsonb_typeof(v_record) is distinct from 'object'
         or (select array_agg(key order by key) from jsonb_object_keys(v_record) as keys(key))
              is distinct from array['amount','installmentId']::text[]
         or jsonb_typeof(v_record->'installmentId') is distinct from 'string'
         or not app_private.is_contract_uuid(v_record->>'installmentId')
         or jsonb_typeof(v_record->'amount') is distinct from 'string'
         or coalesce(v_record->>'amount', '') !~ '^[1-9][0-9]{0,18}$' then
        raise exception using errcode = '22023', message = 'credit allocation is invalid';
      end if;
      begin
        v_installment_id := (v_record->>'installmentId')::uuid;
        v_amount := (v_record->>'amount')::bigint;
      exception when others then
        raise exception using errcode = '22023', message = 'credit allocation values are invalid';
      end;
      select i.* into v_installment
      from public.installments as i
      join public.obligations as o on o.work_id = i.work_id and o.id = i.obligation_id
      where i.work_id = p_work_id and i.id = v_installment_id;
      if not found then
        raise exception using errcode = '23503', message = 'installment creditor does not match supplier credit';
      end if;
      select o.counterparty_id into v_counterparty_id
      from public.obligations as o where o.work_id = p_work_id and o.id = v_installment.obligation_id;
      if v_counterparty_id is distinct from v_credit.counterparty_id then
        raise exception using errcode = '23503', message = 'installment creditor does not match supplier credit';
      end if;
      select coalesce(sum(amount_delta_cents), 0)::numeric into v_adjustments
      from public.installment_adjustments where work_id = p_work_id and installment_id = v_installment.id;
      select coalesce(sum(amount_cents), 0)::numeric into v_allocated
      from public.payment_allocations where work_id = p_work_id and installment_id = v_installment.id;
      v_open_amount := v_installment.original_amount_cents + v_adjustments - v_allocated;
      if v_open_amount < v_amount then
        raise exception using errcode = '23514', message = 'credit exceeds the remaining installment balance';
      end if;
      v_total := v_total + v_amount;
      if v_total > v_max_bigint then raise exception using errcode = '22003', message = 'credit application exceeds supported cents'; end if;
    end loop;
    if v_total > v_available_credit then
      raise exception using errcode = '23514', message = 'credit application exceeds available supplier credit';
    end if;
    v_reason := 'Crédito aplicado ao saldo de parcelas';
    insert into public.finance_events (work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
    values (p_work_id, v_actor_id, v_type, v_occurred_on, v_reason, p_key, 1)
    returning id into v_event_id;
    insert into public.supplier_credit_effects (work_id, finance_event_id, counterparty_id, source_effect_id, effect_type, delta_cents, reason)
    values (p_work_id, v_event_id, v_credit.counterparty_id, v_credit.id, 'apply', -v_total::bigint, v_reason)
    returning id into v_effect_id;
    for v_record in select value from jsonb_array_elements(p_command->'allocations') as rows(value) loop
      insert into public.payment_allocations (work_id, finance_event_id, installment_id, credit_effect_id, amount_cents)
      values (p_work_id, v_event_id, (v_record->>'installmentId')::uuid, v_effect_id, (v_record->>'amount')::bigint);
    end loop;
    v_available_credit := v_available_credit - v_total;
    v_result := pg_catalog.jsonb_build_object(
      'type', v_type, 'eventId', v_event_id::text, 'creditEffectId', v_effect_id::text,
      'allocatedAmountCents', v_total::text, 'remainingCreditCents', v_available_credit::text
    );

  elsif v_type = 'record_expense' then
    if (p_command ? 'payment' and
        (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
          is distinct from array['counterpartyId','description','installments','items','occurredOn','payment','totalAmountCents','type','version']::text[])
       or (not (p_command ? 'payment') and
        (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
          is distinct from array['counterpartyId','description','installments','items','occurredOn','totalAmountCents','type','version']::text[])
       or jsonb_typeof(p_command->'counterpartyId') is distinct from 'string'
       or not app_private.is_contract_uuid(p_command->>'counterpartyId')
       or jsonb_typeof(p_command->'description') is distinct from 'string'
       or length(btrim(coalesce(p_command->>'description',''))) not between 1 and 300
       or jsonb_typeof(p_command->'totalAmountCents') is distinct from 'string'
       or coalesce(p_command->>'totalAmountCents','') !~ '^[1-9][0-9]{0,18}$'
       or jsonb_typeof(p_command->'items') is distinct from 'array'
       or jsonb_array_length(p_command->'items') not between 1 and 100
       or jsonb_typeof(p_command->'installments') is distinct from 'array'
       or jsonb_array_length(p_command->'installments') not between 1 and 1200
       or (p_command ? 'payment' and jsonb_typeof(p_command->'payment') is distinct from 'object') then
      raise exception using errcode = '22023', message = 'record_expense payload is invalid';
    end if;
    begin
      v_counterparty_id := (p_command->>'counterpartyId')::uuid;
      v_amount := (p_command->>'totalAmountCents')::bigint;
    exception when others then
      raise exception using errcode = '22023', message = 'expense references or total are invalid';
    end;
    select * into v_counterparty from public.counterparties
    where work_id = p_work_id and id = v_counterparty_id and archived_at is null;
    if not found then raise exception using errcode = '23503', message = 'counterparty not found in this work'; end if;
    if (select count(*) from jsonb_array_elements(p_command->'items')) <>
       (select count(distinct value->>'scopeItemId') from jsonb_array_elements(p_command->'items')) then
      raise exception using errcode = '22023', message = 'duplicate scope items are not allowed';
    end if;

    v_cost_domain := null;
    for v_record in select value from jsonb_array_elements(p_command->'items') as rows(value) loop
      if jsonb_typeof(v_record) is distinct from 'object'
         or (select array_agg(key order by key) from jsonb_object_keys(v_record) as keys(key))
              is distinct from array['quantity','recognizedQuantity','scopeItemId','unitPrice']::text[]
         or jsonb_typeof(v_record->'scopeItemId') is distinct from 'string'
         or not app_private.is_contract_uuid(v_record->>'scopeItemId')
         or jsonb_typeof(v_record->'quantity') is distinct from 'string'
         or coalesce(v_record->>'quantity','') !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$'
         or jsonb_typeof(v_record->'unitPrice') is distinct from 'string'
         or coalesce(v_record->>'unitPrice','') !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$'
         or jsonb_typeof(v_record->'recognizedQuantity') is distinct from 'string'
         or coalesce(v_record->>'recognizedQuantity','') !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$' then
        raise exception using errcode = '22023', message = 'expense item is invalid';
      end if;
      begin
        v_operation_item_id := (v_record->>'scopeItemId')::uuid;
        v_quantity := (v_record->>'quantity')::numeric(18,6);
        v_unit_price := (v_record->>'unitPrice')::numeric(18,6);
        v_recognized_quantity := (v_record->>'recognizedQuantity')::numeric(18,6);
      exception when others then
        raise exception using errcode = '22023', message = 'expense item values are invalid';
      end;
      if v_quantity <= 0 or v_unit_price <= 0 or v_recognized_quantity < 0 or v_recognized_quantity > v_quantity then
        raise exception using errcode = '22023', message = 'expense quantities and unit price are outside the allowed range';
      end if;
      select * into v_scope_item from public.scope_items
      where work_id = p_work_id and id = v_operation_item_id and archived_at is null;
      if not found then raise exception using errcode = '23503', message = 'scope item not found in this work'; end if;
      if v_cost_domain is null then v_cost_domain := v_scope_item.cost_domain;
      elsif v_cost_domain is distinct from v_scope_item.cost_domain then
        raise exception using errcode = '23514', message = 'one expense cannot mix cost domains';
      end if;
    end loop;

    insert into public.operations (work_id, counterparty_id, description, cost_domain, status, created_by)
    values (p_work_id, v_counterparty.id, btrim(p_command->>'description'), v_cost_domain, 'draft', v_actor_id)
    returning * into v_operation;
    for v_record in select value from jsonb_array_elements(p_command->'items') as rows(value) loop
      select * into v_scope_item from public.scope_items
      where work_id = p_work_id and id = (v_record->>'scopeItemId')::uuid and archived_at is null;
      insert into public.operation_items (
        work_id, operation_id, scope_item_id, description, item_type, quantity, unit, unit_price, created_by
      ) values (
        p_work_id, v_operation.id, v_scope_item.id, v_scope_item.name, v_scope_item.item_type,
        (v_record->>'quantity')::numeric(18,6), v_scope_item.unit, (v_record->>'unitPrice')::numeric(18,6), v_actor_id
      );
    end loop;
    select coalesce(sum(line_total_cents),0)::numeric into v_line_total
    from public.operation_items where work_id = p_work_id and operation_id = v_operation.id;
    if v_line_total <> (p_command->>'totalAmountCents')::numeric or v_line_total <= 0 or v_line_total > v_max_bigint then
      raise exception using errcode = '23514', message = 'expense total must equal its exact line totals';
    end if;
    v_reason := btrim(p_command->>'description');
    insert into public.finance_events (work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
    values (p_work_id, v_actor_id, v_type, v_occurred_on, v_reason, p_key, 1)
    returning id into v_event_id;
    v_recognized_total := 0;
    update public.operations set status = 'confirmed', confirmed_total_cents = v_line_total::bigint, version = version + 1
    where work_id = p_work_id and id = v_operation.id and status = 'draft' and version = v_operation.version;
    if not found then raise exception using errcode = '40001', message = 'expense operation changed while confirming'; end if;
    for v_operation_item in select * from public.operation_items
      where work_id = p_work_id and operation_id = v_operation.id order by id loop
      insert into public.commitment_effects (work_id, finance_event_id, operation_item_id, quantity_delta, amount_delta_cents, occurred_on)
      values (p_work_id, v_event_id, v_operation_item.id, v_operation_item.quantity, v_operation_item.line_total_cents, v_occurred_on);
      select value into v_record from jsonb_array_elements(p_command->'items') as rows(value)
      where value->>'scopeItemId' = v_operation_item.scope_item_id::text;
      v_recognized_quantity := (v_record->>'recognizedQuantity')::numeric(18,6);
      if v_recognized_quantity > 0 then
        v_amount := round(v_recognized_quantity * v_operation_item.unit_price * 100)::bigint;
        if v_amount <= 0 then raise exception using errcode = '23514', message = 'recognized expense must total at least one cent'; end if;
        v_recognized_total := v_recognized_total + v_amount;
        if v_recognized_total > v_max_bigint then raise exception using errcode = '22003', message = 'recognized expense exceeds supported cents'; end if;
        insert into public.recognition_effects (work_id, finance_event_id, operation_item_id, quantity_delta, amount_delta_cents, occurred_on)
        values (p_work_id, v_event_id, v_operation_item.id, v_recognized_quantity, v_amount, v_occurred_on);
      end if;
    end loop;

    insert into public.obligations (work_id, operation_id, counterparty_id, obligation_type, description, original_amount_cents, created_by)
    values (p_work_id, v_operation.id, v_counterparty.id, 'commercial', btrim(p_command->>'description'), v_line_total::bigint, v_actor_id)
    returning id into v_obligation_id;
    v_installment_ids := array[]::uuid[];
    v_installment_total := 0;
    v_installment_count := 0;
    for v_record in select value from jsonb_array_elements(p_command->'installments') as rows(value) loop
      if jsonb_typeof(v_record) is distinct from 'object'
         or (select array_agg(key order by key) from jsonb_object_keys(v_record) as keys(key))
              is distinct from array['amount','dueOn']::text[]
         or jsonb_typeof(v_record->'amount') is distinct from 'string'
         or coalesce(v_record->>'amount','') !~ '^[1-9][0-9]{0,18}$'
         or jsonb_typeof(v_record->'dueOn') is distinct from 'string'
         or coalesce(v_record->>'dueOn','') !~ '^\d{4}-\d{2}-\d{2}$' then
        raise exception using errcode = '22023', message = 'expense installment is invalid';
      end if;
      begin
        v_amount := (v_record->>'amount')::bigint;
        v_date_text := v_record->>'dueOn';
        v_date_text := (v_date_text::date)::text;
        if v_date_text <> v_record->>'dueOn' then raise exception 'noncanonical date'; end if;
      exception when others then
        raise exception using errcode = '22023', message = 'expense installment values are invalid';
      end;
      v_installment_count := v_installment_count + 1;
      insert into public.installments (work_id, obligation_id, installment_number, due_on, original_amount_cents)
      values (p_work_id, v_obligation_id, v_installment_count, v_date_text::date, v_amount)
      returning id into v_new_installment_id;
      v_installment_ids := array_append(v_installment_ids, v_new_installment_id);
      v_installment_total := v_installment_total + v_amount;
    end loop;
    if v_installment_total <> v_line_total then raise exception using errcode = '23514', message = 'expense installments must equal its total'; end if;

    v_payment_id := null;
    v_paid_total := 0;
    if p_command ? 'payment' then
      v_source_kind := p_command->'payment'->>'sourceKind';
      if (v_source_kind = 'cash' and
          (select array_agg(key order by key) from jsonb_object_keys(p_command->'payment') as keys(key))
            is distinct from array['accountId','allocations','amount','sourceKind']::text[])
         or (v_source_kind = 'bank_direct' and
          (select array_agg(key order by key) from jsonb_object_keys(p_command->'payment') as keys(key))
            is distinct from array['allocations','amount','sourceKind']::text[])
         or v_source_kind is null or v_source_kind not in ('cash','bank_direct')
         or (v_source_kind = 'cash' and (jsonb_typeof(p_command->'payment'->'accountId') is distinct from 'string'
              or not app_private.is_contract_uuid(p_command->'payment'->>'accountId')))
         or jsonb_typeof(p_command->'payment'->'amount') is distinct from 'string'
         or coalesce(p_command->'payment'->>'amount','') !~ '^[1-9][0-9]{0,18}$'
         or jsonb_typeof(p_command->'payment'->'allocations') is distinct from 'array'
         or jsonb_array_length(p_command->'payment'->'allocations') not between 1 and 1200 then
        raise exception using errcode = '22023', message = 'expense payment is invalid';
      end if;
      v_amount := (p_command->'payment'->>'amount')::bigint;
      if v_amount > v_line_total then raise exception using errcode = '23514', message = 'expense payment exceeds its obligation'; end if;
      if v_source_kind = 'cash' then
        v_account_id := (p_command->'payment'->>'accountId')::uuid;
        select * into v_account from public.financial_accounts
        where work_id = p_work_id and id = v_account_id and archived_at is null and account_type <> 'credit_card';
        if not found then raise exception using errcode = '23503', message = 'expense payment account is unavailable'; end if;
        select coalesce(sum(amount_cents),0)::numeric into v_balance from public.cash_entries
        where work_id = p_work_id and financial_account_id = v_account_id;
        if v_balance < v_amount then raise exception using errcode = '23514', message = 'financial account has insufficient available balance'; end if;
      else
        v_account_id := null;
      end if;
      if (select count(*) from jsonb_array_elements(p_command->'payment'->'allocations')) <>
         (select count(distinct (value->>'installmentNumber')::integer) from jsonb_array_elements(p_command->'payment'->'allocations')) then
        raise exception using errcode = '22023', message = 'duplicate expense installment allocations are not allowed';
      end if;
      v_payment_total := 0;
      for v_record in select value from jsonb_array_elements(p_command->'payment'->'allocations') as rows(value) loop
        if jsonb_typeof(v_record) is distinct from 'object'
           or (select array_agg(key order by key) from jsonb_object_keys(v_record) as keys(key))
                is distinct from array['amount','installmentNumber']::text[]
           or jsonb_typeof(v_record->'installmentNumber') is distinct from 'number'
           or coalesce(v_record->>'installmentNumber','') !~ '^[1-9][0-9]{0,3}$'
           or jsonb_typeof(v_record->'amount') is distinct from 'string'
           or coalesce(v_record->>'amount','') !~ '^[1-9][0-9]{0,18}$' then
          raise exception using errcode = '22023', message = 'expense installment allocation is invalid';
        end if;
        v_installment_number := (v_record->>'installmentNumber')::integer;
        v_amount := (v_record->>'amount')::bigint;
        if v_installment_number > v_installment_count then raise exception using errcode = '23503', message = 'expense installment was not created'; end if;
        select id, original_amount_cents into v_installment_id, v_balance from public.installments
        where work_id = p_work_id and obligation_id = v_obligation_id and installment_number = v_installment_number;
        if v_amount > v_balance then raise exception using errcode = '23514', message = 'payment exceeds expense installment'; end if;
        v_payment_total := v_payment_total + v_amount;
      end loop;
      if v_payment_total <> (p_command->'payment'->>'amount')::numeric then
        raise exception using errcode = '23514', message = 'expense payment allocations must equal payment amount';
      end if;
      v_paid_total := v_payment_total;
      insert into public.payments (work_id, finance_event_id, counterparty_id, source_kind, financial_account_id, paid_on, amount_cents, created_by)
      values (p_work_id, v_event_id, v_counterparty.id, v_source_kind, v_account_id, v_occurred_on, v_paid_total::bigint, v_actor_id)
      returning id into v_payment_id;
      for v_record in select value from jsonb_array_elements(p_command->'payment'->'allocations') as rows(value) loop
        v_installment_number := (v_record->>'installmentNumber')::integer;
        insert into public.payment_allocations (work_id, finance_event_id, installment_id, payment_id, amount_cents)
        values (p_work_id, v_event_id, v_installment_ids[v_installment_number], v_payment_id, (v_record->>'amount')::bigint);
      end loop;
      if v_source_kind = 'cash' then
        insert into public.cash_entries (work_id, finance_event_id, financial_account_id, entry_type, amount_cents, payment_id, occurred_on)
        values (p_work_id, v_event_id, v_account_id, 'payment', -v_paid_total::bigint, v_payment_id, v_occurred_on);
      end if;
    end if;
    v_result := pg_catalog.jsonb_build_object(
      'type', v_type, 'eventId', v_event_id::text, 'operationId', v_operation.id::text,
      'obligationId', v_obligation_id::text, 'paymentId', v_payment_id,
      'totalAmountCents', v_line_total::text, 'recognizedAmountCents', v_recognized_total::text,
      'paidAmountCents', v_paid_total::text
    );

  elsif v_type = 'draw_loan' then
    if (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
         is distinct from array['amount','destination','loan','occurredOn','type','version']::text[]
       or jsonb_typeof(p_command->'amount') is distinct from 'string'
       or coalesce(p_command->>'amount','') !~ '^[1-9][0-9]{0,18}$'
       or jsonb_typeof(p_command->'loan') is distinct from 'object'
       or jsonb_typeof(p_command->'destination') is distinct from 'object' then
      raise exception using errcode = '22023', message = 'draw_loan payload is invalid';
    end if;
    begin
      v_amount := (p_command->>'amount')::bigint;
    exception when others then
      raise exception using errcode = '22023', message = 'loan draw amount exceeds supported cents';
    end;
    v_source_type := p_command->'loan'->>'mode';
    if v_source_type = 'create' then
      if (select array_agg(key order by key) from jsonb_object_keys(p_command->'loan') as keys(key))
           is distinct from array['contractedPrincipalCents','counterpartyId','mode','name']::text[]
         or jsonb_typeof(p_command->'loan'->'counterpartyId') is distinct from 'string'
         or not app_private.is_contract_uuid(p_command->'loan'->>'counterpartyId')
         or jsonb_typeof(p_command->'loan'->'name') is distinct from 'string'
         or length(btrim(coalesce(p_command->'loan'->>'name',''))) not between 1 and 120
         or jsonb_typeof(p_command->'loan'->'contractedPrincipalCents') is distinct from 'string'
         or coalesce(p_command->'loan'->>'contractedPrincipalCents','') !~ '^[1-9][0-9]{0,18}$' then
        raise exception using errcode = '22023', message = 'new loan identity is invalid';
      end if;
      begin
        v_counterparty_id := (p_command->'loan'->>'counterpartyId')::uuid;
        v_total := (p_command->'loan'->>'contractedPrincipalCents')::numeric;
      exception when others then
        raise exception using errcode = '22023', message = 'loan contract values are invalid';
      end;
      if v_amount > v_total or v_total > v_max_bigint then
        raise exception using errcode = '23514', message = 'loan draw exceeds the contracted principal';
      end if;
      select * into v_counterparty from public.counterparties
      where work_id = p_work_id and id = v_counterparty_id and archived_at is null;
      if not found then raise exception using errcode = '23503', message = 'loan lender not found in this work'; end if;
      v_reason := 'Liberação de empréstimo: ' || btrim(p_command->'loan'->>'name');
    elsif v_source_type = 'existing' then
      if (select array_agg(key order by key) from jsonb_object_keys(p_command->'loan') as keys(key))
           is distinct from array['loanId','mode']::text[]
         or jsonb_typeof(p_command->'loan'->'loanId') is distinct from 'string'
         or not app_private.is_contract_uuid(p_command->'loan'->>'loanId') then
        raise exception using errcode = '22023', message = 'existing loan reference is invalid';
      end if;
      begin
        v_loan_id := (p_command->'loan'->>'loanId')::uuid;
      exception when others then
        raise exception using errcode = '22023', message = 'loan ID is invalid';
      end;
      select * into v_loan from public.loans where work_id = p_work_id and id = v_loan_id;
      if not found then raise exception using errcode = '23503', message = 'loan not found in this work'; end if;
      v_total := v_loan.contracted_principal_cents;
      v_reason := 'Liberação de empréstimo: ' || v_loan.name;
    else
      raise exception using errcode = '22023', message = 'loan mode is invalid';
    end if;

    v_destination_kind := p_command->'destination'->>'kind';
    if v_destination_kind = 'account' then
      if (select array_agg(key order by key) from jsonb_object_keys(p_command->'destination') as keys(key))
           is distinct from array['accountId','kind']::text[]
         or jsonb_typeof(p_command->'destination'->'accountId') is distinct from 'string'
         or not app_private.is_contract_uuid(p_command->'destination'->>'accountId') then
        raise exception using errcode = '22023', message = 'loan cash destination is invalid';
      end if;
      v_account_id := (p_command->'destination'->>'accountId')::uuid;
      select * into v_account from public.financial_accounts
      where work_id = p_work_id and id = v_account_id and archived_at is null and account_type <> 'credit_card';
      if not found then raise exception using errcode = '23503', message = 'loan destination account is unavailable'; end if;
    elsif v_destination_kind = 'supplier_payment' then
      if (select array_agg(key order by key) from jsonb_object_keys(p_command->'destination') as keys(key))
           is distinct from array['allocations','counterpartyId','kind']::text[]
         or jsonb_typeof(p_command->'destination'->'counterpartyId') is distinct from 'string'
         or not app_private.is_contract_uuid(p_command->'destination'->>'counterpartyId')
         or jsonb_typeof(p_command->'destination'->'allocations') is distinct from 'array'
         or jsonb_array_length(p_command->'destination'->'allocations') not between 1 and 1200 then
        raise exception using errcode = '22023', message = 'direct lender payment destination is invalid';
      end if;
      v_counterparty_id := (p_command->'destination'->>'counterpartyId')::uuid;
      select * into v_counterparty from public.counterparties
      where work_id = p_work_id and id = v_counterparty_id and archived_at is null;
      if not found then raise exception using errcode = '23503', message = 'supplier not found in this work'; end if;
      if (select count(*) from jsonb_array_elements(p_command->'destination'->'allocations')) <>
         (select count(distinct value->>'installmentId') from jsonb_array_elements(p_command->'destination'->'allocations')) then
        raise exception using errcode = '22023', message = 'duplicate direct-payment allocations are not allowed';
      end if;
      v_total := 0;
      for v_record in select value from jsonb_array_elements(p_command->'destination'->'allocations') as rows(value) loop
        if jsonb_typeof(v_record) is distinct from 'object'
           or (select array_agg(key order by key) from jsonb_object_keys(v_record) as keys(key))
                is distinct from array['amount','installmentId']::text[]
           or jsonb_typeof(v_record->'installmentId') is distinct from 'string'
           or not app_private.is_contract_uuid(v_record->>'installmentId')
           or jsonb_typeof(v_record->'amount') is distinct from 'string'
           or coalesce(v_record->>'amount','') !~ '^[1-9][0-9]{0,18}$' then
          raise exception using errcode = '22023', message = 'direct-payment allocation is invalid';
        end if;
        v_installment_id := (v_record->>'installmentId')::uuid;
        v_amount := (v_record->>'amount')::bigint;
        select i.* into v_installment
        from public.installments as i join public.obligations as o on o.work_id=i.work_id and o.id=i.obligation_id
        where i.work_id=p_work_id and i.id=v_installment_id;
        if not found then
          raise exception using errcode = '23503', message = 'direct-payment installment creditor does not match supplier';
        end if;
        select o.counterparty_id into v_counterparty_id
        from public.obligations as o where o.work_id=p_work_id and o.id=v_installment.obligation_id;
        if v_counterparty_id is distinct from (p_command->'destination'->>'counterpartyId')::uuid then
          raise exception using errcode = '23503', message = 'direct-payment installment creditor does not match supplier';
        end if;
        select coalesce(sum(amount_delta_cents),0)::numeric into v_adjustments
        from public.installment_adjustments where work_id=p_work_id and installment_id=v_installment_id;
        select coalesce(sum(amount_cents),0)::numeric into v_allocated
        from public.payment_allocations where work_id=p_work_id and installment_id=v_installment_id;
        v_open_amount := v_installment.original_amount_cents + v_adjustments - v_allocated;
        if v_amount > v_open_amount then raise exception using errcode = '23514', message = 'direct loan payment exceeds installment balance'; end if;
        v_total := v_total + v_amount;
        if v_total > v_max_bigint then raise exception using errcode = '22003', message = 'direct loan payment exceeds supported cents'; end if;
      end loop;
      if v_total <> (p_command->>'amount')::numeric then raise exception using errcode = '23514', message = 'direct loan allocations must equal draw amount'; end if;
    else
      raise exception using errcode = '22023', message = 'loan destination kind is invalid';
    end if;

    if v_source_type = 'create' then
      insert into public.finance_events (work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
      values (p_work_id, v_actor_id, v_type, v_occurred_on, v_reason, p_key, 1)
      returning id into v_event_id;
      insert into public.funding_sources (work_id, name, source_type, counterparty_id, created_by)
      values (p_work_id, btrim(p_command->'loan'->>'name'), 'loan', (p_command->'loan'->>'counterpartyId')::uuid, v_actor_id)
      returning id into v_funding_source_id;
      insert into public.loans (work_id, counterparty_id, funding_source_id, name, contracted_principal_cents, created_by)
      values (p_work_id, (p_command->'loan'->>'counterpartyId')::uuid, v_funding_source_id,
              btrim(p_command->'loan'->>'name'), (p_command->'loan'->>'contractedPrincipalCents')::bigint, v_actor_id)
      returning * into v_loan;
      v_loan_id := v_loan.id;
    else
      insert into public.finance_events (work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
      values (p_work_id, v_actor_id, v_type, v_occurred_on, v_reason, p_key, 1)
      returning id into v_event_id;
    end if;
    select coalesce(sum(delta_cents),0)::numeric into v_disbursed_total
    from public.loan_effects where work_id=p_work_id and loan_id=v_loan_id and effect_type='disbursement';
    if v_disbursed_total + (p_command->>'amount')::numeric > v_loan.contracted_principal_cents then
      raise exception using errcode = '23514', message = 'loan draw exceeds remaining contracted principal';
    end if;
    insert into public.loan_effects (work_id, finance_event_id, loan_id, effect_type, delta_cents, occurred_on)
    values (p_work_id, v_event_id, v_loan.id, 'disbursement', (p_command->>'amount')::bigint, v_occurred_on)
    returning id into v_loan_effect_id;
    v_payment_id := null;
    if v_destination_kind = 'account' then
      insert into public.cash_entries (work_id, finance_event_id, financial_account_id, entry_type, amount_cents, loan_id, occurred_on)
      values (p_work_id, v_event_id, v_account.id, 'loan_disbursement', (p_command->>'amount')::bigint, v_loan.id, v_occurred_on)
      returning id into v_cash_entry_id;
    else
      insert into public.payments (work_id, finance_event_id, counterparty_id, source_kind, financial_account_id, paid_on, amount_cents, created_by)
      values (p_work_id, v_event_id, (p_command->'destination'->>'counterpartyId')::uuid, 'bank_direct', null,
              v_occurred_on, (p_command->>'amount')::bigint, v_actor_id)
      returning id into v_payment_id;
      for v_record in select value from jsonb_array_elements(p_command->'destination'->'allocations') as rows(value) loop
        insert into public.payment_allocations (work_id, finance_event_id, installment_id, payment_id, amount_cents)
        values (p_work_id, v_event_id, (v_record->>'installmentId')::uuid, v_payment_id, (v_record->>'amount')::bigint);
      end loop;
    end if;
    v_result := pg_catalog.jsonb_build_object(
      'type', v_type, 'eventId', v_event_id::text, 'loanId', v_loan_id::text,
      'loanEffectId', v_loan_effect_id::text, 'paymentId', v_payment_id,
      'amountCents', p_command->>'amount', 'cashAmountCents',
      case when v_destination_kind = 'account' then p_command->>'amount' else '0' end
    );

  elsif v_type = 'repay_loan' then
    if (p_command ? 'feeScopeItemId' and
        (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
          is distinct from array['accountId','feeCents','feeScopeItemId','loanId','occurredOn','principalCents','type','version']::text[])
       or (not (p_command ? 'feeScopeItemId') and
        (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
          is distinct from array['accountId','feeCents','loanId','occurredOn','principalCents','type','version']::text[])
       or jsonb_typeof(p_command->'loanId') is distinct from 'string'
       or not app_private.is_contract_uuid(p_command->>'loanId')
       or jsonb_typeof(p_command->'accountId') is distinct from 'string'
       or not app_private.is_contract_uuid(p_command->>'accountId')
       or jsonb_typeof(p_command->'principalCents') is distinct from 'string'
       or coalesce(p_command->>'principalCents','') !~ '^(0|[1-9][0-9]{0,18})$'
       or jsonb_typeof(p_command->'feeCents') is distinct from 'string'
       or coalesce(p_command->>'feeCents','') !~ '^(0|[1-9][0-9]{0,18})$'
       or (p_command ? 'feeScopeItemId' and (jsonb_typeof(p_command->'feeScopeItemId') is distinct from 'string'
          or not app_private.is_contract_uuid(p_command->>'feeScopeItemId'))) then
      raise exception using errcode = '22023', message = 'repay_loan payload is invalid';
    end if;
    begin
      v_loan_id := (p_command->>'loanId')::uuid;
      v_account_id := (p_command->>'accountId')::uuid;
      v_principal_amount := (p_command->>'principalCents')::numeric;
      v_fee_amount := (p_command->>'feeCents')::numeric;
    exception when others then
      raise exception using errcode = '22023', message = 'loan repayment values are invalid';
    end;
    v_total := v_principal_amount + v_fee_amount;
    if v_total <= 0 or v_total > v_max_bigint then raise exception using errcode = '22003', message = 'loan repayment total is outside supported cents'; end if;
    if (v_fee_amount > 0) <> (p_command ? 'feeScopeItemId') then
      raise exception using errcode = '22023', message = 'financing scope item is required only for a fee repayment';
    end if;
    select * into v_loan from public.loans where work_id = p_work_id and id = v_loan_id;
    if not found then raise exception using errcode = '23503', message = 'loan not found in this work'; end if;
    select * into v_counterparty from public.counterparties where work_id = p_work_id and id = v_loan.counterparty_id;
    if not found then raise exception using errcode = '23503', message = 'loan lender not found in this work'; end if;
    select coalesce(sum(delta_cents),0)::numeric into v_loan_balance
    from public.loan_effects where work_id=p_work_id and loan_id=v_loan.id;
    if v_loan_balance < 0 or v_principal_amount > v_loan_balance then
      raise exception using errcode = '23514', message = 'principal repayment exceeds outstanding loan balance';
    end if;
    select * into v_account from public.financial_accounts
    where work_id=p_work_id and id=v_account_id and archived_at is null and account_type <> 'credit_card';
    if not found then raise exception using errcode = '23503', message = 'loan repayment account is unavailable'; end if;
    select coalesce(sum(amount_cents),0)::numeric into v_balance from public.cash_entries
    where work_id=p_work_id and financial_account_id=v_account_id;
    if v_balance < v_total then raise exception using errcode = '23514', message = 'financial account has insufficient available balance'; end if;
    if v_fee_amount > 0 then
      select * into v_fee_scope_item from public.scope_items
      where work_id=p_work_id and id=(p_command->>'feeScopeItemId')::uuid and archived_at is null;
      if not found or v_fee_scope_item.cost_domain <> 'financing' then
        raise exception using errcode = '23503', message = 'fee scope item must belong to financing costs';
      end if;
    end if;

    v_reason := 'Amortização e encargos do empréstimo: ' || v_loan.name;
    insert into public.finance_events (work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
    values (p_work_id,v_actor_id,v_type,v_occurred_on,v_reason,p_key,1) returning id into v_event_id;
    if v_fee_amount > 0 then
      insert into public.operations (work_id,counterparty_id,description,cost_domain,status,created_by)
      values (p_work_id,v_loan.counterparty_id,'Encargo financeiro: '||v_loan.name,'financing','draft',v_actor_id)
      returning * into v_operation;
      insert into public.operation_items (
        work_id,operation_id,scope_item_id,description,item_type,quantity,unit,unit_price,created_by
      ) values (
        p_work_id,v_operation.id,v_fee_scope_item.id,v_fee_scope_item.name,v_fee_scope_item.item_type,1,
        v_fee_scope_item.unit,v_fee_amount/100,v_actor_id
      ) returning * into v_operation_item;
      update public.operations set status='confirmed',confirmed_total_cents=v_fee_amount::bigint,version=version+1
      where work_id=p_work_id and id=v_operation.id and status='draft' and version=v_operation.version;
      if not found then raise exception using errcode='40001',message='fee operation changed while confirming'; end if;
      insert into public.commitment_effects (work_id,finance_event_id,operation_item_id,quantity_delta,amount_delta_cents,occurred_on)
      values (p_work_id,v_event_id,v_operation_item.id,1,v_fee_amount::bigint,v_occurred_on);
      insert into public.recognition_effects (work_id,finance_event_id,operation_item_id,quantity_delta,amount_delta_cents,occurred_on)
      values (p_work_id,v_event_id,v_operation_item.id,1,v_fee_amount::bigint,v_occurred_on);
    end if;
    if v_principal_amount > 0 then
      insert into public.obligations (work_id,loan_id,counterparty_id,obligation_type,description,original_amount_cents,created_by)
      values (p_work_id,v_loan.id,v_loan.counterparty_id,'loan_principal','Amortização de principal: '||v_loan.name,v_principal_amount::bigint,v_actor_id)
      returning id into v_obligation_id;
      insert into public.installments (work_id,obligation_id,installment_number,due_on,original_amount_cents)
      values (p_work_id,v_obligation_id,1,v_occurred_on,v_principal_amount::bigint)
      returning id into v_principal_installment_id;
    end if;
    if v_fee_amount > 0 then
      insert into public.obligations (work_id,loan_id,counterparty_id,obligation_type,description,original_amount_cents,created_by)
      values (p_work_id,v_loan.id,v_loan.counterparty_id,'loan_fee','Encargos do empréstimo: '||v_loan.name,v_fee_amount::bigint,v_actor_id)
      returning id into v_obligation_id;
      insert into public.installments (work_id,obligation_id,installment_number,due_on,original_amount_cents)
      values (p_work_id,v_obligation_id,1,v_occurred_on,v_fee_amount::bigint)
      returning id into v_fee_installment_id;
    end if;
    insert into public.payments (work_id,finance_event_id,counterparty_id,source_kind,financial_account_id,paid_on,amount_cents,created_by)
    values (p_work_id,v_event_id,v_loan.counterparty_id,'cash',v_account.id,v_occurred_on,v_total::bigint,v_actor_id)
    returning id into v_payment_id;
    if v_principal_amount > 0 then
      insert into public.payment_allocations (work_id,finance_event_id,installment_id,payment_id,amount_cents)
      values (p_work_id,v_event_id,v_principal_installment_id,v_payment_id,v_principal_amount::bigint);
      insert into public.loan_effects (work_id,finance_event_id,loan_id,effect_type,delta_cents,occurred_on)
      values (p_work_id,v_event_id,v_loan.id,'principal_repayment',-v_principal_amount::bigint,v_occurred_on);
    end if;
    if v_fee_amount > 0 then
      insert into public.payment_allocations (work_id,finance_event_id,installment_id,payment_id,amount_cents)
      values (p_work_id,v_event_id,v_fee_installment_id,v_payment_id,v_fee_amount::bigint);
    end if;
    insert into public.cash_entries (work_id,finance_event_id,financial_account_id,entry_type,amount_cents,loan_id,occurred_on)
    values (p_work_id,v_event_id,v_account.id,'loan_repayment',-v_total::bigint,v_loan.id,v_occurred_on);
    v_result := pg_catalog.jsonb_build_object(
      'type',v_type,'eventId',v_event_id::text,'loanId',v_loan.id::text,'paymentId',v_payment_id::text,
      'principalCents',v_principal_amount::text,'feeCents',v_fee_amount::text,'cashAmountCents',v_total::text
    );

  elsif v_type = 'transfer' then
    if (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
         is distinct from array['amount','fromAccountId','occurredOn','toAccountId','type','version']::text[]
       or jsonb_typeof(p_command->'fromAccountId') is distinct from 'string'
       or not app_private.is_contract_uuid(p_command->>'fromAccountId')
       or jsonb_typeof(p_command->'toAccountId') is distinct from 'string'
       or not app_private.is_contract_uuid(p_command->>'toAccountId')
       or jsonb_typeof(p_command->'amount') is distinct from 'string'
       or coalesce(p_command->>'amount', '') !~ '^[1-9][0-9]{0,18}$' then
      raise exception using errcode = '22023', message = 'transfer payload is invalid';
    end if;
    begin
      v_account_id := (p_command->>'fromAccountId')::uuid;
      v_to_account_id := (p_command->>'toAccountId')::uuid;
      v_amount := (p_command->>'amount')::bigint;
    exception when others then
      raise exception using errcode = '22023', message = 'transfer references or amount are invalid';
    end;
    if v_account_id = v_to_account_id then
      raise exception using errcode = '22023', message = 'transfer accounts must be different';
    end if;
    select * into v_account from public.financial_accounts
    where work_id = p_work_id and id = v_account_id and archived_at is null;
    if not found or v_account.account_type = 'credit_card' then
      raise exception using errcode = '23503', message = 'source account is unavailable';
    end if;
    if not exists (
      select 1 from public.financial_accounts
      where work_id = p_work_id and id = v_to_account_id and archived_at is null and account_type <> 'credit_card'
    ) then
      raise exception using errcode = '23503', message = 'destination account is unavailable';
    end if;
    select coalesce(sum(amount_cents), 0)::numeric into v_balance
    from public.cash_entries where work_id = p_work_id and financial_account_id = v_account_id;
    if v_balance < v_amount then raise exception using errcode = '23514', message = 'source account has insufficient available balance'; end if;
    v_reason := 'Transferência entre contas da obra';
    v_transfer_key := gen_random_uuid();
    insert into public.finance_events (work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
    values (p_work_id, v_actor_id, v_type, v_occurred_on, v_reason, p_key, 1)
    returning id into v_event_id;
    insert into public.cash_entries (work_id, finance_event_id, financial_account_id, entry_type, amount_cents, transfer_key, occurred_on)
    values
      (p_work_id, v_event_id, v_account_id, 'transfer', -(p_command->>'amount')::bigint, v_transfer_key, v_occurred_on),
      (p_work_id, v_event_id, v_to_account_id, 'transfer', (p_command->>'amount')::bigint, v_transfer_key, v_occurred_on);
    v_result := pg_catalog.jsonb_build_object(
      'type', v_type, 'eventId', v_event_id::text, 'transferKey', v_transfer_key::text,
      'amountCents', p_command->>'amount'
    );

  else
    if (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
         is distinct from array['accountId','amount','occurredOn','sourceName','sourceType','type','version']::text[]
       or jsonb_typeof(p_command->'accountId') is distinct from 'string'
       or not app_private.is_contract_uuid(p_command->>'accountId')
       or jsonb_typeof(p_command->'amount') is distinct from 'string'
       or jsonb_typeof(p_command->'sourceName') is distinct from 'string'
       or jsonb_typeof(p_command->'sourceType') is distinct from 'string'
       or coalesce(p_command->>'amount', '') !~ '^[1-9][0-9]{0,18}$'
       or length(btrim(coalesce(p_command->>'sourceName', ''))) not between 1 and 120
       or p_command->>'sourceType' not in ('own', 'gift', 'other') then
      raise exception using errcode = '22023', message = 'fund payload is invalid';
    end if;
    begin
      v_account_id := (p_command->>'accountId')::uuid;
      v_amount := (p_command->>'amount')::bigint;
    exception when others then
      raise exception using errcode = '22023', message = 'fund account or amount is invalid';
    end;
    select * into v_account from public.financial_accounts
    where work_id = p_work_id and id = v_account_id and archived_at is null;
    if not found or v_account.account_type = 'credit_card' then
      raise exception using errcode = '23503', message = 'fund account is unavailable';
    end if;
    v_source_name := btrim(p_command->>'sourceName');
    v_source_type := p_command->>'sourceType';
    v_reason := 'Aporte registrado: ' || v_source_name;
    insert into public.finance_events (work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
    values (p_work_id, v_actor_id, v_type, v_occurred_on, v_reason, p_key, 1)
    returning id into v_event_id;
    insert into public.funding_sources (work_id, name, source_type, created_by)
    values (p_work_id, v_source_name, v_source_type, v_actor_id)
    returning id into v_funding_source_id;
    insert into public.cash_entries (work_id, finance_event_id, financial_account_id, entry_type, amount_cents, funding_source_id, occurred_on)
    values (p_work_id, v_event_id, v_account.id, 'funding', (p_command->>'amount')::bigint, v_funding_source_id, v_occurred_on)
    returning id into v_cash_entry_id;
    v_result := pg_catalog.jsonb_build_object(
      'type', v_type, 'eventId', v_event_id::text, 'fundingSourceId', v_funding_source_id::text,
      'cashEntryId', v_cash_entry_id::text, 'amountCents', p_command->>'amount'
    );
  end if;

  insert into public.audit_log (work_id, finance_event_id, actor_id, command_type, reason, before_values, after_values)
  values (p_work_id, v_event_id, v_actor_id, v_type, v_reason, '{}'::jsonb, v_result);
  insert into public.command_requests (
    work_id, actor_id, idempotency_key, payload_hash, command_type, command_version, finance_event_id, result
  ) values (p_work_id, v_actor_id, p_key, v_payload_hash, v_type, 1, v_event_id, v_result);
  return v_result;
end;
$$;

create function app_private.execute_financial_command(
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
  v_type text;
begin
  if public.current_actor_id() is null or p_work_id is null or p_key is null
     or not coalesce(public.owns_work(p_work_id), false) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  perform 1 from public.works where id = p_work_id for update;
  if not found then raise exception using errcode = '42501', message = 'work not found'; end if;
  if p_command is null or jsonb_typeof(p_command) is distinct from 'object'
     or jsonb_typeof(p_command->'version') is distinct from 'number'
     or p_command->>'version' is distinct from '1'
     or jsonb_typeof(p_command->'type') is distinct from 'string' then
    raise exception using errcode = '22023', message = 'financial command envelope is invalid';
  end if;
  v_type := p_command->>'type';
  if v_type in ('confirm_commitment', 'create_obligation', 'recognize') then
    return app_private.execute_commitment_command_legacy(p_work_id, p_key, p_command);
  end if;
  if v_type in ('pay', 'advance', 'apply_credit', 'transfer', 'fund', 'record_expense', 'draw_loan', 'repay_loan') then
    return app_private.execute_payment_cash_command(p_work_id, p_key, p_command);
  end if;
  raise exception using errcode = '22023', message = 'financial command type is not available';
end;
$$;

grant construlink_finance_executor to postgres with set true;
grant execute on function app_private.is_contract_uuid(text) to construlink_finance_executor;
grant create on schema app_private to construlink_finance_executor;
alter function app_private.execute_payment_cash_command(uuid, uuid, jsonb) owner to construlink_finance_executor;
alter function app_private.execute_financial_command(uuid, uuid, jsonb) owner to construlink_finance_executor;
revoke create on schema app_private from construlink_finance_executor;
revoke all on function app_private.execute_payment_cash_command(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function app_private.execute_financial_command(uuid, uuid, jsonb) from public, anon;
grant execute on function app_private.execute_payment_cash_command(uuid, uuid, jsonb) to postgres;
grant execute on function app_private.execute_financial_command(uuid, uuid, jsonb) to postgres, authenticated;

create function public.execute_financial_command(p_work_id uuid, p_key uuid, p_command jsonb)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select app_private.execute_financial_command(p_work_id, p_key, p_command);
$$;
revoke all on function public.execute_financial_command(uuid, uuid, jsonb) from public, anon;
grant execute on function public.execute_financial_command(uuid, uuid, jsonb) to authenticated;






