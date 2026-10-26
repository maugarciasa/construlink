import type { ActionState } from "./result";

/**
 * Each invalid field describes its own validation message, not the first issue summary.
 * The message equal to the summary alert stays hidden: aria-describedby still resolves it, and it is not shown twice.
 */
export function FieldMessages({ state, id, fields }: { state: Pick<ActionState, "error" | "fieldErrors">; id: string; fields?: string[] }) {
  if (!state.error) return null;
  return Object.entries(state.fieldErrors ?? {}).filter(([field]) => !fields || fields.includes(field)).map(([field, message]) => (
    <p className="field-error" hidden={message === state.error} id={id + "-" + field} key={field}>{message}</p>
  ));
}
