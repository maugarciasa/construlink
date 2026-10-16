-- Ajustes da feature de pagamento parcial (depois de 20261016000000, já aplicada em produção).
-- Só create or replace: mesmas assinaturas, mesmo search_path e security, mesmos grants.

-- 1. Gatilho de derivação: o erro do lançador ganha hint estável, em vez de depender do texto.
create or replace function app_private.derive_expense_payment_state() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_paid bigint := 0;
begin
  if new.partial then
    if tg_op = 'UPDATE' then
      select coalesce(sum(p.amount_cents), 0) into v_paid from public.expense_payments p
        where p.expense_id = new.id and p.reversed_at is null;
      -- o total é do dono: o lançador só muda o valor de despesa parcial sem nenhum pagamento
      if new.amount_cents <> old.amount_cents and (select auth.uid()) is not null
        and (select auth.uid()) <> old.owner_id
        and exists (select 1 from public.expense_payments p where p.expense_id = new.id) then
        raise exception 'Só o dono altera o valor de despesa parcial com pagamentos.' using errcode = '42501', hint = 'owner_only_amount';
      end if;
    end if;
    if new.amount_cents < v_paid then
      raise exception 'O valor total não pode ficar abaixo do que já foi pago.' using errcode = 'P0001', hint = 'amount_below_paid';
    end if;
    new.paid_cents := v_paid;
    new.paid := v_paid = new.amount_cents;
  else
    if tg_op = 'UPDATE' and old.partial
      and exists (select 1 from public.expense_payments p where p.expense_id = new.id) then
      raise exception 'A despesa tem pagamentos registrados.' using errcode = 'P0001', hint = 'partial_has_payments';
    end if;
    new.paid_cents := case when new.paid then new.amount_cents else 0 end;
  end if;
  return new;
end $$;
revoke all on function app_private.derive_expense_payment_state() from public, anon, authenticated;

