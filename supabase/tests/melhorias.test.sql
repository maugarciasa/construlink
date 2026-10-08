BEGIN;
SELECT no_plan();

-- 12..01 dono, 12..02 membro (convidado), 12..03 estranho
INSERT INTO auth.users (id, email) VALUES
  ('12000000-0000-4000-8000-000000000001', 'dono@construlink.test'),
  ('12000000-0000-4000-8000-000000000002', 'membro@construlink.test'),
  ('12000000-0000-4000-8000-000000000003', 'estranho@construlink.test');

INSERT INTO public.works (id, owner_id, name) VALUES
  ('22000000-0000-4000-8000-000000000001', '12000000-0000-4000-8000-000000000001', 'Obra compartilhada'),
  ('22000000-0000-4000-8000-000000000003', '12000000-0000-4000-8000-000000000003', 'Obra do estranho');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('32000000-0000-4000-8000-000000000001', '12000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001', 'Materiais', 'material', 0),
  ('32000000-0000-4000-8000-000000000003', '12000000-0000-4000-8000-000000000003', '22000000-0000-4000-8000-000000000003', 'Materiais', 'material', 0);
INSERT INTO public.expenses (id, owner_id, work_id, category_id, occurred_on, amount_cents, description, paid, due_on) VALUES
  ('42000000-0000-4000-8000-000000000001', '12000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001', '32000000-0000-4000-8000-000000000001', '2026-09-10', 10000, 'Cimento', true, NULL),
  ('42000000-0000-4000-8000-000000000002', '12000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001', '32000000-0000-4000-8000-000000000001', '2026-09-15', 3000, 'Areia a prazo', false, '2026-10-15');
INSERT INTO public.budget_items (owner_id, work_id, category_id, planned_cents) VALUES
  ('12000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001', '32000000-0000-4000-8000-000000000001', 50000);
INSERT INTO public.receipts (owner_id, expense_id, storage_path, mime_type, size_bytes) VALUES
  ('12000000-0000-4000-8000-000000000001', '42000000-0000-4000-8000-000000000001',
   '12000000-0000-4000-8000-000000000001/42000000-0000-4000-8000-000000000001/nota.jpg', 'image/jpeg', 10);
INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES
  ('receipts', '12000000-0000-4000-8000-000000000001/42000000-0000-4000-8000-000000000001/nota.jpg', '12000000-0000-4000-8000-000000000001');
INSERT INTO public.professional_agreements (id, owner_id, work_id, name, agreed_cents, kind) VALUES
  ('52000000-0000-4000-8000-000000000001', '12000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001', 'Pedreiro João', 900000, 'empreitada');
INSERT INTO public.work_invites (token, work_id, owner_id, expires_at) VALUES
  ('62000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001', '12000000-0000-4000-8000-000000000001', now() + interval '7 days'),
  ('62000000-0000-4000-8000-000000000002', '22000000-0000-4000-8000-000000000001', '12000000-0000-4000-8000-000000000001', now() - interval '1 minute');

-- Estrutura
SELECT is((SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity), 0, 'every public table has RLS enabled');
SELECT ok((SELECT bool_and(c.relrowsecurity) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname IN ('professional_agreements', 'work_members', 'work_invites')), 'new tables have RLS enabled');
SELECT has_column('public', 'works', 'expected_end_on', 'works.expected_end_on exists');
SELECT col_default_is('public', 'expenses', 'paid', 'true', 'expenses.paid defaults to true');
SELECT has_index('public', 'expenses', 'expenses_work_paid_due_idx', ARRAY['work_id', 'paid', 'due_on'], 'index on (work_id, paid, due_on)');
SELECT ok((SELECT p.prosecdef FROM pg_proc p WHERE p.oid = 'public.accept_work_invite(uuid)'::regprocedure), 'accept_work_invite is security definer');
SELECT ok((SELECT p.proconfig @> ARRAY['search_path=""'] FROM pg_proc p WHERE p.oid = 'public.accept_work_invite(uuid)'::regprocedure), 'accept_work_invite pins empty search_path');
SELECT ok(NOT has_function_privilege('anon', 'public.accept_work_invite(uuid)', 'execute'), 'anon cannot execute accept_work_invite');
SELECT ok(has_function_privilege('authenticated', 'public.accept_work_invite(uuid)', 'execute'), 'authenticated can execute accept_work_invite');

