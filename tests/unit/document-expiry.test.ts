import { expect, it } from "vitest";
import { expiryStatus } from "@/modules/documents/expiry";

it("classifica a validade", () => {
  const today = "2026-10-10";
  expect(expiryStatus(null, today)).toBe("none");
  expect(expiryStatus("2026-10-09", today)).toBe("expired");
  expect(expiryStatus("2026-10-10", today)).toBe("soon");
  expect(expiryStatus("2026-11-09", today)).toBe("soon");
  expect(expiryStatus("2026-11-10", today)).toBe("ok");
});
