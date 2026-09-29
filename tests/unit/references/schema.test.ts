import { describe, expect, it } from "vitest";
import { referenceImportItemSchema, referenceImportMetadataSchema } from "../../../src/modules/references/schemas";

const valid = {
  workId: "23000000-0000-4000-8000-000000000001",
  datasetId: "",
  kind: "cub",
  datasetName: "CUB SP",
  versionLabel: "2026-09",
  sourceTitle: "CUB residencial setembro",
  sourcePublisher: "Informado pelo usuário",
  licenseEvidence: "Dados fornecidos com autorização para uso pessoal",
  sourceUrl: "",
  competence: "2026-09",
  regionCode: "SP",
  desonerated: "false",
  filename: "cub-sp.csv",
  sha256Hex: "a".repeat(64),
};

describe("referenceImportMetadataSchema", () => {
  it("accepts a user-supplied CUB version with explicit region and competence", () => {
    expect(referenceImportMetadataSchema.parse(valid)).toMatchObject({
      kind: "cub",
      regionCode: "SP",
      competence: "2026-09",
      sha256Hex: "a".repeat(64),
    });
  });

  it("rejects invalid version labels, months, regions, filenames, and hashes", () => {
    for (const change of [
      { versionLabel: "../latest" },
      { competence: "2026-13" },
      { regionCode: "BR" },
      { filename: "../data.csv" },
      { sha256Hex: "not-a-hash" },
      { licenseEvidence: "" },
      { desonerated: "" },
      { sourceUrl: "http://example.test/data.csv" },
    ]) {
      expect(referenceImportMetadataSchema.safeParse({ ...valid, ...change }).success).toBe(false);
    }
  });

  it("rejects unknown metadata so interpretation cannot drift silently", () => {
    expect(referenceImportMetadataSchema.safeParse({ ...valid, overwrite: true }).success).toBe(false);
  });
});

describe("referenceImportItemSchema", () => {
  it("accepts long official composition descriptions", () => {
    expect(referenceImportItemSchema.safeParse({
      code: "SINAPI-001",
      description: "D".repeat(400),
      unit: "M2",
      unitPriceCents: "100",
    }).success).toBe(true);
  });
});
