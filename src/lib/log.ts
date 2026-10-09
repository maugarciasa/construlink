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

/** One JSON line per server error caught by Next; the query string is dropped (it can carry auth codes). */
export function requestErrorLine(
  error: unknown,
  request: { path: string; method: string },
  context: { routePath: string; routeType: string },
): string {
  const digest = typeof error === "object" && error !== null && "digest" in error ? String(error.digest) : undefined;
  return JSON.stringify({
    event: "request_error",
    method: request.method,
    path: request.path.split("?")[0],
    routePath: context.routePath,
    routeType: context.routeType,
    ...(digest !== undefined ? { digest } : {}),
    name: error instanceof Error ? error.name : "Error",
    message: error instanceof Error ? error.message : String(error),
  });
}
