BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('18000000-0000-4000-8000-0000000000a1', 'audit-a@construlink.test'),
  ('18000000-0000-4000-8000-0000000000b1', 'audit-b@construlink.test');
INSERT INTO public.works (id, owner_id, name) VALUES
  ('28000000-0000-4000-8000-0000000000a1', '18000000-0000-4000-8000-0000000000a1', 'Com despesas'),
  ('28000000-0000-4000-8000-0000000000a2', '18000000-0000-4000-8000-0000000000a1', 'Vazia');
INSERT INTO public.categories (id, owner_id, work_id, name, kind) VALUES
  ('38000000-0000-4000-8000-0000000000a1', '18000000-0000-4000-8000-0000000000a1', '28000000-0000-4000-8000-0000000000a1', 'Material', 'material'),
  ('38000000-0000-4000-8000-0000000000a2', '18000000-0000-4000-8000-0000000000a1', '28000000-0000-4000-8000-0000000000a2', 'Material', 'material');
INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description) VALUES
  ('18000000-0000-4000-8000-0000000000a1', '28000000-0000-4000-8000-0000000000a1', '38000000-0000-4000-8000-0000000000a1', 9900, 'Preservar');

SELECT ok(NOT has_function_privilege('anon', 'public.delete_empty_work(uuid)', 'execute'), 'anon não exclui obra');
SELECT ok(NOT has_function_privilege('anon', 'public.save_professional_agreement(uuid,uuid,text,text,bigint)', 'execute'), 'anon não salva combinado');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"18000000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
SELECT is(public.delete_empty_work('28000000-0000-4000-8000-0000000000a2'), NULL::uuid, 'B não exclui obra de A');
SELECT throws_ok($$SELECT public.save_professional_agreement('28000000-0000-4000-8000-0000000000a1', '18000000-0000-4000-8000-0000000000a1', 'Intruso', 'diaria', 100)$$,
  '42501', NULL, 'B não usa owner_id de A');
SELECT throws_ok($$SELECT public.save_professional_agreement('28000000-0000-4000-8000-0000000000a1', '18000000-0000-4000-8000-0000000000b1', 'Intruso', 'diaria', 100)$$,
  '42501', NULL, 'B não grava na obra de A');

SELECT set_config('request.jwt.claims', '{"sub":"18000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
SELECT throws_ok($$SELECT public.delete_empty_work('28000000-0000-4000-8000-0000000000a1')$$,
  'P0001', 'A obra tem despesas. Arquive em vez de excluir.', 'obra com despesas preservada');
SELECT is((SELECT sum(amount_cents) FROM public.expenses WHERE work_id = '28000000-0000-4000-8000-0000000000a1'), 9900::numeric, 'valor da despesa preservado');
SELECT is(public.delete_empty_work('28000000-0000-4000-8000-0000000000a2'), '28000000-0000-4000-8000-0000000000a2'::uuid, 'dono exclui obra vazia');
SELECT is((SELECT count(*) FROM public.categories WHERE work_id = '28000000-0000-4000-8000-0000000000a2'), 0::bigint, 'categorias da obra vazia saem por cascade');

SELECT public.save_professional_agreement('28000000-0000-4000-8000-0000000000a1', '18000000-0000-4000-8000-0000000000a1', 'Zé Pedreiro', 'empreitada', 10000);
SELECT public.save_professional_agreement('28000000-0000-4000-8000-0000000000a1', '18000000-0000-4000-8000-0000000000a1', E'  zé\t pedreiro ', 'diaria', 20000);
SELECT is((SELECT count(*) FROM public.professional_agreements WHERE work_id = '28000000-0000-4000-8000-0000000000a1'), 1::bigint, 'caixa e espaços atualizam o mesmo combinado');
SELECT is((SELECT name FROM public.professional_agreements WHERE work_id = '28000000-0000-4000-8000-0000000000a1'), 'Zé Pedreiro', 'nome original preservado');
SELECT is((SELECT agreed_cents FROM public.professional_agreements WHERE work_id = '28000000-0000-4000-8000-0000000000a1'), 20000::bigint, 'valor atualizado');
SELECT throws_ok($$SELECT public.save_professional_agreement('28000000-0000-4000-8000-0000000000a1', '18000000-0000-4000-8000-0000000000a1', 'Ana', 'diaria', 0)$$,
  '22023', NULL, 'chamada direta também valida o valor');

-- Duplicata legada: impedir nova gravação sem apagar ou substituir nenhum valor existente.
INSERT INTO public.professional_agreements (owner_id, work_id, name, kind, agreed_cents) VALUES
  ('18000000-0000-4000-8000-0000000000a1', '28000000-0000-4000-8000-0000000000a1', 'zé pedreiro', 'diaria', 30000);
SELECT throws_ok($$SELECT public.save_professional_agreement('28000000-0000-4000-8000-0000000000a1', '18000000-0000-4000-8000-0000000000a1', 'ZÉ PEDREIRO', 'diaria', 40000)$$,
  '23505', NULL, 'duplicatas antigas exigem revisão');
SELECT is((SELECT sum(agreed_cents) FROM public.professional_agreements WHERE work_id = '28000000-0000-4000-8000-0000000000a1'), 50000::numeric, 'valores legados intactos');

RESET ROLE;
INSERT INTO auth.sessions (id, user_id, created_at) VALUES ('18000000-0000-4000-8000-0000000000a1', '18000000-0000-4000-8000-0000000000a1', now());
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', jsonb_build_object('sub', '18000000-0000-4000-8000-0000000000a1', 'role', 'authenticated', 'session_id', '18000000-0000-4000-8000-0000000000a1', 'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', floor(extract(epoch from now())))))::text, true);
SELECT lives_ok($$SELECT public.delete_my_account()$$, 'exclusão de conta continua funcionando com despesas e combinados');
RESET ROLE;
SELECT is((SELECT count(*) FROM public.expenses WHERE owner_id = '18000000-0000-4000-8000-0000000000a1'), 0::bigint, 'exclusão de conta conserva cascade explícito');
SELECT * FROM finish();
ROLLBACK;
