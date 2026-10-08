-- Os tetos chegam como parâmetro da RPC, que o cliente autenticado também chama direto:
-- passar 1000000 deixava um usuário consumir a cota global de todos. Agora a função impõe
-- os tetos máximos do app (mesmos valores de src/modules/assistant/actions.ts).

create or replace function public.consume_ai_call(p_user_limit integer, p_global_limit integer) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_day date := (now() at time zone 'America/Sao_Paulo')::date;
  v_calls integer;
  v_user_limit integer := least(p_user_limit, 40);
  v_global_limit integer := least(p_global_limit, 300);
begin
  if v_user is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_user_limit < 1 or p_global_limit < 1 then raise exception 'Invalid limit' using errcode = '22023'; end if;

  insert into app_private.ai_call_counters as c (scope, usage_day, calls)
    values ('user:' || v_user::text, v_day, 1)
    on conflict (scope, usage_day) do update set calls = c.calls + 1
    returning calls into v_calls;
  if v_calls > v_user_limit then return false; end if;

  insert into app_private.ai_call_counters as c (scope, usage_day, calls)
    values ('global', v_day, 1)
    on conflict (scope, usage_day) do update set calls = c.calls + 1
    returning calls into v_calls;
  return v_calls <= v_global_limit;
end;
$$;
