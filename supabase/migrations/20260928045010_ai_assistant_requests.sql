-- AI usage metadata is retained for budget control. Prompt and generated draft content are never stored.
create table public.assistant_requests (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  work_id uuid not null references public.works(id) on delete cascade,
  provider text not null check (provider = 'openai'),
  model text not null check (length(btrim(model)) between 1 and 100),
  status text not null check (status in ('reserved', 'succeeded', 'invalid_output', 'failed', 'uncertain')),
  input_characters integer not null check (input_characters between 20 and 1200),
  input_tokens integer check (input_tokens between 0 and 20000),
  output_tokens integer check (output_tokens between 0 and 4096),
  reserved_cost_usd numeric(18,6) not null check (reserved_cost_usd >= 0),
  actual_cost_usd numeric(18,6) check (actual_cost_usd is null or actual_cost_usd >= 0),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  reservation_expires_at timestamptz not null,
  constraint assistant_requests_state_shape check (
    (status = 'reserved' and completed_at is null and actual_cost_usd is null)
    or (status = 'uncertain' and completed_at is not null and actual_cost_usd is null)
    or (status in ('succeeded', 'invalid_output', 'failed') and completed_at is not null and actual_cost_usd is not null)
  )
);

create index assistant_requests_owner_month_idx
  on public.assistant_requests (user_id, created_at desc);

-- Values are provisioned by the database owner when AI use has explicit approval.
create table app_private.assistant_monthly_budgets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  monthly_budget_usd numeric(18,6) not null check (monthly_budget_usd > 0 and monthly_budget_usd < 1000000),
  updated_at timestamptz not null default now()
);
revoke all on app_private.assistant_monthly_budgets from public, anon, authenticated, service_role;

alter table public.assistant_requests enable row level security;
alter table public.assistant_requests force row level security;

create policy assistant_requests_owner_read on public.assistant_requests
  for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.assistant_requests from public, anon, authenticated;
grant select on public.assistant_requests to authenticated;

