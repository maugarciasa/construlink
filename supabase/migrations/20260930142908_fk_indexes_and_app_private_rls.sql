-- Migration: Índices para Foreign Keys críticas e RLS de defesa em profundidade em app_private

-- 1. Defesa em profundidade para tabelas em app_private
alter table if exists app_private.assistant_monthly_budgets enable row level security;
alter table if exists app_private.document_verifier_config enable row level security;
alter table if exists app_private.document_upload_claims enable row level security;

-- 2. Índices para Foreign Keys de negócio críticas (evita sequential scan em JOINs e operações de CASCADE/RESTRICT)

-- assistant_requests
create index if not exists assistant_requests_work_id_idx
  on public.assistant_requests (work_id);

-- construction_photo_details
create index if not exists construction_photo_details_work_stage_idx
  on public.construction_photo_details (work_id, stage_id);

create index if not exists construction_photo_details_work_journal_idx
  on public.construction_photo_details (work_id, journal_entry_id);

-- counterparties relations
create index if not exists supplier_credit_claims_work_counterparty_idx
  on public.supplier_credit_claims (work_id, counterparty_id);

create index if not exists professional_contracts_work_counterparty_idx
  on public.professional_contracts (work_id, counterparty_id);

-- cost_reference_versions
create index if not exists cost_reference_versions_dataset_idx
  on public.cost_reference_versions (work_id, dataset_id, kind);

-- finance_events links em pedidos e cotações
create index if not exists supplier_orders_work_event_idx
  on public.supplier_orders (work_id, finance_event_id);

create index if not exists supplier_quote_decisions_work_event_idx
  on public.supplier_quote_decisions (work_id, finance_event_id);

-- professional_measurements links
create index if not exists professional_measurements_work_contract_version_idx
  on public.professional_measurements (work_id, contract_version_id);

create index if not exists professional_measurements_work_operation_idx
  on public.professional_measurements (work_id, operation_id);

create index if not exists professional_measurements_work_obligation_idx
  on public.professional_measurements (work_id, obligation_id);

create index if not exists professional_measurements_work_approval_event_idx
  on public.professional_measurements (work_id, approval_event_id);

create index if not exists professional_measurements_work_cancellation_event_idx
  on public.professional_measurements (work_id, cancellation_event_id);

-- professional_advances links
create index if not exists professional_advances_work_payment_idx
  on public.professional_advances (work_id, payment_id);

create index if not exists professional_advances_work_credit_effect_idx
  on public.professional_advances (work_id, credit_effect_id);

-- professional_contract_credits links
create index if not exists professional_contract_credits_work_source_event_idx
  on public.professional_contract_credits (work_id, source_event_id);
