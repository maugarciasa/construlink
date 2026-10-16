-- Pagamento parcial: a despesa guarda o valor total uma vez; pagamentos graduais abatem o saldo.
-- Só acrescenta (compatível com a imagem anterior): colunas com default, tabela e funções novas;
-- views e funções recriadas com as mesmas colunas e assinaturas.

-- 1. Colunas novas. paid_cents é derivado por gatilho; o cliente nunca o define.
alter table public.expenses
  add column partial boolean not null default false,
  add column paid_cents bigint not null default 0;

-- Backfill: despesa antiga paga = tudo pago; a pagar = nada pago. Não mexe em updated_at.
alter table public.expenses disable trigger expenses_updated_at;
update public.expenses set paid_cents = amount_cents where paid;
alter table public.expenses enable trigger expenses_updated_at;

alter table public.expenses
  drop constraint expenses_paid_due_check,
  add constraint expenses_paid_due_check check (paid or partial or due_on is not null),
  -- quitada <=> pago = total; despesa comum só tem 0 ou o total pago
  add constraint expenses_paid_cents_check check (
    paid_cents between 0 and amount_cents
    and paid = (paid_cents = amount_cents)
    and (partial or paid_cents in (0, amount_cents))),
  add constraint expenses_partial_not_installment_check check (not partial or installment_group is null);

-- 2. Lançamentos de pagamento: só inserção; estorno é marca, nunca DELETE.
create table public.expense_payments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  expense_id uuid not null,
  request_key uuid not null,
  paid_on date not null,
  amount_cents bigint not null check (amount_cents > 0),
  method text check (method in ('pix', 'dinheiro', 'transferencia', 'boleto', 'cartao', 'cheque', 'outro')),
  description text check (description is null or length(btrim(description)) between 1 and 200),
  notes text check (notes is null or length(notes) <= 500),
  corrects_id uuid,
  created_by uuid,
  created_at timestamptz not null default now(),
  reversed_at timestamptz,
  reversed_by uuid,
  reversal_reason text check (reversal_reason is null or length(reversal_reason) <= 200),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  -- NO ACTION (sem cascade): DELETE direto da despesa com histórico é recusado (23503); excluir
  -- obra/conta apaga os pagamentos pela FK da obra no mesmo comando.
  foreign key (expense_id, work_id) references public.expenses (id, work_id),
  unique (expense_id, request_key),
  unique (id, expense_id),
  foreign key (corrects_id, expense_id) references public.expense_payments (id, expense_id)
);
create index expense_payments_work_idx on public.expense_payments (work_id);
-- um pagamento só é corrigido uma vez; o índice também cobre a FK
create unique index expense_payments_corrects_idx on public.expense_payments (corrects_id) where corrects_id is not null;

alter table public.expense_payments enable row level security;
create policy expense_payments_owner_select on public.expense_payments for select to authenticated
  using (owner_id = (select auth.uid()));
create policy expense_payments_viewer_select on public.expense_payments for select to authenticated
  using (app_private.is_work_viewer(work_id));
-- Os default privileges do Supabase dão INSERT/UPDATE/DELETE a authenticated: escrita só pelas RPCs.
revoke all on public.expense_payments from anon, authenticated;
grant select on public.expense_payments to authenticated;

create function app_private.guard_expense_payment_update() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if old.reversed_at is not null
    or (new.id, new.owner_id, new.work_id, new.expense_id, new.request_key, new.paid_on, new.amount_cents,
        new.method, new.description, new.notes, new.corrects_id, new.created_by, new.created_at)
       is distinct from
       (old.id, old.owner_id, old.work_id, old.expense_id, old.request_key, old.paid_on, old.amount_cents,
        old.method, old.description, old.notes, old.corrects_id, old.created_by, old.created_at) then
    raise exception 'Pagamento registrado não muda; estorne e lance de novo.' using errcode = 'P0001', hint = 'payment_immutable';
  end if;
  return new;
end $$;
revoke all on function app_private.guard_expense_payment_update() from public, anon, authenticated;
create trigger expense_payments_guard_update before update on public.expense_payments
  for each row execute function app_private.guard_expense_payment_update();

-- 3. Derivação de paid/paid_cents. DEFINER: o lançador editando a própria despesa parcial não lê
-- expense_payments pela RLS e zeraria o pago. O nome começa com "expenses_d" de propósito: gatilhos
-- BEFORE disparam em ordem alfabética, e este precisa rodar antes de expenses_reject_non_owner_paid_change.
create function app_private.derive_expense_payment_state() returns trigger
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
        raise exception 'Só o dono altera o valor de despesa parcial com pagamentos.' using errcode = '42501';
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
create trigger expenses_derive_payment_state before insert or update on public.expenses
  for each row execute function app_private.derive_expense_payment_state();

