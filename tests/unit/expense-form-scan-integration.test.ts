import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("@/modules/finance/actions", () => ({
  recordExpenseAction: vi.fn(),
  payInstallmentAction: vi.fn(),
  createFinancialAccountAction: vi.fn(),
  fundAccountAction: vi.fn(),
  scanReceiptAction: vi.fn(),
  createQuickExpenseScopeItemAction: vi.fn(),
}));

import {
  matchCounterparty,
  formatCentsToBrlInput,
  formatQuantityInput,
  formatFileSize,
  extractFormValuesFromReceipt,
  ExpenseForm,
} from "@/modules/finance/components/daily-workflows";
import type { ReceiptExtractionOutput } from "@/modules/assistant/schemas";

describe("Expense Form & Receipt Scan Integration", () => {
  const sampleCounterparties = [
    { id: "cp-1", name: "Depósito São José" },
    { id: "cp-2", name: "Madeireira Central" },
    { id: "cp-3", name: "Eletrotécnica Silva Ltda" },
  ];

  const sampleScopeItems = [
    { id: "scope-1", name: "Estrutura e Alvenaria", unit: "m2" },
    { id: "scope-2", name: "Instalações Hidráulicas", unit: "un" },
  ];

  describe("matchCounterparty helper", () => {
    it("returns null if scanned name is empty or undefined", () => {
      expect(matchCounterparty(null, sampleCounterparties)).toBeNull();
      expect(matchCounterparty(undefined, sampleCounterparties)).toBeNull();
      expect(matchCounterparty("   ", sampleCounterparties)).toBeNull();
    });

    it("matches exact counterparty name", () => {
      const match = matchCounterparty("Depósito São José", sampleCounterparties);
      expect(match).toEqual({
        mode: "existing",
        id: "cp-1",
        name: "Depósito São José",
      });
    });

    it("matches counterparty case-insensitively with extra whitespace", () => {
      const match = matchCounterparty("  depósito   são josé  ", sampleCounterparties);
      expect(match).toEqual({
        mode: "existing",
        id: "cp-1",
        name: "Depósito São José",
      });
    });

    it("returns mode new when counterparty is not registered", () => {
      const match = matchCounterparty("Comercial Votorantim", sampleCounterparties);
      expect(match).toEqual({
        mode: "new",
        name: "Comercial Votorantim",
      });
    });
  });

  describe("formatCentsToBrlInput helper", () => {
    it("formats integer cents to BRL decimal string", () => {
      expect(formatCentsToBrlInput(1250)).toBe("12,50");
      expect(formatCentsToBrlInput(3090)).toBe("30,90");
      expect(formatCentsToBrlInput(100)).toBe("1,00");
      expect(formatCentsToBrlInput(5)).toBe("0,05");
      expect(formatCentsToBrlInput(0)).toBe("0,00");
    });

    it("supports string and bigint cents", () => {
      expect(formatCentsToBrlInput("15450")).toBe("154,50");
      expect(formatCentsToBrlInput(BigInt(250000))).toBe("2500,00");
    });

    it("handles negative or invalid values gracefully", () => {
      expect(formatCentsToBrlInput(-100)).toBe("0,00");
    });
  });

  describe("formatQuantityInput helper", () => {
    it("formats integers and decimals with comma", () => {
      expect(formatQuantityInput(1)).toBe("1");
      expect(formatQuantityInput(5)).toBe("5");
      expect(formatQuantityInput(1.5)).toBe("1,5");
      expect(formatQuantityInput(0.25)).toBe("0,25");
    });

    it("defaults to 1 for undefined or zero quantity", () => {
      expect(formatQuantityInput(undefined)).toBe("1");
      expect(formatQuantityInput(0)).toBe("1");
    });
  });

  describe("formatFileSize helper", () => {
    it("formats bytes, kilobytes, and megabytes", () => {
      expect(formatFileSize(500)).toBe("500 B");
      expect(formatFileSize(1024)).toBe("1.0 KB");
      expect(formatFileSize(1536 * 1024)).toBe("1.5 MB");
    });
  });

  describe("extractFormValuesFromReceipt helper", () => {
    it("extracts single-item receipt into form fields", () => {
      const receipt: ReceiptExtractionOutput = {
        counterpartyName: "Depósito São José",
        counterpartyDocument: "12.345.678/0001-90",
        issueDate: "2026-09-29",
        totalCents: 15450,
        items: [
          {
            description: "Cimento CP-II 50kg",
            quantity: 5,
            unit: "sc",
            unitPriceCents: 3090,
            totalCents: 15450,
            suggestedScopeItemId: "scope-1",
          },
        ],
        notes: "NFC-e 12345",
      };

      const extracted = extractFormValuesFromReceipt(
        receipt,
        sampleCounterparties,
        sampleScopeItems
      );

      expect(extracted.occurredOn).toBe("2026-09-29");
      expect(extracted.counterpartyChoice).toBe("cp-1");
      expect(extracted.counterpartyName).toBe("");
      expect(extracted.description).toBe("Cimento CP-II 50kg");
      expect(extracted.quantity).toBe("5");
      expect(extracted.unitPrice).toBe("30,90");
      expect(extracted.scopeItemId).toBe("scope-1");
    });

    it("extracts multi-item receipt into consolidated summary", () => {
      const receipt: ReceiptExtractionOutput = {
        counterpartyName: "Comercial Nova Alvorada",
        counterpartyDocument: null,
        issueDate: "2026-09-28",
        totalCents: 45000,
        items: [
          {
            description: "Tubo PVC 100mm",
            quantity: 3,
            unit: "un",
            unitPriceCents: 5000,
            totalCents: 15000,
            suggestedScopeItemId: "scope-2",
          },
          {
            description: "Curva 90 100mm",
            quantity: 6,
            unit: "un",
            unitPriceCents: 5000,
            totalCents: 30000,
          },
        ],
        notes: "",
      };

      const extracted = extractFormValuesFromReceipt(
        receipt,
        sampleCounterparties,
        sampleScopeItems
      );

      expect(extracted.occurredOn).toBe("2026-09-28");
      expect(extracted.counterpartyChoice).toBe("__new");
      expect(extracted.counterpartyName).toBe("Comercial Nova Alvorada");
      expect(extracted.description).toBe(
        "Compra Comercial Nova Alvorada: Tubo PVC 100mm, Curva 90 100mm"
      );
      expect(extracted.quantity).toBe("1");
      expect(extracted.unitPrice).toBe("450,00");
      expect(extracted.scopeItemId).toBe("scope-2");
    });

    it("truncates description if items list exceeds 300 characters", () => {
      const receipt: ReceiptExtractionOutput = {
        counterpartyName: "Loja de Materiais Gigante",
        counterpartyDocument: null,
        issueDate: null,
        totalCents: 10000,
        items: Array.from({ length: 20 }, (_, i) => ({
          description: `Item Extraordinariamente Longo de Construção Civil Número ${i + 1}`,
          quantity: 1,
          unit: "un",
          unitPriceCents: 500,
          totalCents: 500,
        })),
        notes: "",
      };

      const extracted = extractFormValuesFromReceipt(receipt, sampleCounterparties);
      expect(extracted.occurredOn).toBeUndefined();
      expect(extracted.description.length).toBeLessThanOrEqual(300);
      expect(extracted.quantity).toBe("1");
      expect(extracted.unitPrice).toBe("100,00");
    });
    it("reconciles unitPrice with net total when single item has discount or zero unit price", () => {
      // Cenário com desconto: quantidade 2, preço bruto 10,00 cada, mas total líquido 18,00
      const receiptWithDiscount: ReceiptExtractionOutput = {
        counterpartyName: "Loja de Tintas",
        counterpartyDocument: null,
        issueDate: "2026-09-30",
        totalCents: 1800,
        items: [
          {
            description: "Galão de Tinta Látex",
            quantity: 2,
            unit: "gl",
            unitPriceCents: 1000,
            totalCents: 2000,
          },
        ],
        notes: "Desconto de 2,00 na nota",
      };

      const extractedDiscount = extractFormValuesFromReceipt(receiptWithDiscount, sampleCounterparties);
      expect(extractedDiscount.quantity).toBe("2");
      expect(extractedDiscount.unitPrice).toBe("9,00"); // 18,00 / 2 = 9,00, reconciliado com o total líquido da nota

      // Cenário com preço unitário zerado
      const receiptZeroUnit: ReceiptExtractionOutput = {
        counterpartyName: "Loja de Tintas",
        counterpartyDocument: null,
        issueDate: "2026-09-30",
        totalCents: 1800,
        items: [
          {
            description: "Galão de Tinta Látex",
            quantity: 2,
            unit: "gl",
            unitPriceCents: 0,
            totalCents: 1800,
          },
        ],
        notes: "",
      };

      const extractedZero = extractFormValuesFromReceipt(receiptZeroUnit, sampleCounterparties);
      expect(extractedZero.quantity).toBe("2");
      expect(extractedZero.unitPrice).toBe("9,00");
    });
  });

  describe("ExpenseForm component rendering", () => {
    it("renders the ReceiptScannerButton and receipt file input inside the form", () => {
      const html = renderToStaticMarkup(
        React.createElement(ExpenseForm, {
          workId: "10000000-0000-4000-8000-000000000001",
          today: "2026-09-29",
          scopeItems: sampleScopeItems,
          counterparties: sampleCounterparties,
          accounts: [{ id: "acc-1", name: "Conta Caixa" }],
          idempotencyKey: "20000000-0000-4000-8000-000000000002",
        })
      );

      // Verify scanner button presence
      expect(html).toContain("Escanear comprovante");
      // Verify hidden receipt file input presence for receipt attachment
      expect(html).toContain('name="receiptFile"');
      expect(html).toContain('type="file"');
      // Verify quick add scope/environment button
      expect(html).toContain("+ Novo item / ambiente");
    });
  });
});

