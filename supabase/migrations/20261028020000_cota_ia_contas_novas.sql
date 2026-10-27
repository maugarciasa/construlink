-- Contas descartáveis esgotavam a cota global de todos. Agora: (1) sem obra (própria ou como membro) não há
-- o que ler, e a chamada é recusada sem gastar cota; (2) conta com menos de 24 h tem teto próprio menor
-- (10/dia) e um balde global separado ('global:new', 60/dia), de modo que cadastros em massa não esgotam o
-- balde 'global' (300/dia) das contas estabelecidas. Os tetos máximos são os de src/modules/assistant/service.ts.
create or replace function public.consume_ai_call(p_user_limit integer, p_global_limit integer) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_day date := (now() at time zone 'America/Sao_Paulo')::date;
  v_created timestamptz;
  v_new boolean;
  v_calls integer;
  v_user_limit integer;
  v_global_limit integer;
  v_global_scope text;
begin
  if v_user is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_user_limit < 1 or p_global_limit < 1 then raise exception 'Invalid limit' using errcode = '22023'; end if;

  select u.created_at into v_created from auth.users u where u.id = v_user;
  if not found then raise exception 'Authentication required' using errcode = '42501'; end if;
  if not exists (select 1 from public.works w where w.owner_id = v_user)
    and not exists (select 1 from public.work_members m where m.user_id = v_user) then
    return false;
  end if;

  -- sem data de criação (não deveria ocorrer no Auth) conta como nova: o teto menor é o lado seguro
  v_new := v_created is null or v_created > now() - interval '24 hours';
  v_user_limit := least(p_user_limit, case when v_new then 10 else 40 end);
  v_global_limit := least(p_global_limit, case when v_new then 60 else 300 end);
  v_global_scope := case when v_new then 'global:new' else 'global' end;

  insert into app_private.ai_call_counters as c (scope, usage_day, calls)
    values ('user:' || v_user::text, v_day, 1)
    on conflict (scope, usage_day) do update set calls = c.calls + 1
    returning calls into v_calls;
  if v_calls > v_user_limit then return false; end if;

  insert into app_private.ai_call_counters as c (scope, usage_day, calls)
    values (v_global_scope, v_day, 1)
    on conflict (scope, usage_day) do update set calls = c.calls + 1
    returning calls into v_calls;
  return v_calls <= v_global_limit;
end;
$$;
revoke all on function public.consume_ai_call(integer, integer) from public, anon;
grant execute on function public.consume_ai_call(integer, integer) to authenticated;
