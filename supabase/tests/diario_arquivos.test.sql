BEGIN;
SELECT no_plan();

-- 17..01 dono, 17..02 lançador, 17..03 acompanhante, 17..04 estranho, 17..06 outro lançador
-- 27..01 obra, 27..02 segunda obra do dono (o lançador não é membro)
INSERT INTO auth.users (id, email) VALUES
  ('17000000-0000-4000-8000-000000000001', 'dono@diario.test'),
  ('17000000-0000-4000-8000-000000000002', 'lancador@diario.test'),
  ('17000000-0000-4000-8000-000000000003', 'acomp@diario.test'),
  ('17000000-0000-4000-8000-000000000004', 'estranho@diario.test'),
  ('17000000-0000-4000-8000-000000000006', 'lancador2@diario.test');
INSERT INTO public.works (id, owner_id, name) VALUES
  ('27000000-0000-4000-8000-000000000001', '17000000-0000-4000-8000-000000000001', 'Obra'),
  ('27000000-0000-4000-8000-000000000002', '17000000-0000-4000-8000-000000000001', 'Segunda obra');
INSERT INTO public.work_members (work_id, user_id, role) VALUES
  ('27000000-0000-4000-8000-000000000001', '17000000-0000-4000-8000-000000000002', 'launcher'),
  ('27000000-0000-4000-8000-000000000001', '17000000-0000-4000-8000-000000000003', 'viewer'),
  ('27000000-0000-4000-8000-000000000001', '17000000-0000-4000-8000-000000000006', 'launcher');
-- Setup como superusuário: entrada do dono (e1), do lançador 2 (e6), da segunda obra (e9);
-- foto do lançador 2 (f6), documento (d1), fases
INSERT INTO public.work_diary_entries (id, owner_id, work_id, note, created_by) VALUES
  ('37000000-0000-4000-8000-000000000001', '17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'Do dono', '17000000-0000-4000-8000-000000000001'),
  ('37000000-0000-4000-8000-000000000006', '17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'Do lançador 2', '17000000-0000-4000-8000-000000000006'),
  ('37000000-0000-4000-8000-000000000009', '17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000002', 'Outra obra', '17000000-0000-4000-8000-000000000001');
INSERT INTO public.work_files (id, owner_id, work_id, kind, ref_id, title, storage_path, mime_type, size_bytes, created_by) VALUES
  ('47000000-0000-4000-8000-000000000006', '17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'diary', '37000000-0000-4000-8000-000000000006', 'Foto do 2',
   '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/f6.jpg', 'image/jpeg', 10, '17000000-0000-4000-8000-000000000006');
INSERT INTO public.work_files (id, owner_id, work_id, kind, doc_type, title, storage_path, mime_type, size_bytes, created_by) VALUES
  ('47000000-0000-4000-8000-000000000011', '17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'document', 'alvara', 'Alvará',
   '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/d1.pdf', 'application/pdf', 10, '17000000-0000-4000-8000-000000000001');
INSERT INTO public.work_phases (owner_id, work_id, name, planned_start, planned_end) VALUES
  ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'Fundação', '2026-10-01', '2026-10-30'),
  ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'Alvenaria', '2026-11-01', '2026-11-30');
-- Objetos do Storage: f6 e d1 (com linha em work_files), f2 (linha criada pelo lançador abaixo),
-- um órfão sem linha, um com pasta malformada e um solto
INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES
  ('work-files', '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/f6.jpg', '17000000-0000-4000-8000-000000000006'),
  ('work-files', '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/d1.pdf', '17000000-0000-4000-8000-000000000001'),
  ('work-files', '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/f2.jpg', '17000000-0000-4000-8000-000000000002'),
  ('work-files', '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/orfao.jpg', '17000000-0000-4000-8000-000000000001'),
  ('work-files', '17000000-0000-4000-8000-000000000001/nao-e-uuid/x.jpg', '17000000-0000-4000-8000-000000000001'),
  ('work-files', '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/alvo.jpg', '17000000-0000-4000-8000-000000000001'),
  ('work-files', 'solto.jpg', '17000000-0000-4000-8000-000000000001');
