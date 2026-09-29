-- The trusted server reads actual bytes, checks signature, size and SHA-256, then calls this narrow transition.
revoke insert on public.documents from authenticated;
create policy documents_executor_insert_pending on public.documents for insert to construlink_finance_executor
with check (
  public.owns_work(work_id)
  and created_by = (select public.current_actor_id())
  and status = 'pending'
);
grant insert on public.documents to construlink_finance_executor;
grant usage on schema storage to construlink_finance_executor;
grant select on storage.objects to construlink_finance_executor;
create policy work_documents_executor_verify on storage.objects for select to construlink_finance_executor
using (
  bucket_id = 'work-documents'
  and exists (
    select 1 from public.documents as d
    where d.storage_path = storage.objects.name
      and d.status = 'pending'
      and public.owns_work(d.work_id)
  )
);

-- Only the app server receives the verifier secret. Its hash is provisioned out of band.
create table app_private.document_verifier_config (
  singleton boolean primary key default true check (singleton),
  secret_hash bytea not null check (octet_length(secret_hash) = 32)
);
revoke all on table app_private.document_verifier_config from public, anon, authenticated, service_role;
grant usage on schema app_private to construlink_finance_executor;
grant select on table app_private.document_verifier_config to construlink_finance_executor;
-- Ownership changes below require CREATE on the function schemas; revert before commit.
grant create on schema public, app_private to construlink_finance_executor;

create table app_private.document_upload_claims (
  work_id uuid not null,
  document_id uuid not null,
  actor_id uuid not null references auth.users(id) on delete restrict,
  sha256 bytea not null check (octet_length(sha256) = 32),
  created_at timestamptz not null default now(),
  primary key (work_id, document_id),
  constraint document_upload_claims_document_work_fk foreign key (work_id, document_id)
    references public.documents(work_id, id) on delete restrict
);
alter table app_private.document_upload_claims enable row level security;
create policy document_upload_claims_executor_all on app_private.document_upload_claims
for all to construlink_finance_executor
using (public.owns_work(work_id) and actor_id = (select public.current_actor_id()))
with check (public.owns_work(work_id) and actor_id = (select public.current_actor_id()));
revoke all on table app_private.document_upload_claims from public, anon, authenticated, service_role;
grant select, insert, delete on table app_private.document_upload_claims to construlink_finance_executor;

create function app_private.has_document_verifier_credential()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_headers jsonb;
  v_candidate text;
  v_secret_hash bytea;
begin
  begin
    v_headers := coalesce(pg_catalog.current_setting('request.headers', true), '{}')::jsonb;
  exception when others then
    return false;
  end;
  v_candidate := v_headers ->> 'x-document-verifier';
  if v_candidate is null or v_candidate !~ '^[0-9a-fA-F]{64}$' then return false; end if;
  select c.secret_hash into v_secret_hash
  from app_private.document_verifier_config as c
  where c.singleton;
  return v_secret_hash is not null
    and extensions.digest(pg_catalog.convert_to(v_candidate, 'UTF8'), 'sha256') = v_secret_hash;
end;
$$;
alter function app_private.has_document_verifier_credential() owner to construlink_finance_executor;
revoke all on function app_private.has_document_verifier_credential() from public, anon, authenticated, service_role;
grant execute on function app_private.has_document_verifier_credential() to construlink_finance_executor;

