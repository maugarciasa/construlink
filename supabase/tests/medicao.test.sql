BEGIN;
SELECT no_plan();

-- 18..01 dono, 18..02 lançador, 18..03 acompanhante, 18..04 estranho, 18..05 outro dono
-- 28..01 obra, 28..02 obra do outro dono
INSERT INTO auth.users (id, email) VALUES
  ('18000000-0000-4000-8000-000000000001', 'dono@medicao.test'),
  ('18000000-0000-4000-8000-000000000002', 'lancador@medicao.test'),
  ('18000000-0000-4000-8000-000000000003', 'acomp@medicao.test'),
  ('18000000-0000-4000-8000-000000000004', 'estranho@medicao.test'),
  ('18000000-0000-4000-8000-000000000005', 'dono2@medicao.test');
INSERT INTO public.works (id, owner_id, name) VALUES
  ('28000000-0000-4000-8000-000000000001', '18000000-0000-4000-8000-000000000001', 'Obra'),
  ('28000000-0000-4000-8000-000000000002', '18000000-0000-4000-8000-000000000005', 'Obra do dono2');
INSERT INTO public.work_members (work_id, user_id, role) VALUES
  ('28000000-0000-4000-8000-000000000001', '18000000-0000-4000-8000-000000000002', 'launcher'),
  ('28000000-0000-4000-8000-000000000001', '18000000-0000-4000-8000-000000000003', 'viewer');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('38000000-0000-4000-8000-000000000001', '18000000-0000-4000-8000-000000000001', '28000000-0000-4000-8000-000000000001', 'Mão de obra', 'labor', 0),
  ('38000000-0000-4000-8000-000000000002', '18000000-0000-4000-8000-000000000005', '28000000-0000-4000-8000-000000000002', 'Mão de obra', 'labor', 0);
INSERT INTO public.professional_agreements (id, owner_id, work_id, name, agreed_cents, kind) VALUES
  ('48000000-0000-4000-8000-000000000001', '18000000-0000-4000-8000-000000000001', '28000000-0000-4000-8000-000000000001', 'Zé Pedreiro', 900000, 'empreitada'),
  ('48000000-0000-4000-8000-000000000002', '18000000-0000-4000-8000-000000000005', '28000000-0000-4000-8000-000000000002', 'Outro', 100000, 'empreitada');
INSERT INTO public.expenses (id, owner_id, work_id, category_id, amount_cents, description) VALUES
  ('58000000-0000-4000-8000-000000000001', '18000000-0000-4000-8000-000000000001', '28000000-0000-4000-8000-000000000001', '38000000-0000-4000-8000-000000000001', 270000, 'Medição 30%'),
  ('58000000-0000-4000-8000-000000000002', '18000000-0000-4000-8000-000000000005', '28000000-0000-4000-8000-000000000002', '38000000-0000-4000-8000-000000000002', 100, 'Do dono2');

