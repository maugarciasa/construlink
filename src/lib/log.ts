export interface ActionErrorLogPayload {
  action: string;
  name: string;
  message: string;
  code?: string;
}

export function logActionError(action: string, error: unknown): void {
  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (typeof error.code === "string" || typeof error.code === "number")
      ? String(error.code)
      : undefined;

  const name =
    error instanceof Error
      ? error.name
      : typeof error === "object" &&
        error !== null &&
        "name" in error &&
        typeof error.name === "string"
      ? error.name
      : "Error";

  const message =
    error instanceof Error
      ? error.message
      : typeof error === "object" &&
        error !== null &&
        "message" in error &&
        typeof error.message === "string"
      ? error.message
      : typeof error === "string"
      ? error
      : "Unknown error";

  const logPayload: ActionErrorLogPayload = {
    action,
    name,
    message,
    ...(code !== undefined ? { code } : {}),
  };

  console.error(JSON.stringify(logPayload));
}