create or replace function public.reserve_private_document(
  p_work_id uuid,
  p_original_filename text,
  p_mime_type text,
  p_file_size_bytes bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := public.current_actor_id();
  v_document_id uuid := pg_catalog.gen_random_uuid();
  v_storage_path text;
begin
  if v_actor_id is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'document owner access denied';
  end if;
  if not app_private.has_document_verifier_credential() then
    raise exception using errcode = '42501', message = 'document verifier credential is invalid';
  end if;
  if p_original_filename is null
     or length(btrim(p_original_filename)) not between 1 and 255
     or p_original_filename ~ '[/\\]'
     or p_mime_type is null
     or p_mime_type not in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
     or p_file_size_bytes is null or p_file_size_bytes not between 1 and 15728640 then
    raise exception using errcode = '22023', message = 'invalid document reservation';
  end if;

  v_storage_path := v_actor_id::text || '/' || p_work_id::text || '/' || v_document_id::text || '/' || pg_catalog.gen_random_uuid()::text;
  insert into public.documents (id, work_id, storage_path, original_filename, mime_type, file_size_bytes, status, created_by)
  values (v_document_id, p_work_id, v_storage_path, p_original_filename, p_mime_type, p_file_size_bytes, 'pending', v_actor_id);

  return pg_catalog.jsonb_build_object('document_id', v_document_id, 'storage_path', v_storage_path);
end;
$$;
revoke all on function public.reserve_private_document(uuid, text, text, bigint) from public, anon, service_role;
grant execute on function public.reserve_private_document(uuid, text, text, bigint) to authenticated;
alter function public.reserve_private_document(uuid, text, text, bigint) owner to construlink_finance_executor;

-- Storage paths are exposed only to server actions carrying the verifier credential.
create function public.document_workflow_record(
  p_work_id uuid,
  p_document_id uuid,
  p_required_status text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := public.current_actor_id();
  v_document public.documents%rowtype;
begin
  if v_actor_id is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'document owner access denied';
  end if;
  if not app_private.has_document_verifier_credential() then
    raise exception using errcode = '42501', message = 'document verifier credential is invalid';
  end if;
  if p_required_status is null or p_required_status not in ('pending', 'ready') then
    raise exception using errcode = '22023', message = 'document workflow status is invalid';
  end if;

  select d.* into v_document
  from public.documents as d
  where d.id = p_document_id
    and d.work_id = p_work_id
    and d.created_by = v_actor_id
    and (d.status = p_required_status or (p_required_status = 'pending' and d.status = 'ready'));
  if not found then
    raise exception using errcode = '42501', message = 'document reservation not found';
  end if;

  return pg_catalog.jsonb_build_object(
    'id', v_document.id,
    'work_id', v_document.work_id,
    'storage_path', v_document.storage_path,
    'original_filename', v_document.original_filename,
    'mime_type', v_document.mime_type,
    'file_size_bytes', v_document.file_size_bytes,
    'status', v_document.status,
    'created_by', v_document.created_by,
    'sha256', v_document.sha256
  );
end;
$$;
revoke all on function public.document_workflow_record(uuid, uuid, text) from public, anon, service_role;
grant execute on function public.document_workflow_record(uuid, uuid, text) to authenticated;
alter function public.document_workflow_record(uuid, uuid, text) owner to construlink_finance_executor;

-- One content hash wins for a pending reservation. Same-content retries are safe;
-- concurrent attempts with different bytes cannot replace each other's object.
create function public.claim_private_document_upload(
  p_work_id uuid,
  p_document_id uuid,
  p_sha256_hex text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := public.current_actor_id();
  v_document public.documents%rowtype;
  v_claim app_private.document_upload_claims%rowtype;
begin
  if v_actor_id is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'document owner access denied';
  end if;
  if not app_private.has_document_verifier_credential() then
    raise exception using errcode = '42501', message = 'document verifier credential is invalid';
  end if;
  if p_sha256_hex is null or p_sha256_hex !~ '^[0-9a-fA-F]{64}$' then
    raise exception using errcode = '22023', message = 'invalid document hash';
  end if;

  select d.* into v_document
  from public.documents d
  where d.id = p_document_id and d.work_id = p_work_id and d.created_by = v_actor_id
  for update;
  if not found then raise exception using errcode = '42501', message = 'document reservation not found'; end if;
  if v_document.status = 'ready' then
    if v_document.sha256 = decode(p_sha256_hex, 'hex') then return p_document_id; end if;
    raise exception using errcode = '23505', message = 'document was already confirmed with different content';
  end if;
  if v_document.status <> 'pending' then
    raise exception using errcode = '55000', message = 'document reservation is not pending';
  end if;

  insert into app_private.document_upload_claims(work_id, document_id, actor_id, sha256)
  values (p_work_id, p_document_id, v_actor_id, decode(p_sha256_hex, 'hex'))
  on conflict (work_id, document_id) do nothing;
  select c.* into v_claim from app_private.document_upload_claims c
  where c.work_id = p_work_id and c.document_id = p_document_id
  for update;
  if not found or v_claim.actor_id <> v_actor_id or v_claim.sha256 <> decode(p_sha256_hex, 'hex') then
    raise exception using errcode = '23514', message = 'reservation is bound to different upload content';
  end if;
  return p_document_id;
end;
$$;
revoke all on function public.claim_private_document_upload(uuid, uuid, text) from public, anon, service_role;
grant execute on function public.claim_private_document_upload(uuid, uuid, text) to authenticated;
alter function public.claim_private_document_upload(uuid, uuid, text) owner to construlink_finance_executor;

create or replace function public.confirm_private_document(
  p_work_id uuid,
  p_document_id uuid,
  p_sha256_hex text,
  p_mime_type text,
  p_file_size_bytes bigint
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := public.current_actor_id();
  v_document public.documents%rowtype;
  v_object_metadata jsonb;
  v_object_size text;
  v_object_mime text;
  v_claim_hash bytea;
begin
  if v_actor_id is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'document owner access denied';
  end if;

  if not app_private.has_document_verifier_credential() then
    raise exception using errcode = '42501', message = 'document verifier credential is invalid';
  end if;
  if p_sha256_hex is null or p_sha256_hex !~ '^[0-9a-fA-F]{64}$'
     or p_mime_type is null
     or p_mime_type not in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
     or p_file_size_bytes is null or p_file_size_bytes not between 1 and 15728640 then
    raise exception using errcode = '22023', message = 'invalid document verification metadata';
  end if;

  select d.* into v_document
  from public.documents as d
  where d.id = p_document_id
    and d.work_id = p_work_id
    and d.created_by = v_actor_id
  for update;
  if not found then
    raise exception using errcode = '42501', message = 'document reservation not found';
  end if;

  if v_document.status = 'ready' then
    if v_document.sha256 = decode(p_sha256_hex, 'hex')
       and v_document.mime_type = p_mime_type
       and v_document.file_size_bytes = p_file_size_bytes then
      return p_document_id;
    end if;
    raise exception using errcode = '23505', message = 'document was already confirmed with different content';
  end if;
  if v_document.status <> 'pending' then
    raise exception using errcode = '55000', message = 'document reservation is not pending';
  end if;
  if v_document.mime_type is distinct from p_mime_type or v_document.file_size_bytes <> p_file_size_bytes then
    raise exception using errcode = '23514', message = 'verified document metadata differs from reservation';
  end if;

  select c.sha256 into v_claim_hash from app_private.document_upload_claims c
  where c.work_id = p_work_id and c.document_id = p_document_id and c.actor_id = v_actor_id;
  if not found or v_claim_hash is distinct from decode(p_sha256_hex, 'hex') then
    raise exception using errcode = '23514', message = 'document hash does not match its server-side upload claim';
  end if;

  select o.metadata into v_object_metadata
  from storage.objects as o
  where o.bucket_id = 'work-documents'
    and o.name = v_document.storage_path;
  if not found then
    raise exception using errcode = '55000', message = 'pending storage object is missing';
  end if;
  v_object_size := v_object_metadata ->> 'size';
  v_object_mime := v_object_metadata ->> 'mimetype';
  if v_object_size is null or v_object_size !~ '^[0-9]+$'
     or v_object_size::bigint <> p_file_size_bytes
     or v_object_mime is distinct from p_mime_type then
    raise exception using errcode = '23514', message = 'storage metadata differs from verified content';
  end if;

  update public.documents
  set sha256 = decode(p_sha256_hex, 'hex'), status = 'ready'
  where id = p_document_id and work_id = p_work_id;
  delete from app_private.document_upload_claims
  where work_id = p_work_id and document_id = p_document_id;
  return p_document_id;
end;
$$;
revoke all on function public.confirm_private_document(uuid, uuid, text, text, bigint) from public, anon, service_role;
grant execute on function public.confirm_private_document(uuid, uuid, text, text, bigint) to authenticated;
alter function public.confirm_private_document(uuid, uuid, text, text, bigint) owner to construlink_finance_executor;

-- Link only a confirmed document to one existing record in the same owned work.
-- The unique indexes above make this command safe to retry without duplicate links.
create or replace function public.link_private_document(
  p_work_id uuid,
  p_document_id uuid,
  p_finance_event_id uuid,
  p_operation_id uuid,
  p_payment_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := public.current_actor_id();
  v_document public.documents%rowtype;
  v_link_id uuid;
begin
  if v_actor_id is null or not public.owns_work(p_work_id) then
    raise exception using errcode = '42501', message = 'document owner access denied';
  end if;
  if ((p_finance_event_id is not null)::integer
      + (p_operation_id is not null)::integer
      + (p_payment_id is not null)::integer) <> 1 then
    raise exception using errcode = '22023', message = 'exactly one document link target is required';
  end if;

  select d.* into v_document
  from public.documents as d
  where d.id = p_document_id
    and d.work_id = p_work_id
    and d.created_by = v_actor_id
  for update;
  if not found or v_document.status <> 'ready' then
    raise exception using errcode = '42501', message = 'confirmed document not found';
  end if;

  if p_finance_event_id is not null then
    if not exists (select 1 from public.finance_events e where e.work_id = p_work_id and e.id = p_finance_event_id) then
      raise exception using errcode = '23503', message = 'financial event not found in this work';
    end if;
    insert into public.document_links (work_id, document_id, finance_event_id, created_by)
    values (p_work_id, p_document_id, p_finance_event_id, v_actor_id)
    on conflict (work_id, document_id, finance_event_id) where finance_event_id is not null do nothing
    returning id into v_link_id;
    if v_link_id is null then
      select l.id into v_link_id from public.document_links l
      where l.work_id = p_work_id and l.document_id = p_document_id and l.finance_event_id = p_finance_event_id;
    end if;
  elsif p_operation_id is not null then
    if not exists (select 1 from public.operations o where o.work_id = p_work_id and o.id = p_operation_id) then
      raise exception using errcode = '23503', message = 'operation not found in this work';
    end if;
    insert into public.document_links (work_id, document_id, operation_id, created_by)
    values (p_work_id, p_document_id, p_operation_id, v_actor_id)
    on conflict (work_id, document_id, operation_id) where operation_id is not null do nothing
    returning id into v_link_id;
    if v_link_id is null then
      select l.id into v_link_id from public.document_links l
      where l.work_id = p_work_id and l.document_id = p_document_id and l.operation_id = p_operation_id;
    end if;
  else
    if not exists (select 1 from public.payments p where p.work_id = p_work_id and p.id = p_payment_id) then
      raise exception using errcode = '23503', message = 'payment not found in this work';
    end if;
    insert into public.document_links (work_id, document_id, payment_id, created_by)
    values (p_work_id, p_document_id, p_payment_id, v_actor_id)
    on conflict (work_id, document_id, payment_id) where payment_id is not null do nothing
    returning id into v_link_id;
    if v_link_id is null then
      select l.id into v_link_id from public.document_links l
      where l.work_id = p_work_id and l.document_id = p_document_id and l.payment_id = p_payment_id;
    end if;
  end if;
  return v_link_id;
end;
$$;
revoke all on function public.link_private_document(uuid, uuid, uuid, uuid, uuid) from public, anon, service_role;
grant execute on function public.link_private_document(uuid, uuid, uuid, uuid, uuid) to authenticated;
alter function public.link_private_document(uuid, uuid, uuid, uuid, uuid) owner to construlink_finance_executor;

-- Exposed Data API writes are limited to guarded reserve/confirm commands.
revoke insert, update, delete on public.documents from authenticated;
revoke select on public.documents from authenticated;
grant select (id, work_id, original_filename, mime_type, file_size_bytes, sha256, status,
  rejection_reason, created_at, updated_at, created_by) on public.documents to authenticated;

-- A retried request cannot create a duplicate finance association for the same document/target.
create unique index document_links_event_document_once
  on public.document_links (work_id, document_id, finance_event_id)
  where finance_event_id is not null;
create unique index document_links_operation_document_once
  on public.document_links (work_id, document_id, operation_id)
  where operation_id is not null;
create unique index document_links_payment_document_once
  on public.document_links (work_id, document_id, payment_id)
  where payment_id is not null;

revoke create on schema public, app_private from construlink_finance_executor;

