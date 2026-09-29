BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('11000000-0000-4000-8000-000000000041', 'assistant-owner@construlink.test'),
  ('11000000-0000-4000-8000-000000000042', 'assistant-other@construlink.test');
INSERT INTO public.works (id, owner_id, name, timezone, created_by) VALUES
  ('21000000-0000-4000-8000-000000000041', '11000000-0000-4000-8000-000000000041', 'Assistant work', 'America/Sao_Paulo', '11000000-0000-4000-8000-000000000041'),
  ('21000000-0000-4000-8000-000000000042', '11000000-0000-4000-8000-000000000042', 'Other work', 'America/Sao_Paulo', '11000000-0000-4000-8000-000000000042');
INSERT INTO app_private.assistant_monthly_budgets (user_id, monthly_budget_usd) VALUES
  ('11000000-0000-4000-8000-000000000041', 1.000000);

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '11000000-0000-4000-8000-000000000041';

SELECT is(
  public.assistant_configuration_available('21000000-0000-4000-8000-000000000041', 1.000000),
  true,
  'entry can be shown only when owner and private budget are configured'
);
SELECT is(
  public.assistant_configuration_available('21000000-0000-4000-8000-000000000042', 1.000000),
  false,
  'foreign work does not expose assistant availability'
);

SELECT throws_ok(
  $$SELECT public.reserve_assistant_request(
    '41000000-0000-4000-8000-000000000040',
    '11000000-0000-4000-8000-000000000041',
    '21000000-0000-4000-8000-000000000041',
    'openai', 'test-model', 55, 0.100000, 99.000000, now() + interval '5 minutes'
  )$$,
  '42501', NULL, 'authenticated clients cannot call the budget RPC or raise its environment limit'
);

SET LOCAL ROLE service_role;
SELECT is(
  public.reserve_assistant_request(
    '41000000-0000-4000-8000-000000000041',
    '11000000-0000-4000-8000-000000000041',
    '21000000-0000-4000-8000-000000000041',
    'openai', 'test-model', 55, 0.100000, 0.200000, now() + interval '5 minutes'
  ),
  '41000000-0000-4000-8000-000000000041'::uuid,
  'server can reserve a request under a lower environment limit'
);
SELECT throws_ok(
  $$SELECT public.reserve_assistant_request(
    '41000000-0000-4000-8000-000000000048',
    '11000000-0000-4000-8000-000000000041',
    '21000000-0000-4000-8000-000000000041',
    'openai', 'test-model', 55, 0.110000, 0.200000, now() + interval '5 minutes'
  )$$,
  '55000', NULL, 'server environment limit lowers the private database ceiling'
);
SELECT is(
  public.reserve_assistant_request(
    '41000000-0000-4000-8000-000000000046',
    '11000000-0000-4000-8000-000000000041',
    '21000000-0000-4000-8000-000000000041',
    'openai', 'test-model', 55, 0.400000, 1.000000, now() + interval '5 minutes'
  ),
  '41000000-0000-4000-8000-000000000046'::uuid,
  'a second request reserves its full worst-case cost'
);
RESET ROLE;
UPDATE public.assistant_requests
  SET reservation_expires_at = now() - interval '1 minute'
  WHERE id = '41000000-0000-4000-8000-000000000046';
SET LOCAL ROLE service_role;
SELECT throws_ok(
  $$SELECT public.reserve_assistant_request(
    '41000000-0000-4000-8000-000000000047',
    '11000000-0000-4000-8000-000000000041',
    '21000000-0000-4000-8000-000000000041',
    'openai', 'test-model', 55, 0.800000, 1.000000, now() + interval '5 minutes'
  )$$,
  '55000', NULL,
  'an expired unfinished reservation still consumes the monthly cap'
);
SELECT is(
  public.finish_assistant_request('41000000-0000-4000-8000-000000000041', '11000000-0000-4000-8000-000000000041', 'succeeded', 'test-model-2026-09-01', 300, 80, 0.150000),
  true,
  'owner can finish a request with provider usage and fixed-point cost'
);
RESET ROLE;
SELECT is(
  (SELECT actual_cost_usd FROM public.assistant_requests WHERE id = '41000000-0000-4000-8000-000000000041'),
  0.150000::numeric,
  'only cost metadata is stored'
);
SELECT is(
  (SELECT count(*)::integer FROM public.assistant_requests WHERE user_id = '11000000-0000-4000-8000-000000000041'),
  2,
  'request metadata is visible to its owner'
);
SELECT is(
  (SELECT count(*)::integer FROM public.finance_events WHERE work_id = '21000000-0000-4000-8000-000000000041'),
  0,
  'assistant usage does not create a financial event'
);
SET LOCAL ROLE service_role;
SELECT throws_ok(
  $$SELECT public.finish_assistant_request('41000000-0000-4000-8000-000000000041', '11000000-0000-4000-8000-000000000042', 'succeeded', 'test-model-2026-09-01', 300, 80, 0.150000)$$,
  '42501', NULL, 'server cannot finalize another user owners usage row'
);
SELECT throws_ok(
  $$SELECT public.reserve_assistant_request('41000000-0000-4000-8000-000000000043', '11000000-0000-4000-8000-000000000041', '21000000-0000-4000-8000-000000000042', 'openai', 'test-model', 55, 0.100000, 1.000000, now() + interval '5 minutes')$$,
  '42501', NULL, 'server cannot reserve a request against another users work'
);
SELECT throws_ok(
  $$SELECT public.reserve_assistant_request('41000000-0000-4000-8000-000000000045', '11000000-0000-4000-8000-000000000042', '21000000-0000-4000-8000-000000000042', 'openai', 'test-model', 55, 0.100000, 1.000000, now() + interval '5 minutes')$$,
  '55001', NULL, 'missing private budget blocks server-side reservation'
);
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '11000000-0000-4000-8000-000000000041';
SELECT throws_ok(
  $$SELECT public.reserve_assistant_request('41000000-0000-4000-8000-000000000042', '11000000-0000-4000-8000-000000000041', '21000000-0000-4000-8000-000000000041', 'openai', 'test-model', 55, 0.860000, 99.000000, now() + interval '5 minutes')$$,
  '42501', NULL, 'authenticated clients cannot call the budget RPC or raise either ceiling'
);
SELECT throws_ok(
  $$INSERT INTO public.assistant_requests (id, user_id, work_id, provider, model, status, input_characters, reserved_cost_usd, reservation_expires_at) VALUES ('41000000-0000-4000-8000-000000000044', '11000000-0000-4000-8000-000000000041', '21000000-0000-4000-8000-000000000041', 'openai', 'test-model', 'reserved', 55, 0.100000, now() + interval '5 minutes')$$,
  '42501', NULL, 'clients cannot insert usage records outside the reservation function'
);

SET LOCAL "request.jwt.claim.sub" = '11000000-0000-4000-8000-000000000042';
SELECT is(
  (SELECT count(*)::integer FROM public.assistant_requests),
  0,
  'request metadata stays hidden from other users'
);
SELECT is(
  public.assistant_configuration_available('21000000-0000-4000-8000-000000000042', 1.000000),
  false,
  'missing private budget keeps an otherwise authenticated users assistant offline'
);
SELECT throws_ok(
  $$SELECT public.finish_assistant_request('41000000-0000-4000-8000-000000000041', '11000000-0000-4000-8000-000000000041', 'succeeded', 'test-model-2026-09-01', 300, 80, 0.150000)$$,
  '42501', NULL, 'another user cannot complete or alter an owners usage row'
);

SELECT * FROM finish();
ROLLBACK;
