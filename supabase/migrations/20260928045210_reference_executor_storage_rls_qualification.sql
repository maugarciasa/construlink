begin;

drop policy cost_reference_source_executor_select on storage.objects;
create policy cost_reference_source_executor_select on storage.objects
for select to construlink_finance_executor
using (
  storage.objects.bucket_id = 'cost-reference-files'
  and exists (
    select 1 from public.works as work
    where work.id::text = (storage.foldername(storage.objects.name))[2]
      and public.owns_work(work.id)
  )
);

commit;
