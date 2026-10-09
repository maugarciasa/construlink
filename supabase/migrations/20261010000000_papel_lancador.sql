-- Papel "lançador": o mestre de obras lança e edita as PRÓPRIAS despesas e fotos de nota; não vê
-- orçamento, combinados, relatórios nem despesas de outras pessoas.

alter table public.work_members drop constraint work_members_role_check;
alter table public.work_members add constraint work_members_role_check check (role in ('viewer', 'launcher'));
alter table public.work_invites drop constraint work_invites_role_check;
alter table public.work_invites add constraint work_invites_role_check check (role in ('viewer', 'launcher'));

-- Quem lançou. Linhas antigas ficam NULL (lançadas pelo dono, que vê tudo).
-- Sem default na criação da coluna: auth.uid() é STABLE e seria avaliado uma vez no ALTER.
alter table public.expenses
  add column created_by uuid references auth.users (id) on delete set null;
alter table public.expenses alter column created_by set default auth.uid();
create index expenses_created_by_idx on public.expenses (work_id, created_by);

-- Mesmo cuidado de is_work_member: definer para não recursar na policy de work_members.
create function app_private.is_work_viewer(p_work_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.work_members m
    where m.work_id = p_work_id and m.user_id = (select auth.uid()) and m.role = 'viewer'
  )
$$;
create function app_private.is_work_launcher(p_work_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.work_members m
    where m.work_id = p_work_id and m.user_id = (select auth.uid()) and m.role = 'launcher'
  )
$$;
revoke all on function app_private.is_work_viewer(uuid), app_private.is_work_launcher(uuid) from public, anon;
grant execute on function app_private.is_work_viewer(uuid), app_private.is_work_launcher(uuid) to authenticated;

-- Leitura "de membro" passa a "de acompanhante" onde há dinheiro. works e categories seguem para qualquer membro.
drop policy budget_items_member_select on public.budget_items;
create policy budget_items_viewer_select on public.budget_items for select to authenticated
  using (app_private.is_work_viewer(work_id));
drop policy professional_agreements_member_select on public.professional_agreements;
create policy professional_agreements_viewer_select on public.professional_agreements for select to authenticated
  using (app_private.is_work_viewer(work_id));
drop policy expenses_member_select on public.expenses;
create policy expenses_viewer_select on public.expenses for select to authenticated
  using (app_private.is_work_viewer(work_id));

create policy expenses_launcher_select on public.expenses for select to authenticated
  using (app_private.is_work_launcher(work_id) and created_by = (select auth.uid()));
create policy expenses_launcher_insert on public.expenses for insert to authenticated
  with check (
    app_private.is_work_launcher(work_id)
    and created_by = (select auth.uid())
    and owner_id = (select w.owner_id from public.works w where w.id = work_id)
  );
create policy expenses_launcher_update on public.expenses for update to authenticated
  using (app_private.is_work_launcher(work_id) and created_by = (select auth.uid()))
  with check (
    app_private.is_work_launcher(work_id)
    and created_by = (select auth.uid())
    and owner_id = (select w.owner_id from public.works w where w.id = work_id)
  );

-- O lançador edita descrição, valor etc., mas não move a despesa de obra nem troca dono/autor
-- (a WITH CHECK da policy só vê a linha nova). O dono da despesa continua podendo tudo.
create function app_private.reject_non_owner_expense_identity_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- Apagar o usuário que lançou roda "set created_by = null" (on delete set null), sem JWT: permitido.
  -- O lançador não abusa disso: a WITH CHECK da policy exige created_by = auth.uid().
  if new.created_by is null and new.work_id = old.work_id and new.owner_id = old.owner_id then
    return new;
  end if;
  if (select auth.uid()) is distinct from old.owner_id then
    raise exception 'Only the owner can change work, owner or author of an expense' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function app_private.reject_non_owner_expense_identity_change() from public, anon, authenticated;
create trigger expenses_reject_non_owner_identity_change before update on public.expenses
  for each row
  when (new.work_id is distinct from old.work_id or new.owner_id is distinct from old.owner_id
        or new.created_by is distinct from old.created_by)
  execute function app_private.reject_non_owner_expense_identity_change();

