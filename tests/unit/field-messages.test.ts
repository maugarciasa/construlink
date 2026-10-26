import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FieldMessages } from "@/modules/shared/field-messages";

describe("FieldMessages", () => {
  it("oculta a mensagem igual ao resumo, mas mantém o id para aria-describedby", () => {
    const html = renderToStaticMarkup(
      createElement(FieldMessages, {
        id: "x",
        state: { error: "Valor inválido", fieldErrors: { amountCents: "Valor inválido", description: "Informe a descrição" } },
      }),
    );
    expect(html).toContain('hidden="" id="x-amountCents"');
    expect(html).not.toContain('hidden="" id="x-description"');
  });
});
