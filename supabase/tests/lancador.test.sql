BEGIN;
SELECT no_plan();

-- 16..01 dono, 16..02 lançador (em duas obras), 16..03 acompanhante, 16..04 estranho,
-- 16..05 dono da segunda obra, 16..06 lançador que será apagado
INSERT INTO auth.users (id, email) VALUES
  ('16000000-0000-4000-8000-000000000001', 'dono@lancador.test'),
  ('16000000-0000-4000-8000-000000000002', 'lancador@lancador.test'),
  ('16000000-0000-4000-8000-000000000003', 'acomp@lancador.test'),
  ('16000000-0000-4000-8000-000000000004', 'estranho@lancador.test'),
  ('16000000-0000-4000-8000-000000000005', 'dono2@lancador.test'),
  ('16000000-0000-4000-8000-000000000006', 'lancador2@lancador.test');
-- 26..01 obra do dono (a do teste), 26..02 obra do dono2, 26..03 segunda obra do dono
INSERT INTO public.works (id, owner_id, name) VALUES
  ('26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001', 'Obra'),
  ('26000000-0000-4000-8000-000000000002', '16000000-0000-4000-8000-000000000005', 'Obra do dono2'),
  ('26000000-0000-4000-8000-000000000003', '16000000-0000-4000-8000-000000000001', 'Segunda obra do dono');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('36000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000001', 'Materiais', 'material', 0),
  ('36000000-0000-4000-8000-000000000002', '16000000-0000-4000-8000-000000000005', '26000000-0000-4000-8000-000000000002', 'Materiais', 'material', 0),
  ('36000000-0000-4000-8000-000000000003', '16000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000003', 'Materiais', 'material', 0),
  ('36000000-0000-4000-8000-000000000004', '16000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000001', 'Sem orçamento', 'other', 1);
INSERT INTO public.work_members (work_id, user_id, role) VALUES
  ('26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000002', 'launcher'),
  ('26000000-0000-4000-8000-000000000002', '16000000-0000-4000-8000-000000000002', 'launcher'),
  ('26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000003', 'viewer'),
  ('26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000006', 'launcher');
INSERT INTO public.expenses (id, owner_id, work_id, category_id, amount_cents, description, created_by) VALUES
  ('46000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000001', '36000000-0000-4000-8000-000000000001', 10000, 'Do dono', '16000000-0000-4000-8000-000000000001'),
  ('46000000-0000-4000-8000-000000000009', '16000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000001', '36000000-0000-4000-8000-000000000001', 700, 'Do lancador2', '16000000-0000-4000-8000-000000000006');
INSERT INTO public.budget_items (owner_id, work_id, category_id, planned_cents) VALUES
  ('16000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000001', '36000000-0000-4000-8000-000000000001', 50000);
INSERT INTO public.professional_agreements (owner_id, work_id, name, agreed_cents, kind) VALUES
  ('16000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000001', 'Pedreiro', 900000, 'empreitada');
-- Foto da nota do dono + objetos no Storage (um de nota do dono, dois com caminho malformado)
INSERT INTO public.receipts (owner_id, expense_id, storage_path, mime_type, size_bytes) VALUES
  ('16000000-0000-4000-8000-000000000001', '46000000-0000-4000-8000-000000000001',
   '16000000-0000-4000-8000-000000000001/46000000-0000-4000-8000-000000000001/nota.jpg', 'image/jpeg', 10);
INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES
  ('receipts', '16000000-0000-4000-8000-000000000001/46000000-0000-4000-8000-000000000001/nota.jpg', '16000000-0000-4000-8000-000000000001'),
  ('receipts', '16000000-0000-4000-8000-000000000001/nao-e-uuid/x.jpg', '16000000-0000-4000-8000-000000000001'),
  ('receipts', 'solto.jpg', '16000000-0000-4000-8000-000000000001');

-- Lançador
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"16000000-0000-4000-8000-000000000002","role":"authenticated"}', true);

