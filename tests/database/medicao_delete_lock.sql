-- Opcional: executar somente em banco descartável como supabase_admin local.
-- dblink sem senha requer superuser; o gate pgTAP padrão usa postgres sem superuser.
BEGIN;
SELECT no_plan();
CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA extensions;
SELECT extensions.dblink_connect('measurement_delete', 'dbname=' || current_database() || ' user=postgres');
-- Fixtures são confirmadas na sessão remota para que as duas sessões vejam a etapa.
-- UUIDs exclusivos e limpeza explícita antes do rollback da sessão de testes.
SELECT extensions.dblink_exec('measurement_delete', $$
  INSERT INTO auth.users (id, email) VALUES
    ('18000000-0000-4000-8000-0000000000e1', 'lock-delete@medicao.test');
  INSERT INTO public.works (id, owner_id, name) VALUES
    ('28000000-0000-4000-8000-0000000000e1', '18000000-0000-4000-8000-0000000000e1', 'Medição lock');
  INSERT INTO public.professional_agreements (id, owner_id, work_id, name, agreed_cents, kind) VALUES
    ('48000000-0000-4000-8000-0000000000e1', '18000000-0000-4000-8000-0000000000e1', '28000000-0000-4000-8000-0000000000e1', 'Pedreiro', 900000, 'empreitada');
  INSERT INTO public.work_measurements (id, owner_id, work_id, agreement_id, percent_cumulative, amount_cents) VALUES
    ('68000000-0000-4000-8000-0000000000e1', '18000000-0000-4000-8000-0000000000e1', '28000000-0000-4000-8000-0000000000e1', '48000000-0000-4000-8000-0000000000e1', 50, 0);
  SET ROLE authenticated;
  SET request.jwt.claims = '{"sub":"18000000-0000-4000-8000-0000000000e1","role":"authenticated"}';
  SET lock_timeout = '100ms';
$$);
-- A mesma chave que INSERT/UPDATE usam, mantida até terminar esta transação.
SELECT pg_advisory_xact_lock(hashtextextended('work_measurements:48000000-0000-4000-8000-0000000000e1', 0));
SELECT throws_ok($$SELECT extensions.dblink_exec('measurement_delete',
  'DELETE FROM public.work_measurements WHERE id = ''68000000-0000-4000-8000-0000000000e1''')$$,
  '55P03', 'canceling statement due to lock timeout', 'DELETE autenticado espera lock de INSERT/UPDATE em outra sessão');
SELECT is((SELECT amount_cents FROM public.work_measurements WHERE id = '68000000-0000-4000-8000-0000000000e1'),
  450000::bigint, 'DELETE bloqueado preserva medição');
-- Corrida real: esta sessão insere M100 sem commit e DELETE remoto começa antes
-- do commit. Após esperar o lock, o SELECT do trigger precisa enxergar M100.
INSERT INTO public.work_measurements (owner_id, work_id, agreement_id, percent_cumulative, amount_cents) VALUES
  ('18000000-0000-4000-8000-0000000000e1', '28000000-0000-4000-8000-0000000000e1', '48000000-0000-4000-8000-0000000000e1', 100, 0);
SELECT extensions.dblink_exec('measurement_delete', $$SET lock_timeout = '5s';
  CREATE FUNCTION pg_temp.try_measurement_delete() RETURNS text LANGUAGE plpgsql AS $body$
  BEGIN
    DELETE FROM public.work_measurements WHERE id = '68000000-0000-4000-8000-0000000000e1';
    RETURN 'deleted';
  EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE || ':' || SQLERRM;
  END $body$;$$);
SELECT extensions.dblink_send_query('measurement_delete', 'SELECT pg_temp.try_measurement_delete()');
-- Sincronização observável, sem depender de um sleep fixo.
DO $$
DECLARE v_deadline timestamptz := clock_timestamp() + interval '3 seconds';
BEGIN
  LOOP
    EXIT WHEN EXISTS (SELECT 1 FROM pg_stat_activity WHERE datname = current_database()
      AND pid <> pg_backend_pid() AND wait_event = 'advisory');
    IF clock_timestamp() > v_deadline THEN RAISE EXCEPTION 'DELETE não aguardou o lock'; END IF;
    PERFORM pg_sleep(0.01);
  END LOOP;
END $$;
COMMIT;
SELECT is((SELECT outcome FROM extensions.dblink_get_result('measurement_delete') AS t(outcome text)),
  'P0001:Só a última medição do profissional pode ser excluída.', 'após esperar INSERT concorrente, DELETE vê M100 confirmada e recusa M50');
SELECT is((SELECT sum(amount_cents) FROM public.work_measurements WHERE agreement_id = '48000000-0000-4000-8000-0000000000e1'),
  900000::numeric, 'corrida real mantém o combinado integral');
SELECT * FROM extensions.dblink_get_result('measurement_delete') AS t(outcome text);
SELECT extensions.dblink_exec('measurement_delete', $$RESET ROLE;
  DELETE FROM public.works WHERE id = '28000000-0000-4000-8000-0000000000e1';
  DELETE FROM auth.users WHERE id = '18000000-0000-4000-8000-0000000000e1';$$);
SELECT extensions.dblink_disconnect('measurement_delete');
SELECT * FROM finish();
