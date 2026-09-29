begin;

grant select on public.documents to construlink_finance_executor;
create policy documents_executor_select_own on public.documents
for select to construlink_finance_executor
using (
  public.owns_work(work_id)
  and created_by = (select public.current_actor_id())
);

create or replace function app_private.can_access_work_document_path(p_storage_path text, p_required_status text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.current_actor_id() is not null
    and p_storage_path is not null
    and p_required_status in ('pending', 'ready')
    and exists (
      select 1 from public.documents as document
      where document.storage_path = p_storage_path
        and document.status = p_required_status
        and document.created_by = (select public.current_actor_id())
        and public.owns_work(document.work_id)
    );
$$;

commit;
