begin;
select no_plan();
insert into auth.users (id, email) values
 ('18000000-0000-4000-8000-000000000001', 'owner@summary.test'),
 ('18000000-0000-4000-8000-000000000002', 'launcher@summary.test'),
 ('18000000-0000-4000-8000-000000000003', 'viewer@summary.test');
insert into public.works (id, owner_id, name) values
 ('28000000-0000-4000-8000-000000000001', '18000000-0000-4000-8000-000000000001', 'Summary');
insert into public.work_members (work_id, user_id, role) values
 ('28000000-0000-4000-8000-000000000001', '18000000-0000-4000-8000-000000000002', 'launcher'),
 ('28000000-0000-4000-8000-000000000001', '18000000-0000-4000-8000-000000000003', 'viewer');
insert into public.categories (owner_id, work_id, name, kind, position) values
 ('18000000-0000-4000-8000-000000000001', '28000000-0000-4000-8000-000000000001', 'Material', 'material', 0);
insert into public.expenses (owner_id, work_id, category_id, description, amount_cents)
 select owner_id, work_id, id, 'Conta', 100 from public.categories
 where work_id = '28000000-0000-4000-8000-000000000001';
insert into public.work_invites (work_id, owner_id, role) values
 ('28000000-0000-4000-8000-000000000001', '18000000-0000-4000-8000-000000000001', 'viewer');

select ok(not prosecdef, 'RPC uses caller privileges') from pg_proc where oid = 'public.get_work_summary(uuid)'::regprocedure;
select is(provolatile::text, 's', 'RPC is stable') from pg_proc where oid = 'public.get_work_summary(uuid)'::regprocedure;
select ok('search_path=""' = any(proconfig), 'RPC has empty search path') from pg_proc where oid = 'public.get_work_summary(uuid)'::regprocedure;
select ok(not has_function_privilege('anon', 'public.get_work_summary(uuid)', 'execute'), 'anonymous cannot execute');
select ok(has_function_privilege('authenticated', 'public.get_work_summary(uuid)', 'execute'), 'authenticated can execute');

-- Fault probes prove unused queries do not execute. QUERY_CANCELED escapes
-- PL/pgSQL WHEN OTHERS, so the production partial-error handling cannot hide it.
create function public.summary_read_probe() returns boolean language plpgsql volatile as $$
begin raise exception 'unexpected summary read' using errcode = '57014'; end;
$$;
create function public.summary_probe_result() returns text language plpgsql as $$
begin
  perform public.get_work_summary('28000000-0000-4000-8000-000000000001');
  return 'no read';
exception when query_canceled then return sqlstate;
end;
$$;
alter view public.work_month_totals rename to summary_months_source;
create view public.work_month_totals with (security_invoker = true) as
 select * from public.summary_months_source where public.summary_read_probe();
grant select on public.work_month_totals to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"18000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select lives_ok($$select public.get_work_summary('28000000-0000-4000-8000-000000000001')$$, 'launcher skips financial queries entirely');
select is(public.get_work_summary('28000000-0000-4000-8000-000000000001')->'months', 'null'::jsonb, 'launcher has no financial payload');
select set_config('request.jwt.claims', '{"sub":"18000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is(public.summary_probe_result(), '57014', 'viewer does execute financial query (probe control)');
reset role;
drop view public.work_month_totals;
alter view public.summary_months_source rename to work_month_totals;

alter table public.work_invites rename to summary_invites_source;
create view public.work_invites with (security_invoker = true) as
 select * from public.summary_invites_source where public.summary_read_probe();
grant select on public.work_invites to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"18000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select lives_ok($$select public.get_work_summary('28000000-0000-4000-8000-000000000001')$$, 'viewer skips owner settings queries entirely');
select is(public.get_work_summary('28000000-0000-4000-8000-000000000001')->'invites', 'null'::jsonb, 'viewer has no settings payload');
select set_config('request.jwt.claims', '{"sub":"18000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is(public.summary_probe_result(), '57014', 'owner does execute settings query (probe control)');
reset role;
drop view public.work_invites;
alter table public.summary_invites_source rename to work_invites;

revoke select on public.work_month_totals from authenticated;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"18000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is(public.get_work_summary('28000000-0000-4000-8000-000000000001')->'months', 'null'::jsonb, 'failed monthly read remains null, not an empty successful total');
select is(jsonb_array_length(public.get_work_summary('28000000-0000-4000-8000-000000000001')->'categories'), 1, 'independent financial read still succeeds');
select is(public.get_work_summary('00000000-0000-4000-8000-000000000000'), null::jsonb, 'nonexistent work is not exposed');
select * from finish();
rollback;
