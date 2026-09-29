BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('14000000-0000-4000-8000-000000000001', 'budget-commands-owner@construlink.test');
INSERT INTO public.works (id, owner_id, name, created_by) VALUES
  ('24000000-0000-4000-8000-000000000001', '14000000-0000-4000-8000-000000000001', 'Budget commands', '14000000-0000-4000-8000-000000000001'),
  ('24000000-0000-4000-8000-000000000002', '14000000-0000-4000-8000-000000000001', 'Zero budget', '14000000-0000-4000-8000-000000000001');
INSERT INTO public.categories (id, work_id, name, created_by) VALUES
  ('34000000-0000-4000-8000-000000000001', '24000000-0000-4000-8000-000000000001', 'Materiais', '14000000-0000-4000-8000-000000000001'),
  ('34000000-0000-4000-8000-000000000002', '24000000-0000-4000-8000-000000000001', 'Estrutura', '14000000-0000-4000-8000-000000000001'),
  ('34000000-0000-4000-8000-000000000003', '24000000-0000-4000-8000-000000000002', 'Materiais', '14000000-0000-4000-8000-000000000001');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '14000000-0000-4000-8000-000000000001';
SELECT is(
  public.budget_snapshot('24000000-0000-4000-8000-000000000001')->>'current_total_cents',
  NULL,
  'budget without published version remains undefined'
);
SELECT set_config('test.budget_draft', public.create_budget_draft(
  '24000000-0000-4000-8000-000000000001', 'Orçamento inicial'
)::text, true);
SELECT throws_ok(
  $$SELECT public.create_budget_draft('24000000-0000-4000-8000-000000000001', 'Revisão concorrente')$$,
  '55000', NULL, 'one open budget draft prevents parallel revisions from sharing a stale base'
);
SELECT public.save_budget_line(
  '24000000-0000-4000-8000-000000000001', current_setting('test.budget_draft')::uuid, 1,
  jsonb_build_object(
    'scope_item_id', NULL, 'name', 'Alvenaria', 'item_type', 'material', 'cost_domain', 'construction',
    'category_id', '34000000-0000-4000-8000-000000000001', 'stage_id', NULL, 'environment_id', NULL,
    'unit', 'm²', 'quantity', '0.500000', 'unit_price', '0.015000', 'notes', NULL
  )
);
SELECT throws_ok(
  $$SELECT public.save_budget_line(
    '24000000-0000-4000-8000-000000000001', current_setting('test.budget_draft')::uuid, 2,
    jsonb_build_object(
      'scope_item_id', NULL, 'name', 'Campo extra', 'item_type', 'material', 'cost_domain', 'construction',
      'category_id', '34000000-0000-4000-8000-000000000001', 'unit', 'm²', 'quantity', '1', 'unit_price', '0',
      'unexpected', 'value'
    )
  )$$,
  '22023', NULL, 'save rejects unknown budget line fields'
);
SELECT throws_ok(
  $$SELECT public.save_budget_line(
    '24000000-0000-4000-8000-000000000001', current_setting('test.budget_draft')::uuid, NULL::integer,
    jsonb_build_object(
      'scope_item_id', NULL, 'name', 'Versão ausente', 'item_type', 'material', 'cost_domain', 'construction',
      'category_id', '34000000-0000-4000-8000-000000000001', 'unit', 'm²', 'quantity', '1', 'unit_price', '0'
    )
  )$$,
  '40001', NULL, 'save rejects a missing expected version'
);
SELECT throws_ok(
  $$SELECT public.save_budget_line(
    '24000000-0000-4000-8000-000000000001', current_setting('test.budget_draft')::uuid, 1,
    jsonb_build_object(
      'scope_item_id', NULL, 'name', 'Alvenaria duplicada', 'item_type', 'material', 'cost_domain', 'construction',
      'category_id', '34000000-0000-4000-8000-000000000001', 'unit', 'm²', 'quantity', '1', 'unit_price', '0'
    )
  )$$,
  '40001', NULL, 'stale draft edit is rejected by optimistic version check'
);
SELECT throws_ok(
  $$SELECT public.delete_budget_line(
    '24000000-0000-4000-8000-000000000001', current_setting('test.budget_draft')::uuid,
    (SELECT id FROM public.budget_lines WHERE work_id = '24000000-0000-4000-8000-000000000001'
      AND budget_version_id = current_setting('test.budget_draft')::uuid LIMIT 1), NULL::integer
  )$$,
  '40001', NULL, 'delete rejects a missing expected version'
);
SELECT throws_ok(
  $$SELECT public.publish_budget(
    '24000000-0000-4000-8000-000000000001', current_setting('test.budget_draft')::uuid, NULL::integer
  )$$,
  '40001', NULL, 'publish rejects a missing expected version'
);
SELECT is(
  public.budget_snapshot('24000000-0000-4000-8000-000000000001')->>'current_total_cents',
  NULL,
  'draft is not mistaken for a published budget'
);
SELECT lives_ok(
  $$SELECT public.publish_budget(
    '24000000-0000-4000-8000-000000000001', current_setting('test.budget_draft')::uuid, 2
  )$$,
  'owner can publish a draft at its current version'
);
SELECT is(
  public.budget_snapshot('24000000-0000-4000-8000-000000000001')->>'current_total_cents',
  '1',
  'fractional quantity and fractional unit price round once to exact cent'
);
SELECT is(
  public.budget_snapshot('24000000-0000-4000-8000-000000000001') #>> '{lines,0,quantity}',
  '0.500000',
  'budget snapshot serializes exact quantity as text'
);
SELECT is(
  public.budget_snapshot('24000000-0000-4000-8000-000000000001') #>> '{lines,0,unit_price}',
  '0.015000',
  'budget snapshot serializes exact unit price as text'
);
SELECT is(
  public.budget_snapshot('24000000-0000-4000-8000-000000000001') #>> '{lines,0,line_total_cents}',
  '1',
  'budget snapshot serializes cents as integer text'
);
SELECT is((SELECT count(*) FROM public.budget_versions
  WHERE work_id = '24000000-0000-4000-8000-000000000001' AND is_initial), 1::bigint,
  'one immutable baseline exists');
