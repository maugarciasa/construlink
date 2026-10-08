-- A creation command keeps its identity across a lost response and offline retries.
create table public.expense_creation_requests (
  owner_id uuid not null references auth.users(id) on delete cascade,
  creation_key uuid not null,
  work_id uuid not null,
  payload jsonb not null,
  expense_id uuid references public.expenses(id) on delete set null,
  primary key (owner_id, creation_key),
  foreign key (work_id, owner_id) references public.works(id, owner_id) on delete cascade
);
alter table public.expense_creation_requests enable row level security;
create policy expense_creation_requests_owner on public.expense_creation_requests
  for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
grant select, insert on public.expense_creation_requests to authenticated;

create function public.create_expense_once(p_creation_key uuid, p_rows jsonb) returns uuid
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
revoke all on function public.create_expense_once(uuid, jsonb) from public, anon;
grant execute on function public.create_expense_once(uuid, jsonb) to authenticated;
