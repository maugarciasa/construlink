begin;
select no_plan();
insert into auth.users(id,email) values ('19100000-0000-4000-8000-000000000001','atomic@quotes.test');
insert into public.works(id,owner_id,name) values ('29100000-0000-4000-8000-000000000001','19100000-0000-4000-8000-000000000001','Atomic');
insert into public.categories(id,owner_id,work_id,name,kind) values ('59100000-0000-4000-8000-000000000001','19100000-0000-4000-8000-000000000001','29100000-0000-4000-8000-000000000001','Material','material');
insert into public.work_quotes(id,owner_id,work_id,item) values ('39100000-0000-4000-8000-000000000001','19100000-0000-4000-8000-000000000001','29100000-0000-4000-8000-000000000001','Cimento');
insert into public.work_quote_offers(id,owner_id,work_id,quote_id,supplier,total_cents,chosen) values
('49100000-0000-4000-8000-000000000001','19100000-0000-4000-8000-000000000001','29100000-0000-4000-8000-000000000001','39100000-0000-4000-8000-000000000001','A',100,true),
('49100000-0000-4000-8000-000000000002','19100000-0000-4000-8000-000000000001','29100000-0000-4000-8000-000000000001','39100000-0000-4000-8000-000000000001','B',200,false);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"19100000-0000-4000-8000-000000000001","role":"authenticated"}',true);
-- Old image read A, then another tab chose B before its creation RPC reached the database.
select public.choose_quote_offer('49100000-0000-4000-8000-000000000002');
select throws_ok($$select public.create_expense_once('49100000-0000-4000-8000-000000000001', '[{"work_id":"29100000-0000-4000-8000-000000000001","category_id":"59100000-0000-4000-8000-000000000001","occurred_on":"2026-10-18","amount_cents":100,"description":"Cimento (1 un)","counterparty":"A","paid":false,"due_on":"2026-11-10"}]')$$,'P0001',null,'stale legacy offer cannot create an orphan expense');
select is((select count(*)::int from public.expenses),0,'stale offer creates no expense');
select lives_ok($$select public.create_expense_once('49100000-0000-4000-8000-000000000002', '[{"work_id":"29100000-0000-4000-8000-000000000001","category_id":"59100000-0000-4000-8000-000000000001","occurred_on":"2026-10-18","amount_cents":200,"description":"Cimento (1 un)","counterparty":"B","paid":false,"due_on":"2026-11-10"}]')$$,'legacy creation remains supported');
select is((select expense_id from public.work_quotes limit 1),(select id from public.expenses limit 1),'legacy RPC links quote in the same transaction');
select throws_ok($$select public.choose_quote_offer('49100000-0000-4000-8000-000000000001')$$,'P0001',null,'choice blocked immediately after legacy RPC');
select is(public.launch_quote_offer('29100000-0000-4000-8000-000000000001','39100000-0000-4000-8000-000000000001','59100000-0000-4000-8000-000000000001','2026-10-19','2026-12-10'),(select id from public.expenses limit 1),'new RPC retries legacy launch across date changes');
delete from public.expenses;
select throws_ok($$select public.launch_quote_offer('29100000-0000-4000-8000-000000000001','39100000-0000-4000-8000-000000000001','59100000-0000-4000-8000-000000000001','2026-10-19','2026-12-10')$$,'P0003',null,'deleted expense cannot be recreated');
select set_config('request.jwt.claims','{"sub":"19100000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select throws_ok($$select public.launch_quote_offer('29100000-0000-4000-8000-000000000001','39100000-0000-4000-8000-000000000001','59100000-0000-4000-8000-000000000001','2026-10-19','2026-12-10')$$,'P0002',null,'non-owner cannot launch');
select ok(not has_function_privilege('anon','public.launch_quote_offer(uuid,uuid,uuid,date,date)','execute'),'anonymous cannot execute launch');
select set_config('request.jwt.claims','{"sub":"19100000-0000-4000-8000-000000000001","role":"authenticated"}',true);
insert into public.work_quotes(id,owner_id,work_id,item,quantity,unit) values ('39100000-0000-4000-8000-000000000002','19100000-0000-4000-8000-000000000001','29100000-0000-4000-8000-000000000001','Areia',1234.5,'m³');
insert into public.work_quote_offers(id,owner_id,work_id,quote_id,supplier,total_cents,chosen) values ('49100000-0000-4000-8000-000000000003','19100000-0000-4000-8000-000000000001','29100000-0000-4000-8000-000000000001','39100000-0000-4000-8000-000000000002','C',300,true);
select lives_ok($$select public.launch_quote_offer('29100000-0000-4000-8000-000000000001','39100000-0000-4000-8000-000000000002','59100000-0000-4000-8000-000000000001','2026-10-18','2026-11-10')$$,'new RPC creates expense');
select results_eq($$select description, counterparty,amount_cents,paid,due_on from public.expenses$$,$$values ('Areia (1.234,5 m³)'::text,'C'::text,300::bigint,false,'2026-11-10'::date)$$,'new RPC preserves expense fields and pt-BR quantity');
insert into public.work_quotes(id,owner_id,work_id,item,quantity,unit) values ('39100000-0000-4000-8000-000000000003','19100000-0000-4000-8000-000000000001','29100000-0000-4000-8000-000000000001','Brita',0.125,'m³');
insert into public.work_quote_offers(id,owner_id,work_id,quote_id,supplier,total_cents,chosen) values ('49100000-0000-4000-8000-000000000004','19100000-0000-4000-8000-000000000001','29100000-0000-4000-8000-000000000001','39100000-0000-4000-8000-000000000003','D',400,true);
select public.launch_quote_offer('29100000-0000-4000-8000-000000000001','39100000-0000-4000-8000-000000000003','59100000-0000-4000-8000-000000000001','2026-10-18','2026-11-10');
select is((select description from public.expenses where counterparty = 'D'),'Brita (0,125 m³)','fractional quantity keeps its leading zero');
select * from finish();
rollback;
