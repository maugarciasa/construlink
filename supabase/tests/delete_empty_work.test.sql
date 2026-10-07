begin;
select no_plan();

insert into auth.users (id, email) values
  ('a1000000-0000-4000-8000-000000000001', 'delete-a@construlink.test'),
  ('a1000000-0000-4000-8000-000000000002', 'delete-b@construlink.test');
insert into public.works (id, owner_id, name, created_by) values
  ('a2000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001', 'Obra vazia', 'a1000000-0000-4000-8000-000000000001'),
  ('a2000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000001', 'Obra com historico', 'a1000000-0000-4000-8000-000000000001');
insert into public.stages (work_id, name, sort_order, created_by) values
  ('a2000000-0000-4000-8000-000000000001', 'Preparacao', 0, 'a1000000-0000-4000-8000-000000000001'),
  ('a2000000-0000-4000-8000-000000000002', 'Preparacao', 0, 'a1000000-0000-4000-8000-000000000001');
insert into public.categories (work_id, name, sort_order, created_by) values
  ('a2000000-0000-4000-8000-000000000001', 'Materiais', 0, 'a1000000-0000-4000-8000-000000000001');
insert into public.environments (work_id, name, sort_order, created_by) values
  ('a2000000-0000-4000-8000-000000000001', 'Sala', 0, 'a1000000-0000-4000-8000-000000000001');
insert into public.counterparties (work_id, name, created_by) values
  ('a2000000-0000-4000-8000-000000000002', 'Fornecedor', 'a1000000-0000-4000-8000-000000000001');

set local role authenticated;
set local "request.jwt.claim.sub" = 'a1000000-0000-4000-8000-000000000002';
select throws_ok($$select public.delete_empty_work('a2000000-0000-4000-8000-000000000001')$$, '42501', null, 'another owner cannot delete the work');

set local "request.jwt.claim.sub" = 'a1000000-0000-4000-8000-000000000001';
select throws_ok($$select public.delete_empty_work('a2000000-0000-4000-8000-000000000002')$$, 'P0001', 'work has records', 'a work with records is refused');
select is((select count(*)::integer from public.works where id = 'a2000000-0000-4000-8000-000000000002'), 1, 'the refused work remains');
select is((select count(*)::integer from public.stages where work_id = 'a2000000-0000-4000-8000-000000000002'), 1, 'the refused work keeps its setup rows');

select lives_ok($$select public.delete_empty_work('a2000000-0000-4000-8000-000000000001')$$, 'owner deletes a work that only has the initial setup');
select is((select count(*)::integer from public.works where id = 'a2000000-0000-4000-8000-000000000001'), 0, 'the empty work is gone');
reset role;
select is((select count(*)::integer from public.stages where work_id = 'a2000000-0000-4000-8000-000000000001')
  + (select count(*)::integer from public.categories where work_id = 'a2000000-0000-4000-8000-000000000001')
  + (select count(*)::integer from public.environments where work_id = 'a2000000-0000-4000-8000-000000000001'), 0, 'setup rows are removed with it');

set local role authenticated;
set local "request.jwt.claim.sub" = 'a1000000-0000-4000-8000-000000000001';
select throws_ok($$select public.delete_empty_work('a2000000-0000-4000-8000-000000000001')$$, '42501', null, 'deleting twice reports the work as not found');
reset role;

set local role anon;
select throws_ok($$select public.delete_empty_work('a2000000-0000-4000-8000-000000000002')$$, '42501', null, 'anon cannot execute the function');
reset role;

select * from finish();
rollback;