-- 4. Registrar pagamento (também corrige: p_corrects_id estorna o anterior na mesma transação).
create function public.register_expense_payment(
  p_expense_id uuid, p_request_key uuid, p_amount_cents bigint, p_paid_on date,
  p_method text default null, p_description text default null, p_notes text default null,
  p_corrects_id uuid default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_expense public.expenses%rowtype;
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
  -- trava a despesa: pagamentos, estornos e edições da mesma despesa entram em fila
  select e.* into v_expense from public.expenses e where e.id = p_expense_id for update;
  if not found then raise exception 'Sem permissão' using errcode = '42501'; end if;
  select w.owner_id, w.status into v_owner, v_status from public.works w where w.id = v_expense.work_id;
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

-- 5. Estornar: marca o lançamento (fica no histórico) e devolve o valor ao saldo. Repetir não é erro.
create function public.reverse_expense_payment(p_payment_id uuid, p_reason text default null) returns uuid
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
  -- mesma ordem de lock do registro: despesa primeiro, depois o lançamento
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

-- 6. Views: pago = pagamentos efetivos; a pagar = saldo. Mesmas colunas, na mesma ordem.
create or replace view public.work_category_totals with (security_invoker = true) as
select c.work_id, c.id as category_id, c.name, c.kind, c.position,
  coalesce((select sum(e.amount_cents) from public.expenses e where e.work_id = c.work_id and e.category_id = c.id), 0)::bigint as spent_cents,
  coalesce((select b.planned_cents from public.budget_items b where b.work_id = c.work_id and b.category_id = c.id), 0)::bigint as planned_cents,
  coalesce((select sum(e.paid_cents) from public.expenses e where e.work_id = c.work_id and e.category_id = c.id), 0)::bigint as paid_cents,
  coalesce((select sum(e.amount_cents - e.paid_cents) from public.expenses e where e.work_id = c.work_id and e.category_id = c.id), 0)::bigint as pending_cents
from public.categories c;

create or replace view public.work_month_totals with (security_invoker = true) as
select work_id, date_trunc('month', occurred_on)::date as month,
  sum(amount_cents)::bigint as spent_cents, count(*)::int as expense_count,
  coalesce(sum(paid_cents), 0)::bigint as paid_cents,
  coalesce(sum(amount_cents - paid_cents), 0)::bigint as pending_cents
from public.expenses
group by work_id, date_trunc('month', occurred_on);

-- 7. Funções que leem despesas recriadas com as mesmas assinaturas. Só troca o que muda com o pagamento parcial.

-- (a) get_work_summary: origem 20261012000000_indices_e_views.sql
create or replace function public.get_work_summary(p_work_id uuid)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  w record;
  work_role text;
  categories jsonb;
  months jsonb;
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
      from (select user_id as "userId", role, created_at as "joinedAt"
        from public.work_members where work_id = p_work_id order by created_at limit 1000) r;
    exception when others then
      raise warning 'get_work_summary %: %', sqlstate, sqlerrm;
      members := null;
    end;
    begin
      select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) into invites
      from (select token, expires_at as "expiresAt" from public.work_invites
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
        from (select * from public.work_public_links where work_id = p_work_id
          order by created_at desc limit 1000) capped
        where expires_at is null or expires_at > now()) r;
    exception when others then
      raise warning 'get_work_summary %: %', sqlstate, sqlerrm;
      links := null;
    end;
  end if;
  return jsonb_build_object('work', to_jsonb(w), 'role', work_role,
    'categories', categories, 'months', months, 'payables', payables,
    'members', members, 'invites', invites, 'publicLinks', links);
end;
$$;
revoke all on function public.get_work_summary(uuid) from public, anon;
grant execute on function public.get_work_summary(uuid) to authenticated;

