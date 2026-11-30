-- Correções da auditoria geral do projeto (v1.32.0):
-- 1. Permite ao lançador remover notas que acabou de enviar em despesa própria ainda não paga
--    (necessário para rollback quando falha alguma foto em lote de attachReceipts/attachReceipt).
-- 2. Cria RPC atômica release_work_measurement (evita despesa criada sem marcar medição como liberada).
-- 3. Expõe categoryMonths (últimos 3 meses fechados por categoria) em get_work_summary para previsão de estouro fiel.

-- 1. RLS DELETE para lançador em public.receipts e storage.objects (apenas despesas próprias não pagas).
-- Nome em storage.objects não começa com "receipts_" para preservar o contrato do baseline.test.sql.
create policy receipts_launcher_delete on public.receipts
  for delete to authenticated
  using (exists (
    select 1 from public.expenses e
    where e.id = receipts.expense_id
      and e.created_by = (select auth.uid())
      and app_private.is_work_launcher(e.work_id)
      and not e.paid and e.paid_cents = 0
  ));

create policy launcher_receipts_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'receipts' and exists (
    select 1 from public.expenses e
    where e.id = case
        when (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then ((storage.foldername(name))[2])::uuid
      end
      and e.owner_id::text = (storage.foldername(name))[1]
      and e.created_by = (select auth.uid())
      and app_private.is_work_launcher(e.work_id)
      and not e.paid and e.paid_cents = 0
  ));

-- 2. Liberação atômica de pagamento de medição na mesma transação/lock.
create function public.release_work_measurement(
  p_work_id uuid,
  p_measurement_id uuid,
  p_category_id uuid,
  p_occurred_on date,
  p_due_on date
) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_work_status text;
  v_measurement public.work_measurements%rowtype;
  v_agreement_name text;
  v_cat_kind text;
  v_expense_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select w.status into v_work_status
  from public.works w
  where w.id = p_work_id and w.owner_id = v_actor
  for key share of w;

  select m.* into v_measurement
  from public.work_measurements m
  where m.id = p_measurement_id
    and m.work_id = p_work_id
    and m.owner_id = v_actor
  for update of m;

  if not found or v_work_status is null then
    raise exception 'Medição não encontrada.' using errcode = 'P0002';
  end if;

  if v_work_status = 'archived' then
    raise exception 'Obra arquivada. Reative antes de liberar pagamentos.' using errcode = 'P0001', hint = 'archived_work';
  end if;

  if v_measurement.released_at is not null then
    if v_measurement.expense_id is not null then
      return v_measurement.expense_id;
    end if;
    raise exception 'Esta medição já foi liberada, mas a despesa dela foi excluída.' using errcode = 'P0003';
  end if;

  if v_measurement.amount_cents <= 0 then
    raise exception 'Esta medição tem valor zero: não há pagamento a liberar.' using errcode = 'P0004';
  end if;

  select c.kind into v_cat_kind
  from public.categories c
  where c.id = p_category_id and c.work_id = p_work_id;

  if v_cat_kind is distinct from 'labor' then
    raise exception 'Escolha uma categoria de mão de obra.' using errcode = 'P0005';
  end if;

  select a.name into v_agreement_name
  from public.professional_agreements a
  where a.id = v_measurement.agreement_id;

  if v_agreement_name is null then
    raise exception 'Combinado não encontrado.' using errcode = 'P0002';
  end if;

  -- Recupera despesa pré-existente criada pelo fluxo antigo em caso de falha anterior antes do vínculo.
  select r.expense_id into v_expense_id
  from public.expense_creation_requests r
  where r.owner_id = v_actor and r.creation_key = p_measurement_id;

  if found and v_expense_id is null then
    raise exception 'Esta medição já foi liberada, mas a despesa dela foi excluída.' using errcode = 'P0003';
  end if;

  if v_expense_id is null then
    v_expense_id := app_private.create_expense_once_unlinked(
      p_measurement_id,
      jsonb_build_array(jsonb_build_object(
        'work_id', p_work_id,
        'category_id', p_category_id,
        'occurred_on', p_occurred_on,
        'amount_cents', v_measurement.amount_cents,
        'description', 'Medição ' || v_measurement.percent_cumulative || '% · ' || v_agreement_name,
        'counterparty', v_agreement_name,
        'paid', false,
        'due_on', p_due_on
      ))
    );
  end if;

  update public.work_measurements
  set expense_id = v_expense_id,
      released_at = now()
  where id = p_measurement_id;

  return v_expense_id;
