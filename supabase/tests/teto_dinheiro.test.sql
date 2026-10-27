BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES ('19000000-0000-4000-8000-000000000001', 'teto@construlink.test');
INSERT INTO public.works (id, owner_id, name) VALUES
  ('29000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-000000000001', 'Obra teto');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('39000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-000000000001', '29000000-0000-4000-8000-000000000001', 'Material', 'material', 0);

SELECT lives_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, occurred_on, amount_cents, description)
  VALUES ('19000000-0000-4000-8000-000000000001', '29000000-0000-4000-8000-000000000001', '39000000-0000-4000-8000-000000000001', '2026-10-01', 100000000000, 'no teto')$$,
  'despesa exatamente no teto é aceita');
SELECT throws_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, occurred_on, amount_cents, description)
  VALUES ('19000000-0000-4000-8000-000000000001', '29000000-0000-4000-8000-000000000001', '39000000-0000-4000-8000-000000000001', '2026-10-01', 100000000001, 'acima')$$,
  '23514', NULL, 'despesa acima do teto é recusada');
SELECT throws_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, occurred_on, amount_cents, description)
  VALUES ('19000000-0000-4000-8000-000000000001', '29000000-0000-4000-8000-000000000001', '39000000-0000-4000-8000-000000000001', '2026-10-01', 5000000000000000000, 'estouro')$$,
  '23514', NULL, 'valor na casa de 5e18 é recusado antes de estourar o sum');
SELECT throws_ok($$INSERT INTO public.budget_items (owner_id, work_id, category_id, planned_cents)
  VALUES ('19000000-0000-4000-8000-000000000001', '29000000-0000-4000-8000-000000000001', '39000000-0000-4000-8000-000000000001', 100000000001)$$,
  '23514', NULL, 'previsto acima do teto é recusado');

SELECT is((SELECT count(*)::int FROM pg_constraint
  WHERE conname IN ('expenses_amount_max', 'expense_payments_amount_max', 'budget_items_planned_max',
                    'professional_agreements_agreed_max', 'work_measurements_amount_max', 'work_quote_offers_total_max')
    AND convalidated), 6, 'as seis constraints de teto existem e estão validadas');

SELECT * FROM finish();
ROLLBACK;
