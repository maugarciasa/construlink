-- Despesa paga é do dono (20261028050000): o lançador também não troca nem move o arquivo da nota dela.
-- Mesma condição do DELETE (20261129210000). Sem WITH CHECK, o USING vale também para o caminho novo.
alter policy launcher_receipts_update on storage.objects
  using (bucket_id = 'receipts' and exists (
    select 1 from public.expenses e
    where e.id = case
        when (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then ((storage.foldername(name))[2])::uuid
      end
      and e.owner_id::text = (storage.foldername(name))[1]
      and e.created_by = (select auth.uid()) and app_private.is_work_launcher(e.work_id)
      and not e.paid and e.paid_cents = 0
  ));
