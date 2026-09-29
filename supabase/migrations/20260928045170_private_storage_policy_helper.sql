begin;

create function app_private.can_access_work_document_path(p_storage_path text, p_required_status text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and p_storage_path is not null
    and p_required_status in ('pending', 'ready')
    and exists (
      select 1 from public.documents as document
      where document.storage_path = p_storage_path
        and document.status = p_required_status
        and document.created_by = auth.uid()
        and public.owns_work(document.work_id)
    );
$$;

grant create on schema app_private to construlink_finance_executor;
alter function app_private.can_access_work_document_path(text, text) owner to construlink_finance_executor;
revoke create on schema app_private from construlink_finance_executor;
revoke all on function app_private.can_access_work_document_path(text, text) from public, anon, service_role;
grant usage on schema app_private to authenticated;
grant execute on function app_private.can_access_work_document_path(text, text) to authenticated;

drop policy if exists work_documents_select_ready on storage.objects;
drop policy if exists work_documents_insert_pending on storage.objects;
create policy work_documents_select_ready on storage.objects for select to authenticated
using (bucket_id = 'work-documents' and app_private.can_access_work_document_path(name, 'ready'));
create policy work_documents_insert_pending on storage.objects for insert to authenticated
with check (
  bucket_id = 'work-documents'
  and split_part(name, '/', 1) = (select auth.uid())::text
  and app_private.can_access_work_document_path(name, 'pending')
);

commit;