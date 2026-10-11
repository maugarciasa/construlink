-- Mantém as cascatas de exclusão de conta; só a exclusão de obra pelo app exige obra vazia.
-- FOR UPDATE conflita com o KEY SHARE da FK em um lançamento concorrente.
create function public.delete_empty_work(p_work_id uuid) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare v_id uuid;
begin
  select w.id into v_id from public.works w
    where w.id = p_work_id and w.owner_id = auth.uid() for update;
  if v_id is null then return null; end if;
  if exists (select 1 from public.expenses e where e.work_id = p_work_id) then
    raise exception 'A obra tem despesas. Arquive em vez de excluir.' using errcode = 'P0001';
  end if;
  delete from public.works where id = v_id;
  return v_id;
end;
$$;
revoke all on function public.delete_empty_work(uuid) from public, anon;
grant execute on function public.delete_empty_work(uuid) to authenticated;

-- O lock da obra serializa busca/criação do combinado, inclusive entre nomes com outra caixa.
-- Não remove nem escolhe silenciosamente entre duplicatas antigas.
create function public.save_professional_agreement(
  p_work_id uuid, p_owner_id uuid, p_name text, p_kind text, p_agreed_cents bigint
) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_work uuid;
  v_id uuid;
  v_ids uuid[];
  v_name text := btrim(regexp_replace(p_name, '\s+', ' ', 'g'));
begin
  if auth.uid() is null or p_owner_id is distinct from auth.uid() then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if v_name is null or length(v_name) not between 1 and 150
    or p_kind is null or p_kind not in ('diaria', 'empreitada')
    or p_agreed_cents is null or p_agreed_cents not between 1 and 100000000000 then
    raise exception 'Dados inválidos' using errcode = '22023';
  end if;
  select w.id into v_work from public.works w
    where w.id = p_work_id and w.owner_id = auth.uid() for update;
  if v_work is null then raise exception 'Obra não encontrada' using errcode = '42501'; end if;

  select array_agg(a.id) into v_ids from public.professional_agreements a
    where a.work_id = p_work_id and lower(btrim(regexp_replace(a.name, '\s+', ' ', 'g'))) = lower(v_name);
  if cardinality(v_ids) > 1 then
    raise exception 'Combinados duplicados' using errcode = '23505';
  end if;
  v_id := v_ids[1];
  if v_id is null then
    insert into public.professional_agreements (owner_id, work_id, name, kind, agreed_cents)
      values (p_owner_id, p_work_id, v_name, p_kind, p_agreed_cents) returning id into v_id;
  else
    update public.professional_agreements set kind = p_kind, agreed_cents = p_agreed_cents where id = v_id;
  end if;
  return v_id;
end;
$$;
revoke all on function public.save_professional_agreement(uuid, uuid, text, text, bigint) from public, anon;
grant execute on function public.save_professional_agreement(uuid, uuid, text, text, bigint) to authenticated;