SELECT is(has_table_privilege('authenticated', 'public.budget_lines', 'DELETE'), false,
  'authenticated cannot delete budget rows outside the owner-checked command');

UPDATE public.scope_items
SET name = 'Alvenaria reclassificada', category_id = '34000000-0000-4000-8000-000000000002'
WHERE id = (public.budget_snapshot('24000000-0000-4000-8000-000000000001') #>> '{lines,0,scope_item_id}')::uuid;
SELECT is(
  public.budget_snapshot('24000000-0000-4000-8000-000000000001') #>> '{lines,0,name}',
  'Alvenaria',
  'published budget line keeps its historical item label after reclassification'
);
SELECT is(
  public.budget_snapshot('24000000-0000-4000-8000-000000000001') #>> '{lines,0,category_name}',
  'Materiais',
  'published budget line keeps its historical category after reclassification'
);
SELECT set_config('test.revision_draft', public.create_budget_draft(
  '24000000-0000-4000-8000-000000000001', 'Atualização de quantidades'
)::text, true);
SELECT is((SELECT count(*) FROM public.budget_lines
  WHERE work_id = '24000000-0000-4000-8000-000000000001'
    AND budget_version_id = current_setting('test.revision_draft')::uuid), 1::bigint,
  'revision starts from a copy of current budget');
SELECT lives_ok(
  $$SELECT public.publish_budget(
    '24000000-0000-4000-8000-000000000001', current_setting('test.revision_draft')::uuid, 2
  )$$,
  'revision publishes with an explicit reason and current version'
);
SELECT is((SELECT count(*) FROM public.budget_versions
  WHERE work_id = '24000000-0000-4000-8000-000000000001' AND is_initial), 1::bigint,
  'revision never replaces the initial baseline');
SELECT is((SELECT count(*) FROM public.finance_events
  WHERE work_id = '24000000-0000-4000-8000-000000000001'), 0::bigint,
  'budget publication does not create financial effects');
SELECT set_config('test.delete_draft', public.create_budget_draft(
  '24000000-0000-4000-8000-000000000001', 'Revisão removível'
)::text, true);
SELECT lives_ok(
  $$SELECT public.delete_budget_line(
    '24000000-0000-4000-8000-000000000001', current_setting('test.delete_draft')::uuid,
    (SELECT id FROM public.budget_lines WHERE work_id = '24000000-0000-4000-8000-000000000001'
      AND budget_version_id = current_setting('test.delete_draft')::uuid LIMIT 1), 2
  )$$,
  'owner can remove an item through the protected draft command'
);
SELECT is((SELECT count(*) FROM public.budget_lines
  WHERE work_id = '24000000-0000-4000-8000-000000000001'
    AND budget_version_id = current_setting('test.delete_draft')::uuid), 0::bigint,
  'protected deletion removes only the draft line');
SELECT is((SELECT version FROM public.budget_versions
  WHERE id = current_setting('test.delete_draft')::uuid), 3,
  'protected deletion advances the draft version');

SELECT is(
  public.budget_snapshot('24000000-0000-4000-8000-000000000002')->>'current_total_cents',
  NULL,
  'second work starts without a budget'
);
SELECT set_config('test.zero_draft', public.create_budget_draft(
  '24000000-0000-4000-8000-000000000002', 'Orçamento inicial'
)::text, true);
SELECT public.save_budget_line(
  '24000000-0000-4000-8000-000000000002', current_setting('test.zero_draft')::uuid, 1,
  jsonb_build_object(
    'scope_item_id', NULL, 'name', 'Serviço sem custo previsto', 'item_type', 'service', 'cost_domain', 'construction',
    'category_id', '34000000-0000-4000-8000-000000000003', 'unit', 'un', 'quantity', '1', 'unit_price', '0'
  )
);
SELECT lives_ok(
  $$SELECT public.publish_budget(
    '24000000-0000-4000-8000-000000000002', current_setting('test.zero_draft')::uuid, 2
  )$$,
  'owner can publish an explicit zero budget'
);
SELECT is(
  public.budget_snapshot('24000000-0000-4000-8000-000000000002')->>'current_total_cents',
  '0',
  'explicit zero differs from an undefined budget'
);

SELECT set_config('test.forecast_draft', public.create_forecast_draft(
  '24000000-0000-4000-8000-000000000001', 'Revisão manual', current_date, false
)::text, true);
SELECT public.save_forecast_line(
  '24000000-0000-4000-8000-000000000001', current_setting('test.forecast_draft')::uuid, 1,
  (public.budget_snapshot('24000000-0000-4000-8000-000000000001') #>> '{lines,0,scope_item_id}')::uuid,
  '12345', 'Estimativa revisada manualmente'
);
SELECT throws_ok(
  $$SELECT public.publish_forecast(
    '24000000-0000-4000-8000-000000000001', current_setting('test.forecast_draft')::uuid, 1
  )$$,
  '40001', NULL, 'forecast publication rejects a stale draft version'
);
SELECT throws_ok(
  $$SELECT public.publish_forecast(
    '24000000-0000-4000-8000-000000000001', current_setting('test.forecast_draft')::uuid, NULL::integer
  )$$,
  '40001', NULL, 'forecast publication rejects a missing expected version'
);
SELECT lives_ok(
  $$SELECT public.publish_forecast(
    '24000000-0000-4000-8000-000000000001', current_setting('test.forecast_draft')::uuid, 2
  )$$,
  'owner can publish a manually entered U forecast'
);
SELECT is(public.forecast_snapshot('24000000-0000-4000-8000-000000000001')->>'is_stale', 'false',
  'published manual U starts current');
SELECT is(public.forecast_snapshot('24000000-0000-4000-8000-000000000001') #>> '{lines,0,remaining_cost_cents}', '12345',
  'U is stored as exact integer text without budget-derived inference');
SELECT set_config('test.forecast_stale_draft', public.create_forecast_draft(
  '24000000-0000-4000-8000-000000000001', 'Revisão manual em andamento', current_date, false
)::text, true);
SELECT public.save_forecast_line(
  '24000000-0000-4000-8000-000000000001', current_setting('test.forecast_stale_draft')::uuid, 1,
  (public.budget_snapshot('24000000-0000-4000-8000-000000000001') #>> '{lines,0,scope_item_id}')::uuid,
  '23456', 'Rascunho anterior à compra'
);

RESET ROLE;
INSERT INTO public.operations (id, work_id, description, created_by) VALUES
  ('94000000-0000-4000-8000-000000000001', '24000000-0000-4000-8000-000000000001', 'Commitment fixture', '14000000-0000-4000-8000-000000000001');
INSERT INTO public.operation_items (id, work_id, operation_id, scope_item_id, description, item_type, quantity, unit, unit_price, created_by) VALUES
  ('95000000-0000-4000-8000-000000000001', '24000000-0000-4000-8000-000000000001', '94000000-0000-4000-8000-000000000001',
    (public.budget_snapshot('24000000-0000-4000-8000-000000000001') #>> '{lines,0,scope_item_id}')::uuid,
    'Alvenaria', 'material', 1, 'm²', 1, '14000000-0000-4000-8000-000000000001');
INSERT INTO public.finance_events (id, work_id, actor_id, type, occurred_on, reason, idempotency_key, command_version) VALUES
  ('96000000-0000-4000-8000-000000000001', '24000000-0000-4000-8000-000000000001', '14000000-0000-4000-8000-000000000001',
    'confirm_commitment', current_date, 'Invalidation fixture', '97000000-0000-4000-8000-000000000001', 1);
INSERT INTO public.commitment_effects (work_id, finance_event_id, operation_item_id, quantity_delta, amount_delta_cents, occurred_on) VALUES
  ('24000000-0000-4000-8000-000000000001', '96000000-0000-4000-8000-000000000001', '95000000-0000-4000-8000-000000000001', 1, 5000, current_date);
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '14000000-0000-4000-8000-000000000001';
SELECT is(public.forecast_snapshot('24000000-0000-4000-8000-000000000001')->>'is_stale', 'true',
  'a new commitment marks the current forecast stale');
SELECT is(public.forecast_snapshot('24000000-0000-4000-8000-000000000001') #>> '{lines,0,remaining_cost_cents}', '12345',
  'a commitment does not silently consume manual U');
SELECT is((SELECT status FROM public.forecast_versions
  WHERE id = current_setting('test.forecast_stale_draft')::uuid), 'stale',
  'a commitment archives an open forecast draft as stale');
SELECT is((SELECT is_stale FROM public.forecast_versions
  WHERE id = current_setting('test.forecast_stale_draft')::uuid), true,
  'stale draft retains its explicit stale marker');
SELECT is((SELECT remaining_cost_cents::text FROM public.forecast_lines
  WHERE forecast_version_id = current_setting('test.forecast_stale_draft')::uuid), '23456',
  'stale draft keeps its manually entered U in history');
SELECT throws_ok(
  $$SELECT public.publish_forecast('24000000-0000-4000-8000-000000000001',
    current_setting('test.forecast_stale_draft')::uuid, 2)$$,
  '55000', NULL, 'stale U cannot be published after financial activity'
);
SELECT set_config('test.forecast_fresh_draft', public.create_forecast_draft(
  '24000000-0000-4000-8000-000000000001', 'Revisão após a compra', current_date, false
)::text, true);
SELECT is((SELECT status FROM public.forecast_versions
  WHERE id = current_setting('test.forecast_fresh_draft')::uuid), 'draft',
  'a fresh U revision can replace an invalidated draft');
SELECT throws_ok(
  $$SELECT public.publish_forecast('24000000-0000-4000-8000-000000000001',
    current_setting('test.forecast_fresh_draft')::uuid, NULL::integer)$$,
  '40001', NULL, 'forecast publication rejects a null version before coverage checks'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
