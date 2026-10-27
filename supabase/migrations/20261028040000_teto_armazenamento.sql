-- Teto de armazenamento por dono (pasta <dono>/ nos buckets receipts e work-files): 3000 objetos e 2 GiB.
-- Sem isto uma conta descartável enche o Storage. A função é DEFINER porque o lançador (que sobe na pasta do dono)
-- não enxerga os objetos do dono pela RLS. Soma o que já está gravado (menos o próprio nome, para reenvio com upsert)
-- e o tamanho do novo objeto, se o Storage já o informar no INSERT. Teto brando: uploads simultâneos podem passar por
-- poucos objetos, e o último arquivo pode estourar em até 15 MiB.
create function app_private.storage_quota_ok(p_bucket text, p_name text, p_metadata jsonb, p_max_objects integer, p_max_bytes bigint)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_owner text := split_part(p_name, '/', 1);
  v_objects bigint;
  v_bytes bigint;
  v_new_bytes bigint := 0;
begin
  if p_bucket is null or p_bucket not in ('receipts', 'work-files') then return true; end if;
  -- Caminho fora do espaço de nomes de uma conta: não há dono a contar (as demais policies já o recusam).
  if v_owner !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return true; end if;
  if coalesce(p_metadata ->> 'size', '') ~ '^[0-9]{1,15}$' then v_new_bytes := (p_metadata ->> 'size')::bigint; end if;
  select count(*), coalesce(sum(case when coalesce(o.metadata ->> 'size', '') ~ '^[0-9]{1,15}$' then (o.metadata ->> 'size')::bigint else 0 end), 0)
    into v_objects, v_bytes
  from storage.objects o
  where o.bucket_id in ('receipts', 'work-files')
    and o.name collate "C" >= (v_owner || '/') collate "C"
    and o.name collate "C" < (v_owner || '0') collate "C"
    and o.name <> p_name;
  return v_objects + 1 <= p_max_objects and v_bytes + v_new_bytes <= p_max_bytes;
end $$;
revoke all on function app_private.storage_quota_ok(text, text, jsonb, integer, bigint) from public, anon, authenticated;

-- Valores de produção ficam num lugar só. A policy chama esta.
create function app_private.storage_quota_ok(p_bucket text, p_name text, p_metadata jsonb) returns boolean
language sql stable security definer set search_path = ''
as $$ select app_private.storage_quota_ok(p_bucket, p_name, p_metadata, 3000, 2147483648::bigint) $$;
revoke all on function app_private.storage_quota_ok(text, text, jsonb) from public, anon;
grant execute on function app_private.storage_quota_ok(text, text, jsonb) to authenticated;

-- RESTRICTIVE: soma-se (AND) a todas as policies permissivas de INSERT. Nome sem o prefixo "receipts_" de propósito
-- (baseline.test.sql conta as policies com esse prefixo).
create policy storage_owner_quota_insert on storage.objects as restrictive for insert to authenticated
  with check (app_private.storage_quota_ok(bucket_id, name, metadata));
