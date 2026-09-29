import { describe, expect, it } from "vitest";
import { libraryItemMetadataSchema, libraryNoticeWindowSchema } from "../../../src/modules/documents/library-schemas";

const base = {
  workId: "26000000-0000-4000-8000-000000000001",
  title: "Manual do aquecedor",
  category: "warranty" as const,
  description: "",
  warrantyProvider: "",
  warrantyReference: "",
  warrantyStartsOn: "",
  warrantyExpiresOn: "",
  stageId: "",
  environmentId: "",
  counterpartyId: "",
  tags: "  fabricante,  aquecedor\nfabricante ",
  effectiveOn: "2026-01-01",
  expiresOn: "2027-01-01",
};

describe("document library metadata and warranty alerts", () => {
  it("normalizes tags and optional same-work references with document dates", () => {
    const parsed = libraryItemMetadataSchema.parse(base);
    expect(parsed).toMatchObject({
      stageId: null,
      environmentId: null,
      counterpartyId: null,
      tags: ["fabricante", "aquecedor"],
      effectiveOn: "2026-01-01",
      expiresOn: "2027-01-01",
    });
  });

  it("rejects malformed tag lists and date ranges", () => {
    expect(libraryItemMetadataSchema.safeParse({ ...base, tags: Array.from({ length: 11 }, (_, index) => `tag-${index}`).join(",") }).success).toBe(false);
    expect(libraryItemMetadataSchema.safeParse({ ...base, effectiveOn: "2028-01-01", expiresOn: "2027-01-01" }).success).toBe(false);
    expect(libraryItemMetadataSchema.safeParse({ ...base, expiresOn: "2027-02-30" }).success).toBe(false);
  });

  it("requires an integer notice window from zero through one year", () => {
    expect(libraryNoticeWindowSchema.parse({ workId: base.workId, noticeWindowDays: "0" }).noticeWindowDays).toBe(0);
    expect(libraryNoticeWindowSchema.safeParse({ workId: base.workId, noticeWindowDays: "" }).success).toBe(false);
    expect(libraryNoticeWindowSchema.safeParse({ workId: base.workId, noticeWindowDays: "366" }).success).toBe(false);
    expect(libraryNoticeWindowSchema.safeParse({ workId: base.workId, noticeWindowDays: "1.5" }).success).toBe(false);
  });

});
