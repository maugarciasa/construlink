import type { ActionState } from "./result";

/** Keep the existing summary message; metadata comes only from validation paths. */
export function validationFailure(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (typeof field === "string" && !Object.hasOwn(fieldErrors, field)) fieldErrors[field] = issue.message;
  }
  return { ok: false as const, error: error.issues[0]?.message ?? "Dados inválidos", fieldErrors };
}

/** General failures remain form-level and never mark unrelated fields invalid. */
export function fieldErrorProps(state: Pick<ActionState, "error" | "fieldErrors">, field: string, errorId: string, hintId?: string) {
  const invalid = Boolean(state.error && state.fieldErrors?.[field]);
  return {
    "aria-invalid": invalid || undefined,
    "aria-describedby": [hintId, invalid ? `${errorId}-${field}` : undefined].filter(Boolean).join(" ") || undefined,
  };
}
