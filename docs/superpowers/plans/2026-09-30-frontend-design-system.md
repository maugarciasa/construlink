# Frontend Design System & Standardization Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform the Construlink web application into a cohesive, beautifully crafted, standardized, and modern architectural management platform following the `frontend-design` principles, and validate fully with `agent-browser`.

**Architecture:** Establish a robust design token system and unified UI primitives (Buttons, Inputs, Cards, Badges, Tables, PageHeaders) in Tailwind/CSS; implement context-aware multi-level navigation for individual works and global views; elevate public pages (Landing, Login, Recover Password); redesign core private views (Works list, Work creation, Dashboard, Financial, Budget, Purchasing); and execute end-to-end visual and functional verification using Vercel's `agent-browser`.

**Tech Stack:** Next.js 16 (App Router), React 19, Tailwind CSS 4, Lucide React, Manrope font, agent-browser CLI.

**Spec:** Standardize design tokens, visual hierarchy, responsive layout, context-aware navigation, consistent UI components, and eliminate visual disparity across modules.

## Global Constraints

- Design identity: Architectural, solid, elegant (deep pine `#145c4d`, warm stone canvas `#f6f8f6`, crisp borders, tabular numbers).
- Zero breaking changes to server actions, data schemas, or database contracts.
- Fully accessible keyboard focus, contrast ratios, and responsive down to 320px mobile viewport.
- Maintain existing test suite green (`npm run test:unit`, `npm run typecheck`).
- Validate pages live using `agent-browser` before completion.

---

### Task 1: Design Tokens & Base Primitives Upgrade in CSS and UI Components

**Files:**
- Modify: `src/app/globals.css`
- Modify: `src/components/ui/button.tsx`
- Modify: `src/components/ui/input.tsx`
- Modify: `src/components/ui/field.tsx`
- Modify: `src/components/ui/feedback.tsx`
- Modify: `src/components/ui/table.tsx`
- Create: `src/components/ui/badge.tsx`
- Create: `src/components/ui/card.tsx`
- Modify: `src/components/ui/index.ts`

**Interfaces:**
- Consumes: Tailwind v4 theme, `@fontsource-variable/manrope`, `lucide-react`.
- Produces: Enhanced UI primitives (`Button`, `Input`, `FieldLabel`, `FieldHint`, `FieldError`, `Card`, `Badge`, `Table`, `EmptyState`) exported via `@/components/ui`.

- [ ] **Step 1: Update globals.css with refined architectural palette, card elevation, and badge styles**
- [ ] **Step 2: Enhance Button and Input components with refined states and variants**
- [ ] **Step 3: Create Badge and Card components for standardized data display**
- [ ] **Step 4: Update UI barrel export index.ts**
- [ ] **Step 5: Run typecheck and unit tests to ensure no regressions**

---

### Task 2: Context-Aware Sidebar & Header Navigation

**Files:**
- Modify: `src/components/layout/navigation-links.tsx`
- Modify: `src/components/layout/mobile-navigation.tsx`
- Modify: `src/app/(private)/layout.tsx`

**Interfaces:**
- Consumes: `usePathname()`, `NavigationWork` array, user session.
- Produces: Dynamic sidebar that displays contextual navigation when the user is inside a specific obra (`/obras/[workId]`), organizing modules cleanly (Painel, Evolução, Financeiro, Orçamento, Compras, Profissionais, Documentos, Comprovantes, Referências, Relatórios, Configurações).

- [ ] **Step 1: Refactor `navigation-links.tsx` to detect active `workId` and render grouped obra navigation**
- [ ] **Step 2: Update `mobile-navigation.tsx` to ensure drawer drawer matches updated sidebar design**
- [ ] **Step 3: Refine `src/app/(private)/layout.tsx` header bar with clean breadcrumbs and active user menu**
- [ ] **Step 4: Run typecheck and unit tests**

---

### Task 3: Elevate Public & Authentication Pages (Landing, Login, Password Reset)

**Files:**
- Modify: `src/app/page.tsx`
- Modify: `src/app/entrar/page.tsx`
- Modify: `src/app/recuperar-senha/page.tsx`
- Modify: `src/modules/auth/forms.tsx`

**Interfaces:**
- Consumes: Server actions in `@/modules/auth/actions`, UI components.
- Produces: High-craft landing page showcasing Construlink's value with an architectural hero, clear feature pillars, and cohesive auth pages with refined cards.

- [ ] **Step 1: Redesign `src/app/page.tsx` with architectural hero, feature grid, and elegant CTA**
- [ ] **Step 2: Redesign `src/app/entrar/page.tsx` and `src/app/recuperar-senha/page.tsx` with centered brand card**
- [ ] **Step 3: Polish `src/modules/auth/forms.tsx` inputs, buttons, and error messages**
- [ ] **Step 4: Run typecheck and unit tests**

---

### Task 4: Redesign Works List & Work Creation Views

**Files:**
- Modify: `src/app/(private)/obras/page.tsx`
- Modify: `src/app/(private)/obras/nova/page.tsx`
- Modify: `src/modules/works/work-form.tsx`

**Interfaces:**
- Consumes: Supabase works queries, `createWorkAction`, `updateWorkAction`.
- Produces: Polished works grid with status badges, metadata pills, and structured work creation form with organized fieldsets.

- [ ] **Step 1: Redesign `src/app/(private)/obras/page.tsx` with responsive card grid and action bar**
- [ ] **Step 2: Redesign `src/app/(private)/obras/nova/page.tsx` and `src/modules/works/work-form.tsx`**
- [ ] **Step 3: Run typecheck and unit tests**

---

### Task 5: Standardize Work Dashboard, Financial, Budget & Purchasing Views

**Files:**
- Modify: `src/modules/dashboard/dashboard-overview.tsx`
- Modify: `src/app/(private)/obras/[workId]/financeiro/page.tsx`
- Modify: `src/modules/finance/finance.css`
- Modify: `src/modules/purchasing/purchasing-panel.tsx`
- Modify: `src/app/(private)/configuracoes/page.tsx`

**Interfaces:**
- Consumes: Dashboard summary, Financial activity, Purchasing workspace, UI primitives.
- Produces: Cohesive styling, standardized cards, harmonious typography, consistent tables, and polished filters.

- [ ] **Step 1: Polish dashboard overview cards and header in `dashboard-overview.tsx`**
- [ ] **Step 2: Standardize financial page and filters in `financeiro/page.tsx` and `finance.css`**
- [ ] **Step 3: Unify purchasing panel in `purchasing-panel.tsx` with standard UI primitives**
- [ ] **Step 4: Polish settings page in `configuracoes/page.tsx`**
- [ ] **Step 5: Run typecheck and unit tests**

---

### Task 6: Visual & Interactive Validation with Agent-Browser

**Files:**
- Test scripts / browser snapshots

**Interfaces:**
- Consumes: Local running Next.js dev server on `http://localhost:3000`.
- Produces: Visual snapshots, accessibility inspection, navigation verification, and confirmation that all pages render cleanly with zero errors.

- [ ] **Step 1: Start Next.js development server**
- [ ] **Step 2: Use `agent-browser open` and `agent-browser snapshot` to validate Landing Page**
- [ ] **Step 3: Validate Login Page (`/entrar`) with `agent-browser`**
- [ ] **Step 4: Validate Private App Shell & Navigation with `agent-browser`**
- [ ] **Step 5: Fix any visual or responsive discrepancies discovered during browser validation**
- [ ] **Step 6: Run final typecheck, build check, and unit test suite**
