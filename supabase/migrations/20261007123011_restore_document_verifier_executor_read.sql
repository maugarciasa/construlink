create policy document_verifier_executor_select
on app_private.document_verifier_config
for select to construlink_finance_executor
using (singleton = true);
