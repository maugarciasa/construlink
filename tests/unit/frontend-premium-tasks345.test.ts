import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  pending: false,
  nonce: "nonce-test-123",
  workStatus: "active" as "active" | "archived",
  role: "owner" as "owner" | "viewer" | "launcher",
}));

vi.mock("react", async () => ({
  ...(await vi.importActual<typeof import("react")>("react")),
  useActionState: () => [{}, vi.fn(), harness.pending],
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-nonce": harness.nonce }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/modules/works/queries", () => ({
  listCategories: vi.fn(async () => ({ data: [{ id: "cat-1", name: "Material" }] })),
  loadWorkData: vi.fn<(workId: string, loader: (db: unknown) => Promise<unknown>) => Promise<unknown>>(async () => ({
    work: { id: "work-1", name: "Casa", status: harness.workStatus },
    role: harness.role,
    data: [{ expenses: [], count: 0, totalCents: 0, page: 1 }, { data: [{ id: "cat-1", name: "Material" }] }],
  })),
}));
vi.mock("@/modules/expenses/service", () => ({
  EXPENSE_PAGE_SIZE: 50,
  listExpensesPage: vi.fn(async () => ({ expenses: [], count: 0, totalCents: 0, page: 1 })),
  listExpensesFilteredPage: vi.fn(async () => ({ expenses: [], count: 0, totalCents: 0, page: 1 })),
  getWorkProductSummary: vi.fn(async () => ({ products: [], totalProductsCents: 0, unitemizedCount: 0, unitemizedCents: 0 })),
  listWorkProducts: vi.fn(async () => []),
}));

import RootLayout, { THEME_INIT_SCRIPT } from "@/app/layout";
import ExpensesPage from "@/app/(private)/obras/[workId]/despesas/page";
import { MeasurementForm, ReleaseForm } from "@/modules/measurements/measurement-form";
import { PWA_DISMISS_KEY, PWA_DISMISS_MS, dismissPwaInstall, isPwaInstallDismissed } from "@/modules/pwa/runtime";
import { LaunchForm, OfferForm, QuoteForm } from "@/modules/quotes/quote-form";
import { ItemForm } from "@/modules/stock/stock-forms";

describe("Tarefa 3: Inicialização de tema SSR + CSP nonce e PWA", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    harness.pending = false;
    harness.workStatus = "active";
    harness.role = "owner";
  });

  it("injeta o script síncrono de tema com o nonce da requisição no RootLayout", async () => {
    const element = await RootLayout({ children: React.createElement("main", null, "Conteúdo") });
    const html = renderToStaticMarkup(element);
    expect(html).toContain('nonce="nonce-test-123"');
    expect(html).toContain("construlink-theme");
  });

  it("aplica tema salvo antes da pintura e tolera localStorage indisponível sem exceção", () => {
    const doc = { documentElement: { dataset: {} as Record<string, string> } };
    runInNewContext(THEME_INIT_SCRIPT, {
      window: { localStorage: { getItem: () => "dark" } },
      document: doc,
    });
    expect(doc.documentElement.dataset.theme).toBe("dark");

    const docLight = { documentElement: { dataset: {} as Record<string, string> } };
    runInNewContext(THEME_INIT_SCRIPT, {
      window: { localStorage: { getItem: () => "light" } },
      document: docLight,
    });
    expect(docLight.documentElement.dataset.theme).toBe("light");

    const docUnset = { documentElement: { dataset: {} as Record<string, string> } };
    runInNewContext(THEME_INIT_SCRIPT, {
      window: { localStorage: { getItem: () => null } },
      document: docUnset,
    });
    expect(docUnset.documentElement.dataset.theme).toBeUndefined();

    const docFallback = { documentElement: { dataset: {} as Record<string, string> } };
    expect(() =>
      runInNewContext(THEME_INIT_SCRIPT, {
        window: {
          localStorage: {
            getItem: () => {
              throw new Error("SecurityError");
            },
          },
        },
        document: docFallback,
      }),
    ).not.toThrow();
  });

  it("persiste dispensa do convite PWA por 30 dias, suprime em standalone e tolera falha de storage", () => {
    const store = new Map<string, string>();
    let standalone = false;
    vi.stubGlobal("window", {
      matchMedia: () => ({ matches: standalone }),
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, val: string) => store.set(key, val),
      },
    });

    const now = 1_700_000_000_000;
    expect(isPwaInstallDismissed(now)).toBe(false);

    dismissPwaInstall(now);
    expect(store.get(PWA_DISMISS_KEY)).toBe(String(now + PWA_DISMISS_MS));
    expect(isPwaInstallDismissed(now + 1_000)).toBe(true);
    expect(isPwaInstallDismissed(now + PWA_DISMISS_MS + 1)).toBe(false);

    store.clear();
    standalone = true;
    expect(isPwaInstallDismissed(now)).toBe(true);

    vi.stubGlobal("window", {
      matchMedia: () => {
        throw new Error("unavailable");
      },
      localStorage: {
        getItem: () => {
          throw new Error("SecurityError");
        },
        setItem: () => {
          throw new Error("QuotaExceededError");
        },
      },
    });
    expect(() => dismissPwaInstall(now)).not.toThrow();
    expect(isPwaInstallDismissed(now)).toBe(false);
  });

  it("restringe o recuo da barra inferior móvel ao aviso PWA dentro do .app-shell", () => {
    const css = readFileSync("src/modules/pwa/runtime.css", "utf8");
    expect(css).toContain(".app-shell ~ .pwa-install-notice");
  });
});

