-- Serialize Storage metadata insertion/rename with account deletion, including
-- uploads made by a launcher into the work owner's namespace. No Storage rows
-- are modified by this trigger; the Storage API remains responsible for bytes.
create or replace function app_private.fence_account_storage_upload() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner text := split_part(new.name, '/', 1);
begin
  if new.bucket_id not in ('receipts', 'work-files') then return new; end if;
  -- Historical malformed objects outside UUID namespaces are not account files.
  if v_owner !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return new; end if;
  perform 1 from auth.users where id = v_owner::uuid for key share;
  if not found then
    raise exception 'Active storage account required' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function app_private.fence_account_storage_upload() from public, anon, authenticated;
drop trigger if exists account_storage_upload_fence on storage.objects;
create trigger account_storage_upload_fence before insert or update of bucket_id, name
on storage.objects for each row execute function app_private.fence_account_storage_upload();

-- Keep the existing RPC signature for older app images and rollback compatibility.
-- Auth (not application checks or a GoTrue password-hash implementation) supplies
-- signed AMR evidence. Refreshing a JWT must NOT reset the password-proof window.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_claims jsonb := auth.jwt();
  v_now numeric := extract(epoch from statement_timestamp());
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from jsonb_array_elements(case when jsonb_typeof(v_claims -> 'amr') = 'array' then v_claims -> 'amr' else '[]'::jsonb end) a
    where a ->> 'method' = 'password'
      and case when jsonb_typeof(a -> 'timestamp') = 'number'
        then (a ->> 'timestamp')::numeric between v_now - 300 and v_now
        else false end
  ) then
    raise exception 'Recent password authentication required' using errcode = '42501';
  end if;

  -- Fence Storage INSERT/rename before checking the bucket contents. Uploads
  -- already holding KEY SHARE commit first; later uploads wait and reject when
  -- this transaction deletes the account. Lock order: user, then session.
  perform 1 from auth.users where id = v_user for update;
  if not found then
    raise exception 'Active account required' using errcode = '42501';
  end if;

  -- JWTs remain valid after logout: bind proof to an existing, unexpired session.
  -- Compare text to avoid accepting malformed UUIDs via an exception/cast path.
  perform 1 from auth.sessions s
    where s.id::text = v_claims ->> 'session_id' and s.user_id = v_user
      and (s.not_after is null or s.not_after > statement_timestamp())
    for update;
  if not found then
    raise exception 'Active session required' using errcode = '42501';
  end if;

  -- Include orphan uploads/thumbnails: Storage and public rows are separate
  -- transactions. Only Storage API removes bytes; SQL never deletes metadata.
  if exists (
    select 1 from storage.objects o
    where o.bucket_id in ('receipts', 'work-files')
      and o.name like v_user::text || '/%'
  ) then
    raise exception 'Remove account files through Storage first' using errcode = '42501';
  end if;

  delete from app_private.ai_call_counters where scope = 'user:' || v_user::text;
  delete from auth.users where id = v_user;
end;
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
comment on function public.delete_my_account() is
  'Deletes own account only with password AMR within 5 minutes, active session, and all owned-prefix Storage objects removed. Recent bearer-token theft remains possible within that window; AMR is not per-operation intent proof.';
