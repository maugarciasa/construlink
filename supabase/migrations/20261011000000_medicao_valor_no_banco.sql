-- O valor da etapa passa a ser calculado no gatilho, depois do lock por combinado:
-- acumulado arredondado no novo percentual menos o que já foi medido. Duas abas gravando
-- percentuais diferentes ao mesmo tempo não contam mais a mesma etapa duas vezes.
create or replace function app_private.check_measurement_progress() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_agreed bigint;
  v_measured bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('work_measurements:' || new.agreement_id::text, 0));
  if exists (
    select 1 from public.work_measurements m
    where m.agreement_id = new.agreement_id and m.percent_cumulative >= new.percent_cumulative
  ) then
    raise exception 'A medição precisa ter percentual maior que a anterior.' using errcode = 'P0001';
  end if;
  select a.agreed_cents into v_agreed from public.professional_agreements a where a.id = new.agreement_id;
  if v_agreed is null then return new; end if; -- combinado inexistente ou alheio: a FK recusa
  select coalesce(sum(m.amount_cents), 0) into v_measured from public.work_measurements m where m.agreement_id = new.agreement_id;
  -- mesmo arredondamento de measurementAmount (meio para cima, valores não negativos)
  new.amount_cents := (v_agreed * new.percent_cumulative + 50) / 100 - v_measured;
  if new.amount_cents < 0 then
    raise exception 'O valor combinado ficou menor que o já medido.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app_private.check_measurement_progress() from public, anon, authenticated;