describe("Tarefas 4 e 5: Estados vazios de despesas, textarea de observações e verbos de pending", () => {
  afterEach(() => {
    harness.pending = false;
    harness.workStatus = "active";
    harness.role = "owner";
  });

  it("diferencia primeiro uso, filtro sem resultado e obra arquivada na lista de despesas", async () => {
    const firstUseHtml = renderToStaticMarkup(
      await ExpensesPage({
        params: Promise.resolve({ workId: "work-1" }),
        searchParams: Promise.resolve({}),
      }),
    );
    expect(firstUseHtml).toContain("Sem despesas");
    expect(firstUseHtml).toContain("Nenhuma despesa registrada nesta obra ainda.");
    expect(firstUseHtml).toContain("Lançar despesa");

    const filteredHtml = renderToStaticMarkup(
      await ExpensesPage({
        params: Promise.resolve({ workId: "work-1" }),
        searchParams: Promise.resolve({ situacao: "pagas" }),
      }),
    );
    expect(filteredHtml).toContain("Sem despesas");
    expect(filteredHtml).toContain("Nenhuma despesa encontrada para este filtro.");
    expect(filteredHtml).toContain("Limpar filtro");

    harness.workStatus = "archived";
    const archivedHtml = renderToStaticMarkup(
      await ExpensesPage({
        params: Promise.resolve({ workId: "work-1" }),
        searchParams: Promise.resolve({}),
      }),
    );
    expect(archivedHtml).toContain("Sem despesas");
    expect(archivedHtml).toContain("Esta obra está arquivada e não possui despesas registradas.");
    expect(archivedHtml).not.toContain("Lançar despesa");

    // o lançador só enxerga o que lançou: a tela não pode dizer que a obra não tem despesas
    harness.role = "launcher";
    harness.workStatus = "active";
    const launcherHtml = renderToStaticMarkup(
      await ExpensesPage({
        params: Promise.resolve({ workId: "work-1" }),
        searchParams: Promise.resolve({}),
      }),
    );
    expect(launcherHtml).toContain("Você ainda não lançou despesas nesta obra.");
    expect(launcherHtml).not.toContain("Nenhuma despesa registrada nesta obra");
  });

  it("usa textarea nativa para observação em medição e exibe verbos específicos quando pending", () => {
    harness.pending = true;
    const measurementHtml = renderToStaticMarkup(
      React.createElement(MeasurementForm, {
        workId: "w",
        agreementId: "a",
        name: "Alvenaria",
        lastPct: 10,
        today: "2026-10-12",
      }),
    );
    expect(measurementHtml).toContain("<textarea");
    expect(measurementHtml).toContain("Registrando…");

    const releaseHtml = renderToStaticMarkup(
      React.createElement(ReleaseForm, {
        workId: "w",
        measurementId: "m",
        label: "Alvenaria",
        categories: [{ id: "c1", name: "Mão de obra" }],
        today: "2026-10-12",
      }),
    );
    expect(releaseHtml).toContain("Liberando…");

    const quoteHtml = renderToStaticMarkup(React.createElement(QuoteForm, { workId: "w" }));
    expect(quoteHtml).toContain("Criando…");

    const offerHtml = renderToStaticMarkup(React.createElement(OfferForm, { workId: "w", quoteId: "q", item: "Cimento" }));
    expect(offerHtml).toContain("Adicionando…");

    const launchHtml = renderToStaticMarkup(
      React.createElement(LaunchForm, {
        workId: "w",
        quoteId: "q",
        item: "Cimento",
        categories: [{ id: "c1", name: "Material" }],
        today: "2026-10-12",
      }),
    );
    expect(launchHtml).toContain("Lançando…");

    const createItemHtml = renderToStaticMarkup(React.createElement(ItemForm, { workId: "w" }));
    expect(createItemHtml).toContain("Criando…");

    const editItemHtml = renderToStaticMarkup(
      React.createElement(ItemForm, {
        workId: "w",
        item: { id: "i1", name: "Cimento", unit: "saco", minQty: 5 },
      }),
    );
    expect(editItemHtml).toContain("Salvando…");
  });
});
