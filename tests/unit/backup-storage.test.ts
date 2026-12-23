import { describe, expect, it } from "vitest";
// @ts-expect-error módulo .mjs sem tipos
import { missingObjects, storageObjectsFromDump } from "../../scripts/backup-storage.mjs";

const row = (bucket: string, name: string, metadata: string, marker = "f") => [bucket, name, metadata, marker].join("\t");
const dump = (...rows: string[]) => [
  'COPY "public"."receipts" ("id") FROM stdin;', "x", "\\.", "",
  'COPY "storage"."objects" ("bucket_id", "name", "metadata", "is_delete_marker") FROM stdin;', ...rows, "\\.", "",
].join("\n");

describe("conferência dos arquivos do backup", () => {
  it("lista os arquivos de todos os buckets, sem os apagados", () => {
    expect(storageObjectsFromDump(dump(
      row("receipts", "a/b.jpg", '{"size": 10}'),
      row("work-files", "c/d.pdf", "\\N"),
      row("receipts", "a/velho.jpg", '{"size": 3}', "t"),
    ))).toEqual([{ path: "receipts/a/b.jpg", bytes: 10 }, { path: "work-files/c/d.pdf", bytes: null }]);
    expect(storageObjectsFromDump(dump())).toEqual([]);
  });

  it("recusa dump sem a tabela ou cortado, em vez de concluir que não há arquivos", () => {
    expect(() => storageObjectsFromDump("select 1;")).toThrow(/storage.objects/);
    expect(() => storageObjectsFromDump(dump(row("receipts", "a", "\\N")).split("\n\\.\n").slice(0, 2).join("\n\\.\n"))).toThrow(/cortado/);
  });

  it("aponta arquivo que não veio ou veio com outro tamanho", () => {
    const objects = [{ path: "r/ok", bytes: 1 }, { path: "r/falta", bytes: 1 }, { path: "r/cortado", bytes: 9 }, { path: "r/sem-tamanho", bytes: null }];
    expect(missingObjects(objects, new Map([["r/ok", 1], ["r/cortado", 4], ["r/sem-tamanho", 7]]))).toEqual(["r/falta", "r/cortado"]);
  });
});
