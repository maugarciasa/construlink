create view public.work_counterparties
with (security_invoker = true) as
select distinct work_id, counterparty
from public.expenses
where counterparty is not null;

revoke all on public.work_counterparties from public, anon, authenticated;
grant select on public.work_counterparties to authenticated;
