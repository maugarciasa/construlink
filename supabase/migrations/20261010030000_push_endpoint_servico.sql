-- Web Push: o servidor faz POST para o endpoint de cada inscrição, e qualquer usuário autenticado
-- insere direto pelo PostgREST. A regra de host vive aqui também, não só no schema do app.

-- Mesma lista de src/modules/notifications/schemas.ts: hosts exatos ou sufixo com ponto, sem
-- userinfo e sem porta além da 443. "not valid" vale para toda linha nova ou alterada sem apagar
-- inscrição que já exista (o cron já pula endpoint fora da lista).
alter table public.push_subscriptions
  add constraint push_subscriptions_endpoint_service check (
    endpoint ~* '^https://(fcm\.googleapis\.com|web\.push\.apple\.com|[a-z0-9.-]+\.(push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com))(:443)?([/?#]|$)'
  ) not valid;

-- Teto por usuário: guarda as 10 inscrições mais recentes e descarta as mais antigas, para que
-- trocar de aparelho nunca falhe e ninguém acumule milhares de endpoints para o cron visitar.
-- Roda como quem insere: a RLS já limita o delete às linhas do próprio usuário.
create function public.push_subscriptions_keep_recent() returns trigger
language plpgsql set search_path = ''
as $$
begin
  delete from public.push_subscriptions s
  where s.user_id = new.user_id
    and s.id not in (
      select r.id from public.push_subscriptions r
      where r.user_id = new.user_id
      order by r.created_at desc, r.id desc
      limit 10
    );
  return null;
end $$;
revoke all on function public.push_subscriptions_keep_recent() from public, anon, authenticated;

create trigger push_subscriptions_keep_recent after insert on public.push_subscriptions
  for each row execute function public.push_subscriptions_keep_recent();
