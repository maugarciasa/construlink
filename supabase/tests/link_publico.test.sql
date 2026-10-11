-- supabase/tests/link_publico.test.sql
BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('15000000-0000-4000-8000-000000000001', 'dono@link.test'),
  ('15000000-0000-4000-8000-000000000002', 'estranho@link.test');
INSERT INTO public.works (id, owner_id, name, expected_end_on) VALUES
  ('25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000001', 'Casa do lago', '2027-03-01');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('35000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', 'Fundação', 'material', 0);
INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description, counterparty, notes, paid, due_on) VALUES
  ('15000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000001', 10000, 'SEGREDO-DESCRICAO', 'SEGREDO-FORNECEDOR', 'SEGREDO-NOTA', true, NULL),
  ('15000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000001', 3000, 'a prazo', NULL, NULL, false, '2026-12-01');
INSERT INTO public.budget_items (owner_id, work_id, category_id, planned_cents) VALUES
  ('15000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000001', 50000);
INSERT INTO public.work_public_links (token, work_id, owner_id, title, show_budget, expires_at) VALUES
  ('a5000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000001', 'Família', false, NULL),
  ('a5000000-0000-4000-8000-000000000002', '25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000001', 'Sócios', true, NULL),
  ('a5000000-0000-4000-8000-000000000003', '25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000001', 'Vencido', true, now() - interval '1 minute');

SELECT ok(has_function_privilege('anon', 'public.get_public_summary(uuid)', 'execute'), 'anon can execute get_public_summary');
SELECT ok((SELECT p.prosecdef AND p.proconfig @> ARRAY['search_path=""'] FROM pg_proc p WHERE p.oid = 'public.get_public_summary(uuid)'::regprocedure), 'definer with empty search_path');
SELECT ok(NOT has_table_privilege('anon', 'public.work_public_links', 'select'), 'anon cannot select the links table');
SELECT ok(NOT has_table_privilege('anon', 'public.expenses', 'select'), 'anon cannot select expenses');

SET LOCAL ROLE anon;
SELECT is(public.get_public_summary('a5000000-0000-4000-8000-000000000099'), NULL::jsonb, 'unknown token returns null');
SELECT is(public.get_public_summary('a5000000-0000-4000-8000-000000000003'), NULL::jsonb, 'expired token returns null');
SELECT is(
  (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(public.get_public_summary('a5000000-0000-4000-8000-000000000001')) k),
  ARRAY['categories','expectedEndOn','status','title','totals','workName'],
  'family link: exactly these keys, no budget');
SELECT is(public.get_public_summary('a5000000-0000-4000-8000-000000000001') -> 'totals',
  '{"spentCents":13000,"paidCents":10000,"pendingCents":3000}'::jsonb, 'totals');
SELECT is(public.get_public_summary('a5000000-0000-4000-8000-000000000001') -> 'categories',
  '[{"name":"Fundação","spentCents":13000}]'::jsonb, 'categories without planned when budget is off');
SELECT is(public.get_public_summary('a5000000-0000-4000-8000-000000000002') -> 'budget', '{"plannedCents":50000}'::jsonb, 'partners link shows the budget');
SELECT is(public.get_public_summary('a5000000-0000-4000-8000-000000000002') -> 'categories',
  '[{"name":"Fundação","spentCents":13000,"plannedCents":50000}]'::jsonb, 'categories with planned when budget is on');
SELECT ok(public.get_public_summary('a5000000-0000-4000-8000-000000000002')::text NOT LIKE '%SEGREDO%', 'no description, counterparty or notes leak');
SELECT throws_ok($$SELECT * FROM public.work_public_links$$, '42501', NULL, 'anon cannot read links directly');
RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"15000000-0000-4000-8000-000000000002","role":"authenticated"}';
SELECT is((SELECT count(*)::int FROM public.work_public_links), 0, 'a stranger does not see the owner links');
SET LOCAL request.jwt.claims = '{"sub":"15000000-0000-4000-8000-000000000001","role":"authenticated"}';
SELECT is((SELECT count(*)::int FROM public.work_public_links), 3, 'the owner sees his links');

