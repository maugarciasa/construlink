begin;

create function app_private.can_delete_unlinked_cost_reference_source(p_storage_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.current_actor_id() is not null
    and p_storage_path is not null
    and p_storage_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.](csv|xlsx)$'
    and split_part(p_storage_path, '/', 1) = (select public.current_actor_id())::text
    and exists (
      select 1 from public.works as work
      where work.id::text = split_part(p_storage_path, '/', 2)
        and public.owns_work(work.id)
    )
    and not exists (
      select 1 from public.cost_reference_versions as version
      where version.source_storage_path = p_storage_path
    );
$$;

grant create on schema app_private to construlink_finance_executor;
alter function app_private.can_delete_unlinked_cost_reference_source(text) owner to construlink_finance_executor;
revoke create on schema app_private from construlink_finance_executor;
revoke all on function app_private.can_delete_unlinked_cost_reference_source(text) from public, anon, service_role;
grant usage on schema app_private to authenticated;
grant execute on function app_private.can_delete_unlinked_cost_reference_source(text) to authenticated;

drop policy cost_reference_source_delete_orphan on storage.objects;
create policy cost_reference_source_delete_orphan on storage.objects
for delete to authenticated
using (
  storage.objects.bucket_id = 'cost-reference-files'
  and app_private.can_delete_unlinked_cost_reference_source(storage.objects.name)
);

commit;