-- (b) get_public_summary: origem 20261010233000_link_publico_andamento.sql
create or replace function public.get_public_summary(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_link public.work_public_links%rowtype;
  v_work public.works%rowtype;
  v_result jsonb;
  v_progress record;
begin
  select * into v_link from public.work_public_links l
    where l.token = p_token and (l.expires_at is null or l.expires_at > now());
  if not found then return null; end if;
  select * into v_work from public.works w where w.id = v_link.work_id;
  v_result := jsonb_build_object(
    'title', v_link.title, 'workName', v_work.name, 'status', v_work.status, 'expectedEndOn', v_work.expected_end_on);
  if v_link.show_totals then
    v_result := v_result || jsonb_build_object('totals', (
      select jsonb_build_object(
        'spentCents', coalesce(sum(e.amount_cents), 0),
        'paidCents', coalesce(sum(e.paid_cents), 0),
        'pendingCents', coalesce(sum(e.amount_cents - e.paid_cents), 0))
      from public.expenses e where e.work_id = v_link.work_id));
  end if;
  if v_link.show_budget then
    v_result := v_result || jsonb_build_object('budget', jsonb_build_object(
      'plannedCents', (select coalesce(sum(b.planned_cents), 0) from public.budget_items b where b.work_id = v_link.work_id)));
  end if;
  if v_link.show_categories then
    v_result := v_result || jsonb_build_object('categories', coalesce((
      select jsonb_agg(
        case when v_link.show_budget
          then jsonb_build_object('name', c.name, 'spentCents', c.spent, 'plannedCents', c.planned)
          else jsonb_build_object('name', c.name, 'spentCents', c.spent) end
        order by c.position)
      from (
        select cat.name, cat.position,
          coalesce((select sum(e.amount_cents) from public.expenses e where e.work_id = cat.work_id and e.category_id = cat.id), 0) as spent,
          coalesce((select b.planned_cents from public.budget_items b where b.work_id = cat.work_id and b.category_id = cat.id), 0) as planned
        from public.categories cat where cat.work_id = v_link.work_id
      ) c
    ), '[]'::jsonb));
  end if;
  if v_link.show_progress then
    -- só o percentual e a data da entrada mais recente que tem percentual; a nota do diário não sai
    select d.progress_pct, d.entry_on into v_progress
    from public.work_diary_entries d
    where d.work_id = v_link.work_id and d.progress_pct is not null
    order by d.entry_on desc, d.created_at desc limit 1;
    if found then
      v_result := v_result || jsonb_build_object('progress', jsonb_build_object('percent', v_progress.progress_pct, 'asOf', v_progress.entry_on));
    end if;
  end if;
  return v_result;
end $$;
revoke all on function public.get_public_summary(uuid) from public;
grant execute on function public.get_public_summary(uuid) to anon, authenticated;

-- (c) claim_due_alerts: origem 20261015000000_correcoes_auditoria_iii.sql (sem drop: a assinatura e o retorno são os mesmos)
create or replace function public.claim_due_alerts(p_secret text)
returns table (o_user_id uuid, o_work_id uuid, o_work_name text, o_kind text, o_count integer, o_total_cents bigint, o_endpoints jsonb, o_days_before smallint, o_expense_ids uuid[])
language plpgsql security definer set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  perform app_private.assert_job_secret('vencimentos', p_secret);
  return query
  with candidates as (
    select e.id, e.owner_id, e.work_id, e.amount_cents - e.paid_cents as amount_cents, coalesce(p.days_before, 3::smallint) as days_before,
      case
        when e.due_on = v_today then 'hoje'
        when coalesce(p.days_before, 3) > 0 and e.due_on = v_today + coalesce(p.days_before, 3)::integer then 'antes'
        when e.due_on < v_today and v_today - e.due_on <= 3 then 'vencida'
      end as kind
    from public.expenses e
    join public.works w on w.id = e.work_id and w.status = 'active'
    left join public.notification_prefs p on p.user_id = e.owner_id
    where not e.paid and e.due_on is not null and coalesce(p.enabled, true)
      and e.due_on between v_today - 3 and v_today + 14
      and exists (select 1 from public.push_subscriptions s where s.user_id = e.owner_id)
  ), fresh as (
    insert into app_private.notification_log (expense_id, kind, sent_on)
    select c.id, c.kind, v_today from candidates c where c.kind is not null
    on conflict do nothing
    returning app_private.notification_log.expense_id, app_private.notification_log.kind
  )
  select c.owner_id, c.work_id, w.name, c.kind, count(*)::integer, sum(c.amount_cents)::bigint,
    (select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
       from public.push_subscriptions s where s.user_id = c.owner_id),
    c.days_before,
    array_agg(c.id)
  from candidates c
  join fresh f on f.expense_id = c.id and f.kind = c.kind
  join public.works w on w.id = c.work_id
  group by c.owner_id, c.work_id, w.name, c.kind, c.days_before;
end $$;
revoke all on function public.claim_due_alerts(text) from public;
grant execute on function public.claim_due_alerts(text) to anon, authenticated;

-- (d) export_my_data: origem 20261010234000_exportar_dados_obra_e_pessoas.sql
create or replace function public.export_my_data() returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'exported_at', now(),
    'works', coalesce((select jsonb_agg(to_jsonb(t)) from public.works t where t.owner_id = auth.uid()), '[]'),
    'categories', coalesce((select jsonb_agg(to_jsonb(t)) from public.categories t where t.owner_id = auth.uid()), '[]'),
    -- created_by: o lançador exporta as despesas que lançou na obra de outra pessoa
    'expenses', coalesce((select jsonb_agg(to_jsonb(t)) from public.expenses t where t.owner_id = auth.uid() or t.created_by = auth.uid()), '[]'),
    -- pagamentos parciais: só os lançamentos da própria conta
    'expense_payments', coalesce((select jsonb_agg(to_jsonb(t)) from public.expense_payments t where t.owner_id = auth.uid()), '[]'),
    'budget_items', coalesce((select jsonb_agg(to_jsonb(t)) from public.budget_items t where t.owner_id = auth.uid()), '[]'),
    'receipts', coalesce((select jsonb_agg(to_jsonb(t)) from public.receipts t where t.owner_id = auth.uid()), '[]'),
    'professional_agreements', coalesce((select jsonb_agg(to_jsonb(t)) from public.professional_agreements t where t.owner_id = auth.uid()), '[]'),
    'work_members', coalesce((select jsonb_agg(to_jsonb(m)) from public.work_members m
      where m.user_id = auth.uid() or exists (select 1 from public.works w where w.id = m.work_id and w.owner_id = auth.uid())), '[]'),
    -- o token é a chave do link de convite: não sai do banco
    'work_invites', coalesce((select jsonb_agg(to_jsonb(t) - 'token') from public.work_invites t where t.owner_id = auth.uid()), '[]'),
    -- created_by: o lançador exporta as entradas de diário e as fotos que fez na obra de outra pessoa
    'work_diary_entries', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_diary_entries t where t.owner_id = auth.uid() or t.created_by = auth.uid()), '[]'),
    -- só os dados do arquivo; o conteúdo fica no Storage
    'work_files', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_files t where t.owner_id = auth.uid() or t.created_by = auth.uid()), '[]'),
    'work_phases', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_phases t where t.owner_id = auth.uid()), '[]'),
    'work_measurements', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_measurements t where t.owner_id = auth.uid()), '[]'),
    'work_quotes', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_quotes t where t.owner_id = auth.uid()), '[]'),
    'work_quote_offers', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_quote_offers t where t.owner_id = auth.uid()), '[]'),
    'work_stock_items', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_stock_items t where t.owner_id = auth.uid()), '[]'),
    'work_stock_moves', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_stock_moves t where t.owner_id = auth.uid()), '[]')
  );
