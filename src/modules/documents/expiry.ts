import { addDaysISO } from "@/modules/dashboard/payables";

export type ExpiryStatus = "none" | "ok" | "soon" | "expired";

/** Validade do documento: "soon" vence em até 30 dias, contando hoje. */
export function expiryStatus(expiresOn: string | null, today: string): ExpiryStatus {
  if (!expiresOn) return "none";
  if (expiresOn < today) return "expired";
  return expiresOn <= addDaysISO(today, 30) ? "soon" : "ok";
}
