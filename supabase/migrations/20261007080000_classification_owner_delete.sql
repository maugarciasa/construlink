-- Owners may delete classification rows (FKs still block rows referenced by budget/documents)
create policy stages_owner_delete on public.stages for delete to authenticated
using (public.owns_work(work_id));

create policy categories_owner_delete on public.categories for delete to authenticated
using (public.owns_work(work_id));

create policy environments_owner_delete on public.environments for delete to authenticated
using (public.owns_work(work_id));

grant delete on table public.stages, public.categories, public.environments to authenticated;