SELECT is((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.work_measurements'::regclass), true, 'RLS enabled on work_measurements');
SELECT is((SELECT proconfig FROM pg_proc WHERE oid = 'app_private.check_measurement_progress'::regproc), ARRAY['search_path=""'], 'trigger function pins search_path');

-- Dono
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"18000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT lives_ok($$INSERT INTO public.work_measurements (id, owner_id, work_id, agreement_id, percent_cumulative, amount_cents)
  VALUES ('68000000-0000-4000-8000-000000000001', '18000000-0000-4000-8000-000000000001', '28000000-0000-4000-8000-000000000001', '48000000-0000-4000-8000-000000000001', 30, 270000)$$,
  'owner measures 30%');
SELECT lives_ok($$INSERT INTO public.work_measurements (owner_id, work_id, agreement_id, percent_cumulative, amount_cents)
  VALUES ('18000000-0000-4000-8000-000000000001', '28000000-0000-4000-8000-000000000001', '48000000-0000-4000-8000-000000000001', 60, 270000)$$,
  'owner measures 60%');
SELECT throws_ok($$INSERT INTO public.work_measurements (owner_id, work_id, agreement_id, percent_cumulative, amount_cents)
  VALUES ('18000000-0000-4000-8000-000000000001', '28000000-0000-4000-8000-000000000001', '48000000-0000-4000-8000-000000000001', 60, 0)$$,
  'P0001', 'A medição precisa ter percentual maior que a anterior.', 'same percent again is rejected by the trigger');
SELECT throws_ok($$INSERT INTO public.work_measurements (owner_id, work_id, agreement_id, percent_cumulative, amount_cents)
  VALUES ('18000000-0000-4000-8000-000000000001', '28000000-0000-4000-8000-000000000001', '48000000-0000-4000-8000-000000000001', 50, 0)$$,
  'P0001', 'A medição precisa ter percentual maior que a anterior.', 'lower percent is rejected by the trigger');
SELECT throws_ok($$INSERT INTO public.work_measurements (owner_id, work_id, agreement_id, percent_cumulative, amount_cents)
  VALUES ('18000000-0000-4000-8000-000000000001', '28000000-0000-4000-8000-000000000001', '48000000-0000-4000-8000-000000000001', 101, 0)$$,
  '23514', NULL, 'percent above 100 is rejected');
SELECT throws_ok($$INSERT INTO public.work_measurements (owner_id, work_id, agreement_id, percent_cumulative, amount_cents)
  VALUES ('18000000-0000-4000-8000-000000000001', '28000000-0000-4000-8000-000000000001', '48000000-0000-4000-8000-000000000002', 10, 0)$$,
  '23503', NULL, 'agreement of another work is rejected (composite FK)');
SELECT throws_ok($$INSERT INTO public.work_measurements (owner_id, work_id, agreement_id, percent_cumulative, amount_cents)
  VALUES ('18000000-0000-4000-8000-000000000005', '28000000-0000-4000-8000-000000000002', '48000000-0000-4000-8000-000000000002', 10, 0)$$,
  '42501', NULL, 'owner cannot measure in a work of someone else');
SELECT throws_ok($$UPDATE public.work_measurements SET expense_id = '58000000-0000-4000-8000-000000000002' WHERE id = '68000000-0000-4000-8000-000000000001'$$,
  '23503', NULL, 'expense_id only points to an expense of the same owner (composite FK)');
SELECT lives_ok($$UPDATE public.work_measurements SET expense_id = '58000000-0000-4000-8000-000000000001', released_at = now() WHERE id = '68000000-0000-4000-8000-000000000001'$$,
  'owner releases the measurement with his own expense');
SELECT is((SELECT count(*)::int FROM public.work_measurements), 2, 'owner sees his measurements');

-- Lançador
SELECT set_config('request.jwt.claims', '{"sub":"18000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.work_measurements), 0, 'launcher reads no measurement');
SELECT throws_ok($$INSERT INTO public.work_measurements (owner_id, work_id, agreement_id, percent_cumulative, amount_cents)
  VALUES ('18000000-0000-4000-8000-000000000001', '28000000-0000-4000-8000-000000000001', '48000000-0000-4000-8000-000000000001', 90, 0)$$,
  '42501', NULL, 'launcher cannot measure');

-- Acompanhante
SELECT set_config('request.jwt.claims', '{"sub":"18000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.work_measurements), 2, 'viewer reads the measurements');
SELECT throws_ok($$INSERT INTO public.work_measurements (owner_id, work_id, agreement_id, percent_cumulative, amount_cents)
  VALUES ('18000000-0000-4000-8000-000000000001', '28000000-0000-4000-8000-000000000001', '48000000-0000-4000-8000-000000000001', 90, 0)$$,
  '42501', NULL, 'viewer cannot measure');
SELECT is_empty($$UPDATE public.work_measurements SET note = 'x' RETURNING id$$, 'viewer cannot update');
SELECT is_empty($$DELETE FROM public.work_measurements RETURNING id$$, 'viewer cannot delete');

-- Estranho
SELECT set_config('request.jwt.claims', '{"sub":"18000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.work_measurements), 0, 'stranger reads no measurement');

-- Apagar a despesa só desliga o vínculo (a medição continua marcada como liberada)
RESET ROLE;
-- sem JWT (SQL editor): o último JWT da sessão é de um estranho, e o lançador não pode apagar despesa paga
SELECT set_config('request.jwt.claims', '{}', true);
DELETE FROM public.expenses WHERE id = '58000000-0000-4000-8000-000000000001';
SELECT is((SELECT expense_id FROM public.work_measurements WHERE id = '68000000-0000-4000-8000-000000000001'), NULL, 'deleting the expense nulls expense_id');
SELECT isnt((SELECT released_at FROM public.work_measurements WHERE id = '68000000-0000-4000-8000-000000000001'), NULL, 'and keeps released_at');

-- O valor da etapa vem do banco, não do cliente: 90% de 9.000,00 menos os 5.400,00 medidos
INSERT INTO public.work_measurements (id, owner_id, work_id, agreement_id, percent_cumulative, amount_cents)
  VALUES ('68000000-0000-4000-8000-000000000003', '18000000-0000-4000-8000-000000000001', '28000000-0000-4000-8000-000000000001', '48000000-0000-4000-8000-000000000001', 90, 1);
SELECT is((SELECT amount_cents FROM public.work_measurements WHERE id = '68000000-0000-4000-8000-000000000003'), 270000::bigint, 'trigger computes the stage amount');
UPDATE public.professional_agreements SET agreed_cents = 100000 WHERE id = '48000000-0000-4000-8000-000000000001';
SELECT throws_ok($$INSERT INTO public.work_measurements (owner_id, work_id, agreement_id, percent_cumulative, amount_cents)
  VALUES ('18000000-0000-4000-8000-000000000001', '28000000-0000-4000-8000-000000000001', '48000000-0000-4000-8000-000000000001', 95, 0)$$,
  'P0001', 'O valor combinado ficou menor que o já medido.', 'agreed value below what was measured is refused');

SELECT * FROM finish();
ROLLBACK;