SELECT is((SELECT count(*)::int FROM public.works), 2, 'launcher sees the works he belongs to');
SELECT is((SELECT count(*)::int FROM public.categories), 3, 'launcher sees categories of his works');
SELECT is((SELECT count(*)::int FROM public.budget_items), 0, 'launcher does not see the budget');
SELECT is((SELECT count(*)::int FROM public.professional_agreements), 0, 'launcher does not see agreements');
SELECT is((SELECT count(*)::int FROM public.expenses), 0, 'launcher does not see the other expenses');
SELECT lives_ok($$INSERT INTO public.expenses (id, owner_id, work_id, category_id, amount_cents, description, paid, due_on)
  VALUES ('46000000-0000-4000-8000-000000000002', '16000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000001', '36000000-0000-4000-8000-000000000001', 2500, 'Do lançador', false, '2026-10-20')$$,
  'launcher inserts with the owner as owner_id (created_by defaults to him)');
SELECT is((SELECT count(*)::int FROM public.expenses), 1, 'launcher sees only his own expense');
SELECT is((SELECT created_by FROM public.expenses), '16000000-0000-4000-8000-000000000002'::uuid, 'created_by is the launcher');
SELECT throws_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description, paid, due_on)
  VALUES ('16000000-0000-4000-8000-000000000002', '26000000-0000-4000-8000-000000000001', '36000000-0000-4000-8000-000000000001', 100, 'dono errado', false, '2026-10-20')$$,
  '23503', NULL, 'launcher cannot insert with himself as owner_id (the composite FK to works refuses it)');
SELECT throws_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description, created_by, paid, due_on)
  VALUES ('16000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000001', '36000000-0000-4000-8000-000000000001', 100, 'autor falso', '16000000-0000-4000-8000-000000000001', false, '2026-10-20')$$,
  '42501', NULL, 'launcher cannot sign as someone else');
WITH u AS (UPDATE public.expenses SET description = 'Editada' WHERE id = '46000000-0000-4000-8000-000000000002' RETURNING 1)
  SELECT is((SELECT count(*)::int FROM u), 1, 'launcher edits his expense');
SELECT is_empty($$UPDATE public.expenses SET description = 'hack' WHERE id = '46000000-0000-4000-8000-000000000001' RETURNING id$$, 'launcher cannot edit the owner expense');
SELECT is_empty($$DELETE FROM public.expenses WHERE id = '46000000-0000-4000-8000-000000000002' RETURNING id$$, 'launcher cannot delete');
SELECT throws_ok($$INSERT INTO public.budget_items (owner_id, work_id, category_id, planned_cents)
  VALUES ('16000000-0000-4000-8000-000000000002', '26000000-0000-4000-8000-000000000001', '36000000-0000-4000-8000-000000000004', 1)$$,
  '23503', NULL, 'launcher cannot write budget (no policy lets him; the composite FK refuses owner_id = himself)');

SELECT throws_ok($$INSERT INTO public.budget_items (owner_id, work_id, category_id, planned_cents)
  VALUES ('16000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000001', '36000000-0000-4000-8000-000000000004', 1)$$,
  '42501', NULL, 'launcher cannot write budget as the owner either');

-- Lançador em duas obras: lança na segunda (dono2) com owner_id = dono2
SELECT lives_ok($$INSERT INTO public.expenses (id, owner_id, work_id, category_id, amount_cents, description, paid, due_on)
  VALUES ('46000000-0000-4000-8000-000000000003', '16000000-0000-4000-8000-000000000005', '26000000-0000-4000-8000-000000000002', '36000000-0000-4000-8000-000000000002', 3000, 'Na outra obra', false, '2026-10-20')$$,
  'launcher inserts in his second work');
SELECT is((SELECT count(*)::int FROM public.expenses), 2, 'launcher sees his expenses of both works');