-- Checks de pago/vencimento e parcelas
SELECT throws_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description, paid)
  VALUES ('12000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001', '32000000-0000-4000-8000-000000000001', 100, 'x', false)$$,
  '23514', NULL, 'unpaid expense requires due_on');
SELECT throws_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description, installment_group, installment_number, installment_count)
  VALUES ('12000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001', '32000000-0000-4000-8000-000000000001', 100, 'x', gen_random_uuid(), 4, 3)$$,
  '23514', NULL, 'installment number cannot exceed count');
SELECT lives_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description, paid, due_on, installment_group, installment_number, installment_count)
  VALUES ('12000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001', '32000000-0000-4000-8000-000000000001', 1, 'parcela', false, '2026-11-15', gen_random_uuid(), 2, 3)$$,
  'coherent installment accepted');
DELETE FROM public.expenses WHERE description = 'parcela';
SELECT throws_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description, installment_group)
  VALUES ('12000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001', '32000000-0000-4000-8000-000000000001', 100, 'x', gen_random_uuid())$$,
  '23514', NULL, 'installment group requires number and count');
SELECT throws_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description, installment_group, installment_number)
  VALUES ('12000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001', '32000000-0000-4000-8000-000000000001', 100, 'x', gen_random_uuid(), 1)$$,
  '23514', NULL, 'installment number requires count');
SELECT throws_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description, installment_number, installment_count)
  VALUES ('12000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001', '32000000-0000-4000-8000-000000000001', 100, 'x', 1, 2)$$,
  '23514', NULL, 'installment number and count require group');
SELECT lives_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description, installment_group, installment_number, installment_count)
  VALUES ('12000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001', '32000000-0000-4000-8000-000000000001', 1, 'parcela', NULL, NULL, NULL)$$,
  'expense without installment fields accepted');
DELETE FROM public.expenses WHERE description = 'parcela';
SELECT throws_ok($$INSERT INTO public.professional_agreements (owner_id, work_id, name, agreed_cents, kind)
  VALUES ('12000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001', 'Outro', 100, 'mensal')$$,
  '23514', NULL, 'agreement kind is diaria or empreitada');

-- Dono
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '12000000-0000-4000-8000-000000000001';

SELECT is((SELECT spent_cents FROM public.work_category_totals WHERE category_id = '32000000-0000-4000-8000-000000000001'), 13000::bigint, 'spent still sums paid and pending');
SELECT is((SELECT paid_cents FROM public.work_category_totals WHERE category_id = '32000000-0000-4000-8000-000000000001'), 10000::bigint, 'category paid_cents');
SELECT is((SELECT pending_cents FROM public.work_category_totals WHERE category_id = '32000000-0000-4000-8000-000000000001'), 3000::bigint, 'category pending_cents');
SELECT is((SELECT planned_cents FROM public.work_category_totals WHERE category_id = '32000000-0000-4000-8000-000000000001'), 50000::bigint, 'category planned unchanged');
SELECT is((SELECT spent_cents FROM public.work_month_totals WHERE work_id = '22000000-0000-4000-8000-000000000001' AND month = '2026-09-01'), 13000::bigint, 'month spent sums all');
SELECT is((SELECT paid_cents FROM public.work_month_totals WHERE work_id = '22000000-0000-4000-8000-000000000001' AND month = '2026-09-01'), 10000::bigint, 'month paid_cents');
SELECT is((SELECT pending_cents FROM public.work_month_totals WHERE work_id = '22000000-0000-4000-8000-000000000001' AND month = '2026-09-01'), 3000::bigint, 'month pending_cents');
SELECT is((SELECT expense_count FROM public.work_month_totals WHERE work_id = '22000000-0000-4000-8000-000000000001' AND month = '2026-09-01'), 2, 'month expense_count');