SELECT is((SELECT file_size_limit FROM storage.buckets WHERE id = 'work-files'), 15728640::bigint, 'bucket size limit is 15 MB');
SELECT is((SELECT allowed_mime_types FROM storage.buckets WHERE id = 'work-files'), ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'], 'bucket mime allowlist');

SELECT is((SELECT count(*)::int FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relname IN ('work_diary_entries', 'work_files', 'work_phases') AND relrowsecurity), 3, 'RLS enabled on the 3 new tables');
SELECT is((SELECT count(*)::int FROM storage.buckets WHERE id = 'work-files' AND NOT public), 1, 'work-files bucket exists and is private');

-- Dono
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"17000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT lives_ok($$INSERT INTO public.work_diary_entries (owner_id, work_id, note)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'Concretagem')$$, 'owner inserts a diary entry');
SELECT is((SELECT count(*)::int FROM public.work_diary_entries), 4, 'owner sees all entries');
SELECT lives_ok($$INSERT INTO public.work_files (owner_id, work_id, kind, doc_type, title, storage_path, mime_type, size_bytes)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'document', 'art', 'ART',
  '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/art.pdf', 'application/pdf', 10)$$, 'owner inserts a document');
SELECT throws_ok($$INSERT INTO public.work_files (owner_id, work_id, kind, doc_type, title, storage_path, mime_type, size_bytes)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'document', 'art', 'Fora',
  '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000002/art.pdf', 'application/pdf', 10)$$,
  '23514', NULL, 'storage_path of another work is rejected');
SELECT throws_ok($$INSERT INTO public.work_files (owner_id, work_id, kind, title, storage_path, mime_type, size_bytes)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'document', 'Sem tipo',
  '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/a.pdf', 'application/pdf', 10)$$,
  '23514', NULL, 'document requires doc_type');
SELECT throws_ok($$INSERT INTO public.work_files (owner_id, work_id, kind, title, storage_path, mime_type, size_bytes)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'diary', 'Sem ref',
  '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/b.jpg', 'image/jpeg', 10)$$,
  '23514', NULL, 'diary file requires ref_id');
SELECT throws_ok($$INSERT INTO public.work_files (owner_id, work_id, kind, doc_type, ref_id, title, storage_path, mime_type, size_bytes)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'document', 'art', '37000000-0000-4000-8000-000000000001', 'Com ref',
  '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/c.pdf', 'application/pdf', 10)$$,
  '23514', NULL, 'document cannot have ref_id');
SELECT throws_ok($$INSERT INTO public.work_files (owner_id, work_id, kind, ref_id, title, storage_path, mime_type, size_bytes)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'diary', '37000000-0000-4000-8000-000000000009', 'Ref de outra obra',
  '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/e.jpg', 'image/jpeg', 10)$$,
  '23503', NULL, 'diary ref_id must belong to the same work (composite FK)');
SELECT throws_ok($$INSERT INTO public.work_files (owner_id, work_id, kind, doc_type, title, storage_path, mime_type, size_bytes)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'document', 'art', 'Grande',
  '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/g.pdf', 'application/pdf', 15728641)$$,
  '23514', NULL, 'file above 15 MB is rejected');
SELECT throws_ok($$INSERT INTO public.work_files (owner_id, work_id, kind, doc_type, title, storage_path, mime_type, size_bytes)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'document', 'art', 'Gif',
  '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/g.gif', 'image/gif', 10)$$,
  '23514', NULL, 'mime outside the allowlist is rejected');
SELECT throws_ok($$INSERT INTO public.work_files (owner_id, work_id, kind, doc_type, title, storage_path, mime_type, size_bytes)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'document', 'art', 'Duplicado',
  '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/d1.pdf', 'application/pdf', 10)$$,
  '23505', NULL, 'storage_path is unique');
SELECT lives_ok($$INSERT INTO public.work_phases (owner_id, work_id, name, planned_start, planned_end)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'Telhado', '2026-12-01', '2026-12-01')$$, 'owner inserts a phase (end = start is fine)');
SELECT throws_ok($$INSERT INTO public.work_phases (owner_id, work_id, name, planned_start, planned_end)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'Reboco', '2026-12-02', '2026-12-01')$$,
  '23514', NULL, 'planned_end before planned_start is rejected');
SELECT throws_ok($$INSERT INTO public.work_phases (owner_id, work_id, name, planned_start, planned_end)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'Fundação', '2026-12-01', '2026-12-02')$$,
  '23505', NULL, 'duplicate phase name in the same work is rejected');
SELECT is((SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'work-files'), 6, 'owner sees the objects of his folder (not the loose one)');
SELECT lives_ok($$INSERT INTO storage.objects (bucket_id, name, owner_id)
  VALUES ('work-files', '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/novo.pdf', '17000000-0000-4000-8000-000000000001')$$, 'owner uploads to his folder');
