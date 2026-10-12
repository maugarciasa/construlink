BEGIN;
SELECT plan(9);

-- 4a..01 dono, 4a..02 outra pessoa; 5a..01/02 obras
INSERT INTO auth.users (id, email) VALUES
  ('4a000000-0000-4000-8000-000000000001', 'dono@indices.test'),
  ('4a000000-0000-4000-8000-000000000002', 'outro@indices.test');
INSERT INTO public.works (id, owner_id, name) VALUES
  ('5a000000-0000-4000-8000-000000000001', '4a000000-0000-4000-8000-000000000001', 'Obra A'),
  ('5a000000-0000-4000-8000-000000000002', '4a000000-0000-4000-8000-000000000002', 'Obra B');

-- Índices com a coluna da obra, do dono ou do autor na frente (cascade e RLS dependem deles).
SELECT has_index('public', 'work_stock_moves', 'work_stock_moves_work_idx', ARRAY['work_id', 'moved_on'], 'estoque indexa a obra');
SELECT has_index('public', 'work_quote_offers', 'work_quote_offers_work_idx', 'work_id', 'propostas indexam a obra');
SELECT has_index('public', 'expense_creation_requests', 'expense_creation_requests_work_idx', 'work_id', 'chaves de criação indexam a obra');
SELECT has_index('public', 'works', 'works_owner_idx', 'owner_id', 'obras indexam o dono');
SELECT is((SELECT count(*)::int FROM pg_indexes WHERE schemaname = 'public'
  AND indexname IN ('expenses_created_by_only_idx', 'work_diary_entries_created_by_idx', 'work_files_created_by_idx')), 3,
  'created_by indexado nas três tabelas que o usam');

-- A purga apaga só as chaves antigas de quem chama.
INSERT INTO public.expense_creation_requests (owner_id, creation_key, work_id, payload, created_at) VALUES
  ('4a000000-0000-4000-8000-000000000001', '6a000000-0000-4000-8000-000000000001', '5a000000-0000-4000-8000-000000000001', '[]', now() - interval '100 days'),
  ('4a000000-0000-4000-8000-000000000001', '6a000000-0000-4000-8000-000000000002', '5a000000-0000-4000-8000-000000000001', '[]', now() - interval '10 days'),
  ('4a000000-0000-4000-8000-000000000002', '6a000000-0000-4000-8000-000000000003', '5a000000-0000-4000-8000-000000000002', '[]', now() - interval '100 days');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"4a000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT lives_ok($$SELECT app_private.purge_expense_creation_requests()$$, 'o dono executa a purga');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.expense_creation_requests WHERE creation_key = '6a000000-0000-4000-8000-000000000001'), 0, 'chave de 100 dias do dono some');
SELECT is((SELECT count(*)::int FROM public.expense_creation_requests WHERE creation_key = '6a000000-0000-4000-8000-000000000002'), 1, 'chave de 10 dias do dono fica');
SELECT is((SELECT count(*)::int FROM public.expense_creation_requests WHERE creation_key = '6a000000-0000-4000-8000-000000000003'), 1, 'chave antiga de outra pessoa fica');

SELECT * FROM finish();
ROLLBACK;
