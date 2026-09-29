-- The counterparty is reference data, not a financial posting. Owners may add
-- it directly; every commitment, obligation, and recognition remains atomic.
create policy counterparties_owner_insert on public.counterparties
for insert to authenticated
with check (public.owns_work(work_id) and created_by = (select auth.uid()));
grant insert on public.counterparties to authenticated;

grant usage on schema extensions to construlink_finance_executor;
grant execute on function extensions.digest(bytea, text) to construlink_finance_executor;
grant create on schema app_private to construlink_finance_executor;
grant update (updated_at) on public.works to construlink_finance_executor;
create policy works_finance_executor_update on public.works
for update to construlink_finance_executor
using (owner_id = (select public.current_actor_id()))
with check (owner_id = (select public.current_actor_id()));

-- Confirmed operations are immutable except for version-only touches issued by
-- the finance executor or the existing close/cancel transition.
create or replace function public.guard_operation_draft()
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
  if old.status = 'confirmed' and new.status in ('closed', 'cancelled')
     and current_user = 'construlink_finance_executor'
     and current_setting('construlink.operation_transition', true) = 'on'
     and (to_jsonb(new) - array['status','version','updated_at'])
         = (to_jsonb(old) - array['status','version','updated_at']) then
    return new;
  end if;
  if old.status = 'confirmed' and new.status = 'confirmed'
     and current_user = 'construlink_finance_executor'
     and current_setting('construlink.operation_version_update', true) = 'on'
     and new.version = old.version + 1
     and (to_jsonb(new) - array['version','updated_at'])
         = (to_jsonb(old) - array['version','updated_at']) then
    return new;
  end if;
  raise exception using errcode = '23514', message = 'confirmed operation closure or cancellation requires the finance command';
end;
$$;
revoke all on function public.guard_operation_draft() from public, anon, authenticated;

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
  v_actor_id uuid;
  v_type text;
  v_payload_hash bytea;
  v_request public.command_requests%rowtype;
  v_event_id uuid;
  v_operation public.operations%rowtype;
  v_item public.operation_items%rowtype;
  v_scope public.scope_items%rowtype;
  v_counterparty public.counterparties%rowtype;
  v_operation_id uuid;
  v_counterparty_id uuid;
  v_operation_item_id uuid;
  v_item_ids jsonb := '[]'::jsonb;
  v_item_record jsonb;
  v_installment jsonb;
  v_quantity numeric(18,6);
  v_unit_price numeric(18,6);
  v_amount bigint;
  v_total numeric;
  v_remaining numeric;
  v_committed_quantity numeric;
  v_recognized_quantity numeric;
  v_committed_amount numeric;
  v_recognized_amount numeric;
  v_requested_quantity numeric(18,6);
  v_new_recognized_amount bigint;
  v_previous_recognized_amount bigint;
  v_recognized_total numeric := 0;
  v_cost_domain text;
  v_operation_description text;
  v_date_text text;
  v_occurred_on date;
  v_work_today date;
  v_due_date date;
  v_expected_version integer;
  v_next_version integer;
  v_installment_number integer := 0;
  v_result jsonb;
  v_reason text;
  v_max_bigint constant numeric := 9223372036854775807;
