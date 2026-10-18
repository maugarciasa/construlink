import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import Home from "../../src/app/page";
const render = () => renderToStaticMarkup(Home()).replaceAll("\u00a0", " ");
const text = (html: string) => html.replace(/<[^>]+>/g, "");
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_demo");
});
afterEach(() => vi.unstubAllEnvs());
describe("landing route", () => {
  it("offers real access and signup routes while keeping privacy reachable", () => {
    const html = render();
    expect(html).toMatch(/<a[^>]+href="\/entrar"[^>]*>Acessar minha obra<\/a>/);
    expect(html).toMatch(/<a[^>]+href="\/cadastrar"[^>]*>Criar minha conta<\/a>/);
    expect(html).toContain('href="/privacidade"');
    expect(html).toMatch(/v\d+\.\d+\.\d+/);
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html.match(/<main\b/g)).toHaveLength(1);
  });
  it("identifies the read-only product evidence as fictitious inside its figure", () => {
    const figure = render().match(/<figure\b[^>]*>([\s\S]*?)<\/figure>/)?.[1];
    expect(figure).toBeDefined();
    expect(figure).toContain("<figcaption");
    for (const label of ["Exemplo de obra", "Dados fictícios para demonstração", "Reforma da casa", "outubro de 2026"]) expect(text(figure!)).toContain(label);
    expect(figure).not.toMatch(/<(?:button|input|select|a)\b|tabindex=/i);
  });
  it("renders total, paid and pending as labeled amounts that reconcile", () => {
    const html = render();
    for (const [label, amount] of [["Custo total", "48.640,00"], ["Pago", "38.640,00"], ["Pendente", "10.000,00"]]) {
      expect(html).toMatch(new RegExp("<dt[^>]*>" + label + "</dt><dd[^>]*>R\\$ " + amount.replace(".", "\\.") + "</dd>"));
    }
  });
  it("shows truthful spent/planned category values with noninteractive native meters", () => {
    const html = render();
    for (const [label, spent, planned, value, max] of [
      ["Materiais", "24.000,00", "30.000,00", "2400000", "3000000"],
      ["Mão de obra", "16.640,00", "26.000,00", "1664000", "2600000"],
      ["Instalações", "8.000,00", "14.000,00", "800000", "1400000"],
    ]) {
      const row = html.match(new RegExp('<li[^>]*><div[^>]*><h4[^>]*>' + label + '</h4>([\\s\\S]*?)</li>'))?.[1];
      expect(row).toBeDefined();
      expect(text(row!)).toContain("R$ " + spent + " de R$ " + planned);
      expect(row).toContain('value="' + value + '"');
      expect(row).toContain('max="' + max + '"');
      expect(row).toContain('aria-label="' + label);
    }
    expect(text(html)).toContain("Gasto em relação ao planejado");
  });
  it("shows the current month and a reconciled month-by-month history as accessible data", () => {
    const html = render();
    expect(html).toMatch(/<dt[^>]*>Neste mês<\/dt><dd[^>]*>R\$ 8\.640,00<\/dd>/);
    expect(html).toContain('<caption>Gastos por mês · 2026</caption>');
    for (const [month, amount] of [["Agosto", "18.000,00"], ["Setembro", "22.000,00"], ["Outubro", "8.640,00"]]) {
      expect(html).toContain('<th scope="row">' + month + '</th><td>R$ ' + amount + '</td>');
    }
    expect(html).toMatch(/<main[^>]*tabindex="-1"/);
  });
  it.each([undefined, "not-a-url"])("preserves the unconfigured warning and hides auth CTAs for %s", (url) => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url);
    const html = render();
    expect(html).toContain('role="alert"');
    expect(text(html)).toContain("Configuração do Supabase ausente ou inválida");
    expect(html).not.toContain('href="/entrar"');
    expect(html).not.toContain('href="/cadastrar"');
    expect(html).toContain('href="/privacidade"');
    expect(html).toContain("Dados fictícios para demonstração");
  });
});
