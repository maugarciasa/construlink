alter table public.receipts
  add column if not exists content_sha256 text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'receipts_content_sha256_check'
    and conrelid = 'public.receipts'::regclass
  ) then
    alter table public.receipts
      add constraint receipts_content_sha256_check
      check (content_sha256 is null or content_sha256 ~ '^[0-9a-f]{64}$');
  end if;
end $$;

create index if not exists receipts_sha_idx on public.receipts (content_sha256) where content_sha256 is not null;
