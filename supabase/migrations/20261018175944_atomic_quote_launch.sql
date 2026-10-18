-- Preserve the old image's RPC signature, but serialize its offer creation with
-- choose_quote_offer and link the expense before releasing the quote row lock.
-- The original implementation remains invoker (including expense RLS/triggers).
alter table public.work_quotes add column launched_at timestamptz;
update public.work_quotes set launched_at = now() where expense_id is not null;

alter function public.create_expense_once(uuid, jsonb) set schema app_private;
alter function app_private.create_expense_once(uuid, jsonb) rename to create_expense_once_unlinked;

create function public.create_expense_once(p_creation_key uuid, p_rows jsonb) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_quote public.work_quotes%rowtype;
  v_offer public.work_quote_offers%rowtype;
  v_id uuid;
begin
  -- Consistent cascade lock order: work -> quote -> expense.
  perform 1 from public.works w join public.work_quote_offers o on o.work_id = w.id
    where o.id = p_creation_key for key share of w;
  select q.* into v_quote from public.work_quotes q
    join public.work_quote_offers o on o.quote_id = q.id
    where o.id = p_creation_key and q.owner_id = auth.uid()
    for update of q;
  if not found then
    return app_private.create_expense_once_unlinked(p_creation_key, p_rows);
  end if;
  if v_quote.expense_id is not null then return v_quote.expense_id; end if;
  if v_quote.launched_at is not null then
    raise exception 'A despesa desta proposta foi excluída.' using errcode = 'P0003';
  end if;
  select * into v_offer from public.work_quote_offers where id = p_creation_key;
  if not v_offer.chosen then
    raise exception 'A proposta escolhida mudou. Recarregue a cotação.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_rows) <> 1
     or (p_rows->0->>'work_id')::uuid is distinct from v_quote.work_id
     or (p_rows->0->>'amount_cents')::bigint is distinct from v_offer.total_cents
     or p_rows->0->>'counterparty' is distinct from v_offer.supplier then
    raise exception 'Invalid quote creation command' using errcode = '22023';
  end if;
  -- Recover a pre-migration launch that created the expense but never linked it.
  select expense_id into v_id from public.expense_creation_requests
    where owner_id = auth.uid() and creation_key = p_creation_key;
  if found and v_id is null then
    raise exception 'A despesa desta proposta foi excluída.' using errcode = 'P0003';
  end if;
  if v_id is null then
    v_id := app_private.create_expense_once_unlinked(p_creation_key, p_rows);
  end if;
  update public.work_quotes set expense_id = v_id, launched_at = now() where id = v_quote.id;
  return v_id;
end $$;
revoke all on function public.create_expense_once(uuid, jsonb) from public, anon;
grant execute on function public.create_expense_once(uuid, jsonb) to authenticated;

create function public.launch_quote_offer(p_work_id uuid, p_quote_id uuid, p_category_id uuid, p_occurred_on date, p_due_on date) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_quote public.work_quotes%rowtype;
  v_offer public.work_quote_offers%rowtype;
  v_quantity text;
begin
  perform 1 from public.works where id = p_work_id for key share;
  -- Explicit ownership excludes read-only members, even on the idempotent path.
  select * into v_quote from public.work_quotes
    where id = p_quote_id and work_id = p_work_id and owner_id = auth.uid() for update;
  if not found then raise exception 'Cotação não encontrada.' using errcode = 'P0002'; end if;
  if v_quote.expense_id is not null then return v_quote.expense_id; end if;
  if v_quote.launched_at is not null then
    raise exception 'A despesa desta proposta foi excluída.' using errcode = 'P0003';
  end if;
  select * into v_offer from public.work_quote_offers where quote_id = p_quote_id and chosen;
  if not found then raise exception 'Escolha uma proposta antes de lançar.' using errcode = 'P0004'; end if;
  if not exists (select 1 from public.categories where id = p_category_id and work_id = p_work_id) then
    raise exception 'Escolha a categoria' using errcode = 'P0005';
  end if;
  v_quantity := translate(rtrim(rtrim(to_char(v_quote.quantity, 'FM999G999G990D000'), '0'), '.'), ',.', '.,');
  return public.create_expense_once(v_offer.id, jsonb_build_array(jsonb_build_object(
    'work_id', p_work_id, 'category_id', p_category_id, 'occurred_on', p_occurred_on,
    'amount_cents', v_offer.total_cents, 'description', v_quote.item || ' (' || v_quantity || ' ' || v_quote.unit || ')',
    'counterparty', v_offer.supplier, 'notes', null, 'paid', false, 'due_on', p_due_on)));
end $$;
revoke all on function public.launch_quote_offer(uuid, uuid, uuid, date, date) from public, anon;
grant execute on function public.launch_quote_offer(uuid, uuid, uuid, date, date) to authenticated;
