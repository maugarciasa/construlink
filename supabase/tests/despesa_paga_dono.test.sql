BEGIN;
SELECT no_plan();

-- 1b..01 dono, 1b..02 lançador
INSERT INTO auth.users (id, email) VALUES
  ('1b000000-0000-4000-8000-000000000001', 'dono@despesapaga.test'),
  ('1b000000-0000-4000-8000-000000000002', 'lancador@despesapaga.test');
INSERT INTO public.works (id, owner_id, name) VALUES
  ('2b000000-0000-4000-8000-000000000001', '1b000000-0000-4000-8000-000000000001', 'Obra despesa paga');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('3b000000-0000-4000-8000-000000000001', '1b000000-0000-4000-8000-000000000001', '2b000000-0000-4000-8000-000000000001', 'Materiais', 'material', 0);
INSERT INTO public.work_members (work_id, user_id, role) VALUES
  ('2b000000-0000-4000-8000-000000000001', '1b000000-0000-4000-8000-000000000002', 'launcher');

-- Lançador não cria despesa já paga, nem pela tabela nem pela RPC
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"1b000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT throws_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description, paid, created_by)
  VALUES ('1b000000-0000-4000-8000-000000000001', '2b000000-0000-4000-8000-000000000001', '3b000000-0000-4000-8000-000000000001', 1000, 'Pago pelo lançador', true, '1b000000-0000-4000-8000-000000000002')$$,
  '42501', 'Only the owner can create a paid expense', 'lançador não insere despesa com paid = true');
SELECT throws_ok($$SELECT public.create_expense_once('7b000000-0000-4000-8000-000000000001',
  '[{"work_id":"2b000000-0000-4000-8000-000000000001","category_id":"3b000000-0000-4000-8000-000000000001","occurred_on":"2026-10-10","amount_cents":1000,"description":"Pago pelo lançador","paid":true}]'::jsonb)$$,
  '42501', 'Only the owner can create a paid expense', 'lançador não cria despesa já paga por create_expense_once');

-- Lançador cria despesa a pagar e edita à vontade enquanto não paga
SELECT lives_ok($$INSERT INTO public.expenses (id, owner_id, work_id, category_id, amount_cents, description, paid, due_on, created_by)
  VALUES ('4b000000-0000-4000-8000-000000000001', '1b000000-0000-4000-8000-000000000001', '2b000000-0000-4000-8000-000000000001', '3b000000-0000-4000-8000-000000000001', 1000, 'Areia', false, '2026-10-20', '1b000000-0000-4000-8000-000000000002')$$,
  'lançador cria despesa a pagar');
SELECT lives_ok($$UPDATE public.expenses SET description = 'Areia lavada', amount_cents = 1200 WHERE id = '4b000000-0000-4000-8000-000000000001'$$,
  'lançador edita despesa a pagar');

-- Enquanto não paga, o lançador envia a nota e pode reenviar por cima (upsert do upload vira UPDATE)
SELECT lives_ok($$INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES
  ('receipts', '1b000000-0000-4000-8000-000000000001/4b000000-0000-4000-8000-000000000001/nota.jpg', '1b000000-0000-4000-8000-000000000002')$$,
  'lançador envia a nota da despesa a pagar');
SELECT isnt_empty($$UPDATE storage.objects SET metadata = '{"v":1}' WHERE bucket_id = 'receipts' RETURNING id$$,
  'lançador reenvia a nota da despesa a pagar');

-- Dono marca como paga: o lançador perde a edição e a exclusão (sem policy, a linha só some se houver policy)
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"1b000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT lives_ok($$UPDATE public.expenses SET paid = true WHERE id = '4b000000-0000-4000-8000-000000000001'$$,
  'dono marca a despesa do lançador como paga');
SELECT set_config('request.jwt.claims', '{"sub":"1b000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT throws_ok($$UPDATE public.expenses SET description = 'Mudou' WHERE id = '4b000000-0000-4000-8000-000000000001'$$,
  '42501', 'Only the owner can change or delete a paid expense', 'lançador não edita despesa paga');
SELECT is_empty($$UPDATE storage.objects SET metadata = '{"v":2}' WHERE bucket_id = 'receipts' RETURNING id$$,
  'lançador não troca a nota de despesa paga');
SELECT lives_ok($$DELETE FROM public.expenses WHERE id = '4b000000-0000-4000-8000-000000000001'$$,
  'lançador tenta apagar despesa paga (sem policy de delete, nada acontece)');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.expenses WHERE id = '4b000000-0000-4000-8000-000000000001'), 1,
  'despesa paga continua existindo depois da tentativa do lançador');

