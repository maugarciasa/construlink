begin;

create or replace function app_private.create_supplier_quote(p_work_id uuid, p_key uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_hash bytea;
  v_cached jsonb;
  v_quote public.supplier_quotes%rowtype;
  v_parent public.supplier_quotes%rowtype;
  v_scope public.scope_items%rowtype;
  v_item jsonb;
  v_counterparty uuid;
  v_item_id uuid;
  v_item_count integer;
  v_cost_domain text;
  v_gross numeric := 0;
  v_freight bigint;
  v_discount bigint;
  v_quoted_on date;
  v_expires_on date;
  v_expected_on date;
  v_today date;
  v_result jsonb;
  v_revision_of uuid;
  v_allowed_keys text[];
begin
  v_actor := app_private.purchasing_actor(p_work_id);
  if p_key is null or p_payload is null or jsonb_typeof(p_payload) is distinct from 'object'
     or jsonb_typeof(p_payload->'items') is distinct from 'array'
     or jsonb_array_length(p_payload->'items') not between 1 and 100 then
    raise exception using errcode = '22023', message = 'quote payload is invalid';
  end if;
  v_allowed_keys := case when p_payload ? 'revisionOfQuoteId'
    then array['counterpartyId','discountCents','expectedDeliveryOn','expiresOn','freightCents','items','paymentTerms','quotedOn','revisionOfQuoteId','title']::text[]
    else array['counterpartyId','discountCents','expectedDeliveryOn','expiresOn','freightCents','items','paymentTerms','quotedOn','title']::text[] end;
  if (select array_agg(key order by key) from jsonb_object_keys(p_payload) as keys(key)) is distinct from v_allowed_keys
     or jsonb_typeof(p_payload->'counterpartyId') is distinct from 'string'
     or jsonb_typeof(p_payload->'title') is distinct from 'string'
     or jsonb_typeof(p_payload->'quotedOn') is distinct from 'string'
     or jsonb_typeof(p_payload->'paymentTerms') is distinct from 'string'
     or jsonb_typeof(p_payload->'freightCents') is distinct from 'string'
     or jsonb_typeof(p_payload->'discountCents') is distinct from 'string'
     or length(coalesce(p_payload->>'title','')) not between 1 and 160
     or position(chr(10) in coalesce(p_payload->>'title','')) > 0
     or length(coalesce(p_payload->>'paymentTerms','')) > 1000
     or position(chr(10) in coalesce(p_payload->>'paymentTerms','')) > 0
     or coalesce(p_payload->>'freightCents','') !~ '^(0|[1-9][0-9]{0,18})$'
     or coalesce(p_payload->>'discountCents','') !~ '^(0|[1-9][0-9]{0,18})$' then
    raise exception using errcode = '22023', message = 'quote fields are invalid';
  end if;
  if p_payload->'expiresOn' <> 'null'::jsonb and jsonb_typeof(p_payload->'expiresOn') is distinct from 'string'
     or p_payload->'expectedDeliveryOn' <> 'null'::jsonb and jsonb_typeof(p_payload->'expectedDeliveryOn') is distinct from 'string' then
    raise exception using errcode = '22023', message = 'quote dates are invalid';
  end if;
  begin
    v_counterparty := (p_payload->>'counterpartyId')::uuid;
    v_quoted_on := (p_payload->>'quotedOn')::date;
    if jsonb_typeof(p_payload->'expiresOn') = 'string' then v_expires_on := (p_payload->>'expiresOn')::date; end if;
    if jsonb_typeof(p_payload->'expectedDeliveryOn') = 'string' then v_expected_on := (p_payload->>'expectedDeliveryOn')::date; end if;
    v_freight := (p_payload->>'freightCents')::bigint;
    v_discount := (p_payload->>'discountCents')::bigint;
    if p_payload ? 'revisionOfQuoteId' then v_revision_of := (p_payload->>'revisionOfQuoteId')::uuid; end if;
  exception when others then
    raise exception using errcode = '22023', message = 'quote field values are invalid';
  end;
  if v_quoted_on::text <> p_payload->>'quotedOn'
     or (v_expires_on is not null and (v_expires_on::text <> p_payload->>'expiresOn' or v_expires_on < v_quoted_on))
     or (v_expected_on is not null and (v_expected_on::text <> p_payload->>'expectedDeliveryOn' or v_expected_on < v_quoted_on)) then
    raise exception using errcode = '22023', message = 'quote date range is invalid';
  end if;
  perform 1 from public.works where id = p_work_id for update;
  select (pg_catalog.now() at time zone work.timezone)::date into v_today from public.works as work where work.id = p_work_id;
  if v_quoted_on > v_today then raise exception using errcode = '22023', message = 'quote date cannot be in the future'; end if;
  v_hash := extensions.digest(pg_catalog.convert_to(p_payload::text, 'UTF8'), 'sha256');
  v_cached := app_private.find_purchasing_request(p_work_id, v_actor, p_key, 'create_quote', v_hash);
  if v_cached is not null then return v_cached; end if;
  if exists (select 1 from public.purchasing_command_requests where work_id=p_work_id and actor_id=v_actor and idempotency_key=p_key) then
    raise exception using errcode = '23505', message = 'idempotency key belongs to another purchasing action';
  end if;
  if exists (select 1 from public.command_requests where work_id=p_work_id and actor_id=v_actor and idempotency_key=p_key) then
    raise exception using errcode = '23505', message = 'idempotency key was already used by a financial command';
  end if;
  if not exists (select 1 from public.counterparties where work_id=p_work_id and id=v_counterparty and archived_at is null) then
    raise exception using errcode = '23503', message = 'supplier not found in this work';
  end if;
  if v_revision_of is null then
    insert into public.supplier_quotes (work_id,counterparty_id,quote_group_id,revision_number,title,quoted_on,expires_on,expected_delivery_on,payment_terms,freight_cents,discount_cents,created_by)
    values (p_work_id,v_counterparty,gen_random_uuid(),1,btrim(p_payload->>'title'),v_quoted_on,v_expires_on,v_expected_on,btrim(p_payload->>'paymentTerms'),v_freight,v_discount,v_actor)
    returning * into v_quote;
  else
    select * into v_parent from public.supplier_quotes where work_id=p_work_id and id=v_revision_of for update;
    if not found or v_parent.counterparty_id <> v_counterparty
       or exists (select 1 from public.supplier_quote_decisions where work_id=p_work_id and quote_id=v_parent.id)
       or exists (select 1 from public.supplier_quotes where work_id=p_work_id and supersedes_quote_id=v_parent.id) then
      raise exception using errcode = '23514', message = 'quote revision is unavailable';
    end if;
    insert into public.supplier_quotes (work_id,counterparty_id,quote_group_id,revision_number,supersedes_quote_id,title,quoted_on,expires_on,expected_delivery_on,payment_terms,freight_cents,discount_cents,created_by)
    values (p_work_id,v_counterparty,v_parent.quote_group_id,v_parent.revision_number+1,v_parent.id,btrim(p_payload->>'title'),v_quoted_on,v_expires_on,v_expected_on,btrim(p_payload->>'paymentTerms'),v_freight,v_discount,v_actor)
    returning * into v_quote;
  end if;
  select count(*) into v_item_count from jsonb_array_elements(p_payload->'items');
  if v_item_count <> (select count(distinct value->>'scopeItemId') from jsonb_array_elements(p_payload->'items')) then
    raise exception using errcode = '22023', message = 'duplicate scope item in quote';
  end if;
  for v_item in select value from jsonb_array_elements(p_payload->'items') as items(value) loop
    if jsonb_typeof(v_item) is distinct from 'object'
       or (select array_agg(key order by key) from jsonb_object_keys(v_item) as keys(key)) is distinct from array['quantity','scopeItemId','unitPrice']::text[]
       or jsonb_typeof(v_item->'scopeItemId') is distinct from 'string'
       or jsonb_typeof(v_item->'quantity') is distinct from 'string'
       or jsonb_typeof(v_item->'unitPrice') is distinct from 'string'
       or coalesce(v_item->>'quantity','') !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$'
       or coalesce(v_item->>'unitPrice','') !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$' then
      raise exception using errcode = '22023', message = 'quote item is invalid';
    end if;
    begin v_item_id := (v_item->>'scopeItemId')::uuid;
    exception when others then raise exception using errcode = '22023', message = 'scope item id is invalid'; end;
    select * into v_scope from public.scope_items where work_id=p_work_id and id=v_item_id and archived_at is null;
    if not found then raise exception using errcode = '23503', message = 'scope item not found in this work'; end if;
    if v_cost_domain is null then v_cost_domain := v_scope.cost_domain;
    elsif v_cost_domain is distinct from v_scope.cost_domain then
      raise exception using errcode = '23514', message = 'one quote cannot mix financial cost domains';
    end if;
    insert into public.supplier_quote_items (work_id,quote_id,scope_item_id,scope_name_snapshot,item_type_snapshot,cost_domain_snapshot,unit_snapshot,quantity,unit_price)
    values (p_work_id,v_quote.id,v_scope.id,v_scope.name,v_scope.item_type,v_scope.cost_domain,v_scope.unit,
      (v_item->>'quantity')::numeric(18,6),(v_item->>'unitPrice')::numeric(18,6));
  end loop;
  select coalesce(sum(line_total_cents),0)::numeric into v_gross from public.supplier_quote_items where work_id=p_work_id and quote_id=v_quote.id;
  if v_gross + v_freight > 9223372036854775807 or v_discount > v_gross + v_freight
     or v_gross + v_freight - v_discount <= 0 then
    raise exception using errcode = '23514', message = 'quote discount or total is outside supported bounds';
  end if;
  v_result := jsonb_build_object('id',v_quote.id::text,'itemCount',v_item_count,'revisionNumber',v_quote.revision_number);
  insert into public.purchasing_command_requests (work_id,actor_id,idempotency_key,action,payload_hash,result)
  values (p_work_id,v_actor,p_key,'create_quote',v_hash,v_result);
  return v_result;
end;
$$;

commit;

