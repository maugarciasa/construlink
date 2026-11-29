BEGIN;
SET LOCAL timezone = 'America/Sao_Paulo';
SELECT no_plan();

-- 1b..01 dono, 1b..02 lançador, 1b..03 acompanhante, 1b..04 estranho
INSERT INTO auth.users (id, email) VALUES
  ('1b000000-0000-4000-8000-000000000001', 'dono@prod.test'),
  ('1b000000-0000-4000-8000-000000000002', 'lancador@prod.test'),
  ('1b000000-0000-4000-8000-000000000003', 'acomp@prod.test'),
  ('1b000000-0000-4000-8000-000000000004', 'estranho@prod.test');
INSERT INTO public.works (id, owner_id, name) VALUES
  ('2b000000-0000-4000-8000-000000000001', '1b000000-0000-4000-8000-000000000001', 'Obra Produtos');
INSERT INTO public.work_members (work_id, user_id, role) VALUES
  ('2b000000-0000-4000-8000-000000000001', '1b000000-0000-4000-8000-000000000002', 'launcher'),
  ('2b000000-0000-4000-8000-000000000001', '1b000000-0000-4000-8000-000000000003', 'viewer');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('3b000000-0000-4000-8000-000000000001', '1b000000-0000-4000-8000-000000000001', '2b000000-0000-4000-8000-000000000001', 'Materiais', 'material', 0);

