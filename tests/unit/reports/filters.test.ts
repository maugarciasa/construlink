import { describe, expect, it } from "vitest";
import { parseReportFilters } from "../../../src/modules/reports/filters";

describe("report filters", () => {
  it("accepts date and dimension filters for the activity query", () => {
    const parsed = parseReportFilters(new URLSearchParams("from=2026-09-01&to=2026-09-28&categoryId=45000000-0000-4000-8000-000000000001"));
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data).toMatchObject({ from: "2026-09-01", to: "2026-09-28" });
  });

  it("rejects reversed dates, malformed UUIDs, and repeated parameters", () => {
    expect(parseReportFilters(new URLSearchParams("from=2026-09-30&to=2026-09-01")).success).toBe(false);
    expect(parseReportFilters(new URLSearchParams("categoryId=1%3Bdrop%20table")).success).toBe(false);
    expect(parseReportFilters(new URLSearchParams("from=2026-09-01&from=2026-09-02")).success).toBe(false);
  });
});
