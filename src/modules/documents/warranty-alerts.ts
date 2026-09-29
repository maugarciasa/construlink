import type { LibraryCategory } from "./library-schemas";

export type WarrantyAlertStatus = "expired" | "soon" | "clear";

export function getWarrantyAlertStatus(
  item: { category: LibraryCategory; expiresOn: string | null },
  asOfDate: string,
  noticeWindowDays: number,
): WarrantyAlertStatus | null {
  if (item.category !== "warranty" || !item.expiresOn) return null;

  const expiresAt = Date.parse(`${item.expiresOn}T00:00:00Z`);
  const asOf = Date.parse(`${asOfDate}T00:00:00Z`);
  const daysUntilExpiration = Math.floor((expiresAt - asOf) / 86_400_000);
  if (daysUntilExpiration < 0) return "expired";
  if (daysUntilExpiration <= noticeWindowDays) return "soon";
  return "clear";
}