SELECT is((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.work_products'::regclass), true, 'RLS enabled on work_products');
SELECT is((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.expense_items'::regclass), true, 'RLS enabled on expense_items');
SELECT ok(NOT has_function_privilege('anon', 'public.list_work_product_summary(uuid,text,uuid,text)', 'EXECUTE'), 'anon cannot execute list_work_product_summary');
SELECT ok(NOT has_function_privilege('anon', 'public.merge_work_products(uuid,uuid,uuid)', 'EXECUTE'), 'anon cannot execute merge_work_products');

-- Dono: normalização e unicidade contra duplicidade por variação de grafia
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"1b000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

SELECT lives_ok($$
  INSERT INTO public.work_products (id, owner_id, work_id, name, default_unit, default_category_id)
  VALUES ('4b000000-0000-4000-8000-000000000001', '1b000000-0000-4000-8000-000000000001', '2b000000-0000-4000-8000-000000000001', '  Cimento   CP-II  ', 'sc', '3b000000-0000-4000-8000-000000000001')
$$, 'owner inserts normalized product');

SELECT is((SELECT name FROM public.work_products WHERE id = '4b000000-0000-4000-8000-000000000001'), 'Cimento CP-II', 'name whitespace collapsed');

SELECT throws_ok($$
  INSERT INTO public.work_products (owner_id, work_id, name, default_unit)
  VALUES ('1b000000-0000-4000-8000-000000000001', '2b000000-0000-4000-8000-000000000001', 'cimento cp ii', 'sc')
$$, '23505', NULL, 'case/hyphen variation rejected by unique normalized_name');

-- Criação idempotente com itens em parcela 1 de 2 (sem duplicar na parcela 2)
SELECT lives_ok($$
  SELECT public.create_expense_once(
    '5b000000-0000-4000-8000-000000000001'::uuid,
    jsonb_build_array(
      jsonb_build_object(
        'work_id', '2b000000-0000-4000-8000-000000000001',
        'category_id', '3b000000-0000-4000-8000-000000000001',
        'occurred_on', '2026-10-10',
        'amount_cents', 20000,
        'description', 'Cimento CP-II (1/2)',
        'paid', false,
        'due_on', '2026-11-10',
        'items', jsonb_build_array(
          jsonb_build_object('product_name', 'Cimento CP-II', 'unit', 'sc', 'quantity', 10, 'unit_price_cents', 4000, 'total_cents', 40000)
        )
      ),
      jsonb_build_object(
        'work_id', '2b000000-0000-4000-8000-000000000001',
        'category_id', '3b000000-0000-4000-8000-000000000001',
        'occurred_on', '2026-10-10',
        'amount_cents', 20000,
        'description', 'Cimento CP-II (2/2)',
        'paid', false,
        'due_on', '2026-12-10'
      )
    )
  )
$$, 'idempotent creation attaches items to installment 1');

SELECT is((SELECT count(*)::int FROM public.expense_items WHERE work_id = '2b000000-0000-4000-8000-000000000001'), 1, 'only 1 expense_item row for 2 installments');
SELECT is((public.list_work_product_summary('2b000000-0000-4000-8000-000000000001')->>'totalProductsCents')::bigint, 40000::bigint, 'product summary counts 40000 once');
SELECT is((public.list_work_product_summary('2b000000-0000-4000-8000-000000000001')->>'unitemizedCount')::int, 0, 'installment 2 is not counted as unitemized');

-- Lançador: lê catálogo e lança despesa própria com produto novo/existente; não vê resumo consolidado nem edita despesa paga
SELECT set_config('request.jwt.claims', '{"sub":"1b000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.work_products WHERE work_id = '2b000000-0000-4000-8000-000000000001'), 1, 'launcher sees catalog products');
SELECT throws_ok($$SELECT public.list_work_product_summary('2b000000-0000-4000-8000-000000000001')$$, '42501', NULL, 'launcher cannot read product summary');
SELECT lives_ok($$
  SELECT public.create_expense_once(
    '5b000000-0000-4000-8000-000000000002'::uuid,
    jsonb_build_array(jsonb_build_object(
      'work_id', '2b000000-0000-4000-8000-000000000001',
      'category_id', '3b000000-0000-4000-8000-000000000001',
      'occurred_on', '2026-10-12',
      'amount_cents', 15000,
      'description', 'Areia Média',
      'paid', false,
      'due_on', '2026-10-12',
      'items', jsonb_build_array(
        jsonb_build_object('product_name', 'Areia Média', 'unit', 'm³', 'quantity', 1.5, 'unit_price_cents', 10000, 'total_cents', 15000)
      )
    ))
  )
$$, 'launcher creates expense with new product');
SELECT is((SELECT count(*)::int FROM public.work_products WHERE work_id = '2b000000-0000-4000-8000-000000000001'), 2, 'launcher added Areia Média to catalog');

-- Acompanhante: lê resumo, não escreve
SELECT set_config('request.jwt.claims', '{"sub":"1b000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT is((public.list_work_product_summary('2b000000-0000-4000-8000-000000000001')->>'totalProductsCents')::bigint, 55000::bigint, 'viewer reads product summary');
SELECT throws_ok($$
  INSERT INTO public.work_products (owner_id, work_id, name, default_unit)
  VALUES ('1b000000-0000-4000-8000-000000000001', '2b000000-0000-4000-8000-000000000001', 'Brita', 'm³')
$$, '42501', NULL, 'viewer cannot insert product');

-- Estranho: nada
SELECT set_config('request.jwt.claims', '{"sub":"1b000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.work_products), 0, 'stranger sees no products');
SELECT is((SELECT count(*)::int FROM public.expense_items), 0, 'stranger sees no expense items');

-- Dono: unificação de produtos
SELECT set_config('request.jwt.claims', '{"sub":"1b000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
INSERT INTO public.work_products (id, owner_id, work_id, name, default_unit)
VALUES ('4b000000-0000-4000-8000-000000000099', '1b000000-0000-4000-8000-000000000001', '2b000000-0000-4000-8000-000000000001', 'Cimento Votoran', 'sc');
SELECT lives_ok($$
  SELECT public.merge_work_products('2b000000-0000-4000-8000-000000000001', '4b000000-0000-4000-8000-000000000099', '4b000000-0000-4000-8000-000000000001')
$$, 'owner merges duplicate product');
SELECT is((SELECT count(*)::int FROM public.work_products WHERE id = '4b000000-0000-4000-8000-000000000099'), 0, 'merged source product removed');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