-- Trigger: o lançador não move a despesa de obra nem troca dono/autor
SELECT throws_ok($$UPDATE public.expenses SET work_id = '26000000-0000-4000-8000-000000000001',
  owner_id = '16000000-0000-4000-8000-000000000001', category_id = '36000000-0000-4000-8000-000000000001'
  WHERE id = '46000000-0000-4000-8000-000000000003'$$,
  '42501', NULL, 'launcher cannot move his expense to another work (work_id + owner_id)');
SELECT throws_ok($$UPDATE public.expenses SET owner_id = '16000000-0000-4000-8000-000000000001'
  WHERE id = '46000000-0000-4000-8000-000000000003'$$,
  '42501', NULL, 'launcher cannot change owner_id alone');
SELECT throws_ok($$UPDATE public.expenses SET created_by = '16000000-0000-4000-8000-000000000001'
  WHERE id = '46000000-0000-4000-8000-000000000003'$$,
  '42501', NULL, 'launcher cannot hand the expense to someone else (created_by)');
SELECT throws_ok($$UPDATE public.expenses SET created_by = NULL
  WHERE id = '46000000-0000-4000-8000-000000000003'$$,
  '42501', NULL, 'launcher cannot null created_by (the trigger lets it pass, the policy check refuses it)');
SELECT lives_ok($$UPDATE public.expenses SET description = 'Editada na outra', amount_cents = 3100
  WHERE id = '46000000-0000-4000-8000-000000000003'$$, 'launcher still edits description and amount');
SELECT is((SELECT amount_cents FROM public.expenses WHERE id = '46000000-0000-4000-8000-000000000003'), 3100::bigint, 'the edit stuck');

-- Fotos de nota (tabela): o lançador anexa só às próprias
SELECT lives_ok($$INSERT INTO public.receipts (owner_id, expense_id, storage_path, mime_type, size_bytes)
  VALUES ('16000000-0000-4000-8000-000000000001', '46000000-0000-4000-8000-000000000002',
  '16000000-0000-4000-8000-000000000001/46000000-0000-4000-8000-000000000002/x.jpg', 'image/jpeg', 5)$$,
  'launcher attaches a receipt to his own expense (owner_id = work owner)');
SELECT is((SELECT count(*)::int FROM public.receipts), 1, 'launcher sees only the receipt of his own expense');
SELECT throws_ok($$INSERT INTO public.receipts (owner_id, expense_id, storage_path, mime_type, size_bytes)
  VALUES ('16000000-0000-4000-8000-000000000001', '46000000-0000-4000-8000-000000000001',
  '16000000-0000-4000-8000-000000000001/46000000-0000-4000-8000-000000000001/y.jpg', 'image/jpeg', 5)$$,
  '42501', NULL, 'launcher cannot attach a receipt to the owner expense');
SELECT throws_ok($$INSERT INTO public.receipts (owner_id, expense_id, storage_path, mime_type, size_bytes)
  VALUES ('16000000-0000-4000-8000-000000000001', '46000000-0000-4000-8000-000000000009',
  '16000000-0000-4000-8000-000000000001/46000000-0000-4000-8000-000000000009/y.jpg', 'image/jpeg', 5)$$,
  '42501', NULL, 'launcher cannot attach a receipt to another launcher expense');
SELECT throws_ok($$INSERT INTO public.receipts (owner_id, expense_id, storage_path, mime_type, size_bytes)
  VALUES ('16000000-0000-4000-8000-000000000002', '46000000-0000-4000-8000-000000000002',
  '16000000-0000-4000-8000-000000000002/46000000-0000-4000-8000-000000000002/y.jpg', 'image/jpeg', 5)$$,
  '23503', NULL, 'launcher cannot attach a receipt with himself as owner_id (the composite FK to expenses refuses it)');

