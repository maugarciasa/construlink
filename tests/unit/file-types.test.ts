import { expect, it } from "vitest";
import { FILE_EXTENSIONS, isAllowedFileType, matchesDeclaredType } from "@/modules/shared/file-types";
it("aceita só os 4 formatos", () => {
  for (const mime of ["image/jpeg", "image/png", "image/webp", "application/pdf"]) expect(isAllowedFileType(mime)).toBe(true);
  for (const mime of ["application/x-msdownload", "text/html", "image/svg+xml", "", "toString", "__proto__"]) expect(isAllowedFileType(mime)).toBe(false);
  expect(FILE_EXTENSIONS["application/pdf"]).toBe("pdf");
});

it("confere os bytes com o tipo declarado", () => {
  const b = (...v: number[]) => Uint8Array.from(v);
  const ascii = (s: string) => Uint8Array.from(Buffer.from(s, "latin1"));
  expect(matchesDeclaredType(b(0xff, 0xd8, 0xff, 0xe0), "image/jpeg")).toBe(true);
  expect(matchesDeclaredType(b(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0), "image/png")).toBe(true);
  expect(matchesDeclaredType(ascii("RIFF\u0000\u0000\u0000\u0000WEBPVP8 "), "image/webp")).toBe(true);
  expect(matchesDeclaredType(ascii("%PDF-1.7\n"), "application/pdf")).toBe(true);
  expect(matchesDeclaredType(ascii("MZ\u0090\u0000"), "application/pdf")).toBe(false);
  expect(matchesDeclaredType(ascii("<html>"), "image/png")).toBe(false);
  expect(matchesDeclaredType(ascii("%PDF-1.7"), "image/jpeg")).toBe(false);
  expect(matchesDeclaredType(ascii("RIFF\u0000\u0000\u0000\u0000WAVEfmt "), "image/webp")).toBe(false);
  expect(matchesDeclaredType(new Uint8Array(), "application/pdf")).toBe(false);
  expect(matchesDeclaredType(b(0xff, 0xd8), "image/jpeg")).toBe(false);
  expect(matchesDeclaredType(ascii("%PDF-"), "text/html")).toBe(false);
});
