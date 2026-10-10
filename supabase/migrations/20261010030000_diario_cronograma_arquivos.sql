-- Arquivos da obra (fotos do diário e documentos), diário de obra e fases do cronograma.

create table public.work_diary_entries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  entry_on date not null default (now() at time zone 'America/Sao_Paulo')::date,
  weather text check (weather is null or weather in ('sol', 'nublado', 'chuva', 'outro')),
  workers smallint check (workers is null or workers between 0 and 500),
  note text not null check (length(btrim(note)) between 1 and 2000),
  progress_pct smallint check (progress_pct is null or progress_pct between 0 and 100),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  unique (id, work_id)
);
create index work_diary_entries_work_idx on public.work_diary_entries (work_id, entry_on desc);

create table public.work_files (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  kind text not null check (kind in ('diary', 'document')),
  ref_id uuid,
  doc_type text check (doc_type is null or doc_type in ('alvara', 'art', 'projeto', 'contrato', 'outro')),
  title text not null check (length(btrim(title)) between 1 and 150),
  storage_path text not null,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes int not null check (size_bytes > 0 and size_bytes <= 15728640),
  expires_on date,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  foreign key (ref_id, work_id) references public.work_diary_entries (id, work_id) on delete cascade,
  check (kind <> 'document' or doc_type is not null),
  check (kind <> 'diary' or ref_id is not null),
  check (kind <> 'document' or ref_id is null),
  unique (storage_path),
  check (storage_path like owner_id::text || '/' || work_id::text || '/%')
);
create index work_files_work_idx on public.work_files (work_id, kind, created_at desc);
create index work_files_ref_idx on public.work_files (ref_id);

create table public.work_phases (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 80),
  planned_start date not null,
  planned_end date not null,
  percent_done smallint not null default 0 check (percent_done between 0 and 100),
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  unique (work_id, name),
  check (planned_end >= planned_start)
);

do $$
declare t text;
begin
  foreach t in array array['work_diary_entries', 'work_files', 'work_phases'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', t || '_owner', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
  foreach t in array array['work_diary_entries', 'work_phases'] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated_at', t);
  end loop;
  foreach t in array array['work_diary_entries', 'work_files', 'work_phases'] loop
    execute format('create policy %I on public.%I for select to authenticated using (app_private.is_work_viewer(work_id))', t || '_viewer_select', t);
  end loop;
end $$;

-- Lançador (mestre de obras): escreve e vê só o PRÓPRIO diário e as fotos dele.
create policy work_diary_entries_launcher_select on public.work_diary_entries for select to authenticated
  using (app_private.is_work_launcher(work_id) and created_by = (select auth.uid()));
create policy work_diary_entries_launcher_insert on public.work_diary_entries for insert to authenticated
  with check (
    app_private.is_work_launcher(work_id) and created_by = (select auth.uid())
    and owner_id = (select w.owner_id from public.works w where w.id = work_id)
  );
create policy work_files_launcher_select on public.work_files for select to authenticated
  using (kind = 'diary' and app_private.is_work_launcher(work_id) and created_by = (select auth.uid()));
create policy work_files_launcher_insert on public.work_files for insert to authenticated
  with check (
    kind = 'diary' and app_private.is_work_launcher(work_id) and created_by = (select auth.uid())
    and owner_id = (select w.owner_id from public.works w where w.id = work_id)
    and exists (select 1 from public.work_diary_entries e where e.id = ref_id and e.created_by = (select auth.uid()))
  );

-- Storage: pasta <donoDaObra>/<obra>/<uuid>.<ext>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('work-files', 'work-files', false, 15728640, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

create policy work_files_owner_all on storage.objects for all to authenticated
  using (bucket_id = 'work-files' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'work-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy work_files_viewer_select on storage.objects for select to authenticated
  using (bucket_id = 'work-files' and exists (
    select 1 from public.work_files f where f.storage_path = name and app_private.is_work_viewer(f.work_id)));
create policy work_files_launcher_select_obj on storage.objects for select to authenticated
  using (bucket_id = 'work-files' and exists (
    select 1 from public.work_files f
    where f.storage_path = objects.name and f.kind = 'diary' and f.created_by = (select auth.uid()) and app_private.is_work_launcher(f.work_id))
    and objects.owner_id = (select auth.uid())::text);
create policy work_files_launcher_insert_obj on storage.objects for insert to authenticated
  with check (bucket_id = 'work-files' and exists (
    select 1 from public.works w
    where w.id = case
        when (storage.foldername(objects.name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then ((storage.foldername(objects.name))[2])::uuid
      end
      and w.owner_id::text = (storage.foldername(objects.name))[1]
      and app_private.is_work_launcher(w.id)));
