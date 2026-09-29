import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const PROJECT_ID = "construlink-local-20260928-a83d";

export function deleteLocalWorkFixtures(workIds: string[]) {
  if (workIds.length === 0) return;
  if (workIds.some((id) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))) {
    throw new Error("Refusing local cleanup for an invalid work fixture ID.");
  }
  const root = process.cwd();
  const config = readFileSync(resolve(root, "supabase/config.toml"), "utf8");
  if (!config.includes(`project_id = "${PROJECT_ID}"`)) {
    throw new Error("Refusing cleanup outside the isolated local Construlink project.");
  }

  const ids = workIds.map((id) => `'${id}'::uuid`).join(", ");
  const cli = resolve(root, "node_modules/supabase/dist/supabase.js");
  const cleanup = `do $classification_cleanup$
begin
  alter table public.cost_reference_items disable trigger cost_reference_items_immutable;
  alter table public.cost_reference_versions disable trigger cost_reference_versions_immutable;
  alter table public.cost_reference_datasets disable trigger cost_reference_datasets_immutable;
  delete from public.cost_reference_items where work_id in (${ids});
  delete from public.cost_reference_versions where work_id in (${ids});
  delete from public.cost_reference_datasets where work_id in (${ids});
  alter table public.cost_reference_items enable trigger cost_reference_items_immutable;
  alter table public.cost_reference_versions enable trigger cost_reference_versions_immutable;
  alter table public.cost_reference_datasets enable trigger cost_reference_datasets_immutable;
  delete from public.stages where work_id in (${ids});
  delete from public.categories where work_id in (${ids});
  delete from public.environments where work_id in (${ids});
  delete from public.works where id in (${ids});
end;
$classification_cleanup$;`;
  try {
    execFileSync(process.execPath, [cli, "db", "query", cleanup, "--local", "--workdir", root, "--output-format", "json"], {
      cwd: root,
      encoding: "utf8",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    throw new Error("Could not clean classification fixtures from the isolated local database.");
  }
}

export function deleteLocalBudgetFixtures(workIds: string[]) {
  if (workIds.length === 0) return;
  if (workIds.some((id) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))) {
    throw new Error("Refusing local cleanup for an invalid work fixture ID.");
  }
  const root = process.cwd();
  const config = readFileSync(resolve(root, "supabase/config.toml"), "utf8");
  if (!config.includes(`project_id = "${PROJECT_ID}"`)) {
    throw new Error("Refusing cleanup outside the isolated local Construlink project.");
  }

  const ids = workIds.map((id) => `'${id}'::uuid`).join(", ");
  const cleanup = `do $budget_cleanup$
  begin
    alter table public.budget_lines disable trigger budget_lines_guard;
    delete from public.budget_lines where work_id in (${ids});
    alter table public.budget_lines enable trigger budget_lines_guard;
    alter table public.forecast_lines disable trigger forecast_lines_guard;
    delete from public.forecast_lines where work_id in (${ids});
    alter table public.forecast_lines enable trigger forecast_lines_guard;
    delete from public.budget_versions where work_id in (${ids});
    delete from public.forecast_versions where work_id in (${ids});
    delete from public.scope_items where work_id in (${ids});
  end;
  $budget_cleanup$;`;
  const cli = resolve(root, "node_modules/supabase/dist/supabase.js");
  try {
    execFileSync(process.execPath, [cli, "db", "query", cleanup, "--local", "--workdir", root, "--output-format", "json"], {
      cwd: root,
      encoding: "utf8",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    const processError = error && typeof error === "object" ? error as { stdout?: Buffer } : undefined;
    const detail = processError?.stdout?.toString().match(/"message":"([^"]+)"/)?.[1];
    throw new Error(detail || "Could not clean budget fixtures from the isolated local database.");
  }
  deleteLocalWorkFixtures(workIds);
}

export function deleteLocalFinancialFixtures(workIds: string[]) {
  if (workIds.length === 0) return;
  if (workIds.some((id) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))) {
    throw new Error("Refusing financial cleanup for an invalid work fixture ID.");
  }
  const root = process.cwd();
  const config = readFileSync(resolve(root, "supabase/config.toml"), "utf8");
  if (!config.includes(`project_id = "${PROJECT_ID}"`)) {
    throw new Error("Refusing financial cleanup outside the isolated local Construlink project.");
  }
  const ids = workIds.map((id) => `'${id}'::uuid`).join(", ");
  const cleanup = `do $finance_cleanup$
  begin
    alter table public.audit_log disable trigger audit_log_immutable;
    alter table public.command_requests disable trigger command_requests_immutable;
    alter table public.commitment_effects disable trigger commitment_effects_immutable;
    alter table public.recognition_effects disable trigger recognition_effects_immutable;
    alter table public.installment_adjustments disable trigger installment_adjustments_immutable;
    alter table public.installments disable trigger installments_immutable;
    alter table public.obligations disable trigger obligations_immutable;
    alter table public.payments disable trigger payments_immutable;
    alter table public.payment_allocations disable trigger payment_allocations_immutable;
    alter table public.supplier_credit_effects disable trigger supplier_credit_effects_immutable;
    alter table public.supplier_credit_claims disable trigger supplier_credit_claims_immutable;
    alter table public.supplier_credit_claim_decisions disable trigger supplier_credit_claim_decisions_immutable;
    alter table public.cash_entries disable trigger cash_entries_immutable;
    alter table public.loan_effects disable trigger loan_effects_immutable;
    alter table public.operation_items disable trigger operation_items_draft_guard;
    alter table public.operations disable trigger operations_draft_guard;
    alter table public.finance_events disable trigger finance_events_immutable;
    delete from public.audit_log where work_id in (${ids});
    delete from public.command_requests where work_id in (${ids});
    delete from public.payment_allocations where work_id in (${ids});
    delete from public.cash_entries where work_id in (${ids});
    delete from public.supplier_credit_claim_decisions where work_id in (${ids});
    delete from public.supplier_credit_claims where work_id in (${ids});
    delete from public.supplier_credit_effects where work_id in (${ids});
    delete from public.payments where work_id in (${ids});
    delete from public.loan_effects where work_id in (${ids});
    delete from public.installment_adjustments where work_id in (${ids});
    delete from public.installments where work_id in (${ids});
    delete from public.obligations where work_id in (${ids});
    delete from public.recognition_effects where work_id in (${ids});
    delete from public.commitment_effects where work_id in (${ids});
    delete from public.operation_items where work_id in (${ids});
    delete from public.operations where work_id in (${ids});
    delete from public.loans where work_id in (${ids});
    delete from public.funding_sources where work_id in (${ids});
    delete from public.financial_accounts where work_id in (${ids});
    delete from public.counterparties where work_id in (${ids});
    delete from public.finance_events where work_id in (${ids});
    alter table public.audit_log enable trigger audit_log_immutable;
    alter table public.command_requests enable trigger command_requests_immutable;
    alter table public.commitment_effects enable trigger commitment_effects_immutable;
    alter table public.recognition_effects enable trigger recognition_effects_immutable;
    alter table public.installment_adjustments enable trigger installment_adjustments_immutable;
    alter table public.installments enable trigger installments_immutable;
    alter table public.obligations enable trigger obligations_immutable;
    alter table public.payments enable trigger payments_immutable;
    alter table public.payment_allocations enable trigger payment_allocations_immutable;
    alter table public.supplier_credit_effects enable trigger supplier_credit_effects_immutable;
    alter table public.supplier_credit_claims enable trigger supplier_credit_claims_immutable;
    alter table public.supplier_credit_claim_decisions enable trigger supplier_credit_claim_decisions_immutable;
    alter table public.cash_entries enable trigger cash_entries_immutable;
    alter table public.loan_effects enable trigger loan_effects_immutable;
    alter table public.operation_items enable trigger operation_items_draft_guard;
    alter table public.operations enable trigger operations_draft_guard;
    alter table public.finance_events enable trigger finance_events_immutable;
  end;
  $finance_cleanup$;`;
  execFileSync(process.execPath, [resolve(root, "node_modules/supabase/dist/supabase.js"), "db", "query", cleanup, "--local", "--workdir", root, "--output-format", "json"], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
}
