# Mobile-First Optimization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform Construlink into a first-class mobile-first PWA experience with bottom navigation, quick action bottom sheets, safe area handling, iOS zoom fixes, and responsive card views for tables.

**Architecture:** Add a sticky thumb-zone `MobileBottomBar` in the private shell with contextual obra navigation and a center `QuickActionSheet` for instant expense/receipt capture. Update Next.js `Viewport` and CSS to support safe areas, prevent iOS Safari auto-zoom on form inputs, and transform tables into vertical cards on screens `< 768px`.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript strict mode, Tailwind CSS v4, Lucide React, Vitest 5, agent-browser (Vercel).

**Spec:** `docs/superpowers/specs/2026-09-30-mobile-first-optimization-design.md`

## Global Constraints

- Never break desktop navigation or functionality — mobile optimizations activate conditionally via `@media (max-width: 47.999rem)` or responsive breakpoints.
- Inputs and selects must have `font-size: 16px` on mobile viewports to prevent iOS Safari auto-zoom.
- Safe area insets (`env(safe-area-inset-bottom)` and `env(safe-area-inset-top)`) must be applied to sticky bars and layout boundaries.
- All interactive buttons must meet the minimum touch target of 44x44px.
- TypeScript strict mode must pass with 0 errors (`npm run typecheck`).
- ESLint must pass with 0 errors (`npm run lint`).
- Unit test suite must pass with 0 errors (`npm run test:unit`).
- Frontend must be validated using `agent-browser` with mobile device emulation.

---

### Task 1: Viewport, Safe Area, iOS 16px Font Zoom Fix & Shell Mobile Padding

**Files:**
- Modify: `src/app/layout.tsx:15-18`
- Modify: `src/app/globals.css:1056-1108`
- Test: `tests/unit/mobile-viewport.test.ts`

**Interfaces:**
- Consumes: Next.js `Viewport` type in `src/app/layout.tsx`
- Produces: Correct `viewport` configuration exporting `width`, `initialScale`, `maximumScale`, `viewportFit: "cover"`, and global CSS rules for safe areas and mobile input sizing.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/mobile-viewport.test.ts`:
```typescript
import { describe, expect, it } from "vitest";
import { viewport } from "@/app/layout";

