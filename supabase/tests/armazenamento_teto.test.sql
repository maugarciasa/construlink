BEGIN;
SELECT no_plan();

-- dois donos de conta; a pasta de cada um no Storage é o próprio UUID do usuário
INSERT INTO auth.users (id, email) VALUES
  ('1a000000-0000-4000-8000-000000000001', 'um@teto.test'),
  ('1a000000-0000-4000-8000-000000000002', 'dois@teto.test');

-- 1) dono 1 com 3 objetos de 400 bytes em receipts (como postgres, sem RLS)
INSERT INTO storage.objects (bucket_id, name, owner_id, metadata) VALUES
  ('receipts', '1a000000-0000-4000-8000-000000000001/1a000000-0000-4000-8000-0000000000e1/a.jpg', '1a000000-0000-4000-8000-000000000001', jsonb_build_object('size', 400)),
  ('receipts', '1a000000-0000-4000-8000-000000000001/1a000000-0000-4000-8000-0000000000e1/b.jpg', '1a000000-0000-4000-8000-000000000001', jsonb_build_object('size', 400)),
  ('receipts', '1a000000-0000-4000-8000-000000000001/1a000000-0000-4000-8000-0000000000e1/c.jpg', '1a000000-0000-4000-8000-000000000001', jsonb_build_object('size', 400));

-- 2) limite de objetos: 3 + 1 > 3
SELECT is(app_private.storage_quota_ok('receipts', '1a000000-0000-4000-8000-000000000001/1a000000-0000-4000-8000-0000000000e1/novo.jpg', '{"size":100}'::jsonb, 3, 100000),
  false, 'dono no limite de objetos não sobe mais um');
-- 3) com um objeto de folga, sobe
SELECT is(app_private.storage_quota_ok('receipts', '1a000000-0000-4000-8000-000000000001/1a000000-0000-4000-8000-0000000000e1/novo.jpg', '{"size":100}'::jsonb, 4, 100000),
  true, 'dono com folga de objeto sobe');
-- 4) limite de bytes: 1200 + 100 > 1250; 1200 + 100 <= 1300
SELECT is(app_private.storage_quota_ok('receipts', '1a000000-0000-4000-8000-000000000001/1a000000-0000-4000-8000-0000000000e1/novo.jpg', '{"size":100}'::jsonb, 100, 1250),
  false, 'estourar o limite de bytes bloqueia');
SELECT is(app_private.storage_quota_ok('receipts', '1a000000-0000-4000-8000-000000000001/1a000000-0000-4000-8000-0000000000e1/novo.jpg', '{"size":100}'::jsonb, 100, 1300),
  true, 'dentro do limite de bytes sobe');
-- 5) reenvio do mesmo nome (upsert) não conta o próprio objeto: 2 outros + 1 = 3
SELECT is(app_private.storage_quota_ok('receipts', '1a000000-0000-4000-8000-000000000001/1a000000-0000-4000-8000-0000000000e1/a.jpg', '{"size":400}'::jsonb, 3, 100000),
  true, 'reenvio do mesmo nome não estoura o limite');

-- 6) objetos do dono 2 não contam para o dono 1
INSERT INTO storage.objects (bucket_id, name, owner_id, metadata)
  SELECT 'receipts', '1a000000-0000-4000-8000-000000000002/1a000000-0000-4000-8000-0000000000e2/f' || n || '.jpg', '1a000000-0000-4000-8000-000000000002', jsonb_build_object('size', 400)
  FROM generate_series(1, 5) n;
SELECT is(app_private.storage_quota_ok('receipts', '1a000000-0000-4000-8000-000000000001/1a000000-0000-4000-8000-0000000000e1/novo.jpg', '{"size":100}'::jsonb, 4, 100000),
  true, 'objetos de outro dono não entram na conta');

-- 7) casos que não são conta: bucket de fora, nome fora de UUID, metadata nulo
SELECT is(app_private.storage_quota_ok('outro', 'qualquer/x.jpg', '{"size":100}'::jsonb, 0, 0), true, 'bucket fora da regra passa');
SELECT is(app_private.storage_quota_ok('receipts', 'solto.jpg', '{"size":100}'::jsonb, 0, 0), true, 'nome fora de UUID passa');
SELECT is(app_private.storage_quota_ok('receipts', '1a000000-0000-4000-8000-000000000001/1a000000-0000-4000-8000-0000000000e1/nulo.jpg', NULL, 4, 1200),
  true, 'metadata nulo conta tamanho zero');

