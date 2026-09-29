import type { FinancialActivityRow } from "../finance/activity";

export const REPORT_EVENT_PAGE_SIZE = 100;
export const REPORT_EVENT_LIMIT = 5_000;

export async function collectReportEvents(
  loadPage: (offset: number) => Promise<FinancialActivityRow[]>,
  limit = REPORT_EVENT_LIMIT,
): Promise<{ events: FinancialActivityRow[]; truncated: boolean }> {
  if (!Number.isSafeInteger(limit) || limit < REPORT_EVENT_PAGE_SIZE || limit > 100_000) {
    throw new RangeError("Limite de eventos inválido");
  }
  const events: FinancialActivityRow[] = [];
  for (let offset = 0; offset < limit; offset += REPORT_EVENT_PAGE_SIZE) {
    const page = await loadPage(offset);
    const remaining = limit - events.length;
    events.push(...page.slice(0, remaining));
    if (page.length < REPORT_EVENT_PAGE_SIZE) return { events, truncated: false };
    if (events.length === limit) return { events, truncated: true };
  }
  return { events, truncated: false };
}
