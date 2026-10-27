BEGIN;
SELECT no_plan();

-- e3..01 dono, e3..02 convidada (e-mail guardado com maiúsculas), e3..03 outra pessoa
INSERT INTO auth.users (id, email) VALUES
  ('e3000000-0000-4000-8000-000000000001', 'dono@convite.test'),
  ('e3000000-0000-4000-8000-000000000002', 'Convidada@Convite.Test'),
  ('e3000000-0000-4000-8000-000000000003', 'outra@convite.test');

INSERT INTO public.works (id, owner_id, name) VALUES
  ('e4000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000001', 'Obra com convite');

-- Constraint recusa formatos inválidos (como postgres, sem RLS)
SELECT throws_ok($$INSERT INTO public.work_invites (work_id, owner_id, invitee_email) VALUES ('e4000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000001', 'Maiuscula@x.com')$$,
  '23514', NULL, 'constraint recusa e-mail com maiúscula');
SELECT throws_ok($$INSERT INTO public.work_invites (work_id, owner_id, invitee_email) VALUES ('e4000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000001', ' espaco@x.com')$$,
  '23514', NULL, 'constraint recusa e-mail com espaço');
SELECT throws_ok($$INSERT INTO public.work_invites (work_id, owner_id, invitee_email) VALUES ('e4000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000001', 'sem-arroba')$$,
  '23514', NULL, 'constraint recusa e-mail sem arroba');
SELECT throws_ok($$INSERT INTO public.work_invites (work_id, owner_id, invitee_email) VALUES ('e4000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000001', 'abc@defg')$$,
  '23514', NULL, 'constraint recusa e-mail sem ponto');

-- Dono cria convite amarrado à convidada, convite sem e-mail e convite amarrado a outra pessoa
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"e3000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
INSERT INTO public.work_invites (token, work_id, role, invitee_email) VALUES
  ('e5000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000001', 'viewer', 'convidada@convite.test');
SELECT lives_ok($$INSERT INTO public.work_invites (token, work_id, role) VALUES ('e5000000-0000-4000-8000-000000000002', 'e4000000-0000-4000-8000-000000000001', 'launcher')$$,
  'dono cria convite sem e-mail');
SELECT lives_ok($$INSERT INTO public.work_invites (token, work_id, role, invitee_email) VALUES ('e5000000-0000-4000-8000-000000000003', 'e4000000-0000-4000-8000-000000000001', 'viewer', 'convidada@convite.test')$$,
  'dono cria convite com e-mail');

-- Outra pessoa (3) tenta aceitar o convite da convidada: recusado e convite segue livre
SELECT set_config('request.jwt.claims', '{"sub":"e3000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT throws_ok($$SELECT public.accept_work_invite('e5000000-0000-4000-8000-000000000001')$$, 'P0001',
  'Este convite foi enviado para outro e-mail.', 'pessoa com outro e-mail não aceita convite amarrado');
SELECT is((SELECT count(*)::int FROM public.work_invites), 0, 'pessoa convidada por outro e-mail não enxerga convites');
RESET ROLE;
SELECT is((SELECT accepted_by FROM public.work_invites WHERE token = 'e5000000-0000-4000-8000-000000000001'), NULL::uuid, 'convite amarrado continua sem uso após recusa');
SELECT is((SELECT count(*)::int FROM public.work_members WHERE user_id = 'e3000000-0000-4000-8000-000000000003'), 0, 'recusa não cria membro');

-- Convidada (com maiúsculas no cadastro) aceita: normalização do e-mail, papel do convite e accepted_at
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"e3000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT is(public.accept_work_invite('e5000000-0000-4000-8000-000000000001'), 'e4000000-0000-4000-8000-000000000001'::uuid, 'convidada aceita convite amarrado ao próprio e-mail');
RESET ROLE;
SELECT is((SELECT accepted_by FROM public.work_invites WHERE token = 'e5000000-0000-4000-8000-000000000001'), 'e3000000-0000-4000-8000-000000000002'::uuid, 'accepted_by é a convidada');
SELECT ok((SELECT accepted_at IS NOT NULL FROM public.work_invites WHERE token = 'e5000000-0000-4000-8000-000000000001'), 'accepted_at registrado');
SELECT is((SELECT role FROM public.work_members WHERE user_id = 'e3000000-0000-4000-8000-000000000002'), 'viewer', 'convidada entra com o papel do convite');

-- Convite sem e-mail continua aceito por qualquer conta (compatibilidade)
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"e3000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT is(public.accept_work_invite('e5000000-0000-4000-8000-000000000002'), 'e4000000-0000-4000-8000-000000000001'::uuid, 'convite sem e-mail aceito por outra conta');

-- Convite já usado continua recusado com a mensagem antiga
SELECT throws_ok($$SELECT public.accept_work_invite('e5000000-0000-4000-8000-000000000001')$$, 'P0001', 'Convite já foi usado.', 'convite amarrado não é reaproveitado');

-- Dono vê o e-mail nos convites pendentes e nos membros (vindo do convite aceito)
SELECT set_config('request.jwt.claims', '{"sub":"e3000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT is(
  (SELECT i->>'inviteeEmail' FROM jsonb_array_elements(public.get_work_summary('e4000000-0000-4000-8000-000000000001')->'invites') i WHERE i->>'token' = 'e5000000-0000-4000-8000-000000000003'),
  'convidada@convite.test', 'resumo do dono traz e-mail do convite pendente');
SELECT is(
  (SELECT m->>'inviteeEmail' FROM jsonb_array_elements(public.get_work_summary('e4000000-0000-4000-8000-000000000001')->'members') m WHERE m->>'userId' = 'e3000000-0000-4000-8000-000000000002'),
  'convidada@convite.test', 'resumo do dono traz e-mail do convite que trouxe o membro');
SELECT ok((SELECT m->'inviteeEmail' = 'null'::jsonb FROM jsonb_array_elements(public.get_work_summary('e4000000-0000-4000-8000-000000000001')->'members') m WHERE m->>'userId' = 'e3000000-0000-4000-8000-000000000003'),
  'membro que entrou por convite sem e-mail vem com inviteeEmail nulo');

-- Exportação LGPD do dono: sem token, com invitee_email
SELECT ok(NOT EXISTS (SELECT 1 FROM jsonb_array_elements(public.export_my_data()->'work_invites') e WHERE e->>'token' IS NOT NULL),
  'exportação do dono não traz o token do convite');
SELECT ok(EXISTS (SELECT 1 FROM jsonb_array_elements(public.export_my_data()->'work_invites') e WHERE e->>'invitee_email' = 'convidada@convite.test'),
  'exportação do dono traz invitee_email');

SELECT * FROM finish();
ROLLBACK;
