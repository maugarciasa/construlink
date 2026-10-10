import { expect, it } from "vitest";
import { FILE_EXTENSIONS, isAllowedFileType } from "@/modules/shared/file-types";
it("aceita só os 4 formatos", () => {
  for (const mime of ["image/jpeg", "image/png", "image/webp", "application/pdf"]) expect(isAllowedFileType(mime)).toBe(true);
  for (const mime of ["application/x-msdownload", "text/html", "image/svg+xml", "", "toString", "__proto__"]) expect(isAllowedFileType(mime)).toBe(false);
  expect(FILE_EXTENSIONS["application/pdf"]).toBe("pdf");
});
