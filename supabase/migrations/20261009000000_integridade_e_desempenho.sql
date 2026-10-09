-- Chaves de criação idempotente: o vínculo com a despesa exige o mesmo dono, ganha índice e data,
-- e as chaves com mais de 90 dias são apagadas na criação seguinte do próprio dono.
alter table public.expense_creation_requests
  drop constraint expense_creation_requests_expense_id_fkey,
  add column created_at timestamptz not null default now(),
  add constraint expense_creation_requests_expense_owner_fkey
    foreign key (expense_id, owner_id) references public.expenses (id, owner_id) on delete set null (expense_id);
create index expense_creation_requests_expense_idx on public.expense_creation_requests (expense_id);
grant delete on public.expense_creation_requests to authenticated;

create or replace function public.create_expense_once(p_creation_key uuid, p_rows jsonb) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_previous public.expense_creation_requests%rowtype;
  v_row jsonb;
  v_count integer;
  v_position integer := 0;
  v_group uuid;
  v_id uuid;
  v_first_id uuid;
  v_work uuid;
begin
  if v_owner is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_creation_key is null or p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Invalid creation command' using errcode = '22023';
  end if;
  v_count := jsonb_array_length(p_rows);
  if v_count < 1 or v_count > 24 then raise exception 'Invalid installment count' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_owner::text || ':' || p_creation_key::text, 0));
  -- ponytail: purge runs per owner on every creation; move it to pg_cron if it ever shows in a profile.
  delete from public.expense_creation_requests
    where owner_id = v_owner and created_at < now() - interval '90 days';
  select * into v_previous from public.expense_creation_requests
    where owner_id = v_owner and creation_key = p_creation_key;
  if found then
    if v_previous.payload is distinct from p_rows or v_previous.expense_id is null then
      raise exception 'Creation command already used' using errcode = '22023';
    end if;
    return v_previous.expense_id;
  end if;
  v_work := (p_rows->0->>'work_id')::uuid;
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
    values (v_owner, p_creation_key, v_work, p_rows, v_first_id);
  return v_first_id;
end;
$$;

-- Subconsultas filtram também por work_id: usam o índice (work_id, category_id) em vez de varrer expenses.
create or replace view public.work_category_totals with (security_invoker = true) as
select c.work_id, c.id as category_id, c.name, c.kind, c.position,
  coalesce((select sum(e.amount_cents) from public.expenses e where e.work_id = c.work_id and e.category_id = c.id), 0)::bigint as spent_cents,
  coalesce((select b.planned_cents from public.budget_items b where b.work_id = c.work_id and b.category_id = c.id), 0)::bigint as planned_cents,
  coalesce((select sum(e.amount_cents) from public.expenses e where e.work_id = c.work_id and e.category_id = c.id and e.paid), 0)::bigint as paid_cents,
  coalesce((select sum(e.amount_cents) from public.expenses e where e.work_id = c.work_id and e.category_id = c.id and not e.paid), 0)::bigint as pending_cents
from public.categories c;

-- Membro lendo foto: compara uuid com uuid (usa a PK). O CASE garante que pasta que não é uuid
-- vira NULL antes do cast, em vez de erro.
drop policy member_receipts_select on storage.objects;
create policy member_receipts_select on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and exists (
    select 1 from public.expenses e
    where e.id = case
        when (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then ((storage.foldername(name))[2])::uuid
      end
      and e.owner_id::text = (storage.foldername(name))[1]
      and app_private.is_work_member(e.work_id)
  ));