-- Fotos de nota (tabela).
drop policy receipts_member_select on public.receipts;
create policy receipts_viewer_select on public.receipts for select to authenticated
  using (exists (
    select 1 from public.expenses e
    where e.id = receipts.expense_id and app_private.is_work_viewer(e.work_id)
  ));
create policy receipts_launcher_select on public.receipts for select to authenticated
  using (exists (
    select 1 from public.expenses e
    where e.id = receipts.expense_id and e.created_by = (select auth.uid()) and app_private.is_work_launcher(e.work_id)
  ));
create policy receipts_launcher_insert on public.receipts for insert to authenticated
  with check (exists (
    select 1 from public.expenses e
    where e.id = receipts.expense_id and e.owner_id = receipts.owner_id
      and e.created_by = (select auth.uid()) and app_private.is_work_launcher(e.work_id)
  ));

-- Fotos de nota (Storage). Pasta: <donoDaObra>/<despesa>/<arquivo>. O nome não começa com "receipts_" de propósito.
drop policy member_receipts_select on storage.objects;
create policy viewer_receipts_select on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and exists (
    select 1 from public.expenses e
    where e.id = case
        when (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then ((storage.foldername(name))[2])::uuid
      end
      and e.owner_id::text = (storage.foldername(name))[1]
      and app_private.is_work_viewer(e.work_id)
  ));
create policy launcher_receipts_select on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and exists (
    select 1 from public.expenses e
    where e.id = case
        when (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then ((storage.foldername(name))[2])::uuid
      end
      and e.owner_id::text = (storage.foldername(name))[1]
      and e.created_by = (select auth.uid()) and app_private.is_work_launcher(e.work_id)
  ));
create policy launcher_receipts_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and exists (
    select 1 from public.expenses e
    where e.id = case
        when (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then ((storage.foldername(name))[2])::uuid
      end
      and e.owner_id::text = (storage.foldername(name))[1]
      and e.created_by = (select auth.uid()) and app_private.is_work_launcher(e.work_id)
  ));
-- upsert:true do upload recai em UPDATE quando o objeto já existe (reenvio).
create policy launcher_receipts_update on storage.objects for update to authenticated
  using (bucket_id = 'receipts' and exists (
    select 1 from public.expenses e
    where e.id = case
        when (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then ((storage.foldername(name))[2])::uuid
      end
      and e.owner_id::text = (storage.foldername(name))[1]
      and e.created_by = (select auth.uid()) and app_private.is_work_launcher(e.work_id)
  ));

-- Chave de criação idempotente: quem cria pode ser o lançador, então a chave é de QUEM CHAMA e a
-- obra só precisa existir. A despesa continua com owner_id = dono da obra.
do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.expense_creation_requests'::regclass and contype = 'f'
      and confrelid in ('public.works'::regclass, 'public.expenses'::regclass)
  loop
    execute format('alter table public.expense_creation_requests drop constraint %I', c);
  end loop;
end $$;
-- A chave só aponta para despesa da MESMA obra (mantém a recusa 23503 que o vínculo com o dono dava).
alter table public.expenses add constraint expenses_id_work_key unique (id, work_id);
alter table public.expense_creation_requests
  add constraint expense_creation_requests_work_fkey foreign key (work_id) references public.works (id) on delete cascade,
  add constraint expense_creation_requests_expense_fkey foreign key (expense_id, work_id)
    references public.expenses (id, work_id) on update cascade on delete set null (expense_id);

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
      counterparty, notes, paid, due_on, installment_group, installment_number, installment_count
    ) values (
      v_owner, v_work, (v_row->>'category_id')::uuid, (v_row->>'occurred_on')::date,
      (v_row->>'amount_cents')::bigint, v_row->>'description', v_row->>'counterparty', v_row->>'notes',
      (v_row->>'paid')::boolean, (v_row->>'due_on')::date, v_group,
      case when v_count > 1 then v_position end, case when v_count > 1 then v_count end
    ) returning id into v_id;
    if v_position = 1 then v_first_id := v_id; end if;
  end loop;
  insert into public.expense_creation_requests(owner_id, creation_key, work_id, payload, expense_id)
    values (v_actor, p_creation_key, v_work, p_rows, v_first_id);
  return v_first_id;
end;
$$;
