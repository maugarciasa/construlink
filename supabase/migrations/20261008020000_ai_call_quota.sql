-- Teto diário de chamadas pagas de IA (leitura de nota e de áudio): por usuário e global.
-- Contadores ficam em app_private e só mudam pela função; o usuário não lê nem escreve direto.

create table app_private.ai_call_counters (
  scope text not null,
  usage_day date not null,
  calls integer not null default 0 check (calls >= 0),
  primary key (scope, usage_day)
);
alter table app_private.ai_call_counters enable row level security;
revoke all on app_private.ai_call_counters from public, anon, authenticated;

-- Conta a chamada e diz se ainda cabe no teto. O teto do usuário é checado antes do global,
-- para que quem já estourou o próprio limite não consuma a cota de todos.
create function public.consume_ai_call(p_user_limit integer, p_global_limit integer) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_day date := (now() at time zone 'America/Sao_Paulo')::date;
  v_calls integer;
begin
  if v_user is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_user_limit < 1 or p_global_limit < 1 then raise exception 'Invalid limit' using errcode = '22023'; end if;

  insert into app_private.ai_call_counters as c (scope, usage_day, calls)
    values ('user:' || v_user::text, v_day, 1)
    on conflict (scope, usage_day) do update set calls = c.calls + 1
    returning calls into v_calls;
  if v_calls > p_user_limit then return false; end if;

  insert into app_private.ai_call_counters as c (scope, usage_day, calls)
    values ('global', v_day, 1)
    on conflict (scope, usage_day) do update set calls = c.calls + 1
    returning calls into v_calls;
  return v_calls <= p_global_limit;
end;
$$;
revoke all on function public.consume_ai_call(integer, integer) from public, anon;
grant execute on function public.consume_ai_call(integer, integer) to authenticated;
