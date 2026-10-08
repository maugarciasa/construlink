BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('13000000-0000-4000-8000-0000000000a1', 'auditoria-dono@construlink.test'),
  ('13000000-0000-4000-8000-0000000000b1', 'auditoria-outro@construlink.test');
INSERT INTO public.works (id, owner_id, name) VALUES ('23000000-0000-4000-8000-0000000000a1', '13000000-0000-4000-8000-0000000000a1', 'Obra');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('33000000-0000-4000-8000-0000000000a1', '13000000-0000-4000-8000-0000000000a1', '23000000-0000-4000-8000-0000000000a1', 'Materiais', 'material', 0);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"13000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);

SELECT throws_ok($$INSERT INTO public.work_members (work_id, user_id) VALUES ('23000000-0000-4000-8000-0000000000a1', '13000000-0000-4000-8000-0000000000b1')$$,
  '42501', NULL, 'dono não adiciona membro direto: só o convite aceito cria vínculo');

SELECT lives_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description) VALUES ('13000000-0000-4000-8000-0000000000a1', '23000000-0000-4000-8000-0000000000a1', '33000000-0000-4000-8000-0000000000a1', 100, 'em obra ativa')$$,
  'obra ativa aceita despesa');
UPDATE public.works SET status = 'archived' WHERE id = '23000000-0000-4000-8000-0000000000a1';
SELECT throws_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description) VALUES ('13000000-0000-4000-8000-0000000000a1', '23000000-0000-4000-8000-0000000000a1', '33000000-0000-4000-8000-0000000000a1', 100, 'em obra arquivada')$$,
  'P0001', 'Obra arquivada. Reative para lançar despesas.', 'obra arquivada recusa despesa nova');

SELECT * FROM finish();
ROLLBACK;