$$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;

-- (e) create_expense_once: origem 20261010000000_papel_lancador.sql (última versão); revoke/grant de 20261008010000
create or replace function public.create_expense_once(p_creation_key uuid, p_rows jsonb) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_owner uuid;
  v_previous public.expense_creation_requests%rowtype;
  v_row jsonb;
  v_count integer;
  v_position integer := 0;
  v_group uuid;
  v_id uuid;
  v_first_id uuid;
  v_work uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_creation_key is null or p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Invalid creation command' using errcode = '22023';
  end if;
  v_count := jsonb_array_length(p_rows);
  if v_count < 1 or v_count > 24 then raise exception 'Invalid installment count' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_actor::text || ':' || p_creation_key::text, 0));
  -- ponytail: purge runs per user on every creation; move it to pg_cron if it ever shows in a profile.
  perform app_private.purge_expense_creation_requests();
  select * into v_previous from public.expense_creation_requests
    where owner_id = v_actor and creation_key = p_creation_key;
  if found then
    if v_previous.payload is distinct from p_rows or v_previous.expense_id is null then
      raise exception 'Creation command already used' using errcode = '22023';
    end if;
    return v_previous.expense_id;
  end if;
  v_work := (p_rows->0->>'work_id')::uuid;
  select w.owner_id into v_owner from public.works w where w.id = v_work;
  if v_owner is null then raise exception 'Work not found' using errcode = '23503'; end if;
  if v_count > 1 then v_group := gen_random_uuid(); end if;
  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_position := v_position + 1;
    if (v_row->>'work_id')::uuid is distinct from v_work then
      raise exception 'Mixed works in creation command' using errcode = '22023';
    end if;
    insert into public.expenses (
      owner_id, work_id, category_id, occurred_on, amount_cents, description,
      counterparty, notes, paid, due_on, installment_group, installment_number, installment_count, partial
    ) values (
      v_owner, v_work, (v_row->>'category_id')::uuid, (v_row->>'occurred_on')::date,
      (v_row->>'amount_cents')::bigint, v_row->>'description', v_row->>'counterparty', v_row->>'notes',
      (v_row->>'paid')::boolean, (v_row->>'due_on')::date, v_group,
      case when v_count > 1 then v_position end, case when v_count > 1 then v_count end,
      coalesce((v_row->>'partial')::boolean, false)
    ) returning id into v_id;
    if v_position = 1 then v_first_id := v_id; end if;
  end loop;
  insert into public.expense_creation_requests(owner_id, creation_key, work_id, payload, expense_id)
    values (v_actor, p_creation_key, v_work, p_rows, v_first_id);
  return v_first_id;
end;
$$;
revoke all on function public.create_expense_once(uuid, jsonb) from public, anon;
grant execute on function public.create_expense_once(uuid, jsonb) to authenticated;
