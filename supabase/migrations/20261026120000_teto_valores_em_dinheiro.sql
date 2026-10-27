-- Teto de R$ 1 bilhão (em centavos) também nas tabelas, não só dentro das RPCs.
-- Sem ele, quem insere direto pelo PostgREST consegue um valor que estoura o sum(...)::bigint
-- das views e de claim_due_alerts e derruba o cron de alertas de todos os usuários.
-- NOT VALID + VALIDATE: o ADD não varre a tabela com lock forte; a validação roda depois.

alter table public.expenses
  add constraint expenses_amount_max check (amount_cents <= 100000000000) not valid;
alter table public.expenses validate constraint expenses_amount_max;

alter table public.expense_payments
  add constraint expense_payments_amount_max check (amount_cents <= 100000000000) not valid;
alter table public.expense_payments validate constraint expense_payments_amount_max;

alter table public.budget_items
  add constraint budget_items_planned_max check (planned_cents <= 100000000000) not valid;
alter table public.budget_items validate constraint budget_items_planned_max;

alter table public.professional_agreements
  add constraint professional_agreements_agreed_max check (agreed_cents <= 100000000000) not valid;
alter table public.professional_agreements validate constraint professional_agreements_agreed_max;

alter table public.work_measurements
  add constraint work_measurements_amount_max check (amount_cents <= 100000000000) not valid;
alter table public.work_measurements validate constraint work_measurements_amount_max;

alter table public.work_quote_offers
  add constraint work_quote_offers_total_max check (total_cents <= 100000000000) not valid;
alter table public.work_quote_offers validate constraint work_quote_offers_total_max;