-- Storage: pasta <dono>/<despesa>/<arquivo>
SELECT lives_ok($$INSERT INTO storage.objects (bucket_id, name, owner_id)
  VALUES ('receipts', '16000000-0000-4000-8000-000000000001/46000000-0000-4000-8000-000000000002/x.jpg', '16000000-0000-4000-8000-000000000002')$$,
  'launcher uploads an object for his own expense');
SELECT is((SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'receipts'), 1, 'launcher reads only the object of his own expense');
SELECT throws_ok($$INSERT INTO storage.objects (bucket_id, name, owner_id)
  VALUES ('receipts', '16000000-0000-4000-8000-000000000001/46000000-0000-4000-8000-000000000001/y.jpg', '16000000-0000-4000-8000-000000000002')$$,
  '42501', NULL, 'launcher cannot upload an object for the owner expense');
SELECT throws_ok($$INSERT INTO storage.objects (bucket_id, name, owner_id)
  VALUES ('receipts', '16000000-0000-4000-8000-000000000001/46000000-0000-4000-8000-000000000009/y.jpg', '16000000-0000-4000-8000-000000000002')$$,
  '42501', NULL, 'launcher cannot upload an object for another launcher expense');
SELECT throws_ok($$INSERT INTO storage.objects (bucket_id, name, owner_id)
  VALUES ('receipts', '16000000-0000-4000-8000-000000000001/nao-e-uuid/y.jpg', '16000000-0000-4000-8000-000000000002')$$,
  '42501', NULL, 'launcher upload with a malformed path is denied, not an error of another kind');
SELECT is((SELECT count(*)::int FROM storage.objects WHERE name IN ('16000000-0000-4000-8000-000000000001/nao-e-uuid/x.jpg', 'solto.jpg')), 0,
  'malformed paths return no rows to the launcher (no cast error)');

-- Idempotência do lançador
SELECT lives_ok($$SELECT public.create_expense_once('76000000-0000-4000-8000-000000000001',
  '[{"work_id":"26000000-0000-4000-8000-000000000001","category_id":"36000000-0000-4000-8000-000000000001","occurred_on":"2026-10-10","amount_cents":1000,"description":"Offline","paid":false,"due_on":"2026-10-20"}]'::jsonb)$$,
  'launcher creates through create_expense_once');
SELECT is(
  (SELECT public.create_expense_once('76000000-0000-4000-8000-000000000001',
  '[{"work_id":"26000000-0000-4000-8000-000000000001","category_id":"36000000-0000-4000-8000-000000000001","occurred_on":"2026-10-10","amount_cents":1000,"description":"Offline","paid":false,"due_on":"2026-10-20"}]'::jsonb)),
  (SELECT id FROM public.expenses WHERE description = 'Offline'),
  'replaying the same key returns the same expense');
SELECT is((SELECT count(*)::int FROM public.expenses WHERE description = 'Offline'), 1, 'replay did not duplicate');
SELECT is((SELECT owner_id FROM public.expenses WHERE description = 'Offline'), '16000000-0000-4000-8000-000000000001'::uuid, 'created expense belongs to the work owner');
SELECT is((SELECT created_by FROM public.expenses WHERE description = 'Offline'), '16000000-0000-4000-8000-000000000002'::uuid, 'created expense is signed by the launcher');
SELECT throws_ok($$SELECT public.create_expense_once('76000000-0000-4000-8000-000000000001',
  '[{"work_id":"26000000-0000-4000-8000-000000000001","category_id":"36000000-0000-4000-8000-000000000001","occurred_on":"2026-10-10","amount_cents":2000,"description":"Offline","paid":false,"due_on":"2026-10-20"}]'::jsonb)$$,
  '22023', NULL, 'same key with a different payload is refused');

