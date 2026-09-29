BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('12000000-0000-4000-8000-000000000001', 'boundary-owner@construlink.test');
INSERT INTO public.works (id, owner_id, name, created_by) VALUES
  ('22000000-0000-4000-8000-000000000001', '12000000-0000-4000-8000-000000000001', 'Boundary A', '12000000-0000-4000-8000-000000000001'),
  ('22000000-0000-4000-8000-000000000002', '12000000-0000-4000-8000-000000000001', 'Boundary B', '12000000-0000-4000-8000-000000000001');
INSERT INTO public.categories (id, work_id, name, created_by) VALUES
  ('32000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001', 'Categoria A', '12000000-0000-4000-8000-000000000001'),
  ('32000000-0000-4000-8000-000000000002', '22000000-0000-4000-8000-000000000002', 'Categoria B', '12000000-0000-4000-8000-000000000001');
INSERT INTO public.scope_items (id, work_id, name, item_type, category_id, unit, created_by) VALUES
  ('42000000-0000-4000-8000-000000000002', '22000000-0000-4000-8000-000000000002', 'Escopo B', 'material', '32000000-0000-4000-8000-000000000002', 'un', '12000000-0000-4000-8000-000000000001');
INSERT INTO public.budget_versions (id, work_id, version_number, reason, created_by) VALUES
  ('52000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001', 1, 'Teste FK composta', '12000000-0000-4000-8000-000000000001');

SELECT throws_ok(
  $$INSERT INTO public.scope_items (work_id, name, item_type, category_id, unit, created_by)
    VALUES ('22000000-0000-4000-8000-000000000001', 'Escopo cruzado', 'material', '32000000-0000-4000-8000-000000000002', 'un', '12000000-0000-4000-8000-000000000001')$$,
  '23503', NULL, 'scope item cannot reference a category from another work'
);
SELECT throws_ok(
  $$INSERT INTO public.budget_lines (work_id, budget_version_id, scope_item_id, quantity, unit, unit_price, created_by)
    VALUES ('22000000-0000-4000-8000-000000000001', '52000000-0000-4000-8000-000000000001', '42000000-0000-4000-8000-000000000002', 1, 'un', 10, '12000000-0000-4000-8000-000000000001')$$,
  '23503', NULL, 'budget line cannot reference scope from another work'
);

SELECT * FROM finish();
ROLLBACK;
