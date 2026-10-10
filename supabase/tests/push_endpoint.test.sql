BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('15000000-0000-4000-8000-000000000001', 'push@endpoint.test'),
  ('15000000-0000-4000-8000-000000000002', 'outro@endpoint.test');

-- inserção direta pelo PostgREST, como faria um cliente fora do app
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"15000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

CREATE TEMP TABLE aceitos (endpoint text);
INSERT INTO aceitos VALUES
  ('https://fcm.googleapis.com/fcm/send/abc'),
  ('https://FCM.googleapis.com/fcm/send/maiuscula'),
  ('https://web.push.apple.com/QGx'),
  ('https://updates.push.services.mozilla.com/wpush/v2/x'),
  ('https://wns2-par02p.notify.windows.com/w/?token=x'),
  ('https://api.push.apple.com/3/device/x'),
  ('https://fcm.googleapis.com:443/fcm/send/porta');
SELECT lives_ok(
  format($$INSERT INTO public.push_subscriptions (endpoint, p256dh, auth) VALUES (%L, repeat('a', 30), repeat('b', 12))$$, endpoint),
  'accepts ' || endpoint
) FROM aceitos;

CREATE TEMP TABLE recusados (endpoint text);
INSERT INTO recusados VALUES
  ('https://169.254.169.254/latest/meta-data'),
  ('https://push.example/x'),
  ('https://evilfcm.googleapis.com/x'),
  ('https://fcm.googleapis.com.attacker.com/x'),
  ('https://fcm.googleapis.com@attacker.com/x'),
  ('https://attacker.com/fcm.googleapis.com'),
  ('https://fcm.googleapis.com:8443/x'),
  ('https://push.services.mozilla.com/x'),
  ('https://fcm.googleapis.com./x');
SELECT throws_ok(
  format($$INSERT INTO public.push_subscriptions (endpoint, p256dh, auth) VALUES (%L, repeat('a', 30), repeat('b', 12))$$, endpoint),
  '23514', NULL, 'rejects ' || endpoint
) FROM recusados;
RESET ROLE;

-- teto: com 12 inscrições do mesmo usuário ficam só as 10 mais recentes
DELETE FROM public.push_subscriptions;
INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth, created_at)
SELECT '15000000-0000-4000-8000-000000000001', 'https://fcm.googleapis.com/fcm/send/' || n, repeat('a', 30), repeat('b', 12),
  now() - make_interval(mins => 20 - n)
FROM generate_series(1, 12) n;
INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth)
VALUES ('15000000-0000-4000-8000-000000000002', 'https://fcm.googleapis.com/fcm/send/outro', repeat('a', 30), repeat('b', 12));

SELECT is((SELECT count(*)::int FROM public.push_subscriptions WHERE user_id = '15000000-0000-4000-8000-000000000001'), 10, 'keeps at most 10 subscriptions per user');
SELECT is(
  (SELECT count(*)::int FROM public.push_subscriptions
   WHERE endpoint IN ('https://fcm.googleapis.com/fcm/send/1', 'https://fcm.googleapis.com/fcm/send/2')),
  0, 'the two oldest were dropped'
);
SELECT is((SELECT count(*)::int FROM public.push_subscriptions WHERE user_id = '15000000-0000-4000-8000-000000000002'), 1, 'another user is untouched');

-- o teto também vale pela API, com RLS: o dono ativa o 11º aparelho sem erro
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"15000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT lives_ok($$INSERT INTO public.push_subscriptions (endpoint, p256dh, auth) VALUES ('https://fcm.googleapis.com/fcm/send/novo', repeat('a', 30), repeat('b', 12))$$, 'the 11th device subscribes without error');
SELECT is((SELECT count(*)::int FROM public.push_subscriptions), 10, 'still 10 after subscribing through the API');
SELECT ok(EXISTS (SELECT 1 FROM public.push_subscriptions WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/novo'), 'the new device is kept');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