-- Acompanhante: vê tudo, não escreve
SELECT set_config('request.jwt.claims', '{"sub":"16000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.expenses), 4, 'viewer sees all expenses of the work');
SELECT is((SELECT count(*)::int FROM public.budget_items), 1, 'viewer sees the budget');
SELECT is((SELECT count(*)::int FROM public.professional_agreements), 1, 'viewer sees agreements');
SELECT is((SELECT count(*)::int FROM public.receipts), 2, 'viewer sees all receipts of the work');
SELECT is((SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'receipts'), 2,
  'viewer reads the objects of any expense of the work (malformed paths excluded)');
SELECT throws_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description)
  VALUES ('16000000-0000-4000-8000-000000000001', '26000000-0000-4000-8000-000000000001', '36000000-0000-4000-8000-000000000001', 100, 'x')$$,
  '42501', NULL, 'viewer cannot insert');
SELECT throws_ok($$INSERT INTO public.receipts (owner_id, expense_id, storage_path, mime_type, size_bytes)
  VALUES ('16000000-0000-4000-8000-000000000001', '46000000-0000-4000-8000-000000000001',
  '16000000-0000-4000-8000-000000000001/46000000-0000-4000-8000-000000000001/z.jpg', 'image/jpeg', 5)$$,
  '42501', NULL, 'viewer cannot attach a receipt');
SELECT throws_ok($$INSERT INTO storage.objects (bucket_id, name, owner_id)
  VALUES ('receipts', '16000000-0000-4000-8000-000000000001/46000000-0000-4000-8000-000000000001/z.jpg', '16000000-0000-4000-8000-000000000003')$$,
  '42501', NULL, 'viewer cannot upload objects');
SELECT throws_ok($$SELECT public.create_expense_once('76000000-0000-4000-8000-000000000002',
  '[{"work_id":"26000000-0000-4000-8000-000000000001","category_id":"36000000-0000-4000-8000-000000000001","occurred_on":"2026-10-10","amount_cents":1000,"description":"Do acompanhante","paid":true}]'::jsonb)$$,
  '42501', NULL, 'viewer cannot create through create_expense_once');
SELECT is_empty($$UPDATE public.expenses SET amount_cents = 1 RETURNING id$$, 'viewer cannot update expenses');

-- Estranho: nada
SELECT set_config('request.jwt.claims', '{"sub":"16000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.expenses), 0, 'stranger sees no expenses');
SELECT is((SELECT count(*)::int FROM public.receipts), 0, 'stranger sees no receipts');
SELECT is((SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'receipts'), 0, 'stranger sees no objects');

-- Dono: vê tudo da obra e pode mover a despesa para outra obra dele
SELECT set_config('request.jwt.claims', '{"sub":"16000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.expenses WHERE work_id = '26000000-0000-4000-8000-000000000001'), 4, 'owner sees all expenses of the work');
SELECT lives_ok($$UPDATE public.expenses SET work_id = '26000000-0000-4000-8000-000000000003',
  category_id = '36000000-0000-4000-8000-000000000003' WHERE id = '46000000-0000-4000-8000-000000000001'$$,
  'owner moves his expense to another of his works');
SELECT is((SELECT work_id FROM public.expenses WHERE id = '46000000-0000-4000-8000-000000000001'), '26000000-0000-4000-8000-000000000003'::uuid, 'the move stuck');

-- Apagar o usuário lançador (sem JWT): as despesas dele ficam, com created_by NULL
RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', true);
SELECT lives_ok($$DELETE FROM auth.users WHERE id = '16000000-0000-4000-8000-000000000006'$$, 'deleting a launcher user succeeds');
SELECT is((SELECT count(*)::int FROM public.expenses WHERE id = '46000000-0000-4000-8000-000000000009'), 1, 'his expense remains');
SELECT is((SELECT created_by FROM public.expenses WHERE id = '46000000-0000-4000-8000-000000000009'), NULL::uuid, 'his expense has created_by NULL');
SELECT is((SELECT count(*)::int FROM public.work_members WHERE user_id = '16000000-0000-4000-8000-000000000006'), 0, 'his membership is gone');

SELECT * FROM finish();
ROLLBACK;
