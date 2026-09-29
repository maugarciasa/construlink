BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('11000000-0000-4000-8000-000000000031', 'progress-owner@construlink.test'),
  ('11000000-0000-4000-8000-000000000032', 'progress-other@construlink.test');
INSERT INTO public.works (id, owner_id, name, timezone, created_by) VALUES
  ('21000000-0000-4000-8000-000000000031', '11000000-0000-4000-8000-000000000031', 'Progress test', 'America/Sao_Paulo', '11000000-0000-4000-8000-000000000031'),
  ('21000000-0000-4000-8000-000000000032', '11000000-0000-4000-8000-000000000032', 'Other work', 'America/Sao_Paulo', '11000000-0000-4000-8000-000000000032');
INSERT INTO public.stages (id, work_id, name, planned_end_on, created_by) VALUES
  ('31000000-0000-4000-8000-000000000031', '21000000-0000-4000-8000-000000000031', 'Fundação', (now() at time zone 'America/Sao_Paulo')::date + 1, '11000000-0000-4000-8000-000000000031'),
  ('31000000-0000-4000-8000-000000000033', '21000000-0000-4000-8000-000000000031', 'Cobertura', (now() at time zone 'America/Sao_Paulo')::date - 1, '11000000-0000-4000-8000-000000000031'),
  ('31000000-0000-4000-8000-000000000032', '21000000-0000-4000-8000-000000000032', 'Estrutura', null, '11000000-0000-4000-8000-000000000032');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '11000000-0000-4000-8000-000000000031';

SELECT is(
  (SELECT derived_status FROM public.stage_progress_overview('21000000-0000-4000-8000-000000000031') LIMIT 1),
  'not_started', 'stage begins with an explicit not-started state'
);
SELECT is(
  public.record_stage_progress('21000000-0000-4000-8000-000000000031', '31000000-0000-4000-8000-000000000031', 0, 0, null, null) ->> 'revision',
  '1', 'zero progress is a recorded revision'
);
SELECT is(
  public.record_stage_progress('21000000-0000-4000-8000-000000000031', '31000000-0000-4000-8000-000000000031', 1, 100, 'Etapa concluída', null) ->> 'revision',
  '2', '100 percent is accepted as a second revision'
);
SELECT is(
  (SELECT derived_status FROM public.stage_progress_overview('21000000-0000-4000-8000-000000000031') LIMIT 1),
  'completed', '100 percent derives completion without inventing an actual end date'
);
SELECT is(
  coalesce((SELECT actual_end_on::text FROM public.stage_progress_overview('21000000-0000-4000-8000-000000000031') LIMIT 1), '<null>'),
  '<null>', 'progress does not create an actual date'
);
SELECT throws_ok(
  $$SELECT public.record_stage_progress('21000000-0000-4000-8000-000000000031', '31000000-0000-4000-8000-000000000031', 2, 100.01, null, null)$$,
  '22023', NULL, 'progress above 100 percent is rejected'
);
SELECT throws_ok(
  $$SELECT public.record_stage_progress('21000000-0000-4000-8000-000000000031', '31000000-0000-4000-8000-000000000031', 2, 25, null, (now() at time zone 'America/Sao_Paulo')::date + 1)$$,
  '22023', NULL, 'future local progress date is rejected'
);
SELECT throws_ok(
  $$SELECT public.record_stage_progress('21000000-0000-4000-8000-000000000031', '31000000-0000-4000-8000-000000000031', 1, 25, null, null)$$,
  '40001', NULL, 'stale progress revision is rejected'
);
SELECT is(
  (SELECT count(*)::integer FROM public.stage_progress_revisions WHERE work_id = '21000000-0000-4000-8000-000000000031'),
  2, 'progress history keeps both revisions'
);

SELECT throws_ok(
  $$SELECT public.record_stage_progress('21000000-0000-4000-8000-000000000032', '31000000-0000-4000-8000-000000000032', 0, 10, null, null)$$,
  '42501', NULL, 'foreign progress writes are denied'
);
SELECT is(
  (SELECT derived_status FROM public.stage_progress_overview('21000000-0000-4000-8000-000000000031') WHERE stage_id = '31000000-0000-4000-8000-000000000033'),
  'delayed', 'overdue state uses the local work date'
);
SELECT throws_ok(
  $$UPDATE public.stages SET actual_start_on = '2000-01-01' WHERE work_id = '21000000-0000-4000-8000-000000000031' AND id = '31000000-0000-4000-8000-000000000031'$$,
  '42501', NULL, 'direct edits cannot invent actual dates'
);
SELECT is(
  public.update_stage_schedule('21000000-0000-4000-8000-000000000031', '31000000-0000-4000-8000-000000000031', 1, '2000-01-01', '2000-01-02', '2000-01-01', null) ->> 'version',
  '2', 'actual start date is saved only by explicit schedule action'
);
SELECT is(
  (SELECT actual_start_on::text FROM public.stage_progress_overview('21000000-0000-4000-8000-000000000031') WHERE stage_id = '31000000-0000-4000-8000-000000000031'),
  '2000-01-01', 'explicit actual date appears in the stage overview'
);
SELECT throws_ok(
  $$SELECT public.update_stage_schedule('21000000-0000-4000-8000-000000000031', '31000000-0000-4000-8000-000000000031', 1, null, null, null, null)$$,
  '40001', NULL, 'stale schedule version is rejected'
);
SELECT is(
  (SELECT stage_version FROM public.stage_progress_overview('21000000-0000-4000-8000-000000000031') WHERE stage_id = '31000000-0000-4000-8000-000000000031'),
  2, 'stale schedule version leaves the current version unchanged'
);
SELECT throws_ok(
  $$SELECT public.update_stage_schedule('21000000-0000-4000-8000-000000000031', '31000000-0000-4000-8000-000000000031', 2, '2000-01-03', '2000-01-02', null, null)$$,
  '22023', NULL, 'reversed planned dates are rejected'
);
SELECT is(
  (SELECT count(*)::integer FROM public.construction_journal_entries WHERE work_id = '21000000-0000-4000-8000-000000000032'),
  0, 'foreign journal rows stay hidden'
);

SELECT * FROM finish();
ROLLBACK;
