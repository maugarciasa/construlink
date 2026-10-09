-- LGPD: o próprio usuário exporta os dados e exclui a conta.

-- Invoker: a RLS de cada tabela decide o que entra. Uma chamada só, fora do max_rows do PostgREST.
create function public.export_my_data() returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'exported_at', now(),
    'works', coalesce((select jsonb_agg(to_jsonb(t)) from public.works t where t.owner_id = auth.uid()), '[]'),
    'categories', coalesce((select jsonb_agg(to_jsonb(t)) from public.categories t where t.owner_id = auth.uid()), '[]'),
    -- created_by: o lançador exporta as despesas que lançou na obra de outra pessoa
    'expenses', coalesce((select jsonb_agg(to_jsonb(t)) from public.expenses t where t.owner_id = auth.uid() or t.created_by = auth.uid()), '[]'),
    'budget_items', coalesce((select jsonb_agg(to_jsonb(t)) from public.budget_items t where t.owner_id = auth.uid()), '[]'),
    'receipts', coalesce((select jsonb_agg(to_jsonb(t)) from public.receipts t where t.owner_id = auth.uid()), '[]'),
    'professional_agreements', coalesce((select jsonb_agg(to_jsonb(t)) from public.professional_agreements t where t.owner_id = auth.uid()), '[]'),
    'work_members', coalesce((select jsonb_agg(to_jsonb(m)) from public.work_members m
      where m.user_id = auth.uid() or exists (select 1 from public.works w where w.id = m.work_id and w.owner_id = auth.uid())), '[]'),
    -- o token é a chave do link de convite: não sai do banco
    'work_invites', coalesce((select jsonb_agg(to_jsonb(t) - 'token') from public.work_invites t where t.owner_id = auth.uid()), '[]')
  );
$$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;

-- Apaga o usuário da sessão; as FKs com on delete cascade levam obras, despesas, notas e participações.
-- As fotos do Storage saem antes, pelo app: depois daqui a RLS do Storage não deixa mais removê-las.
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  delete from app_private.ai_call_counters where scope = 'user:' || v_user::text;
  delete from auth.users where id = v_user;
end;
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
