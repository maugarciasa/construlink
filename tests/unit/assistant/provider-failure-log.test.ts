import { afterEach, describe, expect, it, vi } from "vitest";
import { scanReceiptImage } from "@/modules/assistant/receipt-workflow";
import type { AssistantProvider } from "@/modules/assistant/provider-transport";

const GOOD = '{"counterpartyName":null,"issueDate":null,"totalCents":500,"description":null}';
const noText = async () => { throw new Error("n/a"); };

describe("falha de provider de IA", () => {
  afterEach(() => vi.restoreAllMocks());

  it("registra qual provider falhou e o tipo do erro, sem a mensagem", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failing: AssistantProvider = {
      generateMultimodal: async () => { throw new Error("trecho secreto da nota"); },
      generateStructured: noText,
    };
    const working: AssistantProvider = { generateMultimodal: async () => ({ outputText: GOOD, model: "m" }), generateStructured: noText };
    const out = await scanReceiptImage([failing, working], { imageBase64: "AAAA", mimeType: "image/png" });
    expect(out.totalCents).toBe(500);
    const logged = spy.mock.calls.map((call) => String(call[0])).join("\n");
    expect(logged).toContain("scanReceiptImage provider 1/2");
    expect(logged).not.toContain("trecho secreto da nota");
  });
});
