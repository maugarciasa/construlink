BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('11000000-0000-4000-8000-000000000001', 'identity-owner@construlink.test'),
  ('11000000-0000-4000-8000-000000000002', 'identity-other@construlink.test');
INSERT INTO public.works (id, owner_id, name, created_by) VALUES
  ('21000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000001', 'Identity test', '11000000-0000-4000-8000-000000000001');
INSERT INTO public.stages (id, work_id, name, sort_order, created_by) VALUES
  ('31000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000001', 'Etapa identity', 1, '11000000-0000-4000-8000-000000000001');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '11000000-0000-4000-8000-000000000001';
SELECT throws_ok($$UPDATE public.works SET owner_id = '11000000-0000-4000-8000-000000000002' WHERE id = '21000000-0000-4000-8000-000000000001'$$, '23514', NULL, 'work ownership cannot change');
SELECT throws_ok($$UPDATE public.works SET id = '21000000-0000-4000-8000-000000000002' WHERE id = '21000000-0000-4000-8000-000000000001'$$, '23514', NULL, 'work identity cannot change');
SELECT throws_ok($$UPDATE public.works SET created_by = '11000000-0000-4000-8000-000000000002' WHERE id = '21000000-0000-4000-8000-000000000001'$$, '23514', NULL, 'work creation author cannot change');
SELECT throws_ok($$UPDATE public.stages SET created_by = '11000000-0000-4000-8000-000000000002' WHERE id = '31000000-0000-4000-8000-000000000001'$$, '23514', NULL, 'classification creation author cannot change');
SELECT throws_ok($$UPDATE public.works SET timezone = 'Invalid/Timezone' WHERE id = '21000000-0000-4000-8000-000000000001'$$, '22023', NULL, 'work timezone must be a PostgreSQL timezone name');
SELECT is((SELECT timezone FROM public.works WHERE id = '21000000-0000-4000-8000-000000000001'), 'America/Sao_Paulo', 'invalid timezone update leaves stored timezone unchanged');
SELECT lives_ok($$UPDATE public.works SET timezone = 'America/Manaus' WHERE id = '21000000-0000-4000-8000-000000000001'$$, 'valid IANA timezone remains editable');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