-- usuário B não cria link para obra do dono A
SET LOCAL request.jwt.claims = '{"sub":"15000000-0000-4000-8000-000000000002","role":"authenticated"}';
SELECT throws_ok($$INSERT INTO public.work_public_links (work_id, owner_id) VALUES ('25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000002')$$,
  '23503', NULL, 'a stranger cannot create a link for the owner work');
-- dono revoga o link
SET LOCAL request.jwt.claims = '{"sub":"15000000-0000-4000-8000-000000000001","role":"authenticated"}';
DELETE FROM public.work_public_links WHERE token = 'a5000000-0000-4000-8000-000000000001';
SELECT is((SELECT count(*)::int FROM public.work_public_links), 2, 'owner deleted his link');
RESET ROLE;
SELECT is(public.get_public_summary('a5000000-0000-4000-8000-000000000001'), NULL::jsonb, 'revoked token returns null');

-- chaves conforme interruptores
INSERT INTO public.work_public_links (token, work_id, owner_id, show_totals, show_categories) VALUES
  ('a5000000-0000-4000-8000-000000000004', '25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000001', false, true),
  ('a5000000-0000-4000-8000-000000000005', '25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000001', true, false);
SELECT ok(NOT (public.get_public_summary('a5000000-0000-4000-8000-000000000004') ? 'totals'), 'show_totals=false: no totals key');
SELECT ok(NOT (public.get_public_summary('a5000000-0000-4000-8000-000000000005') ? 'categories'), 'show_categories=false: no categories key');

-- andamento: percentual da entrada de diário mais recente que tem percentual; a nota nunca sai
INSERT INTO public.work_diary_entries (owner_id, work_id, entry_on, note, progress_pct) VALUES
  ('15000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', '2026-10-01', 'SEGREDO-DIARIO metade', 50),
  ('15000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', '2026-10-05', 'SEGREDO-DIARIO avanço', 65),
  ('15000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', '2026-10-08', 'SEGREDO-DIARIO sem percentual', NULL);
INSERT INTO public.work_public_links (token, work_id, owner_id, show_progress) VALUES
  ('a5000000-0000-4000-8000-000000000006', '25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000001', true),
  ('a5000000-0000-4000-8000-000000000007', '25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000001', false);
SELECT is((SELECT show_progress FROM public.work_public_links WHERE token = 'a5000000-0000-4000-8000-000000000004'), true, 'show_progress is on by default');
SET LOCAL ROLE anon;
SELECT is(public.get_public_summary('a5000000-0000-4000-8000-000000000006') -> 'progress',
  '{"percent":65,"asOf":"2026-10-05"}'::jsonb, 'progress comes from the latest diary entry with a percent');
SELECT ok(NOT (public.get_public_summary('a5000000-0000-4000-8000-000000000007') ? 'progress'), 'show_progress=false: no progress key');
SELECT ok(public.get_public_summary('a5000000-0000-4000-8000-000000000006')::text NOT LIKE '%SEGREDO-DIARIO%', 'no diary note leaks');
RESET ROLE;

-- categorias ordenadas por position (nome 'Aaa' tem position maior)
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('35000000-0000-4000-8000-000000000002', '15000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', 'Aaa', 'material', 9);
SELECT is((SELECT jsonb_agg(c ->> 'name') FROM jsonb_array_elements(public.get_public_summary('a5000000-0000-4000-8000-000000000002') -> 'categories') c),
  '["Fundação","Aaa"]'::jsonb, 'categories ordered by position');

-- obra arquivada
UPDATE public.works SET status = 'archived' WHERE id = '25000000-0000-4000-8000-000000000001';
SELECT is(public.get_public_summary('a5000000-0000-4000-8000-000000000002') ->> 'status', 'archived', 'archived work keeps status archived');

-- cascade
DELETE FROM public.works WHERE id = '25000000-0000-4000-8000-000000000001';
SELECT is((SELECT count(*)::int FROM public.work_public_links), 0, 'deleting the work removes its links');
SELECT is(public.get_public_summary('a5000000-0000-4000-8000-000000000002'), NULL::jsonb, 'token of deleted work returns null');

SELECT * FROM finish();
ROLLBACK;