SELECT lives_ok($$UPDATE public.professional_agreements SET agreed_cents = 950000 WHERE id = '52000000-0000-4000-8000-000000000001'$$, 'owner edits agreement');
SELECT is((SELECT agreed_cents FROM public.professional_agreements WHERE id = '52000000-0000-4000-8000-000000000001'), 950000::bigint, 'owner sees agreement update');
SELECT lives_ok($$INSERT INTO public.work_invites (work_id) VALUES ('22000000-0000-4000-8000-000000000001')$$, 'owner creates invite');
SELECT is((SELECT count(*)::int FROM public.work_invites WHERE work_id = '22000000-0000-4000-8000-000000000001'), 3, 'owner sees work invites');
SELECT throws_ok($$INSERT INTO public.work_invites (work_id) VALUES ('22000000-0000-4000-8000-000000000003')$$,
  '23503', NULL, 'owner cannot create invite for another work');
SELECT throws_ok($$INSERT INTO public.professional_agreements (work_id, name, agreed_cents, kind)
  VALUES ('22000000-0000-4000-8000-000000000003', 'X', 1, 'diaria')$$, '23503', NULL, 'owner cannot create agreement in another work');

-- Anônimo e sem sessão não aceitam convite
RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT public.accept_work_invite('62000000-0000-4000-8000-000000000001')$$, '42501', NULL, 'anon cannot accept invite');
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '';
SELECT throws_ok($$SELECT public.accept_work_invite('62000000-0000-4000-8000-000000000001')$$, NULL, 'Faça login para aceitar o convite.', 'invite requires session');

-- Membro antes de aceitar: não vê nada
SET LOCAL "request.jwt.claim.sub" = '12000000-0000-4000-8000-000000000002';
SELECT is((SELECT count(*)::int FROM public.works WHERE id = '22000000-0000-4000-8000-000000000001'), 0, 'not-yet-member sees no work');
SELECT is((SELECT count(*)::int FROM public.work_invites), 0, 'invitee cannot read invites');
SELECT throws_ok($$SELECT public.accept_work_invite('62000000-0000-4000-8000-000000000002')$$, NULL, 'Convite expirado.', 'expired invite rejected');
SELECT throws_ok($$SELECT public.accept_work_invite('62000000-0000-4000-8000-0000000000ff')$$, NULL, 'Convite não encontrado.', 'unknown invite rejected');
SELECT is(public.accept_work_invite('62000000-0000-4000-8000-000000000001'), '22000000-0000-4000-8000-000000000001'::uuid, 'invite accepted returns work_id');
SELECT throws_ok($$SELECT public.accept_work_invite('62000000-0000-4000-8000-000000000001')$$, NULL, 'Convite já foi usado.', 'invite cannot be reused');

-- Membro: lê tudo da obra
SELECT is((SELECT count(*)::int FROM public.works WHERE id = '22000000-0000-4000-8000-000000000001'), 1, 'member sees work');
SELECT is((SELECT count(*)::int FROM public.categories WHERE work_id = '22000000-0000-4000-8000-000000000001'), 1, 'member sees categories');
SELECT is((SELECT count(*)::int FROM public.expenses WHERE work_id = '22000000-0000-4000-8000-000000000001'), 2, 'member sees expenses');
SELECT is((SELECT count(*)::int FROM public.budget_items WHERE work_id = '22000000-0000-4000-8000-000000000001'), 1, 'member sees budget items');
SELECT is((SELECT count(*)::int FROM public.receipts), 1, 'member sees receipts');
SELECT is((SELECT count(*)::int FROM public.professional_agreements), 1, 'member sees agreements');
SELECT is((SELECT pending_cents FROM public.work_category_totals WHERE category_id = '32000000-0000-4000-8000-000000000001'), 3000::bigint, 'member sees totals');
SELECT is((SELECT count(*)::int FROM public.work_members WHERE work_id = '22000000-0000-4000-8000-000000000001'), 1, 'member sees own membership');
SELECT is((SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'receipts'), 1, 'member reads receipt object');
SELECT is((SELECT count(*)::int FROM public.works WHERE id = '22000000-0000-4000-8000-000000000003'), 0, 'member does not see unrelated work');

-- Membro: não escreve nada
SELECT throws_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description)
  VALUES ('12000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001', '32000000-0000-4000-8000-000000000001', 100, 'x')$$,
  '42501', NULL, 'member cannot insert expense');
SELECT throws_ok($$INSERT INTO public.professional_agreements (owner_id, work_id, name, agreed_cents, kind)
  VALUES ('12000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001', 'Y', 1, 'diaria')$$,
  '42501', NULL, 'member cannot insert agreement');