begin
  v_actor_id := public.current_actor_id();
  if v_actor_id is null or p_work_id is null or p_key is null then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  if not coalesce(public.owns_work(p_work_id), false) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;
  -- All budget and financial writes take this same row lock before idempotency.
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
  if v_type not in ('confirm_commitment', 'create_obligation', 'recognize') then
    raise exception using errcode = '22023', message = 'financial command type is not available';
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

  v_date_text := p_command->>'occurredOn';
  if jsonb_typeof(p_command->'occurredOn') is distinct from 'string'
     or v_date_text is null or v_date_text !~ '^\d{4}-\d{2}-\d{2}$' then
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
  begin
    select (pg_catalog.now() at time zone work.timezone)::date
      into v_work_today
    from public.works as work
    where work.id = p_work_id;
  exception when others then
    raise exception using errcode = '22023', message = 'work timezone is invalid';
  end;
  if not found then raise exception using errcode = '42501', message = 'work not found'; end if;
  if v_occurred_on > v_work_today then
    raise exception using errcode = '22023', message = 'occurredOn cannot be a future date';
  end if;

  if v_type = 'confirm_commitment' then
    if (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
         is distinct from array['counterpartyId','items','occurredOn','type','version']::text[]
       or jsonb_typeof(p_command->'items') is distinct from 'array'
       or jsonb_typeof(p_command->'counterpartyId') is distinct from 'string'
       or jsonb_array_length(p_command->'items') not between 1 and 100 then
      raise exception using errcode = '22023', message = 'confirm_commitment payload is invalid';
    end if;
    begin
      v_counterparty_id := (p_command->>'counterpartyId')::uuid;
    exception when others then
      raise exception using errcode = '22023', message = 'counterpartyId is invalid';
    end;
    select * into v_counterparty from public.counterparties
    where work_id = p_work_id and id = v_counterparty_id and archived_at is null;
    if not found then raise exception using errcode = '23503', message = 'counterparty not found in this work'; end if;

    if (select count(*) from jsonb_array_elements(p_command->'items'))
         <> (select count(distinct value->>'scopeItemId') from jsonb_array_elements(p_command->'items')) then
      raise exception using errcode = '22023', message = 'duplicate scope items are not allowed';
    end if;
    v_total := 0;
    v_cost_domain := null;
    v_operation_description := null;
    for v_item_record in select value from jsonb_array_elements(p_command->'items') as items(value) loop
      if jsonb_typeof(v_item_record) is distinct from 'object'
         or (select array_agg(key order by key) from jsonb_object_keys(v_item_record) as keys(key))
              is distinct from array['quantity','scopeItemId','unitPrice']::text[]
         or jsonb_typeof(v_item_record->'scopeItemId') is distinct from 'string'
         or jsonb_typeof(v_item_record->'quantity') is distinct from 'string'
         or jsonb_typeof(v_item_record->'unitPrice') is distinct from 'string'
         or coalesce(v_item_record->>'quantity', '') !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$'
         or coalesce(v_item_record->>'unitPrice', '') !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$' then
        raise exception using errcode = '22023', message = 'commitment item is invalid';
      end if;
      begin
        v_operation_item_id := (v_item_record->>'scopeItemId')::uuid;
        v_quantity := (v_item_record->>'quantity')::numeric(18,6);
        v_unit_price := (v_item_record->>'unitPrice')::numeric(18,6);
      exception when others then
        raise exception using errcode = '22023', message = 'commitment item values are invalid';
      end;
      if v_quantity <= 0 or v_unit_price <= 0 then
        raise exception using errcode = '22023', message = 'commitment quantity and unit price must be positive';
      end if;
      select * into v_scope from public.scope_items
      where work_id = p_work_id and id = v_operation_item_id and archived_at is null;
      if not found then raise exception using errcode = '23503', message = 'scope item not found in this work'; end if;
      if v_cost_domain is null then
        v_cost_domain := v_scope.cost_domain;
        v_operation_description := 'Compromisso: ' || v_scope.name;
      elsif v_cost_domain is distinct from v_scope.cost_domain then
        raise exception using errcode = '23514', message = 'one commitment cannot mix cost domains';
      end if;
      v_amount := pg_catalog.round(v_quantity * v_unit_price * 100)::bigint;
      if v_amount <= 0 then
        raise exception using errcode = '23514', message = 'commitment line must be at least one cent';
      end if;
      v_total := v_total + v_amount;
      if v_total > v_max_bigint then
        raise exception using errcode = '22003', message = 'commitment total exceeds supported cents';
      end if;
    end loop;

    if jsonb_array_length(p_command->'items') > 1 then
      v_operation_description := v_operation_description || ' e outros itens';
    end if;
    insert into public.operations (work_id, counterparty_id, description, cost_domain, status, created_by)
    values (p_work_id, v_counterparty_id, v_operation_description, v_cost_domain, 'draft', v_actor_id)
    returning * into v_operation;
    for v_item_record in select value from jsonb_array_elements(p_command->'items') as items(value) loop
      v_operation_item_id := (v_item_record->>'scopeItemId')::uuid;
      select * into v_scope from public.scope_items
      where work_id = p_work_id and id = v_operation_item_id and archived_at is null;
      insert into public.operation_items (
        work_id, operation_id, scope_item_id, description, item_type, quantity, unit, unit_price, created_by
      ) values (
        p_work_id, v_operation.id, v_scope.id, v_scope.name, v_scope.item_type,
        (v_item_record->>'quantity')::numeric(18,6), v_scope.unit,
        (v_item_record->>'unitPrice')::numeric(18,6), v_actor_id
      ) returning * into v_item;
      v_item_ids := v_item_ids || pg_catalog.jsonb_build_array(v_item.id::text);
    end loop;

    v_reason := 'Compromisso confirmado: ' || v_operation_description;
    insert into public.finance_events (work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
    values (p_work_id, v_actor_id, v_type, v_occurred_on, v_reason, p_key, 1)
    returning id into v_event_id;
    update public.operations
    set status = 'confirmed', confirmed_total_cents = v_total::bigint, version = version + 1
    where work_id = p_work_id and id = v_operation.id and status = 'draft' and version = v_operation.version
    returning version into v_next_version;
    if not found then raise exception using errcode = '40001', message = 'operation changed while confirming'; end if;
    for v_item in select * from public.operation_items
      where work_id = p_work_id and operation_id = v_operation.id order by created_at, id loop
      insert into public.commitment_effects (
        work_id, finance_event_id, operation_item_id, quantity_delta, amount_delta_cents, occurred_on
      ) values (
        p_work_id, v_event_id, v_item.id, v_item.quantity, v_item.line_total_cents, v_occurred_on
      );
    end loop;
    v_result := pg_catalog.jsonb_build_object(
      'type', v_type, 'eventId', v_event_id::text, 'operationId', v_operation.id::text,
      'operationItemIds', v_item_ids, 'confirmedTotalCents', v_total::text,
      'operationVersion', v_next_version
    );

  elsif v_type = 'create_obligation' then
    if (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
         is distinct from array['counterpartyId','expectedVersion','installments','occurredOn','operationId','type','version']::text[]
       or jsonb_typeof(p_command->'installments') is distinct from 'array'
       or jsonb_typeof(p_command->'operationId') is distinct from 'string'
       or jsonb_typeof(p_command->'counterpartyId') is distinct from 'string'
       or jsonb_typeof(p_command->'expectedVersion') is distinct from 'number'
       or jsonb_array_length(p_command->'installments') not between 1 and 1200
       or coalesce(p_command->>'expectedVersion', '') !~ '^[1-9][0-9]{0,9}$' then
      raise exception using errcode = '22023', message = 'create_obligation payload is invalid';
    end if;
    begin
      v_operation_id := (p_command->>'operationId')::uuid;
      v_counterparty_id := (p_command->>'counterpartyId')::uuid;
      v_expected_version := (p_command->>'expectedVersion')::integer;
    exception when others then
      raise exception using errcode = '22023', message = 'obligation references are invalid';
    end;
    select * into v_operation from public.operations
    where work_id = p_work_id and id = v_operation_id for update;
    if not found then raise exception using errcode = '23503', message = 'operation not found in this work'; end if;
    if v_operation.status <> 'confirmed' then
      raise exception using errcode = '23514', message = 'obligations require a confirmed commitment';
    end if;
    if v_operation.version is distinct from v_expected_version then
      raise exception using errcode = '40001', message = 'operation changed; reload before creating obligation';
    end if;
    if v_operation.counterparty_id is distinct from v_counterparty_id then
      raise exception using errcode = '23503', message = 'creditor does not match the commitment';
    end if;
    v_total := 0;
    v_installment_number := 0;
    for v_installment in select value from jsonb_array_elements(p_command->'installments') as installments(value) loop
      if jsonb_typeof(v_installment) is distinct from 'object'
         or (select array_agg(key order by key) from jsonb_object_keys(v_installment) as keys(key))
              is distinct from array['amount','dueOn']::text[]
         or jsonb_typeof(v_installment->'amount') is distinct from 'string'
         or jsonb_typeof(v_installment->'dueOn') is distinct from 'string'
         or coalesce(v_installment->>'amount', '') !~ '^[1-9][0-9]{0,18}$'
         or coalesce(v_installment->>'dueOn', '') !~ '^\d{4}-\d{2}-\d{2}$' then
        raise exception using errcode = '22023', message = 'installment is invalid';
      end if;
      begin
        v_amount := (v_installment->>'amount')::bigint;
        v_due_date := (v_installment->>'dueOn')::date;
      exception when others then
        raise exception using errcode = '22023', message = 'installment amount or due date is invalid';
      end;
      if v_due_date::text <> v_installment->>'dueOn' then
        raise exception using errcode = '22023', message = 'installment due date is invalid';
      end if;
      v_total := v_total + v_amount;
      if v_total > v_max_bigint then
        raise exception using errcode = '22003', message = 'obligation total exceeds supported cents';
      end if;
      v_installment_number := v_installment_number + 1;
    end loop;
    select coalesce(sum(original_amount_cents), 0)::numeric into v_remaining
    from public.obligations where work_id = p_work_id and operation_id = v_operation.id;
    v_remaining := v_operation.confirmed_total_cents - v_remaining;
    if v_total <= 0 or v_total > v_remaining then
      raise exception using errcode = '23514', message = 'installments exceed remaining commitment';
    end if;
    if v_operation.version = 2147483647 then
      raise exception using errcode = '22003', message = 'operation version exceeds supported range';
    end if;
    v_reason := 'Obrigação criada: ' || v_operation.description;
    insert into public.finance_events (work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
    values (p_work_id, v_actor_id, v_type, v_occurred_on, v_reason, p_key, 1)
    returning id into v_event_id;
    perform pg_catalog.set_config('construlink.operation_version_update', 'on', true);
    update public.operations set version = version + 1
    where work_id = p_work_id and id = v_operation.id and version = v_expected_version
    returning version into v_next_version;
    perform pg_catalog.set_config('construlink.operation_version_update', 'off', true);
    if not found then raise exception using errcode = '40001', message = 'operation changed while creating obligation'; end if;
    insert into public.obligations (
      work_id, operation_id, counterparty_id, obligation_type, description, original_amount_cents, created_by
    ) values (
      p_work_id, v_operation.id, v_counterparty_id, 'commercial', v_operation.description, v_total::bigint, v_actor_id
    ) returning id into v_operation_id;
    v_installment_number := 0;
    for v_installment in select value from jsonb_array_elements(p_command->'installments') as installments(value) loop
      v_installment_number := v_installment_number + 1;
      insert into public.installments (work_id, obligation_id, installment_number, due_on, original_amount_cents)
      values (p_work_id, v_operation_id, v_installment_number, (v_installment->>'dueOn')::date,
        (v_installment->>'amount')::bigint);
    end loop;
    v_result := pg_catalog.jsonb_build_object(
      'type', v_type, 'eventId', v_event_id::text, 'operationId', v_operation.id::text,
      'obligationId', v_operation_id::text, 'totalAmountCents', v_total::text,
      'operationVersion', v_next_version
    );

  else
    if (select array_agg(key order by key) from jsonb_object_keys(p_command) as keys(key))
         is distinct from array['expectedVersion','items','occurredOn','operationId','type','version']::text[]
       or jsonb_typeof(p_command->'items') is distinct from 'array'
       or jsonb_typeof(p_command->'operationId') is distinct from 'string'
       or jsonb_typeof(p_command->'expectedVersion') is distinct from 'number'
       or jsonb_array_length(p_command->'items') not between 1 and 100
       or coalesce(p_command->>'expectedVersion', '') !~ '^[1-9][0-9]{0,9}$' then
      raise exception using errcode = '22023', message = 'recognize payload is invalid';
    end if;
    begin
      v_operation_id := (p_command->>'operationId')::uuid;
      v_expected_version := (p_command->>'expectedVersion')::integer;
    exception when others then
      raise exception using errcode = '22023', message = 'recognition references are invalid';
    end;
    select * into v_operation from public.operations
    where work_id = p_work_id and id = v_operation_id for update;
    if not found then raise exception using errcode = '23503', message = 'operation not found in this work'; end if;
    if v_operation.status <> 'confirmed' then
      raise exception using errcode = '23514', message = 'recognition requires a confirmed commitment';
    end if;
    if v_operation.version is distinct from v_expected_version then
      raise exception using errcode = '40001', message = 'operation changed; reload before recognizing';
    end if;
    if (select count(*) from jsonb_array_elements(p_command->'items'))
         <> (select count(distinct value->>'operationItemId') from jsonb_array_elements(p_command->'items')) then
      raise exception using errcode = '22023', message = 'duplicate operation items are not allowed';
    end if;
    v_recognized_total := 0;
    for v_item_record in select value from jsonb_array_elements(p_command->'items') as items(value) loop
      if jsonb_typeof(v_item_record) is distinct from 'object'
         or (select array_agg(key order by key) from jsonb_object_keys(v_item_record) as keys(key))
              is distinct from array['operationItemId','quantity']::text[]
         or jsonb_typeof(v_item_record->'operationItemId') is distinct from 'string'
         or jsonb_typeof(v_item_record->'quantity') is distinct from 'string'
         or coalesce(v_item_record->>'quantity', '') !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$' then
        raise exception using errcode = '22023', message = 'recognition item is invalid';
      end if;
      begin
        v_operation_item_id := (v_item_record->>'operationItemId')::uuid;
        v_requested_quantity := (v_item_record->>'quantity')::numeric(18,6);
      exception when others then
        raise exception using errcode = '22023', message = 'recognition item values are invalid';
      end;
      if v_requested_quantity <= 0 then
        raise exception using errcode = '22023', message = 'recognized quantity must be positive';
      end if;
      select item.* into v_item from public.operation_items as item
      where item.work_id = p_work_id and item.id = v_operation_item_id and item.operation_id = v_operation.id;
      if not found then
        raise exception using errcode = '23503', message = 'operation item not found in this commitment',
          detail = pg_catalog.format('work=%s operation=%s item=%s', p_work_id, v_operation.id, v_operation_item_id);
      end if;
      select coalesce(sum(quantity_delta), 0)::numeric, coalesce(sum(amount_delta_cents), 0)::numeric
        into v_committed_quantity, v_committed_amount
      from public.commitment_effects
      where work_id = p_work_id and operation_item_id = v_item.id;
      select coalesce(sum(quantity_delta), 0)::numeric, coalesce(sum(amount_delta_cents), 0)::numeric
        into v_recognized_quantity, v_recognized_amount
      from public.recognition_effects
      where work_id = p_work_id and operation_item_id = v_item.id;
      if v_requested_quantity > v_committed_quantity - v_recognized_quantity then
        raise exception using errcode = '23514', message = 'recognized quantity exceeds remaining commitment';
      end if;
      v_previous_recognized_amount := pg_catalog.round(v_recognized_quantity * v_item.unit_price * 100)::bigint;
      v_new_recognized_amount := pg_catalog.round((v_recognized_quantity + v_requested_quantity) * v_item.unit_price * 100)::bigint;
      v_amount := v_new_recognized_amount - v_previous_recognized_amount;
      if v_amount <= 0 then
        raise exception using errcode = '23514', message = 'recognition lot must round to at least one cent';
      end if;
      if v_amount > v_committed_amount - v_recognized_amount then
        raise exception using errcode = '23514', message = 'recognized amount exceeds remaining commitment';
      end if;
      v_recognized_total := v_recognized_total + v_amount;
      if v_recognized_total > v_max_bigint then
        raise exception using errcode = '22003', message = 'recognition total exceeds supported cents';
      end if;
    end loop;
    if v_operation.version = 2147483647 then
      raise exception using errcode = '22003', message = 'operation version exceeds supported range';
    end if;
    v_reason := 'Custo reconhecido: ' || v_operation.description;
    insert into public.finance_events (work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version)
    values (p_work_id, v_actor_id, v_type, v_occurred_on, v_reason, p_key, 1)
    returning id into v_event_id;
    perform pg_catalog.set_config('construlink.operation_version_update', 'on', true);
    update public.operations set version = version + 1
    where work_id = p_work_id and id = v_operation.id and version = v_expected_version
    returning version into v_next_version;
    perform pg_catalog.set_config('construlink.operation_version_update', 'off', true);
    if not found then raise exception using errcode = '40001', message = 'operation changed while recognizing'; end if;
    for v_item_record in select value from jsonb_array_elements(p_command->'items') as items(value) loop
      v_operation_item_id := (v_item_record->>'operationItemId')::uuid;
      v_requested_quantity := (v_item_record->>'quantity')::numeric(18,6);
      select * into v_item from public.operation_items
      where work_id = p_work_id and id = v_operation_item_id and operation_id = v_operation.id;
      select coalesce(sum(quantity_delta), 0)::numeric, coalesce(sum(amount_delta_cents), 0)::numeric
        into v_recognized_quantity, v_recognized_amount
      from public.recognition_effects
      where work_id = p_work_id and operation_item_id = v_item.id;
      v_previous_recognized_amount := pg_catalog.round(v_recognized_quantity * v_item.unit_price * 100)::bigint;
      v_new_recognized_amount := pg_catalog.round((v_recognized_quantity + v_requested_quantity) * v_item.unit_price * 100)::bigint;
      v_amount := v_new_recognized_amount - v_previous_recognized_amount;
      insert into public.recognition_effects (
        work_id, finance_event_id, operation_item_id, quantity_delta, amount_delta_cents, occurred_on
      ) values (
        p_work_id, v_event_id, v_item.id, v_requested_quantity, v_amount, v_occurred_on
      );
    end loop;
    v_result := pg_catalog.jsonb_build_object(
      'type', v_type, 'eventId', v_event_id::text, 'operationId', v_operation.id::text,
      'recognizedAmountCents', v_recognized_total::text, 'operationVersion', v_next_version
    );
  end if;

  insert into public.audit_log (work_id, finance_event_id, actor_id, command_type, reason, before_values, after_values)
  values (
    p_work_id, v_event_id, v_actor_id, v_type, v_reason,
    case when v_type = 'confirm_commitment' then '{}'::jsonb else pg_catalog.jsonb_build_object('operationVersion', v_expected_version) end,
    v_result
  );
  insert into public.command_requests (
    work_id, actor_id, idempotency_key, payload_hash, command_type, command_version, finance_event_id, result
  ) values (p_work_id, v_actor_id, p_key, v_payload_hash, v_type, 1, v_event_id, v_result);
  return v_result;
end;
$$;

grant construlink_finance_executor to postgres with set true;
alter function app_private.execute_financial_command(uuid, uuid, jsonb) owner to construlink_finance_executor;
revoke create on schema app_private from construlink_finance_executor;
revoke all on function app_private.execute_financial_command(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function app_private.execute_financial_command(uuid, uuid, jsonb) to postgres;
grant usage on schema app_private to authenticated;
grant execute on function app_private.execute_financial_command(uuid, uuid, jsonb) to authenticated;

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
