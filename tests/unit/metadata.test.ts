import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { metadata } from "@/app/layout";

describe("Open Graph e Metadados Sociais", () => {
  it("contém metadados Open Graph e Twitter Cards completos", () => {
    expect(metadata.openGraph).toBeDefined();
    expect(metadata.openGraph).toMatchObject({
      type: "website",
      locale: "pt_BR",
      siteName: "Construlink",
      title: "Construlink · Controle de gastos da obra",
    });

    const ogImages = metadata.openGraph?.images as Array<{ url: string; width: number; height: number }>;
    expect(ogImages).toBeDefined();
    expect(ogImages[0]?.url).toBe("/og-image.png");
    expect(ogImages[0]?.width).toBe(1200);
    expect(ogImages[0]?.height).toBe(630);

    expect(metadata.twitter).toBeDefined();
    expect(metadata.twitter).toMatchObject({
      card: "summary_large_image",
      title: "Construlink · Controle de gastos da obra",
    });
  });

  it("possui o arquivo public/og-image.png gerado nas dimensões corretas", () => {
    const ogPath = join(process.cwd(), "public", "og-image.png");
    expect(existsSync(ogPath)).toBe(true);

    const bytes = readFileSync(ogPath);
    // Valida magic bytes do PNG (\x89PNG\r\n\x1a\n)
    expect(bytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    // Largura (offset 16): 1200
    expect(bytes.readUInt32BE(16)).toBe(1200);
    // Altura (offset 20): 630
    expect(bytes.readUInt32BE(20)).toBe(630);
  });
});