-- Dono edita e apaga a despesa paga
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"1b000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT lives_ok($$UPDATE public.expenses SET amount_cents = 1300 WHERE id = '4b000000-0000-4000-8000-000000000001'$$,
  'dono edita a despesa paga');

-- Parcial do lançador com pagamento do dono: trava para o lançador; estorno libera
SELECT set_config('request.jwt.claims', '{"sub":"1b000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT lives_ok($$INSERT INTO public.expenses (id, owner_id, work_id, category_id, amount_cents, description, paid, partial, created_by)
  VALUES ('4b000000-0000-4000-8000-000000000002', '1b000000-0000-4000-8000-000000000001', '2b000000-0000-4000-8000-000000000001', '3b000000-0000-4000-8000-000000000001', 50000, 'Cimento parcial', false, true, '1b000000-0000-4000-8000-000000000002')$$,
  'lançador cria parcial sem pagamento');
SELECT set_config('request.jwt.claims', '{"sub":"1b000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT lives_ok($$SELECT public.register_expense_payment('4b000000-0000-4000-8000-000000000002', '5b000000-0000-4000-8000-000000000001', 10000, current_date - 1, 'pix', NULL, NULL, NULL)$$,
  'dono registra pagamento parcial do lançador');
SELECT set_config('request.jwt.claims', '{"sub":"1b000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT throws_ok($$UPDATE public.expenses SET description = 'Cimento novo' WHERE id = '4b000000-0000-4000-8000-000000000002'$$,
  '42501', 'Only the owner can change or delete a paid expense', 'lançador não edita parcial com pagamento');
SELECT set_config('request.jwt.claims', '{"sub":"1b000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT lives_ok($$SELECT public.reverse_expense_payment((SELECT id FROM public.expense_payments WHERE request_key = '5b000000-0000-4000-8000-000000000001'), 'Erro')$$,
  'dono estorna o pagamento');
SELECT set_config('request.jwt.claims', '{"sub":"1b000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT lives_ok($$UPDATE public.expenses SET description = 'Cimento novo' WHERE id = '4b000000-0000-4000-8000-000000000002'$$,
  'sem pagamento, o lançador volta a editar a parcial');
RESET ROLE;

-- Dono cria despesa já paga pela RPC, edita e apaga
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"1b000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT lives_ok($$SELECT public.create_expense_once('7b000000-0000-4000-8000-000000000002',
  '[{"work_id":"2b000000-0000-4000-8000-000000000001","category_id":"3b000000-0000-4000-8000-000000000001","occurred_on":"2026-10-10","amount_cents":900,"description":"Dono pagou","paid":true}]'::jsonb)$$,
  'dono cria despesa já paga por create_expense_once');
SELECT lives_ok($$UPDATE public.expenses SET amount_cents = 950 WHERE description = 'Dono pagou'$$, 'dono edita despesa paga própria');
SELECT lives_ok($$DELETE FROM public.expenses WHERE description = 'Dono pagou'$$, 'dono apaga despesa paga própria');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.expenses WHERE description = 'Dono pagou'), 0, 'despesa paga do dono foi apagada');

-- Exclusão da conta do lançador: o SET NULL de created_by passa e a despesa paga fica
SELECT set_config('request.jwt.claims', '{"sub":"1b000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT lives_ok($$DELETE FROM auth.users WHERE id = '1b000000-0000-4000-8000-000000000002'$$,
  'exclusão da conta do lançador com despesa paga não é bloqueada');
RESET ROLE;
SELECT is((SELECT created_by FROM public.expenses WHERE id = '4b000000-0000-4000-8000-000000000001'), NULL::uuid,
  'despesa paga fica sem lançador após a exclusão da conta');
SELECT is((SELECT count(*)::int FROM public.expenses WHERE id = '4b000000-0000-4000-8000-000000000001'), 1,
  'despesa paga continua existindo após a exclusão da conta do lançador');

-- Sem JWT (service_role, SQL editor) segue livre
SELECT set_config('request.jwt.claims', '{}', true);
SELECT lives_ok($$UPDATE public.expenses SET description = 'Via SQL editor' WHERE id = '4b000000-0000-4000-8000-000000000001'$$,
  'sem JWT, despesa paga pode ser editada');

-- Estrutura: três gatilhos e função INVOKER
SELECT is((SELECT count(*)::int FROM pg_trigger WHERE tgname LIKE 'expenses_lock_paid_%' AND NOT tgisinternal), 3,
  'existem os três gatilhos expenses_lock_paid_*');
SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'app_private.lock_paid_expense_for_non_owner()'::regprocedure),
  'função de trava é invoker (não security definer)');

SELECT * FROM finish();
ROLLBACK;
