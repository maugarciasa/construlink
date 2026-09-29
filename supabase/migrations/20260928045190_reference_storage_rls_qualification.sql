begin;

drop policy cost_reference_source_owner_select on storage.objects;
create policy cost_reference_source_owner_select on storage.objects
for select to authenticated
using (
  bucket_id = 'cost-reference-files'
  and (storage.foldername(storage.objects.name))[1] = (select auth.uid())::text
  and exists (
    select 1 from public.works as work
    where work.id::text = (storage.foldername(storage.objects.name))[2]
      and work.owner_id = (select auth.uid())
  )
);

drop policy cost_reference_source_owner_insert on storage.objects;
create policy cost_reference_source_owner_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'cost-reference-files'
  and storage.objects.name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.](csv|xlsx)$'
  and (storage.foldername(storage.objects.name))[1] = (select auth.uid())::text
  and case
    when coalesce(metadata ->> 'size', '') ~ '^[0-9]+$'
      then (metadata ->> 'size')::bigint between 1 and 15728640
    else false
  end
  and (
    (storage.objects.name ~* '[.]csv$' and metadata ->> 'mimetype' = 'text/csv')
    or (storage.objects.name ~* '[.]xlsx$' and metadata ->> 'mimetype' = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  )
  and exists (
    select 1 from public.works as work
    where work.id::text = (storage.foldername(storage.objects.name))[2]
      and work.owner_id = (select auth.uid())
  )
);

drop policy cost_reference_source_delete_orphan on storage.objects;
create policy cost_reference_source_delete_orphan on storage.objects
for delete to authenticated
using (
  bucket_id = 'cost-reference-files'
  and (storage.foldername(storage.objects.name))[1] = (select auth.uid())::text
  and exists (
    select 1 from public.works as work
    where work.id::text = (storage.foldername(storage.objects.name))[2]
      and work.owner_id = (select auth.uid())
  )
  and not exists (
    select 1 from public.cost_reference_versions as version
    where version.source_storage_path = storage.objects.name
  )
);

commit;
