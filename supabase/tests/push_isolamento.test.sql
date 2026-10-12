BEGIN;
SELECT plan(5);

-- 7a..01 dona da inscrição, 7a..02 outra pessoa
INSERT INTO auth.users (id, email) VALUES
  ('7a000000-0000-4000-8000-000000000001', 'dona@push-isolamento.test'),
  ('7a000000-0000-4000-8000-000000000002', 'outra@push-isolamento.test');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"7a000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT lives_ok($$INSERT INTO public.push_subscriptions (endpoint, p256dh, auth)
  VALUES ('https://fcm.googleapis.com/fcm/send/isolamento', repeat('a', 30), repeat('b', 12))$$, 'a dona registra o aparelho');
SELECT is((SELECT count(*)::int FROM public.push_subscriptions), 1, 'a dona vê a própria inscrição');

SELECT set_config('request.jwt.claims', '{"sub":"7a000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.push_subscriptions), 0, 'outra pessoa não vê a inscrição');
SELECT lives_ok($$DELETE FROM public.push_subscriptions WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/isolamento'$$, 'apagar por endpoint alheio não dá erro');

RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.push_subscriptions WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/isolamento'), 1, 'e também não apaga nada da dona');

SELECT * FROM finish();
ROLLBACK;