create or replace function public.assistant_configuration_available(
  p_work_id uuid,
  p_env_monthly_budget_usd numeric
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_work_id is not null
    and p_env_monthly_budget_usd is not null
    and p_env_monthly_budget_usd > 0
    and p_env_monthly_budget_usd < 1000000
    and exists (
      select 1
      from public.works as work
      join app_private.assistant_monthly_budgets as budget on budget.user_id = work.owner_id
      where work.id = p_work_id and work.owner_id = (select auth.uid())
    );
$$;

create or replace function public.reserve_assistant_request(
  p_request_id uuid,
  p_user_id uuid,
  p_work_id uuid,
  p_provider text,
  p_model text,
  p_input_characters integer,
  p_reserved_cost_usd numeric,
  p_monthly_budget_usd numeric,
  p_expires_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := p_user_id;
  v_used numeric(18,6);
  v_private_budget numeric(18,6);
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'not authorized';
  end if;
  if p_request_id is null
    or p_provider is distinct from 'openai'
    or p_model is null or length(btrim(p_model)) not between 1 and 100
    or p_input_characters not between 20 and 1200
    or p_reserved_cost_usd is null or p_reserved_cost_usd < 0 or p_reserved_cost_usd >= 1000000
    or scale(p_reserved_cost_usd) > 6
    or p_monthly_budget_usd is null or p_monthly_budget_usd <= 0 or p_monthly_budget_usd >= 1000000
    or scale(p_monthly_budget_usd) > 6
    or p_expires_at is null
    or p_expires_at <= now() or p_expires_at > now() + interval '15 minutes'
  then
    raise exception using errcode = '22023', message = 'invalid assistant request';
  end if;

  -- Serialize all works for one owner so concurrent drafts cannot exceed the monthly limit.
  perform 1 from auth.users where id = v_user_id for update;
  if not found then
    raise exception using errcode = '42501', message = 'not authorized';
  end if;
  perform 1 from public.works where id = p_work_id and owner_id = v_user_id;
  if not found then
    raise exception using errcode = '42501', message = 'not authorized';
  end if;
  select monthly_budget_usd into v_private_budget
    from app_private.assistant_monthly_budgets
    where user_id = v_user_id;
  if not found then
    raise exception using errcode = '55001', message = 'assistant is not configured';
  end if;

  select coalesce(sum(
    case
      -- An unfinished request has an unknown provider outcome. Keep its full
      -- reservation through the month, even after the UI timeout.
      when request.status = 'reserved' then request.reserved_cost_usd
      when request.status = 'uncertain' then request.reserved_cost_usd
      when request.status in ('succeeded', 'invalid_output', 'failed') then request.actual_cost_usd
      else 0::numeric
    end
  ), 0)::numeric(18,6)
  into v_used
  from public.assistant_requests as request
  where request.user_id = v_user_id
    and request.created_at >= date_trunc('month', now())
    and request.created_at < date_trunc('month', now()) + interval '1 month';

  if v_used + p_reserved_cost_usd > least(p_monthly_budget_usd, v_private_budget) then
    raise exception using errcode = '55000', message = 'assistant monthly budget reached';
  end if;

  insert into public.assistant_requests (
    id, user_id, work_id, provider, model, status, input_characters,
    reserved_cost_usd, reservation_expires_at
  ) values (
    p_request_id, v_user_id, p_work_id, p_provider, p_model, 'reserved', p_input_characters,
    p_reserved_cost_usd, p_expires_at
  );
  return p_request_id;
end;
$$;

create or replace function public.finish_assistant_request(
  p_request_id uuid,
  p_user_id uuid,
  p_status text,
  p_model text,
  p_input_tokens integer,
  p_output_tokens integer,
  p_actual_cost_usd numeric
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := p_user_id;
  v_request public.assistant_requests%rowtype;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'not authorized';
  end if;
  if p_request_id is null
    or p_status is null or p_status not in ('succeeded', 'invalid_output', 'failed', 'uncertain')
    or p_model is null or length(btrim(p_model)) not between 1 and 100
    or (p_input_tokens is not null and p_input_tokens not between 0 and 20000)
    or (p_output_tokens is not null and p_output_tokens not between 0 and 4096)
    or (p_actual_cost_usd is not null and (p_actual_cost_usd < 0 or p_actual_cost_usd >= 1000000 or scale(p_actual_cost_usd) > 6))
    or (p_status = 'uncertain' and p_actual_cost_usd is not null)
    or (p_status <> 'uncertain' and p_actual_cost_usd is null)
  then
    raise exception using errcode = '22023', message = 'invalid assistant result';
  end if;

  perform 1 from auth.users where id = v_user_id for update;
  select * into v_request
    from public.assistant_requests
    where id = p_request_id and user_id = v_user_id and status = 'reserved'
    for update;
  if not found then
    raise exception using errcode = '42501', message = 'not authorized';
  end if;
  update public.assistant_requests
    set status = p_status,
        model = p_model,
        input_tokens = p_input_tokens,
        output_tokens = p_output_tokens,
        actual_cost_usd = p_actual_cost_usd,
        completed_at = now(),
        reservation_expires_at = now()
    where id = p_request_id;
  return true;
end;
$$;

revoke all on function public.reserve_assistant_request(uuid, uuid, uuid, text, text, integer, numeric, numeric, timestamptz) from public, anon, authenticated;
revoke all on function public.finish_assistant_request(uuid, uuid, text, text, integer, integer, numeric) from public, anon, authenticated;
revoke all on function public.assistant_configuration_available(uuid, numeric) from public, anon;
grant execute on function public.reserve_assistant_request(uuid, uuid, uuid, text, text, integer, numeric, numeric, timestamptz) to service_role;
grant execute on function public.finish_assistant_request(uuid, uuid, text, text, integer, integer, numeric) to service_role;
grant execute on function public.assistant_configuration_available(uuid, numeric) to authenticated;
