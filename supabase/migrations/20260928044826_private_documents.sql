-- Private attachment metadata; object access follows a reserved document row.
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  storage_path text not null unique check (storage_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9._-]{1,120}$'),
  original_filename text not null check (length(btrim(original_filename)) between 1 and 255 and original_filename !~ '[/\\]'),
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  file_size_bytes bigint not null check (file_size_bytes between 1 and 15728640),
  sha256 bytea check (sha256 is null or octet_length(sha256) = 32),
  status text not null default 'pending' check (status in ('pending', 'ready', 'rejected')),
  rejection_reason text check (rejection_reason is null or length(rejection_reason) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  unique (work_id, id),
  check ((status = 'ready' and sha256 is not null and rejection_reason is null)
      or (status = 'pending' and sha256 is null and rejection_reason is null)
      or (status = 'rejected' and rejection_reason is not null)),
  check (storage_path like created_by::text || '/' || work_id::text || '/' || id::text || '/%')
);
create index documents_work_created_idx on public.documents (work_id, created_at desc, id);
create index documents_work_status_idx on public.documents (work_id, status, created_at desc, id);
create trigger documents_touch_updated_at before update on public.documents
for each row execute function public.set_updated_at();

create function public.guard_document()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.id, new.work_id, new.storage_path, new.created_by, new.created_at)
       is distinct from (old.id, old.work_id, old.storage_path, old.created_by, old.created_at) then
    raise exception using errcode = '23514', message = 'document identity and storage path are immutable';
  end if;
  if old.status <> 'pending' or new.status not in ('ready', 'rejected') then
    raise exception using errcode = '23514', message = 'only a pending document can be confirmed or rejected';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_document() from public, anon, authenticated;
create trigger documents_guard before update on public.documents
for each row execute function public.guard_document();

create table public.document_links (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete restrict,
  document_id uuid not null,
  finance_event_id uuid,
  operation_id uuid,
  payment_id uuid,
  created_at timestamptz not null default now(),
  created_by uuid not null default public.current_actor_id() references auth.users(id) on delete restrict,
  unique (work_id, id),
  constraint document_links_document_work_fk foreign key (work_id, document_id)
    references public.documents(work_id, id) on delete restrict,
  constraint document_links_event_work_fk foreign key (work_id, finance_event_id)
    references public.finance_events(work_id, id) on delete restrict,
  constraint document_links_operation_work_fk foreign key (work_id, operation_id)
    references public.operations(work_id, id) on delete restrict,
  constraint document_links_payment_work_fk foreign key (work_id, payment_id)
    references public.payments(work_id, id) on delete restrict,
  check (((finance_event_id is not null)::integer
        + (operation_id is not null)::integer
        + (payment_id is not null)::integer) = 1)
);
create index document_links_work_document_idx on public.document_links (work_id, document_id, id);
create index document_links_event_idx on public.document_links (work_id, finance_event_id, id) where finance_event_id is not null;
create index document_links_operation_idx on public.document_links (work_id, operation_id, id) where operation_id is not null;
create index document_links_payment_idx on public.document_links (work_id, payment_id, id) where payment_id is not null;
create trigger document_links_immutable before update or delete on public.document_links
for each row execute function public.prevent_financial_history_mutation();

alter table public.documents enable row level security;
alter table public.document_links enable row level security;
create policy documents_owner_select on public.documents
for select to authenticated, construlink_finance_executor using (public.owns_work(work_id));
create policy documents_owner_insert_pending on public.documents for insert to authenticated
with check (public.owns_work(work_id) and created_by = (select auth.uid()) and status = 'pending');
create policy documents_executor_update on public.documents for update to construlink_finance_executor
using (public.owns_work(work_id)) with check (public.owns_work(work_id));
create policy document_links_owner_select on public.document_links
for select to authenticated, construlink_finance_executor using (public.owns_work(work_id));
create policy document_links_executor_insert on public.document_links for insert to construlink_finance_executor
with check (public.owns_work(work_id) and created_by = (select public.current_actor_id()));
revoke all on table public.documents, public.document_links from public, anon, authenticated;
grant select, insert on table public.documents to authenticated;
grant select on table public.document_links to authenticated;
grant select, update on table public.documents to construlink_finance_executor;
grant select, insert on table public.document_links to construlink_finance_executor;
grant select, update, delete on table public.documents to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('work-documents', 'work-documents', false, 15728640,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']::text[])
on conflict (id) do update
set name = excluded.name, public = false, file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy work_documents_select_ready on storage.objects for select to authenticated
using (
  bucket_id = 'work-documents'
  and exists (
    select 1 from public.documents as d
    where d.storage_path = storage.objects.name
      and d.status = 'ready'
      and public.owns_work(d.work_id)
  )
);
create policy work_documents_insert_pending on storage.objects for insert to authenticated
with check (
  bucket_id = 'work-documents'
  and exists (
    select 1 from public.documents as d
    where d.storage_path = storage.objects.name
      and d.status = 'pending'
      and public.owns_work(d.work_id)
      and split_part(storage.objects.name, '/', 1) = (select auth.uid())::text
  )
);
