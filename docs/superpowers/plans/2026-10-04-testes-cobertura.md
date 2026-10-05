# Plano de Melhoria: Testes & Cobertura e Validação de Frontend

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminar a fragilidade da suíte de integração no provisionamento do `document-verifier`, garantir que os testes rodem repetidamente sem exigir reset de banco de dados, destravar auditoria de segurança no CI e validar integralmente o frontend via navegador automatizado Playwright (E2E).

**Architecture:** Integrar carregamento de ambiente com `@next/env` no `vitest.config.ts` e em `tests/helpers/local-document-verifier.ts`, sincronizando a chave do verificador local com `.env.local` e tratando mensagens de diagnóstico; adicionar override no `package.json` para sanar vulnerabilidade transitiva `braces`; e executar a suíte E2E do Playwright validando os fluxos visuais do frontend.

**Tech Stack:** Next.js 16.3.6, Vitest 5.0.2, Playwright 1.63.0, Supabase CLI 2.118.0, TypeScript 5.9.3.

---

### Task 1: Auto-carregamento de ambiente no `tests/helpers/local-document-verifier.ts` e `vitest.config.ts`

**Files:**
- Modify: `tests/helpers/local-document-verifier.ts:1-145`
- Modify: `vitest.config.ts:1-11`

**Interfaces:**
- Consumes: `@next/env` (`loadEnvConfig`)
- Produces: `getLocalDocumentVerifier(): Promise<LocalDocumentVerifier>` tolerante e sincronizado com `.env.local`

- [ ] **Step 1: Atualizar `vitest.config.ts`** para carregar variáveis de ambiente com `loadEnvConfig(process.cwd())`.
- [ ] **Step 2: Atualizar `tests/helpers/local-document-verifier.ts`** chamando `loadEnvConfig(process.cwd())` e melhorando a mensagem de erro caso o hash não coincida.
- [ ] **Step 3: Testar execução do `local-document-verifier.ts`** sem variáveis de ambiente externas manuais.

---

### Task 2: Correção de segurança de dependência no `package.json` (`braces`)

**Files:**
- Modify: `package.json:56-59`

- [ ] **Step 1: Adicionar override** `"braces": ">=3.0.3"` em `package.json`.
- [ ] **Step 2: Executar `npm audit --audit-level=moderate`** e verificar saída limpa (0 vulnerabilidades).

---

### Task 3: Verificação e validação da suíte de integração e testes unitários

**Files:**
- Verify: `npm run test:unit`
- Verify: `npm run test:integration`

- [ ] **Step 1: Executar `npm run test:unit`** e confirmar aprovação de 56 arquivos e 289 testes.
- [ ] **Step 2: Executar `npm run test:integration`** e confirmar aprovação de todos os 20 arquivos de teste (59 testes) sem falha de verifier hash.

---

### Task 4: Validação do frontend via Playwright (`agent-browser` / E2E)

**Files:**
- Test: `e2e/foundation.spec.ts`
- Test: `e2e/accessibility.spec.ts`
- Test: `e2e/onboarding.spec.ts`

- [ ] **Step 1: Configurar ambiente E2E** `CONSTRULINK_E2E_CONFIG=valid`.
- [ ] **Step 2: Executar testes de fundação e acessibilidade de interface** com Playwright Chromium.
- [ ] **Step 3: Inspecionar e corrigir eventuais falhas encontradas**.

---

### Task 5: Gate de verificação final e consolidação

- [ ] **Step 1: Executar `npm run typecheck`**
- [ ] **Step 2: Executar `npm run lint`**
- [ ] **Step 3: Executar `npm run test:db`**
- [ ] **Step 4: Executar `npm run test:unit`**
- [ ] **Step 5: Executar `npm run test:integration`**
- [ ] **Step 6: Commit das melhorias** na branch `fix/correcao-bugs-rodada-2`
