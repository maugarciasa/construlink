-- Despesa já paga é do dono. O lançador não cria despesa já paga nem altera/apaga uma que tenha paid ou paid_cents > 0.
-- Complementa expenses_reject_non_owner_paid_change (que só olha a mudança do flag). Sem JWT (service_role, SQL editor)
-- segue livre. Invoker: lê só OLD/NEW e auth.uid().
create function app_private.lock_paid_expense_for_non_owner() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
    return case tg_op when 'DELETE' then old else new end;
  end if;
  if tg_op = 'INSERT' then
    if v_actor is distinct from new.owner_id then
      raise exception 'Only the owner can create a paid expense' using errcode = '42501', hint = 'paid_locked';
    end if;
    return new;
  end if;
  if v_actor is not distinct from old.owner_id then
    return case tg_op when 'DELETE' then old else new end;
  end if;
  -- Apagar a conta de quem lançou roda "set created_by = null" (FK on delete set null) com o JWT dele: só isso passa.
  if tg_op = 'UPDATE' and new.created_by is null and old.created_by is not null
     and (to_jsonb(new) - 'created_by') = (to_jsonb(old) - 'created_by') then
    return new;
  end if;
  raise exception 'Only the owner can change or delete a paid expense' using errcode = '42501', hint = 'paid_locked';
end $$;
revoke all on function app_private.lock_paid_expense_for_non_owner() from public, anon, authenticated;

create trigger expenses_lock_paid_insert before insert on public.expenses
  for each row when (new.paid or new.paid_cents > 0)
  execute function app_private.lock_paid_expense_for_non_owner();
create trigger expenses_lock_paid_update before update on public.expenses
  for each row when (old.paid or old.paid_cents > 0)
  execute function app_private.lock_paid_expense_for_non_owner();
create trigger expenses_lock_paid_delete before delete on public.expenses
  for each row when (old.paid or old.paid_cents > 0)
  execute function app_private.lock_paid_expense_for_non_owner();
