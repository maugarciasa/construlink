import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error módulo .mjs sem tipos
import { decryptFile, encryptFile } from "../../scripts/backup-crypto.mjs";

const PASS = "frase-de-teste-com-mais-de-16";

describe("backup-crypto", () => {
  const dir = mkdtempSync(join(tmpdir(), "backup-crypto-"));
  const plain = join(dir, "a.sql");
  writeFileSync(plain, "dado financeiro ".repeat(5000));

  it("cifra e decifra de volta ao mesmo conteúdo, sem o texto claro no arquivo cifrado", async () => {
    const enc = join(dir, "a.sql.enc");
    await encryptFile(plain, enc, PASS);
    expect(readFileSync(enc).includes("dado financeiro")).toBe(false);
    const back = join(dir, "back.sql");
    await decryptFile(enc, back, PASS);
    expect(readFileSync(back, "utf8")).toBe(readFileSync(plain, "utf8"));
  });

  it("recusa frase errada e arquivo adulterado", async () => {
    const enc = join(dir, "b.sql.enc");
    await encryptFile(plain, enc, PASS);
    await expect(decryptFile(enc, join(dir, "x1.sql"), "outra-frase-bem-comprida")).rejects.toThrow();
    const bytes = readFileSync(enc);
    bytes[bytes.length - 20] ^= 1;
    writeFileSync(enc, bytes);
    await expect(decryptFile(enc, join(dir, "x2.sql"), PASS)).rejects.toThrow();
  });

  it("recusa frase curta", async () => {
    await expect(encryptFile(plain, join(dir, "c.enc"), "curta")).rejects.toThrow(/16 caracteres/);
  });
});