-- 2. Registrar pagamento: trava a obra antes da despesa (mesma ordem do DELETE works, que segura a obra
-- e depois apaga as despesas em cascata), recusa datas antes de 2000 (lixo como 0001-01-01).
create or replace function public.register_expense_payment(
  p_expense_id uuid, p_request_key uuid, p_amount_cents bigint, p_paid_on date,
  p_method text default null, p_description text default null, p_notes text default null,
  p_corrects_id uuid default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_expense public.expenses%rowtype;
  v_work uuid;
  v_owner uuid;
  v_status text;
  v_previous public.expense_payments%rowtype;
  v_description text := nullif(btrim(p_description), '');
  v_notes text := nullif(btrim(p_notes), '');
  v_paid bigint;
  v_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_expense_id is null or p_request_key is null or p_paid_on is null
    or p_amount_cents is null or p_amount_cents not between 1 and 100000000000
    or (p_method is not null and p_method not in ('pix', 'dinheiro', 'transferencia', 'boleto', 'cartao', 'cheque', 'outro'))
    or coalesce(length(v_description), 0) > 200 or coalesce(length(v_notes), 0) > 500 then
    raise exception 'Dados do pagamento inválidos' using errcode = '22023';
  end if;
  if p_paid_on > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data do pagamento não pode ser no futuro.' using errcode = '22023', hint = 'future_date';
  end if;
  if p_paid_on < date '2000-01-01' then
    raise exception 'A data do pagamento não pode ser anterior a 2000.' using errcode = '22023', hint = 'invalid_date';
  end if;
  -- ordem de lock: obra, despesa, lançamento. Descobre a obra sem trava e a trava antes da despesa.
  select e.work_id into v_work from public.expenses e where e.id = p_expense_id;
  if not found then raise exception 'Sem permissão' using errcode = '42501'; end if;
  perform 1 from public.works w where w.id = v_work for key share;
  -- trava a despesa: pagamentos, estornos e edições da mesma despesa entram em fila
  select e.* into v_expense from public.expenses e where e.id = p_expense_id for update;
  if not found or v_expense.work_id is distinct from v_work then raise exception 'Sem permissão' using errcode = '42501'; end if;
  select w.owner_id, w.status into v_owner, v_status from public.works w where w.id = v_work;
  if v_owner is distinct from v_actor then
    raise exception 'Só o dono da obra registra pagamentos.' using errcode = '42501';
  end if;
  -- mesmo pedido repetido (clique duplo, resposta perdida): devolve o que já foi gravado
  select * into v_previous from public.expense_payments p
    where p.expense_id = p_expense_id and p.request_key = p_request_key;
  if found then
    if (v_previous.amount_cents, v_previous.paid_on, v_previous.method, v_previous.description, v_previous.notes, v_previous.corrects_id)
       is distinct from (p_amount_cents, p_paid_on, p_method, v_description, v_notes, p_corrects_id) then
      raise exception 'Pedido de pagamento já usado com outros dados' using errcode = '22023', hint = 'request_key_reused';
    end if;
    return v_previous.id;
  end if;
  if v_status = 'archived' then
    raise exception 'Obra arquivada. Reative para lançar despesas.' using errcode = 'P0001', hint = 'archived_work';
  end if;
  if not v_expense.partial then
    raise exception 'Esta despesa não aceita pagamento parcial.' using errcode = 'P0001', hint = 'not_partial';
  end if;
  if p_corrects_id is not null then
    update public.expense_payments p set reversed_at = now(), reversed_by = v_actor, reversal_reason = 'Corrigido'
      where p.id = p_corrects_id and p.expense_id = p_expense_id and p.reversed_at is null;
    if not found then
      raise exception 'O pagamento a corrigir não existe ou já foi estornado.' using errcode = 'P0001', hint = 'already_reversed';
    end if;
  end if;
  select coalesce(sum(p.amount_cents), 0) into v_paid from public.expense_payments p
    where p.expense_id = p_expense_id and p.reversed_at is null;
  if p_amount_cents > v_expense.amount_cents - v_paid then
    raise exception 'O pagamento passa do saldo devedor.' using errcode = 'P0001', hint = 'exceeds_balance';
  end if;
  insert into public.expense_payments (owner_id, work_id, expense_id, request_key, paid_on, amount_cents,
      method, description, notes, corrects_id, created_by)
    values (v_expense.owner_id, v_expense.work_id, p_expense_id, p_request_key, p_paid_on, p_amount_cents,
      p_method, v_description, v_notes, p_corrects_id, v_actor)
    returning id into v_id;
  -- o gatilho de expenses recalcula paid_cents e paid a partir dos pagamentos ativos
  update public.expenses set paid_cents = v_paid + p_amount_cents where id = p_expense_id;
  return v_id;
end $$;
revoke all on function public.register_expense_payment(uuid, uuid, bigint, date, text, text, text, uuid) from public, anon;
grant execute on function public.register_expense_payment(uuid, uuid, bigint, date, text, text, text, uuid) to authenticated;

-- 3. Estornar: mesma ordem de lock (obra, despesa, lançamento).
create or replace function public.reverse_expense_payment(p_payment_id uuid, p_reason text default null) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_expense_id uuid;
  v_work uuid;
  v_owner uuid;
  v_status text;
  v_reversed timestamptz;
  v_reason text := nullif(btrim(p_reason), '');
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_payment_id is null or coalesce(length(v_reason), 0) > 200 then
    raise exception 'Dados do estorno inválidos' using errcode = '22023';
  end if;
  select p.expense_id into v_expense_id from public.expense_payments p where p.id = p_payment_id;
  if v_expense_id is null then raise exception 'Sem permissão' using errcode = '42501'; end if;
  -- ordem de lock: obra, despesa, lançamento. A obra é descoberta sem trava e travada antes da despesa.
  select e.work_id into v_work from public.expenses e where e.id = v_expense_id;
  perform 1 from public.works w where w.id = v_work for key share;
  select e.work_id into v_work from public.expenses e where e.id = v_expense_id for update;
  select w.owner_id, w.status into v_owner, v_status from public.works w where w.id = v_work;
  if v_owner is distinct from v_actor then
    raise exception 'Só o dono da obra estorna pagamentos.' using errcode = '42501';
  end if;
  select p.reversed_at into v_reversed from public.expense_payments p where p.id = p_payment_id for update;
  if v_reversed is not null then return v_expense_id; end if;
  if v_status = 'archived' then
    raise exception 'Obra arquivada. Reative para lançar despesas.' using errcode = 'P0001', hint = 'archived_work';
  end if;
  update public.expense_payments set reversed_at = now(), reversed_by = v_actor, reversal_reason = v_reason
    where id = p_payment_id;
  update public.expenses set paid_cents = (
    select coalesce(sum(p.amount_cents), 0) from public.expense_payments p
    where p.expense_id = v_expense_id and p.reversed_at is null) where id = v_expense_id;
  return v_expense_id;
end $$;
revoke all on function public.reverse_expense_payment(uuid, text) from public, anon;
grant execute on function public.reverse_expense_payment(uuid, text) to authenticated;
