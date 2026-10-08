-- Obra arquivada não recebe despesa nova (a tela diz "Reative para lançar despesas de novo").
-- Vale para qualquer caminho de escrita, inclusive create_expense_once e o reenvio offline.

create function app_private.reject_expense_in_archived_work() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.works w where w.id = new.work_id and w.status = 'archived') then
    raise exception 'Obra arquivada. Reative para lançar despesas.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app_private.reject_expense_in_archived_work() from public, anon, authenticated;

create trigger expenses_reject_archived_work before insert on public.expenses
  for each row execute function app_private.reject_expense_in_archived_work();
