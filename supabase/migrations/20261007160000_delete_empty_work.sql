-- Exclusao de obra somente quando ela nao tem nenhum registro alem da configuracao inicial
-- (etapas, categorias e ambientes). Obras com historico (financeiro, orcamento, compras,
-- profissionais, documentos, diario, auditoria) nunca sao apagadas aqui: use status 'archived'.
-- Nenhum trigger de imutabilidade ou de auditoria e desligado. A varredura e feita pelo catalogo,
-- entao uma tabela nova ligada a works passa a bloquear a exclusao sem precisar editar esta funcao.
create or replace function public.delete_empty_work(p_work_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_ref record;
  v_has_rows boolean;
begin
  if (select auth.uid()) is null then
    raise exception using errcode = '42501', message = 'not authenticated';
  end if;

  -- Trava a linha: inserts concorrentes de filhos esperam este delete terminar.
  select owner_id into v_owner from public.works where id = p_work_id for update;
  if v_owner is null or v_owner is distinct from (select auth.uid()) then
    raise exception using errcode = '42501', message = 'work not found';
  end if;

  for v_ref in
    select c.conrelid::regclass as tbl, a.attname as col
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f'
      and c.confrelid = 'public.works'::regclass
      and c.conrelid not in (
        'public.stages'::regclass, 'public.categories'::regclass, 'public.environments'::regclass,
        'public.document_library_settings'::regclass, 'public.assistant_requests'::regclass)
  loop
    execute format('select exists (select 1 from %s where %I = $1)', v_ref.tbl, v_ref.col)
      into v_has_rows using p_work_id;
    if v_has_rows then
      raise exception using errcode = 'P0001', message = 'work has records',
        detail = v_ref.tbl::text,
        hint = 'Archive the work instead of deleting it.';
    end if;
  end loop;

  delete from public.stages where work_id = p_work_id;
  delete from public.categories where work_id = p_work_id;
  delete from public.environments where work_id = p_work_id;
  delete from public.works where id = p_work_id;
end;
$$;

revoke all on function public.delete_empty_work(uuid) from public, anon;
grant execute on function public.delete_empty_work(uuid) to authenticated;