SELECT throws_ok($$INSERT INTO storage.objects (bucket_id, name, owner_id)
  VALUES ('work-files', '17000000-0000-4000-8000-000000000004/27000000-0000-4000-8000-000000000001/novo.pdf', '17000000-0000-4000-8000-000000000001')$$,
  '42501', NULL, 'owner cannot upload into another user folder');

-- Lançador
SELECT set_config('request.jwt.claims', '{"sub":"17000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.work_diary_entries), 0, 'launcher sees no entries before writing');
SELECT lives_ok($$INSERT INTO public.work_diary_entries (id, owner_id, work_id, note)
  VALUES ('37000000-0000-4000-8000-000000000002', '17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'Do lançador')$$,
  'launcher inserts his own entry with the owner as owner_id');
SELECT is((SELECT count(*)::int FROM public.work_diary_entries), 1, 'launcher sees only his own entry');
SELECT is((SELECT created_by FROM public.work_diary_entries), '17000000-0000-4000-8000-000000000002'::uuid, 'created_by is the launcher');
SELECT throws_ok($$INSERT INTO public.work_diary_entries (owner_id, work_id, note)
  VALUES ('17000000-0000-4000-8000-000000000002', '27000000-0000-4000-8000-000000000001', 'dono errado')$$,
  '23503', NULL, 'launcher cannot use himself as owner_id (composite FK)');
SELECT throws_ok($$INSERT INTO public.work_diary_entries (owner_id, work_id, note, created_by)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'autor falso', '17000000-0000-4000-8000-000000000001')$$,
  '42501', NULL, 'launcher cannot sign as someone else');
SELECT throws_ok($$INSERT INTO public.work_diary_entries (owner_id, work_id, note)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000002', 'obra alheia')$$,
  '42501', NULL, 'launcher cannot write in a work where he is not a member');
SELECT is_empty($$UPDATE public.work_diary_entries SET note = 'hack' WHERE id = '37000000-0000-4000-8000-000000000002' RETURNING id$$, 'launcher cannot update even his own entry');
SELECT is_empty($$DELETE FROM public.work_diary_entries WHERE id = '37000000-0000-4000-8000-000000000002' RETURNING id$$, 'launcher cannot delete even his own entry');
SELECT lives_ok($$INSERT INTO public.work_files (owner_id, work_id, kind, ref_id, title, storage_path, mime_type, size_bytes)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'diary', '37000000-0000-4000-8000-000000000002', 'Foto',
  '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/f2.jpg', 'image/jpeg', 10)$$,
  'launcher inserts a diary photo of his own entry');
SELECT is((SELECT count(*)::int FROM public.work_files), 1, 'launcher sees only his own file (not the other launcher photo nor the documents)');
SELECT throws_ok($$INSERT INTO public.work_files (owner_id, work_id, kind, ref_id, title, storage_path, mime_type, size_bytes)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'diary', '37000000-0000-4000-8000-000000000001', 'Em entrada do dono',
  '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/r1.jpg', 'image/jpeg', 10)$$,
  '42501', NULL, 'launcher cannot attach a photo to the owner entry');
SELECT throws_ok($$INSERT INTO public.work_files (owner_id, work_id, kind, ref_id, title, storage_path, mime_type, size_bytes)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'diary', '37000000-0000-4000-8000-000000000006', 'Em entrada de outro lançador',
  '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/r6.jpg', 'image/jpeg', 10)$$,
  '42501', NULL, 'launcher cannot attach a photo to another launcher entry');
SELECT throws_ok($$INSERT INTO public.work_files (owner_id, work_id, kind, ref_id, title, storage_path, mime_type, size_bytes)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'diary', '37000000-0000-4000-8000-000000000002', 'Caminho já usado',
  '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/d1.pdf', 'image/jpeg', 10)$$,
  '23505', NULL, 'launcher cannot claim the path of an existing file row');
SELECT throws_ok($$INSERT INTO public.work_files (owner_id, work_id, kind, doc_type, title, storage_path, mime_type, size_bytes)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'document', 'outro', 'Doc',
  '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/l.pdf', 'application/pdf', 10)$$,
  '42501', NULL, 'launcher cannot insert a document');
