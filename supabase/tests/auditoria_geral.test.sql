BEGIN;
SELECT plan(6);

SET LOCAL ROLE postgres;
INSERT INTO auth.users (id, email) VALUES
  ('91000000-0000-4000-8000-000000000001', 'aud-dono@example.com'),
  ('91000000-0000-4000-8000-000000000002', 'aud-lancador@example.com');

INSERT INTO public.works (id, owner_id, name, status) VALUES
  ('91000000-0000-4000-8000-000000000010', '91000000-0000-4000-8000-000000000001', 'Obra Auditoria', 'active');
INSERT INTO public.work_members (work_id, user_id, role) VALUES
  ('91000000-0000-4000-8000-000000000010', '91000000-0000-4000-8000-000000000002', 'launcher');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('91000000-0000-4000-8000-000000000020', '91000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000010', 'Mão de obra', 'labor', 0);

INSERT INTO public.expenses (id, owner_id, work_id, category_id, amount_cents, description, paid, due_on, created_by) VALUES
  ('91000000-0000-4000-8000-0000000000e1', '91000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000010', '91000000-0000-4000-8000-000000000020', 10000, 'Aberta', false, '2026-11-30', '91000000-0000-4000-8000-000000000002'),
  ('91000000-0000-4000-8000-0000000000e2', '91000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000010', '91000000-0000-4000-8000-000000000020', 10000, 'Paga', true, '2026-11-30', '91000000-0000-4000-8000-000000000002');

INSERT INTO public.receipts (id, owner_id, expense_id, storage_path, mime_type, size_bytes) VALUES
  ('91000000-0000-4000-8000-000000000031', '91000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-0000000000e1', '91000000-0000-4000-8000-000000000001/91000000-0000-4000-8000-0000000000e1/a.jpg', 'image/jpeg', 100),
  ('91000000-0000-4000-8000-000000000032', '91000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-0000000000e2', '91000000-0000-4000-8000-000000000001/91000000-0000-4000-8000-0000000000e2/b.jpg', 'image/jpeg', 100);

INSERT INTO public.professional_agreements (id, owner_id, work_id, name, kind, agreed_cents) VALUES
  ('91000000-0000-4000-8000-0000000000a1', '91000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000010', 'José', 'empreitada', 50000);
INSERT INTO public.work_measurements (id, owner_id, work_id, agreement_id, measured_on, percent_cumulative, amount_cents) VALUES
  ('91000000-0000-4000-8000-000000000040', '91000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000010', '91000000-0000-4000-8000-0000000000a1', '2026-11-29', 40, 20000);

-- Test 1-2: lançador apaga recibo de despesa própria não paga, mas não de despesa paga.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '91000000-0000-4000-8000-000000000002', true);

DELETE FROM public.receipts WHERE id = '91000000-0000-4000-8000-000000000031';
DELETE FROM public.receipts WHERE id = '91000000-0000-4000-8000-000000000032';

SET LOCAL ROLE postgres;
SELECT is(
  (SELECT count(*)::int FROM public.receipts WHERE id = '91000000-0000-4000-8000-000000000031'),
  0,
  'lancador remove recibo de despesa propria nao paga (rollback de lote)'
);
SELECT is(
  (SELECT count(*)::int FROM public.receipts WHERE id = '91000000-0000-4000-8000-000000000032'),
  1,
  'lancador nao remove recibo de despesa ja paga'
);

-- Test 3-5: release_work_measurement atômico + idempotente
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '91000000-0000-4000-8000-000000000001', true);

SELECT lives_ok(
  $$SELECT public.release_work_measurement(
    '91000000-0000-4000-8000-000000000010'::uuid,
    '91000000-0000-4000-8000-000000000040'::uuid,
    '91000000-0000-4000-8000-000000000020'::uuid,
    '2026-11-29'::date,
    '2026-12-05'::date
  )$$,
  'release_work_measurement cria despesa e libera medicao na mesma transacao'
);

SELECT is(
  (SELECT released_at IS NOT NULL AND expense_id IS NOT NULL FROM public.work_measurements WHERE id = '91000000-0000-4000-8000-000000000040'),
  true,
  'medicao fica marcada como liberada com expense_id'
);

SELECT is(
  public.release_work_measurement(
    '91000000-0000-4000-8000-000000000010'::uuid,
    '91000000-0000-4000-8000-000000000040'::uuid,
    '91000000-0000-4000-8000-000000000020'::uuid,
    '2026-11-29'::date,
    '2026-12-05'::date
  ),
  (SELECT expense_id FROM public.work_measurements WHERE id = '91000000-0000-4000-8000-000000000040'),
  'repetir release_work_measurement retorna a mesma despesa (idempotente)'
);

-- Test 6: get_work_summary retorna categoryMonths como array
SELECT is(
  jsonb_typeof((public.get_work_summary('91000000-0000-4000-8000-000000000010'::uuid)) -> 'categoryMonths'),
  'array',
  'get_work_summary inclui categoryMonths para dono/acompanhante'
);

SELECT * FROM finish();
ROLLBACK;
