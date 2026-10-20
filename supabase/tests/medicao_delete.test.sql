BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('18000000-0000-4000-8000-0000000000d1', 'delete@medicao.test'),
  ('18000000-0000-4000-8000-0000000000d2', 'viewer-delete@medicao.test');
INSERT INTO public.works (id, owner_id, name) VALUES
  ('28000000-0000-4000-8000-0000000000d1', '18000000-0000-4000-8000-0000000000d1', 'Medição DELETE');
INSERT INTO public.work_members (work_id, user_id, role) VALUES
  ('28000000-0000-4000-8000-0000000000d1', '18000000-0000-4000-8000-0000000000d2', 'viewer');
INSERT INTO public.professional_agreements (id, owner_id, work_id, name, agreed_cents, kind) VALUES
  ('48000000-0000-4000-8000-0000000000d1', '18000000-0000-4000-8000-0000000000d1', '28000000-0000-4000-8000-0000000000d1', 'Pedreiro', 900000, 'empreitada');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"18000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
INSERT INTO public.work_measurements (id, owner_id, work_id, agreement_id, percent_cumulative, amount_cents) VALUES
  ('68000000-0000-4000-8000-0000000000d1', '18000000-0000-4000-8000-0000000000d1', '28000000-0000-4000-8000-0000000000d1', '48000000-0000-4000-8000-0000000000d1', 50, 0);
-- O SELECT do serviço não viu etapa posterior; outra chamada grava M100 antes do DELETE.
SELECT is_empty($$SELECT id FROM public.work_measurements WHERE percent_cumulative > 50$$, 'precheck ainda não vê M100');
INSERT INTO public.work_measurements (id, owner_id, work_id, agreement_id, percent_cumulative, amount_cents) VALUES
  ('68000000-0000-4000-8000-0000000000d2', '18000000-0000-4000-8000-0000000000d1', '28000000-0000-4000-8000-0000000000d1', '48000000-0000-4000-8000-0000000000d1', 100, 0);
SELECT throws_ok($$DELETE FROM public.work_measurements WHERE id = '68000000-0000-4000-8000-0000000000d1'$$,
  'P0001', 'Só a última medição do profissional pode ser excluída.', 'DELETE direto revalida etapa posterior após precheck obsoleto');
SELECT is((SELECT sum(amount_cents) FROM public.work_measurements), 900000::numeric, 'M100 continua com total integral, não metade do combinado');

SELECT set_config('request.jwt.claims', '{"sub":"18000000-0000-4000-8000-0000000000d2","role":"authenticated"}', true);
SELECT is_empty($$DELETE FROM public.work_measurements RETURNING id$$, 'acompanhante não exclui nem a última etapa');
SELECT set_config('request.jwt.claims', '{"sub":"18000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
SELECT lives_ok($$DELETE FROM public.work_measurements WHERE id = '68000000-0000-4000-8000-0000000000d2'$$, 'dono exclui última etapa não liberada');
SELECT is((SELECT count(*) FROM public.work_measurements), 1::bigint, 'somente M50 permanece');
UPDATE public.work_measurements SET released_at = now() WHERE id = '68000000-0000-4000-8000-0000000000d1';
SELECT throws_ok($$DELETE FROM public.work_measurements WHERE id = '68000000-0000-4000-8000-0000000000d1'$$,
  'P0001', 'Medição liberada não pode ser excluída.', 'DELETE direto também preserva medição liberada');

-- Cascade do combinado deve apagar inclusive etapas liberadas e intermediárias.
INSERT INTO public.work_measurements (owner_id, work_id, agreement_id, percent_cumulative, amount_cents) VALUES
  ('18000000-0000-4000-8000-0000000000d1', '28000000-0000-4000-8000-0000000000d1', '48000000-0000-4000-8000-0000000000d1', 100, 0);
SELECT lives_ok($$DELETE FROM public.professional_agreements WHERE id = '48000000-0000-4000-8000-0000000000d1'$$, 'cascade do combinado preservado');
SELECT is((SELECT count(*) FROM public.work_measurements), 0::bigint, 'cascade não deixa etapas órfãs');
RESET ROLE;
INSERT INTO public.professional_agreements (id, owner_id, work_id, name, agreed_cents, kind) VALUES
  ('48000000-0000-4000-8000-0000000000d1', '18000000-0000-4000-8000-0000000000d1', '28000000-0000-4000-8000-0000000000d1', 'Pedreiro', 900000, 'empreitada');
INSERT INTO public.work_measurements (owner_id, work_id, agreement_id, percent_cumulative, amount_cents, released_at) VALUES
  ('18000000-0000-4000-8000-0000000000d1', '28000000-0000-4000-8000-0000000000d1', '48000000-0000-4000-8000-0000000000d1', 50, 0, now());
INSERT INTO public.work_measurements (owner_id, work_id, agreement_id, percent_cumulative, amount_cents) VALUES
  ('18000000-0000-4000-8000-0000000000d1', '28000000-0000-4000-8000-0000000000d1', '48000000-0000-4000-8000-0000000000d1', 100, 0);
SELECT lives_ok($$DELETE FROM public.works WHERE id = '28000000-0000-4000-8000-0000000000d1'$$, 'cascade da obra preservado');
SELECT is((SELECT count(*) FROM public.work_measurements), 0::bigint, 'obra não deixa medições');
-- Exclusão de conta: auth.users -> works -> medições, sem bypass por profundidade.
INSERT INTO public.works (id, owner_id, name) VALUES
  ('28000000-0000-4000-8000-0000000000d1', '18000000-0000-4000-8000-0000000000d1', 'Conta');
INSERT INTO public.professional_agreements (id, owner_id, work_id, name, agreed_cents, kind) VALUES
  ('48000000-0000-4000-8000-0000000000d1', '18000000-0000-4000-8000-0000000000d1', '28000000-0000-4000-8000-0000000000d1', 'Pedreiro', 900000, 'empreitada');
INSERT INTO public.work_measurements (owner_id, work_id, agreement_id, percent_cumulative, amount_cents, released_at) VALUES
  ('18000000-0000-4000-8000-0000000000d1', '28000000-0000-4000-8000-0000000000d1', '48000000-0000-4000-8000-0000000000d1', 50, 0, now());
INSERT INTO public.work_measurements (owner_id, work_id, agreement_id, percent_cumulative, amount_cents) VALUES
  ('18000000-0000-4000-8000-0000000000d1', '28000000-0000-4000-8000-0000000000d1', '48000000-0000-4000-8000-0000000000d1', 100, 0);
SELECT lives_ok($$DELETE FROM auth.users WHERE id = '18000000-0000-4000-8000-0000000000d1'$$, 'cascade da conta preservado');
SELECT is((SELECT count(*) FROM public.work_measurements), 0::bigint, 'conta não deixa medições');
SELECT is((SELECT prosecdef FROM pg_proc WHERE oid = 'app_private.check_measurement_delete()'::regprocedure), false, 'DELETE trigger não eleva privilégios');
SELECT is((SELECT proconfig FROM pg_proc WHERE oid = 'app_private.check_measurement_delete()'::regprocedure), ARRAY['search_path=""'], 'DELETE trigger fixa search_path');
SELECT * FROM finish();
ROLLBACK;
