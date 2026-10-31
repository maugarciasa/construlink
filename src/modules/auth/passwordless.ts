export type SocialAuthProvider = "google" | "apple";

export function buildAuthCallbackUrl(origin: string, next?: string): string {
  const base = new URL("/auth/callback", origin);
  if (next && next.trim() && next !== "/obras") {
    base.searchParams.set("next", next.trim());
  }
  return base.toString();
}

export function isWebAuthnSupported(): boolean {
  return typeof window !== "undefined" && typeof window.PublicKeyCredential !== "undefined";
}