-- 8) work-files do mesmo dono contam junto com receipts
INSERT INTO storage.objects (bucket_id, name, owner_id, metadata) VALUES
  ('work-files', '1a000000-0000-4000-8000-000000000001/1a000000-0000-4000-8000-0000000000e3/planta.pdf', '1a000000-0000-4000-8000-000000000001', jsonb_build_object('size', 400));
SELECT is(app_private.storage_quota_ok('receipts', '1a000000-0000-4000-8000-000000000001/1a000000-0000-4000-8000-0000000000e1/novo.jpg', '{"size":100}'::jsonb, 4, 100000),
  false, 'work-files conta no mesmo limite do dono');

-- 9) dono 2 chega ao teto de 3000 objetos (como postgres); já tem 5, faltam 2995
INSERT INTO storage.objects (bucket_id, name, owner_id)
  SELECT 'receipts', '1a000000-0000-4000-8000-000000000002/' || gen_random_uuid() || '/f.jpg', '1a000000-0000-4000-8000-000000000002'
  FROM generate_series(1, 2995);
SELECT is((SELECT count(*)::int FROM storage.objects WHERE bucket_id IN ('receipts', 'work-files') AND name LIKE '1a000000-0000-4000-8000-000000000002/%'),
  3000, 'dono 2 tem 3000 objetos');

-- 10) dono 2 no teto: a policy recusa o próximo objeto
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"1a000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT throws_ok(
  $$INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES ('receipts', '1a000000-0000-4000-8000-000000000002/1a000000-0000-4000-8000-0000000000e2/estoura.jpg', '1a000000-0000-4000-8000-000000000002')$$,
  '42501', NULL, 'dono no teto não sobe mais um objeto'
);

-- 11) dono 1 (poucos objetos) ainda sobe
SELECT set_config('request.jwt.claims', '{"sub":"1a000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT lives_ok(
  $$INSERT INTO storage.objects (bucket_id, name, owner_id, metadata) VALUES ('receipts', '1a000000-0000-4000-8000-000000000001/1a000000-0000-4000-8000-0000000000e1/ok.jpg', '1a000000-0000-4000-8000-000000000001', '{"size":100}'::jsonb)$$,
  'dono com folga continua subindo'
);
RESET ROLE;

-- 12) existe exatamente uma policy restritiva com este nome
SELECT is((SELECT count(*)::int FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
  AND policyname = 'storage_owner_quota_insert' AND permissive = 'RESTRICTIVE'), 1, 'policy restritiva de cota existe');

-- 13) privilégios
SELECT ok(NOT has_function_privilege('authenticated', 'app_private.storage_quota_ok(text,text,jsonb,integer,bigint)', 'execute'), 'authenticated não chama a versão com limites');
SELECT ok(NOT has_function_privilege('anon', 'app_private.storage_quota_ok(text,text,jsonb)', 'execute'), 'anon não chama a cota');
SELECT ok(has_function_privilege('authenticated', 'app_private.storage_quota_ok(text,text,jsonb)', 'execute'), 'authenticated chama a cota (usada pela policy)');

-- 14) metadados das funções
SELECT ok(EXISTS (SELECT 1 FROM pg_proc p, unnest(p.proconfig) AS c
  WHERE p.oid = 'app_private.storage_quota_ok(text,text,jsonb,integer,bigint)'::regprocedure AND p.prosecdef AND c = 'search_path=""'),
  'versão com limites: DEFINER e search_path fixo');
SELECT ok(EXISTS (SELECT 1 FROM pg_proc p, unnest(p.proconfig) AS c
  WHERE p.oid = 'app_private.storage_quota_ok(text,text,jsonb)'::regprocedure AND p.prosecdef AND c = 'search_path=""'),
  'versão de produção: DEFINER e search_path fixo');

SELECT * FROM finish();
ROLLBACK;