SELECT is_empty($$UPDATE public.work_files SET title = 'hack' RETURNING id$$, 'launcher cannot update files');
SELECT is_empty($$DELETE FROM public.work_files RETURNING id$$, 'launcher cannot delete files');
SELECT is((SELECT count(*)::int FROM public.work_phases), 0, 'launcher sees no phases');
SELECT throws_ok($$INSERT INTO public.work_phases (owner_id, work_id, name, planned_start, planned_end)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'Fase', '2026-12-01', '2026-12-02')$$,
  '42501', NULL, 'launcher cannot write phases');
-- Storage
SELECT is((SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'work-files'), 1, 'launcher reads only the object of his own photo');
SELECT lives_ok($$INSERT INTO storage.objects (bucket_id, name, owner_id)
  VALUES ('work-files', '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/x.jpg', '17000000-0000-4000-8000-000000000002')$$,
  'launcher uploads into the folder of a work where he is launcher');
SELECT throws_ok($$INSERT INTO storage.objects (bucket_id, name, owner_id)
  VALUES ('work-files', '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000002/x.jpg', '17000000-0000-4000-8000-000000000002')$$,
  '42501', NULL, 'launcher cannot upload into another work folder');
SELECT throws_ok($$INSERT INTO storage.objects (bucket_id, name, owner_id)
  VALUES ('work-files', '17000000-0000-4000-8000-000000000001/nao-e-uuid/y.jpg', '17000000-0000-4000-8000-000000000002')$$,
  '42501', NULL, 'launcher upload with a malformed folder is denied, not another error');
SELECT is((SELECT count(*)::int FROM storage.objects WHERE name IN ('17000000-0000-4000-8000-000000000001/nao-e-uuid/x.jpg', 'solto.jpg')), 0, 'malformed paths return no rows (no cast error)');
-- Ataque: linha própria apontando para objeto alheio sem linha (alvo.jpg) não o torna legível
SELECT lives_ok($$INSERT INTO public.work_files (owner_id, work_id, kind, ref_id, title, storage_path, mime_type, size_bytes)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'diary', '37000000-0000-4000-8000-000000000002', 'Aponta p/ alvo',
  '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/alvo.jpg', 'image/jpeg', 10)$$,
  'launcher can create a row for a path that has no row yet');
SELECT is((SELECT count(*)::int FROM storage.objects WHERE name LIKE '%/alvo.jpg'), 0, 'that row does not make the object of someone else readable');
SELECT is((SELECT count(*)::int FROM storage.objects WHERE name LIKE '%/f2.jpg'), 1, 'control: launcher still reads the object he uploaded');

-- Acompanhante
SELECT set_config('request.jwt.claims', '{"sub":"17000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.work_diary_entries), 4, 'viewer sees all entries of the work');
SELECT is((SELECT count(*)::int FROM public.work_files WHERE kind = 'document'), 2, 'viewer reads documents');
SELECT is((SELECT count(*)::int FROM public.work_files WHERE kind = 'diary'), 3, 'viewer reads diary files of everyone');
SELECT is((SELECT count(*)::int FROM public.work_phases), 3, 'viewer sees all phases');
SELECT is((SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'work-files'), 4,
  'viewer reads objects that have a work_files row (f6, f2, d1, alvo) and not the orphan or the malformed ones');
SELECT is((SELECT count(*)::int FROM storage.objects WHERE name LIKE '%/orfao.jpg'), 0, 'viewer cannot read an object without a work_files row');
SELECT throws_ok($$INSERT INTO public.work_diary_entries (owner_id, work_id, note)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'x')$$, '42501', NULL, 'viewer cannot write entries');
SELECT throws_ok($$INSERT INTO public.work_phases (owner_id, work_id, name, planned_start, planned_end)
  VALUES ('17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'Fase', '2026-12-01', '2026-12-02')$$, '42501', NULL, 'viewer cannot write phases');
SELECT throws_ok($$INSERT INTO storage.objects (bucket_id, name, owner_id)
  VALUES ('work-files', '17000000-0000-4000-8000-000000000001/27000000-0000-4000-8000-000000000001/v.jpg', '17000000-0000-4000-8000-000000000003')$$, '42501', NULL, 'viewer cannot upload');

-- Estranho
SELECT set_config('request.jwt.claims', '{"sub":"17000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.work_diary_entries), 0, 'stranger sees no entries');
SELECT is((SELECT count(*)::int FROM public.work_files), 0, 'stranger sees no files');
SELECT is((SELECT count(*)::int FROM public.work_phases), 0, 'stranger sees no phases');
SELECT is((SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'work-files'), 0, 'stranger sees no objects');

SELECT * FROM finish();
ROLLBACK;
