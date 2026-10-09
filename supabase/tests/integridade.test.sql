BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('15000000-0000-4000-8000-0000000000a1', 'integridade-a@construlink.test'),
  ('15000000-0000-4000-8000-0000000000b1', 'integridade-b@construlink.test'),
  ('15000000-0000-4000-8000-0000000000c1', 'integridade-membro@construlink.test');
INSERT INTO public.works (id, owner_id, name) VALUES
  ('25000000-0000-4000-8000-0000000000a1', '15000000-0000-4000-8000-0000000000a1', 'A'),
  ('25000000-0000-4000-8000-0000000000b1', '15000000-0000-4000-8000-0000000000b1', 'B');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('35000000-0000-4000-8000-0000000000a1', '15000000-0000-4000-8000-0000000000a1', '25000000-0000-4000-8000-0000000000a1', 'Materiais', 'material', 0),
  ('35000000-0000-4000-8000-0000000000b1', '15000000-0000-4000-8000-0000000000b1', '25000000-0000-4000-8000-0000000000b1', 'Materiais', 'material', 0);
INSERT INTO public.expenses (id, owner_id, work_id, category_id, amount_cents, description) VALUES
  ('45000000-0000-4000-8000-0000000000b1', '15000000-0000-4000-8000-0000000000b1', '25000000-0000-4000-8000-0000000000b1', '35000000-0000-4000-8000-0000000000b1', 100, 'de B');
INSERT INTO public.work_members (work_id, user_id) VALUES ('25000000-0000-4000-8000-0000000000a1', '15000000-0000-4000-8000-0000000000c1');
-- chave antiga do dono A, gravada há 91 dias
INSERT INTO public.expense_creation_requests (owner_id, creation_key, work_id, payload, created_at) VALUES
  ('15000000-0000-4000-8000-0000000000a1', '55000000-0000-4000-8000-0000000000a1', '25000000-0000-4000-8000-0000000000a1', '[]', now() - interval '91 days');
-- chave de 89 dias com despesa válida: precisa sobreviver à purga
INSERT INTO public.expenses (id, owner_id, work_id, category_id, amount_cents, description) VALUES
  ('45000000-0000-4000-8000-0000000000a9', '15000000-0000-4000-8000-0000000000a1', '25000000-0000-4000-8000-0000000000a1', '35000000-0000-4000-8000-0000000000a1', 100, 'de 89 dias');
INSERT INTO public.expense_creation_requests (owner_id, creation_key, work_id, payload, expense_id, created_at) VALUES
  ('15000000-0000-4000-8000-0000000000a1', '55000000-0000-4000-8000-0000000000a9', '25000000-0000-4000-8000-0000000000a1', '[{"work_id":"25000000-0000-4000-8000-0000000000a1"}]', '45000000-0000-4000-8000-0000000000a9', now() - interval '89 days');
-- objeto cuja segunda pasta não é uuid: uma policy com cast direto quebraria a leitura do membro
INSERT INTO storage.objects (bucket_id, name) VALUES ('receipts', '15000000-0000-4000-8000-0000000000a1/nao-e-uuid/x.png');

SELECT has_column('public', 'expense_creation_requests', 'created_at', 'chave de idempotência tem data');
SELECT has_index('public', 'expense_creation_requests', 'expense_creation_requests_expense_idx', 'apagar despesa não varre a tabela de chaves');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"15000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);

SELECT throws_ok($$INSERT INTO public.expense_creation_requests (owner_id, creation_key, work_id, payload, expense_id) VALUES ('15000000-0000-4000-8000-0000000000a1', gen_random_uuid(), '25000000-0000-4000-8000-0000000000a1', '[]', '45000000-0000-4000-8000-0000000000b1')$$,
  '23503', NULL, 'chave não aponta para despesa de outro dono');

SELECT lives_ok($$SELECT public.create_expense_once('55000000-0000-4000-8000-0000000000a2', '[{"work_id":"25000000-0000-4000-8000-0000000000a1","category_id":"35000000-0000-4000-8000-0000000000a1","occurred_on":"2026-10-09","amount_cents":100,"description":"nova","paid":true}]')$$,
  'criação idempotente segue funcionando');
SELECT is((SELECT count(*)::int FROM public.expense_creation_requests WHERE creation_key = '55000000-0000-4000-8000-0000000000a1'), 0, 'chave com mais de 90 dias é apagada na criação seguinte');
SELECT is(public.create_expense_once('55000000-0000-4000-8000-0000000000a9', '[{"work_id":"25000000-0000-4000-8000-0000000000a1"}]'),
  '45000000-0000-4000-8000-0000000000a9'::uuid, 'chave de 89 dias sobrevive à purga e devolve a mesma despesa');
SELECT throws_ok($$DELETE FROM public.expense_creation_requests WHERE creation_key = '55000000-0000-4000-8000-0000000000a9'$$,
  '42501', NULL, 'usuário não apaga chave de idempotência pela API: a purga é da função');
SELECT is(public.create_expense_once('55000000-0000-4000-8000-0000000000a2', '[{"work_id":"25000000-0000-4000-8000-0000000000a1","category_id":"35000000-0000-4000-8000-0000000000a1","occurred_on":"2026-10-09","amount_cents":100,"description":"nova","paid":true}]'),
  (SELECT expense_id FROM public.expense_creation_requests WHERE creation_key = '55000000-0000-4000-8000-0000000000a2'),
  'retentativa recente devolve a mesma despesa');

DELETE FROM public.expenses WHERE description = 'nova';
SELECT is((SELECT expense_id FROM public.expense_creation_requests WHERE creation_key = '55000000-0000-4000-8000-0000000000a2'), NULL, 'apagar a despesa só desliga a chave');

SELECT is((SELECT spent_cents FROM public.work_category_totals WHERE category_id = '35000000-0000-4000-8000-0000000000a1'), 100::bigint, 'totais por categoria seguem corretos (sobra só a despesa de 89 dias)');

SELECT set_config('request.jwt.claims', '{"sub":"15000000-0000-4000-8000-0000000000c1","role":"authenticated"}', true);
SELECT lives_ok($$SELECT count(*) FROM storage.objects WHERE bucket_id = 'receipts'$$,
  'pasta que não é uuid não quebra a policy do membro');
SELECT is((SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'receipts' AND name LIKE '%/nao-e-uuid/%'), 0, 'e o objeto fica invisível para o membro');

SELECT * FROM finish();
ROLLBACK;
