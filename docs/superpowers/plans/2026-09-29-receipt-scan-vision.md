# Reconhecimento Automático de Comprovantes por IA Multimodal - Plano de Implantação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir que o usuário envie foto/arquivo de comprovante fiscal, extraia automaticamente os dados estruturados via IA de visão com pré-preenchimento para revisão humana, e salve a despesa vinculando o documento privado no Construlink.

**Architecture:** Extensão multimodal do módulo `assistant` existente com transporte estrito para OpenAI/Visão, Server Action autenticada em `finance` com controle de cota, componente de escaneamento integrado ao `ExpenseForm`, e persistência do documento privado via `documents`.

**Tech Stack:** Next.js 16 (App Router / Server Actions), React 19, TypeScript, Zod 4, Supabase (PostgreSQL, RLS, Storage), Vitest, Playwright, Vercel agent-browser.

**Spec:** [`docs/superpowers/specs/2026-09-29-receipt-scan-vision-design.md`](docs/superpowers/specs/2026-09-29-receipt-scan-vision-design.md)

## Global Constraints

- Todos os valores monetários usam estritamente inteiros em centavos (`cents`, `number.int().nonnegative()`).
- Sem chamadas de API de IA no navegador: credenciais e transporte vivem exclusivamente em módulos `server-only`.
- Uso de `store: false` em toda requisição de visão ao provedor externo.
- Nenhuma gravação financeira automática sem clique e confirmação explícita do usuário.
- O formulário manual deve continuar 100% operacional caso o serviço de IA esteja sem chave, sem rede ou com cota excedida.
- Respeitar engine Node do projeto e testes existentes em `npm run test:unit`, `npm run lint` e `npm run typecheck`.

---

### Task 1: Schemas de Extração e Validação Zod

**Files:**
- Modify: `src/modules/assistant/schemas.ts`
- Test: `tests/unit/assistant/receipt-schemas.test.ts`

**Interfaces:**
- Consumes: `zod`
- Produces: `receiptItemExtractionSchema`, `receiptExtractionOutputSchema`, `receiptExtractionJsonSchema`, `ReceiptExtractionOutput`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/assistant/receipt-schemas.test.ts
import { describe, expect, it } from "vitest";
import {
  receiptItemExtractionSchema,
  receiptExtractionOutputSchema,
  receiptExtractionJsonSchema,
} from "@/modules/assistant/schemas";

