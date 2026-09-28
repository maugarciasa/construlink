BEGIN;
SELECT no_plan();

SELECT has_table('public', 'works', 'public.works exists');
SELECT has_table('public', 'stages', 'public.stages exists');
SELECT has_table('public', 'categories', 'public.categories exists');
SELECT has_table('public', 'environments', 'public.environments exists');
SELECT has_table('public', 'scope_items', 'public.scope_items exists');
SELECT has_table('public', 'budget_versions', 'public.budget_versions exists');
SELECT has_table('public', 'budget_lines', 'public.budget_lines exists');
SELECT has_table('public', 'counterparties', 'public.counterparties exists');
SELECT has_table('public', 'financial_accounts', 'public.financial_accounts exists');
SELECT has_table('public', 'funding_sources', 'public.funding_sources exists');
SELECT has_table('public', 'operations', 'public.operations exists');
SELECT has_table('public', 'operation_items', 'public.operation_items exists');
SELECT has_table('public', 'finance_events', 'public.finance_events exists');
SELECT has_table('public', 'commitment_effects', 'public.commitment_effects exists');
SELECT has_table('public', 'recognition_effects', 'public.recognition_effects exists');
SELECT has_table('public', 'obligations', 'public.obligations exists');
SELECT has_table('public', 'installments', 'public.installments exists');
SELECT has_table('public', 'installment_adjustments', 'public.installment_adjustments exists');
SELECT has_table('public', 'payments', 'public.payments exists');
SELECT has_table('public', 'payment_allocations', 'public.payment_allocations exists');
SELECT has_table('public', 'supplier_credit_effects', 'public.supplier_credit_effects exists');
SELECT has_table('public', 'cash_entries', 'public.cash_entries exists');
SELECT has_table('public', 'loans', 'public.loans exists');
SELECT has_table('public', 'loan_effects', 'public.loan_effects exists');
SELECT has_table('public', 'forecast_versions', 'public.forecast_versions exists');
SELECT has_table('public', 'forecast_lines', 'public.forecast_lines exists');
SELECT has_table('public', 'documents', 'public.documents exists');
SELECT has_table('public', 'document_links', 'public.document_links exists');
SELECT has_table('public', 'audit_log', 'public.audit_log exists');
SELECT has_table('public', 'command_requests', 'public.command_requests exists');
SELECT has_table('public', 'export_snapshots', 'public.export_snapshots exists');

SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM (VALUES
      ('works'), ('stages'), ('categories'), ('environments'), ('scope_items'),
      ('budget_versions'), ('budget_lines'), ('counterparties'), ('financial_accounts'),
      ('funding_sources'), ('operations'), ('operation_items'), ('finance_events'),
      ('commitment_effects'), ('recognition_effects'), ('obligations'), ('installments'),
      ('installment_adjustments'), ('payments'), ('payment_allocations'),
      ('supplier_credit_effects'), ('cash_entries'), ('loans'), ('loan_effects'),
      ('forecast_versions'), ('forecast_lines'), ('documents'), ('document_links'),
      ('audit_log'), ('command_requests'), ('export_snapshots')
    ) AS required(table_name)
    WHERE COALESCE(
      (
        SELECT c.relrowsecurity
        FROM pg_class AS c
        WHERE c.oid = to_regclass('public.' || quote_ident(required.table_name))
      ),
      false
    ) IS NOT TRUE
  ),
  'RLS is enabled on every owner-scoped public table'
);

SELECT ok(NOT has_table_privilege('anon', 'public.works', 'SELECT'), 'anon has no works access');
SELECT ok(NOT has_table_privilege('authenticated', 'public.finance_events', 'INSERT'), 'authenticated cannot insert financial events directly');
SELECT ok(NOT has_table_privilege('authenticated', 'public.finance_events', 'UPDATE'), 'authenticated cannot update financial events directly');
SELECT ok(NOT has_table_privilege('authenticated', 'public.finance_events', 'DELETE'), 'authenticated cannot delete financial events directly');
SELECT ok(has_table_privilege('authenticated', 'public.stages', 'INSERT'), 'authenticated can create owner-scoped stages');
SELECT ok(has_table_privilege('authenticated', 'public.stages', 'UPDATE'), 'authenticated can edit owner-scoped stages');
SELECT ok(has_schema_privilege('authenticated', 'app_private', 'USAGE'), 'authenticated can reach guarded private command functions');

SELECT * FROM finish();
ROLLBACK;