SELECT throws_ok($$INSERT INTO public.work_members (work_id, user_id) VALUES ('22000000-0000-4000-8000-000000000001', '12000000-0000-4000-8000-000000000003')$$,
  '42501', NULL, 'member cannot add members');
SELECT throws_ok($$INSERT INTO public.work_invites (work_id, owner_id) VALUES ('22000000-0000-4000-8000-000000000001', '12000000-0000-4000-8000-000000000001')$$,
  '42501', NULL, 'member cannot create invites');
SELECT throws_ok($$INSERT INTO storage.objects (bucket_id, name) VALUES ('receipts', '12000000-0000-4000-8000-000000000001/42000000-0000-4000-8000-000000000001/y.jpg')$$,
  '42501', NULL, 'member cannot upload receipt object');
SELECT is_empty($$UPDATE public.expenses SET amount_cents = 1 WHERE work_id = '22000000-0000-4000-8000-000000000001' RETURNING id$$, 'member cannot update expenses');
SELECT is_empty($$UPDATE public.works SET name = 'x' WHERE id = '22000000-0000-4000-8000-000000000001' RETURNING id$$, 'member cannot update work');
SELECT is_empty($$UPDATE public.professional_agreements SET agreed_cents = 1 RETURNING id$$, 'member cannot update agreements');
SELECT is_empty($$DELETE FROM public.expenses WHERE work_id = '22000000-0000-4000-8000-000000000001' RETURNING id$$, 'member cannot delete expenses');
SELECT is_empty($$DELETE FROM public.categories WHERE work_id = '22000000-0000-4000-8000-000000000001' RETURNING id$$, 'member cannot delete categories');
SELECT is_empty($$DELETE FROM public.budget_items RETURNING id$$, 'member cannot delete budget items');
SELECT is_empty($$DELETE FROM public.receipts RETURNING id$$, 'member cannot delete receipts');
SELECT is_empty($$DELETE FROM public.work_members RETURNING work_id$$, 'member cannot delete memberships');
-- storage.protect_delete bloqueia DELETE direto para qualquer papel; a escrita é testada via UPDATE.
SELECT is_empty($$UPDATE storage.objects SET name = name || 'x' WHERE bucket_id = 'receipts' RETURNING id$$, 'member cannot update receipt object');

-- Estranho: não vê nada
SET LOCAL "request.jwt.claim.sub" = '12000000-0000-4000-8000-000000000003';
SELECT is((SELECT count(*)::int FROM public.works WHERE id = '22000000-0000-4000-8000-000000000001'), 0, 'stranger sees no work');
SELECT is((SELECT count(*)::int FROM public.expenses WHERE work_id = '22000000-0000-4000-8000-000000000001'), 0, 'stranger sees no expenses');
SELECT is((SELECT count(*)::int FROM public.receipts), 0, 'stranger sees no receipts');
SELECT is((SELECT count(*)::int FROM public.professional_agreements), 0, 'stranger sees no agreements');
SELECT is((SELECT count(*)::int FROM public.work_members), 0, 'stranger sees no memberships');
SELECT is((SELECT count(*)::int FROM public.work_invites), 0, 'stranger sees no invites');
SELECT is((SELECT count(*)::int FROM public.work_category_totals WHERE work_id = '22000000-0000-4000-8000-000000000001'), 0, 'stranger sees no totals');
SELECT is((SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'receipts'), 0, 'stranger reads no receipt object');

-- Dono vê e remove o membro
SET LOCAL "request.jwt.claim.sub" = '12000000-0000-4000-8000-000000000001';
SELECT is((SELECT count(*)::int FROM public.work_members WHERE work_id = '22000000-0000-4000-8000-000000000001'), 1, 'owner sees members');
SELECT is((SELECT accepted_by FROM public.work_invites WHERE token = '62000000-0000-4000-8000-000000000001'), '12000000-0000-4000-8000-000000000002'::uuid, 'invite marked accepted');
DELETE FROM public.work_members WHERE work_id = '22000000-0000-4000-8000-000000000001';
SET LOCAL "request.jwt.claim.sub" = '12000000-0000-4000-8000-000000000002';
SELECT is((SELECT count(*)::int FROM public.works WHERE id = '22000000-0000-4000-8000-000000000001'), 0, 'removed member loses access');

SELECT * FROM finish();
ROLLBACK;
