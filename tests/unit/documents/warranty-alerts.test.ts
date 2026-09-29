import { describe, expect, it } from "vitest";
import { getWarrantyAlertStatus } from "../../../src/modules/documents/warranty-alerts";

describe("warranty expiration status", () => {
  it("distinguishes expired, soon, clear, and undated records", () => {
    const warranty = { category: "warranty" as const, expiresOn: "2026-10-10" };
    expect(getWarrantyAlertStatus(warranty, "2026-10-11", 30)).toBe("expired");
    expect(getWarrantyAlertStatus(warranty, "2026-10-10", 30)).toBe("soon");
    expect(getWarrantyAlertStatus({ ...warranty, expiresOn: "2026-11-11" }, "2026-10-10", 30)).toBe("clear");
    expect(getWarrantyAlertStatus({ ...warranty, expiresOn: null }, "2026-10-10", 30)).toBeNull();
    expect(getWarrantyAlertStatus({ category: "contract", expiresOn: "2026-10-11" }, "2026-10-10", 30)).toBeNull();
  });

  it("includes the last day configured by the owner in the warning window", () => {
    expect(getWarrantyAlertStatus({ category: "warranty", expiresOn: "2026-11-08" }, "2026-10-10", 30)).toBe("soon");
    expect(getWarrantyAlertStatus({ category: "warranty", expiresOn: "2026-11-09" }, "2026-10-10", 30)).toBe("soon");
    expect(getWarrantyAlertStatus({ category: "warranty", expiresOn: "2026-11-10" }, "2026-10-10", 30)).toBe("clear");
  });
});
