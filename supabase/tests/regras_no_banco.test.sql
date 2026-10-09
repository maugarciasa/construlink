BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES ('14000000-0000-4000-8000-0000000000a1', 'regras-dono@construlink.test');
INSERT INTO public.works (id, owner_id, name) VALUES
  ('24000000-0000-4000-8000-0000000000a1', '14000000-0000-4000-8000-0000000000a1', 'Ativa'),
  ('24000000-0000-4000-8000-0000000000a2', '14000000-0000-4000-8000-0000000000a1', 'Arquivada');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('34000000-0000-4000-8000-0000000000a1', '14000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-0000000000a1', 'Materiais', 'material', 0),
  ('34000000-0000-4000-8000-0000000000a2', '14000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-0000000000a2', 'Materiais', 'material', 0);
INSERT INTO public.expenses (id, owner_id, work_id, category_id, amount_cents, description) VALUES
  ('44000000-0000-4000-8000-0000000000a1', '14000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-0000000000a1', '34000000-0000-4000-8000-0000000000a1', 100, 'na ativa'),
  ('44000000-0000-4000-8000-0000000000a2', '14000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-0000000000a2', '34000000-0000-4000-8000-0000000000a2', 100, 'na arquivada');
UPDATE public.works SET status = 'archived' WHERE id = '24000000-0000-4000-8000-0000000000a2';

SELECT is((SELECT file_size_limit FROM storage.buckets WHERE id = 'receipts'), 15728640::bigint, 'bucket receipts limita a 15 MiB');
SELECT is((SELECT allowed_mime_types FROM storage.buckets WHERE id = 'receipts'),
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'], 'bucket receipts aceita só os formatos do app');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"14000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);

SELECT throws_ok($$UPDATE public.expenses SET work_id = '24000000-0000-4000-8000-0000000000a2', category_id = '34000000-0000-4000-8000-0000000000a2' WHERE id = '44000000-0000-4000-8000-0000000000a1'$$,
  'P0001', 'Obra arquivada. Reative para lançar despesas.', 'edição não move despesa para obra arquivada');
SELECT lives_ok($$UPDATE public.expenses SET work_id = work_id, description = 'corrigida' WHERE id = '44000000-0000-4000-8000-0000000000a2'$$,
  'despesa que já está em obra arquivada continua editável');

SELECT throws_ok($$INSERT INTO public.receipts (owner_id, expense_id, storage_path, mime_type, size_bytes) VALUES ('14000000-0000-4000-8000-0000000000a1', '44000000-0000-4000-8000-0000000000a1', '14000000-0000-4000-8000-0000000000a1/44000000-0000-4000-8000-0000000000a1/x.svg', 'image/svg+xml', 1)$$,
  '23514', NULL, 'nota recusa formato fora da lista');
SELECT throws_ok($$INSERT INTO public.receipts (owner_id, expense_id, storage_path, mime_type, size_bytes) VALUES ('14000000-0000-4000-8000-0000000000a1', '44000000-0000-4000-8000-0000000000a1', 'outro-dono/outra-despesa/x.png', 'image/png', 1)$$,
  '23514', NULL, 'nota recusa caminho fora da pasta do dono e da despesa');
SELECT lives_ok($$INSERT INTO public.receipts (owner_id, expense_id, storage_path, mime_type, size_bytes) VALUES ('14000000-0000-4000-8000-0000000000a1', '44000000-0000-4000-8000-0000000000a1', '14000000-0000-4000-8000-0000000000a1/44000000-0000-4000-8000-0000000000a1/x.png', 'image/png', 1)$$,
  'nota no formato que o app grava é aceita');

SELECT * FROM finish();
ROLLBACK;
