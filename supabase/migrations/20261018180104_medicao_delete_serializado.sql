-- DELETE precisa compartilhar o lock do INSERT/UPDATE: o precheck do serviço pode
-- ficar obsoleto entre SELECT e DELETE. A regra vale também para SQL/Data API diretos.
-- Invoker mantém RLS e permissões existentes; não há RPC nem nova API pública.
create function app_private.check_measurement_delete() returns trigger
language plpgsql set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('work_measurements:' || old.agreement_id::text, 0));

  -- Em ON DELETE CASCADE o pai já foi removido nesta transação. Não bloquear a
  -- exclusão de obra/combinado/conta, mesmo com medições intermediárias ou liberadas.
  -- Não usar pg_trigger_depth(): outro trigger não deve poder contornar a regra.
  if not exists (select 1 from public.works w where w.id = old.work_id)
     or not exists (select 1 from public.professional_agreements a where a.id = old.agreement_id) then
    return old;
  end if;
  if old.released_at is not null then
    raise exception 'Medição liberada não pode ser excluída.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.work_measurements m
    where m.agreement_id = old.agreement_id and m.percent_cumulative > old.percent_cumulative
  ) then
    raise exception 'Só a última medição do profissional pode ser excluída.' using errcode = 'P0001';
  end if;
  return old;
end $$;
revoke all on function app_private.check_measurement_delete() from public, anon, authenticated;
create trigger work_measurements_delete before delete on public.work_measurements
  for each row execute function app_private.check_measurement_delete();

-- Rollback compatível com o serviço anterior (sem alteração de dados ou assinaturas):
-- drop trigger work_measurements_delete on public.work_measurements;
-- drop function app_private.check_measurement_delete();
