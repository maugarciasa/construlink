-- Aparelho compartilhado: o endpoint identifica o navegador, não a pessoa. Quem inscreve por último passa a ser
-- o dono dele; a linha de outro usuário com o mesmo endpoint sai (antes sobrevivia e recebia push do outro).
-- DEFINER porque a RLS só deixa o usuário apagar as próprias linhas. A tabela mantém as CHECKs de host/tamanho
-- e o gatilho push_subscriptions_keep_recent (teto de 10 por usuário).
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  delete from public.push_subscriptions where endpoint = p_endpoint;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
    values (v_user, p_endpoint, p_p256dh, p_auth);
end $$;
revoke all on function public.save_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;
