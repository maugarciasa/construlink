-- Regras que só o app aplicava passam a valer também no banco, inclusive para chamada direta à API.

-- Editar despesa para movê-la a uma obra arquivada também é recusado. Editar despesa que já está numa
-- obra arquivada continua permitido: o gatilho só dispara quando work_id muda.
create trigger expenses_reject_move_to_archived_work before update of work_id on public.expenses
  for each row when (new.work_id is distinct from old.work_id)
  execute function app_private.reject_expense_in_archived_work();

-- Mesmos limites do app (src/modules/expenses/receipts.ts): 15 MiB e quatro formatos, no Storage hospedado também.
update storage.buckets
set file_size_limit = 15728640,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
where id = 'receipts';

-- O registro da nota só aponta para a pasta do próprio dono e da própria despesa, no formato que o app grava.
alter table public.receipts
  add constraint receipts_mime_type_check
    check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  add constraint receipts_storage_path_check
    check (storage_path like owner_id::text || '/' || expense_id::text || '/%');
