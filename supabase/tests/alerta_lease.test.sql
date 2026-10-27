BEGIN;
SELECT no_plan();

-- um dono, uma obra, uma categoria, um aparelho e uma despesa que vence hoje (aviso "hoje")
INSERT INTO auth.users (id, email) VALUES ('7c000000-0000-4000-8000-000000000001', 'lease@alerta.test');
INSERT INTO public.works (id, owner_id, name) VALUES ('7c000000-0000-4000-8000-000000000011', '7c000000-0000-4000-8000-000000000001', 'Casa lease');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('7c000000-0000-4000-8000-000000000021', '7c000000-0000-4000-8000-000000000001', '7c000000-0000-4000-8000-000000000011', 'M', 'material', 0);
INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth) VALUES
  ('7c000000-0000-4000-8000-000000000001', 'https://fcm.googleapis.com/fcm/send/lease', repeat('a', 30), repeat('b', 12));
INSERT INTO public.expenses (id, owner_id, work_id, category_id, amount_cents, description, paid, due_on)
VALUES ('7c000000-0000-4000-8000-000000000031', '7c000000-0000-4000-8000-000000000001', '7c000000-0000-4000-8000-000000000011',
  '7c000000-0000-4000-8000-000000000021', 2500, 'vence hoje lease', false, (now() AT TIME ZONE 'America/Sao_Paulo')::date);

INSERT INTO app_private.job_secrets (name, secret_sha256) VALUES ('vencimentos', encode(sha256(convert_to('segredo-de-teste-123456', 'UTF8')), 'hex'));

-- 1) primeiro claim reclama o grupo
SET LOCAL ROLE anon;
SELECT is((SELECT count(*)::int FROM public.claim_due_alerts('segredo-de-teste-123456')), 1, 'primeiro claim reclama o aviso');

-- 2) na hora, o lease está ativo: nada a reclamar
SELECT is((SELECT count(*)::int FROM public.claim_due_alerts('segredo-de-teste-123456')), 0, 'lease ativo: segundo claim não reclama');
RESET ROLE;

-- 3) processo "caiu" antes de enviar: o lease vence e outro claim reclama de novo
UPDATE app_private.notification_log SET claimed_at = now() - interval '20 minutes' WHERE sent_at IS NULL;
SET LOCAL ROLE anon;
SELECT is((SELECT count(*)::int FROM public.claim_due_alerts('segredo-de-teste-123456')), 1, 'lease vencido: claim reclama de novo');

-- 4) confirma o envio
SELECT is(
  public.mark_due_alerts_sent('segredo-de-teste-123456', ARRAY['7c000000-0000-4000-8000-000000000031']::uuid[], 'hoje'),
  1, 'mark confirma o aviso enviado'
);
RESET ROLE;

-- 5) enviado nunca volta, mesmo com lease vencido
UPDATE app_private.notification_log SET claimed_at = now() - interval '20 minutes';
SET LOCAL ROLE anon;
SELECT is((SELECT count(*)::int FROM public.claim_due_alerts('segredo-de-teste-123456')), 0, 'enviado não é reclamado de novo');

-- 6) release (caminho atual de falha total) continua liberando na hora
SELECT is(
  public.release_due_alerts('segredo-de-teste-123456', ARRAY['7c000000-0000-4000-8000-000000000031']::uuid[], 'hoje'),
  1, 'release libera o aviso do dia'
);
SELECT is((SELECT count(*)::int FROM public.claim_due_alerts('segredo-de-teste-123456')), 1, 'após release, claim reclama na hora');

-- 7) segredo errado não confirma
SELECT throws_ok(
  $$SELECT public.mark_due_alerts_sent('segredo-errado-1234567', ARRAY['7c000000-0000-4000-8000-000000000031']::uuid[], 'hoje')$$,
  '42501', 'Forbidden', 'segredo errado: mark recusado'
);
RESET ROLE;

-- 8) privilégios
SELECT ok(has_function_privilege('anon', 'public.mark_due_alerts_sent(text,uuid[],text)', 'execute'), 'anon executa mark com o segredo do job');

-- 9) a tabela de log continua sem acesso por API
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT * FROM app_private.notification_log$$, '42501', NULL, 'anon não lê o log');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