describe("Receipt extraction schemas", () => {
  it("validates a full receipt extraction payload", () => {
    const valid = {
      counterpartyName: "Depósito Construção & Cia",
      counterpartyDocument: "12.345.678/0001-90",
      issueDate: "2026-09-29",
      totalCents: 15450,
      items: [
        {
          description: "Saco de cimento CP-II 50kg",
          quantity: 3,
          unit: "sc",
          unitPriceCents: 3500,
          totalCents: 10500,
        },
        {
          description: "Areia média lavada m3",
          quantity: 1,
          unit: "m3",
          unitPriceCents: 4950,
          totalCents: 4950,
        },
      ],
      notes: "Cupom fiscal 004821",
    };
    const parsed = receiptExtractionOutputSchema.safeParse(valid);
    expect(parsed.success).toBe(true);
  });

  it("rejects non-integer or negative cents", () => {
    const invalid = {
      counterpartyName: "Loja",
      issueDate: "2026-09-29",
      totalCents: 10.5,
      items: [
        {
          description: "Item",
          quantity: 1,
          unit: "un",
          unitPriceCents: 10.5,
          totalCents: 10.5,
        },
      ],
    };
    const parsed = receiptExtractionOutputSchema.safeParse(invalid);
    expect(parsed.success).toBe(false);
  });

  it("exports valid JSON schema for structured outputs", () => {
    expect(receiptExtractionJsonSchema.type).toBe("object");
    expect(receiptExtractionJsonSchema.required).toContain("totalCents");
    expect(receiptExtractionJsonSchema.required).toContain("items");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**
Run: `npm run test:unit -- tests/unit/assistant/receipt-schemas.test.ts`
Expected: FAIL (schemas not defined)

- [ ] **Step 3: Implement minimal schemas**
In `src/modules/assistant/schemas.ts`, add and export:
- `receiptItemExtractionSchema`
- `receiptExtractionOutputSchema`
- `receiptExtractionJsonSchema`
- Type `ReceiptExtractionOutput`

- [ ] **Step 4: Run test to verify it passes**
Run: `npm run test:unit -- tests/unit/assistant/receipt-schemas.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add src/modules/assistant/schemas.ts tests/unit/assistant/receipt-schemas.test.ts
git commit -m "feat(assistant): add zod schemas for receipt vision extraction"
```

---

### Task 2: Transporte Multimodal no Provedor de IA

**Files:**
- Modify: `src/modules/assistant/provider-transport.ts`
- Test: `tests/unit/assistant/receipt-provider.test.ts`

**Interfaces:**
- Consumes: `receiptExtractionJsonSchema`, `receiptExtractionOutputSchema`
- Produces: `AssistantProvider.generateMultimodal({ description?: string, imageBase64: string, mimeType: string })`

- [ ] **Step 1: Write the failing test**
Create `tests/unit/assistant/receipt-provider.test.ts` asserting that `createOpenAiAssistantProvider` formats multimodal messages with `image_url` data URI, sets `store: false`, passes the `receiptExtractionJsonSchema` and returns typed `outputText`.

- [ ] **Step 2: Run test to verify it fails**
Run: `npm run test:unit -- tests/unit/assistant/receipt-provider.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement multimodal generate in provider transport**
Extend `AssistantProvider` interface and `createOpenAiAssistantProvider` to implement `generateMultimodal`:
- Builds `input` message containing text instruction + `input_image` (base64 data URI).
- Passes `text.format` with `receiptExtractionJsonSchema`.
- Extracts output text and tracks token usage.

- [ ] **Step 4: Run test to verify it passes**
Run: `npm run test:unit -- tests/unit/assistant/receipt-provider.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add src/modules/assistant/provider-transport.ts tests/unit/assistant/receipt-provider.test.ts
git commit -m "feat(assistant): add multimodal vision support to openai provider"
```

---

### Task 3: Orquestrador de Extração e Casamento com Escopo da Obra

**Files:**
- Create: `src/modules/assistant/receipt-scanner.ts`
- Test: `tests/unit/assistant/receipt-scanner.test.ts`

**Interfaces:**
- Consumes: `AssistantProvider`, `receiptExtractionOutputSchema`
- Produces: `scanReceiptImage({ provider, imageBuffer, mimeType, scopeItems })` with fuzzy/text matching to suggest `suggestedScopeItemId`.

- [ ] **Step 1: Write the failing test**
In `tests/unit/assistant/receipt-scanner.test.ts`, test:
- Parsing valid provider response into `ReceiptExtractionOutput`.
- Exact and substring matching of item description with `scopeItems` (e.g. "Cimento CP-II" matches scope item "Cimento alvenaria").
- Handling fallback when provider returns invalid payload or empty items.

- [ ] **Step 2: Run test to verify it fails**
Run: `npm run test:unit -- tests/unit/assistant/receipt-scanner.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement `src/modules/assistant/receipt-scanner.ts`**
Write `scanReceiptImage` and helper `matchScopeItem(itemDescription, scopeItems)`.

- [ ] **Step 4: Run test to verify it passes**
Run: `npm run test:unit -- tests/unit/assistant/receipt-scanner.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add src/modules/assistant/receipt-scanner.ts tests/unit/assistant/receipt-scanner.test.ts
git commit -m "feat(assistant): implement receipt scanner orchestrator and scope matcher"
```

---

### Task 4: Server Action de Escaneamento e Verificação de Cota

**Files:**
- Modify: `src/modules/finance/actions.ts`
- Test: `tests/unit/finance-scan-action.test.ts`

**Interfaces:**
- Consumes: `scanReceiptImage`, `createSupabaseServerClient`, `readAssistantConfig`
- Produces: `scanReceiptAction(formData: FormData): Promise<{ ok: true; data: ReceiptExtractionOutput } | { ok: false; error: string }>`

- [ ] **Step 1: Write the failing test**
In `tests/unit/finance-scan-action.test.ts`, test:
- Rejects unauthenticated request.
- Rejects files larger than 15 MiB or invalid MIME.
- Returns error when assistant config is missing/budget exceeded.
- Returns parsed data on success.

- [ ] **Step 2: Run test to verify it fails**
Run: `npm run test:unit -- tests/unit/finance-scan-action.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement `scanReceiptAction` in `src/modules/finance/actions.ts`**
- Validates user auth & work access.
- Validates file payload (size, mime).
- Calls assistant provider and scope matcher.
- Returns structured JSON.

- [ ] **Step 4: Run test to verify it passes**
Run: `npm run test:unit -- tests/unit/finance-scan-action.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add src/modules/finance/actions.ts tests/unit/finance-scan-action.test.ts
git commit -m "feat(finance): add scanReceiptAction with auth, validation and quota checks"
```

---

### Task 5: Componente de Interface do Scanner (`ReceiptScannerButton`)

**Files:**
- Create: `src/modules/finance/components/receipt-scanner-button.tsx`
- Test: `tests/unit/receipt-scanner-button.test.tsx`

**Interfaces:**
- Consumes: `scanReceiptAction`
- Produces: `<ReceiptScannerButton onScanned={(data, file) => void} workId={string} />`

- [ ] **Step 1: Write the failing test**
Test button rendering with camera/upload trigger, file validation warning, loading spinner during scan, and callback invocation with extracted data.

- [ ] **Step 2: Run test to verify it fails**
Run: `npm run test:unit -- tests/unit/receipt-scanner-button.test.tsx`
Expected: FAIL

- [ ] **Step 3: Implement `ReceiptScannerButton`**
- Input type file with `accept="image/jpeg,image/png,image/webp,application/pdf"` and `capture="environment"`.
- Loading indicator while request is in flight.
- Clean error messaging if scan fails.

- [ ] **Step 4: Run test to verify it passes**
Run: `npm run test:unit -- tests/unit/receipt-scanner-button.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add src/modules/finance/components/receipt-scanner-button.tsx tests/unit/receipt-scanner-button.test.tsx
git commit -m "feat(finance): add ReceiptScannerButton component with camera capture"
```

---

### Task 6: Integração no Formulário de Nova Despesa

**Files:**
- Modify: `src/modules/finance/components/daily-workflows.tsx`
- Modify: `src/app/(private)/obras/[workId]/financeiro/novo/page.tsx`
- Test: `tests/unit/expense-form-scan-integration.test.tsx`

**Interfaces:**
- Consumes: `ReceiptScannerButton`, `ExpenseForm`
- Produces: Interactive form pre-filling with preview thumbnail and editable fields.

- [ ] **Step 1: Write the failing test**
Assert that receiving `onScanned` updates date, counterparty, line items, and displays thumbnail preview of the attached receipt.

- [ ] **Step 2: Run test to verify it fails**
Run: `npm run test:unit -- tests/unit/expense-form-scan-integration.test.tsx`
Expected: FAIL

- [ ] **Step 3: Update `ExpenseForm` in `daily-workflows.tsx`**
- Embed `ReceiptScannerButton`.
- Populate date state, selected counterparty (or new counterparty text), and item list with quantity/unit/cents.
- Hold selected `receiptFile` in state so it can be uploaded upon saving.

- [ ] **Step 4: Run test to verify it passes**
Run: `npm run test:unit -- tests/unit/expense-form-scan-integration.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add src/modules/finance/components/daily-workflows.tsx src/app/\(private\)/obras/\[workId\]/financeiro/novo/page.tsx tests/unit/expense-form-scan-integration.test.tsx
git commit -m "feat(finance): integrate receipt scanner into ExpenseForm"
```

---

### Task 7: Vínculo e Armazenamento do Documento ao Salvar Despesa

**Files:**
- Modify: `src/modules/finance/actions.ts`
- Modify: `src/modules/documents/actions.ts`
- Test: `tests/integration/receipt-save-link.test.ts`

**Interfaces:**
- Consumes: `createExpenseAction`, `reserveDocumentAction`, `uploadDocumentAction`
- Produces: Expense creation that atomically attaches and links the scanned document to the transaction.

- [ ] **Step 1: Write the failing integration test**
Test that submitting expense with `receiptFile` creates the financial obligation and registers the document with `financial_event_id` in metadata.

- [ ] **Step 2: Run test to verify it fails**
Run: `npm run test:integration -- tests/integration/receipt-save-link.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement document persistence & linking**
In `createExpenseAction`, if document payload/id is supplied, reserve and link the document record to the generated financial event.

- [ ] **Step 4: Run test to verify it passes**
Run: `npm run test:integration -- tests/integration/receipt-save-link.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add src/modules/finance/actions.ts src/modules/documents/actions.ts tests/integration/receipt-save-link.test.ts
git commit -m "feat(finance): link scanned receipt document to financial expense transaction"
```

---

### Task 8: Verificação End-to-End e Validação Visual com `agent-browser`

**Files:**
- Create: `e2e/receipt-scanner.spec.ts`
- Run: `agent-browser` visual interactive validation

- [ ] **Step 1: Write Playwright E2E test**
Create `e2e/receipt-scanner.spec.ts` testing the flow: open `/obras/[id]/financeiro/novo`, verify scanner button presence, mock action response, verify auto-filled inputs, submit form, verify expense created.

- [ ] **Step 2: Run Playwright test**
Run: `CONSTRULINK_E2E_CONFIG=valid npx playwright test e2e/receipt-scanner.spec.ts`
Expected: PASS

- [ ] **Step 3: Run `agent-browser` Interactive Validation**
Start `next dev` (or test server), launch `agent-browser`:
- `agent-browser open http://localhost:3000/obras/.../financeiro/novo`
- `agent-browser snapshot -i`
- `agent-browser screenshot`
- Validate layout, accessibility labels, contrast, mobile responsiveness, and dark mode.

- [ ] **Step 4: Final verification pass**
Run full project checks:
- `npm run lint`
- `npm run typecheck`
- `npm run test:unit`
- `npm run build`

- [ ] **Step 5: Commit**
```bash
git add e2e/receipt-scanner.spec.ts
git commit -m "test(e2e): add receipt scan workflow E2E test and agent-browser validation"
```