describe("Mobile Viewport Configuration", () => {
  it("exports device-width, initialScale 1, and viewportFit cover", () => {
    expect(viewport).toBeDefined();
    expect(viewport.width).toBe("device-width");
    expect(viewport.initialScale).toBe(1);
    expect(viewport.maximumScale).toBe(5);
    expect(viewport.viewportFit).toBe("cover");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/mobile-viewport.test.ts`
Expected: FAIL due to missing `viewportFit` and `width`.

- [ ] **Step 3: Update `src/app/layout.tsx` and `src/app/globals.css`**

In `src/app/layout.tsx`:
```typescript
export const viewport: Viewport = {
  themeColor: "#145c4d",
  colorScheme: "light dark",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
};
```

In `src/app/globals.css`:
Add CSS variables for safe area insets:
```css
:root {
  --sab: env(safe-area-inset-bottom, 0px);
  --sat: env(safe-area-inset-top, 0px);
  --sal: env(safe-area-inset-left, 0px);
  --sar: env(safe-area-inset-right, 0px);
}
```
In `@media (max-width: 47.999rem)`:
- Fix input font sizes to 16px to prevent iOS Safari auto-zoom:
```css
input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]),
select,
textarea {
  font-size: 16px !important;
}
```
- Adjust `.app-content` to prevent fixed bottom bar overlap:
```css
.app-content {
  gap: 1.5rem;
  padding: 1.25rem 1rem calc(5.25rem + var(--sab));
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/mobile-viewport.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/app/layout.tsx src/app/globals.css tests/unit/mobile-viewport.test.ts
git commit -m "feat(mobile): configure viewport-fit cover, safe-area insets, and 16px input font size"
```

---

### Task 2: QuickActionSheet Component (Modal Bottom Sheet for Fast Entry)

**Files:**
- Create: `src/components/layout/quick-action-sheet.tsx`
- Test: `tests/unit/quick-action-sheet.test.tsx`

**Interfaces:**
- Consumes: `workId: string`, `isOpen: boolean`, `onClose: () => void`
- Produces: `<QuickActionSheet workId={workId} isOpen={isOpen} onClose={onClose} />` rendering thumb-friendly quick links for Nova Despesa, Escanear Comprovante, Compras, and Evolução with keyboard and touch dismissal.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/quick-action-sheet.test.tsx`:
```tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { QuickActionSheet } from "@/components/layout/quick-action-sheet";

describe("QuickActionSheet", () => {
  it("renders quick action items when open", () => {
    const handleClose = vi.fn();
    render(<QuickActionSheet isOpen={true} onClose={handleClose} workId="obra-123" />);

    expect(screen.getByRole("dialog", { name: /ações rápidas da obra/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /nova despesa/i })).toHaveAttribute("href", "/obras/obra-123/financeiro/novo");
    expect(screen.getByRole("link", { name: /escanear comprovante/i })).toHaveAttribute("href", "/obras/obra-123/comprovantes");
  });

  it("calls onClose when cancel button is clicked", async () => {
    const handleClose = vi.fn();
    const user = userEvent.setup();
    render(<QuickActionSheet isOpen={true} onClose={handleClose} workId="obra-123" />);

    const closeBtn = screen.getByRole("button", { name: /cancelar/i });
    await user.click(closeBtn);
    expect(handleClose).toHaveBeenCalledOnce();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/quick-action-sheet.test.tsx`
Expected: FAIL (component not found).

- [ ] **Step 3: Implement QuickActionSheet component**

Create `src/components/layout/quick-action-sheet.tsx`:
Implement dialog with backdrop, smooth sliding animation, accessible links (`/obras/${workId}/financeiro/novo`, `/obras/${workId}/comprovantes`, `/obras/${workId}/compras`, `/obras/${workId}/evolucao`), close button, and ESC key listener.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/quick-action-sheet.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/layout/quick-action-sheet.tsx tests/unit/quick-action-sheet.test.tsx
git commit -m "feat(mobile): add QuickActionSheet component for instant expense and receipt capture"
```

---

### Task 3: MobileBottomBar Component & Layout Integration

**Files:**
- Create: `src/components/layout/mobile-bottom-bar.tsx`
- Modify: `src/components/layout/mobile-navigation.tsx`
- Modify: `src/app/(private)/layout.tsx`
- Modify: `src/app/globals.css`
- Test: `tests/unit/mobile-bottom-bar.test.tsx`

**Interfaces:**
- Consumes: `works: NavigationWork[]` in `src/app/(private)/layout.tsx`
- Produces: Fixed bottom navigation bar (`<MobileBottomBar works={works} onOpenDrawer={...} />`) visible only on mobile screens `< 768px`, with thumb navigation for Início, Financeiro, + Ação Rápida, Evolução, and Mais (drawer).

- [ ] **Step 1: Write the failing test**

Create `tests/unit/mobile-bottom-bar.test.tsx`:
```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MobileBottomBar } from "@/components/layout/mobile-bottom-bar";

vi.mock("next/navigation", () => ({
  usePathname: () => "/obras/obra-123/financeiro",
}));

describe("MobileBottomBar", () => {
  it("renders contextual work bottom navigation with 5 actions", () => {
    const works = [{ id: "obra-123", name: "Casa Alphaville" }];
    render(<MobileBottomBar onOpenMore={vi.fn()} works={works} />);

    expect(screen.getByRole("navigation", { name: /navegação inferior móvel/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /início/i })).toHaveAttribute("href", "/obras/obra-123");
    expect(screen.getByRole("link", { name: /financeiro/i })).toHaveAttribute("href", "/obras/obra-123/financeiro");
    expect(screen.getByRole("button", { name: /ação rápida/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /evolução/i })).toHaveAttribute("href", "/obras/obra-123/evolucao");
    expect(screen.getByRole("button", { name: /mais/i })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/mobile-bottom-bar.test.tsx`
Expected: FAIL (component not found).

- [ ] **Step 3: Implement MobileBottomBar and integrate with PrivateLayout**

Implement `src/components/layout/mobile-bottom-bar.tsx` with:
- Obra mode: Início, Financeiro, + Ação rápida (opens `QuickActionSheet`), Evolução, Mais (triggers drawer).
- Root mode: Obras, + Nova Obra, Configurações.
- Safe area padding `padding-bottom: var(--sab)`.
- CSS classes in `globals.css` (`.mobile-bottom-bar`, `.mobile-bottom-item`, etc.).
- Update `src/app/(private)/layout.tsx` to include `MobileBottomBar` and connect to the drawer.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/mobile-bottom-bar.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/layout/mobile-bottom-bar.tsx src/components/layout/mobile-navigation.tsx src/app/(private)/layout.tsx src/app/globals.css tests/unit/mobile-bottom-bar.test.tsx
git commit -m "feat(mobile): implement MobileBottomBar and integrate with private layout"
```

---

### Task 4: Responsive Mobile Cards for Data & Financial Tables

**Files:**
- Modify: `src/app/globals.css`
- Modify: `src/modules/finance/finance.css`
- Test: `tests/unit/mobile-table-card.test.ts`

**Interfaces:**
- Consumes: Existing table markup (`.data-table`, `.finance-table`)
- Produces: CSS rules that transform wide tabular layouts into card layouts on `@media (max-width: 48rem)` with readable typography, stacked metadata, and thumb-friendly touch targets.

- [ ] **Step 1: Write the test verifying mobile responsive styles**

Create `tests/unit/mobile-table-card.test.ts`:
Check that CSS includes responsive card transformation selectors and safe-area properties.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/mobile-table-card.test.ts`
Expected: FAIL until styles are defined.

- [ ] **Step 3: Add CSS card transformations**

In `src/modules/finance/finance.css` and `src/app/globals.css`:
- Transform `.finance-table` and `.data-table` into clean card items on mobile screens (`@media (max-width: 48rem)`).
- Ensure numeric values, status badges, and action triggers are spaced with min 44px touch targets.
- Optimize `.finance-filters` on mobile to stack gracefully with large touchable select controls.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/mobile-table-card.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/app/globals.css src/modules/finance/finance.css tests/unit/mobile-table-card.test.ts
git commit -m "feat(mobile): add responsive card transformations for tables on mobile viewports"
```

---

### Task 5: Mobile Verification with `agent-browser` & Full Test Suite

**Files:**
- Test: All unit tests (`npm run test:unit`)
- Typecheck: `npm run typecheck`
- Lint: `npm run lint`
- Browser validation: `npx agent-browser` with mobile viewport (`set viewport 390 844 2` / `set device "iPhone 12"`)

- [ ] **Step 1: Run typecheck and lint**
Run: `npm run typecheck && npm run lint`
Expected: 0 errors.

- [ ] **Step 2: Run unit tests**
Run: `npm run test:unit`
Expected: All tests pass.

- [ ] **Step 3: Launch dev server and validate with `agent-browser`**
1. Start dev server or build: `npm run build && npm run start` (or test on port).
2. Use `npx agent-browser` to set device to iPhone 12 (`npx agent-browser set device "iPhone 12"` or viewport 390x844).
3. Open pages (`/entrar`, `/obras`, `/obras/[workId]`, `/obras/[workId]/financeiro`).
4. Validate that bottom bar is visible and fixed, touch targets are accessible, quick action sheet opens, and tables display as cards.
5. Take annotated screenshot and verify visual correctness.

- [ ] **Step 4: Final commit and cleanup**

```bash
git commit -m "chore(mobile): complete mobile-first optimization and validation"
```
