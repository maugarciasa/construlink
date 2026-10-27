import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import GlobalError from "@/app/global-error";

describe("global-error", () => {
  it("traz html/body, botão de tentar de novo e não expõe o erro", () => {
    const html = renderToStaticMarkup(createElement(GlobalError, { error: new Error("segredo-do-servidor"), retry: vi.fn() }));
    expect(html).toContain("<html");
    expect(html).toContain("<body");
    expect(html).toContain("Tentar de novo");
    expect(html).toContain("Construlink");
    expect(html).not.toContain("segredo-do-servidor");
  });
});
