-- LGPD: a exportação passa a levar as tabelas do plano "Obra e pessoas" (diário, arquivos, cronograma,
-- medição, cotações e estoque). Recria a função da migration 20261010010000 com as chaves novas.

-- Invoker: a RLS de cada tabela decide o que entra. Uma chamada só, fora do max_rows do PostgREST.
create or replace function public.export_my_data() returns jsonb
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
    'work_invites', coalesce((select jsonb_agg(to_jsonb(t) - 'token') from public.work_invites t where t.owner_id = auth.uid()), '[]'),
    -- created_by: o lançador exporta as entradas de diário e as fotos que fez na obra de outra pessoa
    'work_diary_entries', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_diary_entries t where t.owner_id = auth.uid() or t.created_by = auth.uid()), '[]'),
    -- só os dados do arquivo; o conteúdo fica no Storage
    'work_files', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_files t where t.owner_id = auth.uid() or t.created_by = auth.uid()), '[]'),
    'work_phases', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_phases t where t.owner_id = auth.uid()), '[]'),
    'work_measurements', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_measurements t where t.owner_id = auth.uid()), '[]'),
    'work_quotes', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_quotes t where t.owner_id = auth.uid()), '[]'),
    'work_quote_offers', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_quote_offers t where t.owner_id = auth.uid()), '[]'),
    'work_stock_items', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_stock_items t where t.owner_id = auth.uid()), '[]'),
    'work_stock_moves', coalesce((select jsonb_agg(to_jsonb(t)) from public.work_stock_moves t where t.owner_id = auth.uid()), '[]')
  );
$$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