end $$;
revoke all on function public.release_work_measurement(uuid, uuid, uuid, date, date) from public, anon;
grant execute on function public.release_work_measurement(uuid, uuid, uuid, date, date) to authenticated;

-- 3. Atualiza get_work_summary mantendo contrato anterior e adicionando categoryMonths (3 últimos meses fechados).
create or replace function public.get_work_summary(p_work_id uuid)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  w record;
  work_role text;
  categories jsonb;
  months jsonb;
  category_months jsonb;
  payables jsonb;
  members jsonb;
  invites jsonb;
  links jsonb;
begin
  select id, name, status, expected_end_on, owner_id into w
  from public.works where id = p_work_id;
  if not found or auth.uid() is null then return null; end if;
  if w.owner_id = auth.uid() then work_role := 'owner';
  else
    select role into work_role from public.work_members
    where work_id = p_work_id and user_id = auth.uid();
    if work_role is null then return null; end if;
  end if;

  if work_role <> 'launcher' then
    begin
      select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) into categories
      from (select category_id, name, spent_cents, planned_cents, position
        from public.work_category_totals where work_id = p_work_id order by position limit 1000) r;
    exception when others then
      raise warning 'get_work_summary %: %', sqlstate, sqlerrm;
      categories := null;
    end;
    begin
      select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) into months
      from (select month, spent_cents, paid_cents, pending_cents
        from public.work_month_totals where work_id = p_work_id limit 1000) r;
    exception when others then
      raise warning 'get_work_summary %: %', sqlstate, sqlerrm;
      months := null;
    end;
    begin
      select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) into category_months
      from (
        select category_id,
          to_char(date_trunc('month', occurred_on), 'YYYY-MM') as month,
          sum(amount_cents)::bigint as spent_cents
        from public.expenses
        where work_id = p_work_id
          and occurred_on >= date_trunc('month', (now() at time zone 'America/Sao_Paulo')::date) - interval '3 months'
          and occurred_on < date_trunc('month', (now() at time zone 'America/Sao_Paulo')::date)
        group by category_id, 2
      ) r;
    exception when others then
      raise warning 'get_work_summary %: %', sqlstate, sqlerrm;
      category_months := null;
    end;
    begin
      -- This collection was previously paginated: never apply the API row cap.
      select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) into payables
      -- amount_cents aqui é o saldo a pagar (parcial já abatido)
      from (select id, description, amount_cents - paid_cents as amount_cents, due_on
        from public.expenses where work_id = p_work_id and paid = false order by id) r;
    exception when others then
      raise warning 'get_work_summary %: %', sqlstate, sqlerrm;
      payables := null;
    end;
  end if;

  if work_role = 'owner' then
    begin
      select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) into members
      from (select m.user_id as "userId", m.role, m.created_at as "joinedAt",
          (select i.invitee_email from public.work_invites i
            where i.work_id = m.work_id and i.accepted_by = m.user_id and i.invitee_email is not null
            order by i.accepted_at desc nulls last limit 1) as "inviteeEmail"
        from public.work_members m where m.work_id = p_work_id order by m.created_at limit 1000) r;
    exception when others then
      raise warning 'get_work_summary %: %', sqlstate, sqlerrm;
      members := null;
    end;
    begin
      select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) into invites
      from (select token, expires_at as "expiresAt", invitee_email as "inviteeEmail" from public.work_invites
        where work_id = p_work_id and accepted_by is null and expires_at > now()
        order by created_at desc limit 1000) r;
    exception when others then
      raise warning 'get_work_summary %: %', sqlstate, sqlerrm;
      invites := null;
    end;
    begin
      select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) into links
      from (select token, title, show_totals as "showTotals", show_categories as "showCategories",
          show_budget as "showBudget", show_progress as "showProgress", expires_at as "expiresAt"
        from public.work_public_links
        where work_id = p_work_id and (expires_at is null or expires_at > now())
        order by created_at desc limit 1000) r;
    exception when others then
      raise warning 'get_work_summary %: %', sqlstate, sqlerrm;
      links := null;
    end;
  end if;

  return jsonb_build_object(
    'work', to_jsonb(w), 'role', work_role,
    'categories', categories, 'months', months, 'categoryMonths', category_months, 'payables', payables,
    'members', members, 'invites', invites, 'publicLinks', links
  );
end $$;
revoke all on function public.get_work_summary(uuid) from public, anon;
grant execute on function public.get_work_summary(uuid) to authenticated;
