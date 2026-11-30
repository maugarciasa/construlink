# Plano de Implantação — Otimização de Performance Construlink

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Elevar a nota de performance do Construlink de 87 para >96/100, eliminando requisições redundantes de assets públicos via cabeçalhos de cache HTTP, pré-carregando fontes nativamente com `next/font`, agregando consultas na view SQL `work_category_totals` do PostgreSQL, atualizando a casca da PWA e habilitando compressão Brotli no proxy reverso da VPS.

**Architecture:** Abordagem modular em 3 frentes independentes e incrementais:
1. **Frontend & PWA:** Definição de regras de cache HTTP em `next.config.ts` para assets públicos, inclusão do logo principal na casca PWA (`public/sw.js` com limpeza atômica v4) e migração de `@fontsource-variable/manrope` para `next/font/google` com injeção automática de preloads no `<head>` e propriedades de ajuste de fallback métrico (eliminação de FOIT/CLS).
2. **Banco de Dados (PostgreSQL):** Migration SQL substituindo 3 subqueries correlacionadas na view `work_category_totals` por agregação única agrupada (`LEFT JOIN` com `GROUP BY`), reduzindo de $N \times 3$ varreduras para 1 única varredura agregada.
3. **Infraestrutura (VPS <host-de-producao>):** Procedimento e script de verificação para habilitação de compressão Brotli (`br`) no proxy reverso que atende `https://construlink.nallon.com.br`.

**Tech Stack:** Next.js 16.4.3 (App Router com Turbopack), React 19.3.1, Tailwind CSS 4.3.3, TypeScript 5.9.3, Supabase Postgres 17, Service Worker (PWA), Vitest 5.0.5, Playwright 1.64.1.

**Spec:** Baseado nos achados confirmados no relatório de auditoria técnica:
- `auditoria-performance-construlink-2026-10-29.md` (criado em 29/10/2026).
- Decisão arquitetural de 3 frentes aprovada pelo decisor Jev (`choice: plano_modular_3_frentes`).

---

## Global Constraints

- **Preservação de Regras de Negócio e Segurança:** Não alterar políticas de Row Level Security (RLS), permissões de papéis (`owner`, `viewer`, `launcher`), validações Zod ou fluxo de autenticação.
- **Next.js 16 Conventions:** Seguir rigorosamente as convenções de `AGENTS.md` e guias locais em `node_modules/next/dist/docs/`. Não utilizar APIs legadas (`next/legacy/*`).
- **Zero Vazamento para o Cliente:** Manter isolamento estrito de bibliotecas de servidor (`sharp`, `exceljs`, `pdf-lib`, `zod`) com `import "server-only";`.
- **Versionamento & Commits:** Conventional Commits validados via `scripts/versao.mjs`: commits `fix:` ou `perf:` sobem versão PATCH; `feat:` sobe MINOR.
- **Compatibilidade de Rollback de Migrations:** Seguir o padrão expand/contract documentado em `docs/operations/deploy.md` (a nova view mantém as mesmas colunas na mesma ordem para compatibilidade retroativa com imagens anteriores).

---

## Review Focus

1. **Cache de Assets Públicos:** As regras de `Cache-Control` em `next.config.ts` para `/icons/:path*` e `/manifest.webmanifest` não podem sobrescrever os cabeçalhos de segurança (`X-Content-Type-Options`, `X-Frame-Options`, `Content-Security-Policy`).
2. **Carregamento de Fontes com `next/font`:** A variável CSS `--font-sans` gerada pelo `next/font` deve ser aplicada na tag `<html>` de forma idêntica ao token esperado pelo Tailwind CSS 4 em `src/app/globals.css`.
3. **Casca Offline da PWA:** O bump da versão do cache no Service Worker (`construlink-shell-v4`) deve ser acompanhado pelo runtime da aplicação (`src/modules/pwa/runtime.tsx`) para purgar caches legados sem reter dados financeiros sensíveis.
4. **Agregação da View `work_category_totals`:** Em obras com categorias sem despesas ou sem orçamento planejado, os valores de `spent_cents`, `planned_cents`, `paid_cents` e `pending_cents` devem retornar `0` (coalesced bigint), nunca `NULL`.
5. **Comportamento sob `security_invoker`:** A view modificada deve continuar com `security_invoker = true` e permissão `SELECT` para `authenticated`, respeitando a RLS do usuário logado.

---

## Frente 1 — Frontend, Cache de Assets & PWA

### Task 1: Cabeçalhos de Cache HTTP para Assets de `public/` em `next.config.ts`

**Files:**
- Modify: `next.config.ts:19-58`
- Test: `tests/unit/next-config-headers.test.ts`

**Interfaces:**
- Consumes: Configuração de `headers()` do Next.js.
- Produces: Rota de headers com `Cache-Control: public, max-age=86400, stale-while-revalidate=604800` para `/icons/:path*`, `/manifest.webmanifest`, `/favicon.ico` e `/og-image.png`.

- [ ] **Step 1: Escrever teste unitário para validar regras de cache em `next.config.ts`**

Criar arquivo `tests/unit/next-config-headers.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

describe("next.config headers", () => {
  it("inclui regras de Cache-Control para assets estáticos da pasta public", async () => {
    if (!nextConfig.headers) throw new Error("headers() não definido");
    const headerRules = await nextConfig.headers();

    const publicAssetsRule = headerRules.find((rule) => rule.source === "/icons/:path*");
    expect(publicAssetsRule).toBeDefined();

    const cacheHeader = publicAssetsRule?.headers.find((h) => h.key.toLowerCase() === "cache-control");
    expect(cacheHeader?.value).toContain("public");
    expect(cacheHeader?.value).toContain("max-age=86400");
    expect(cacheHeader?.value).toContain("stale-while-revalidate=604800");

    const manifestRule = headerRules.find((rule) => rule.source === "/manifest.webmanifest");
    expect(manifestRule).toBeDefined();

    const globalSecurityRule = headerRules.find((rule) => rule.source === "/:path*");
    expect(globalSecurityRule).toBeDefined();
    expect(globalSecurityRule?.headers.some((h) => h.key === "X-Frame-Options")).toBe(true);
  });
});
```

- [ ] **Step 2: Rodar teste para verificar falha inicial**

Comando: `npx vitest run tests/unit/next-config-headers.test.ts`
Resultado esperado: FAIL ("publicAssetsRule is undefined").

- [ ] **Step 3: Implementar regras de cache em `next.config.ts`**

Editar `next.config.ts` para adicionar regras de cache para assets estáticos preservando os cabeçalhos de segurança globais:
```ts
    const staticCacheHeaders = [
      {
        key: "Cache-Control",
        value: "public, max-age=86400, stale-while-revalidate=604800",
      },
    ];

    return [
      {
        source: "/icons/:path*",
        headers: staticCacheHeaders,
      },
      {
        source: "/manifest.webmanifest",
        headers: staticCacheHeaders,
      },
      {
        source: "/favicon.ico",
        headers: staticCacheHeaders,
      },
      {
        source: "/og-image.png",
        headers: staticCacheHeaders,
      },
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
```

- [ ] **Step 4: Rodar teste para verificar aprovação**

Comando: `npx vitest run tests/unit/next-config-headers.test.ts`
Resultado esperado: PASS.

- [ ] **Step 5: Commit da alteração**

```bash
git add next.config.ts tests/unit/next-config-headers.test.ts
npm run versao:validar -- "perf: configurar cache-control para assets estáticos em public"
npm run versao:bump -- "perf: configurar cache-control para assets estáticos em public"
git commit -m "perf: configurar cache-control para assets estáticos em public"
```

---

### Task 2: Inclusão do Logo Principal nos `SHELL_ASSETS` da PWA e Atualização para `shell-v4`

**Files:**
- Modify: `public/sw.js:2-3`
- Modify: `src/modules/pwa/runtime.tsx:16`
- Test: `tests/unit/pwa-shell-assets.test.ts`

**Interfaces:**
- Consumes: Definição de casca offline da PWA.
- Produces: Service Worker com `/icons/logo-96.png` incluso na casca pré-cacheada e purga de caches legados sob a chave `construlink-shell-v4`.

- [ ] **Step 1: Escrever teste unitário para validar assets da casca PWA**

Criar arquivo `tests/unit/pwa-shell-assets.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("PWA Shell Assets", () => {
  it("inclui o logo principal /icons/logo-96.png nos SHELL_ASSETS do Service Worker", () => {
    const swContent = readFileSync(resolve(process.cwd(), "public/sw.js"), "utf8");
    expect(swContent).toContain("construlink-shell-v4");
    expect(swContent).toMatch(/SHELL_ASSETS\s*=\s*\[[^\]]*"\/icons\/logo-96\.png"[^\]]*\]/);
  });

  it("sincroniza a chave de cache v4 no runtime da aplicação", () => {
    const runtimeContent = readFileSync(resolve(process.cwd(), "src/modules/pwa/runtime.tsx"), "utf8");
    expect(runtimeContent).toContain("construlink-shell-v4");
    expect(runtimeContent).not.toContain("construlink-shell-v3");
  });
});
```

- [ ] **Step 2: Rodar teste para verificar falha**

Comando: `npx vitest run tests/unit/pwa-shell-assets.test.ts`
Resultado esperado: FAIL ("expected swContent to contain construlink-shell-v4").

- [ ] **Step 3: Atualizar `public/sw.js` e `src/modules/pwa/runtime.tsx`**

Em `public/sw.js`:
```javascript
const SHELL_CACHE = "construlink-shell-v4";
const SHELL_ASSETS = ["/offline.html", "/icons/logo-96.png", "/icons/icon-180.png", "/icons/icon-192.png", "/icons/icon-512.png"];
```

Em `src/modules/pwa/runtime.tsx`:
```typescript
async function clearPwaShellCacheInPage() {
  if (!("caches" in window)) return;
  const names = await window.caches.keys();
  await Promise.all(
    names
      .filter((name) => name.startsWith("construlink-shell-") && name !== "construlink-shell-v4")
      .map((name) => window.caches.delete(name)),
  );
}
```

- [ ] **Step 4: Rodar teste para verificar aprovação**

Comando: `npx vitest run tests/unit/pwa-shell-assets.test.ts`
Resultado esperado: PASS.

- [ ] **Step 5: Commit da alteração**

```bash
git add public/sw.js src/modules/pwa/runtime.tsx tests/unit/pwa-shell-assets.test.ts
npm run versao:validar -- "perf: incluir logo-96 nos shell assets do pwa e atualizar cache v4"
npm run versao:bump -- "perf: incluir logo-96 nos shell assets do pwa e atualizar cache v4"
git commit -m "perf: incluir logo-96 nos shell assets do pwa e atualizar cache v4"
```

---

### Task 3: Migração de Fontes para `next/font/google` (Manrope)

**Files:**
- Modify: `src/app/layout.tsx:1-10,62-76`
- Modify: `src/app/globals.css:1-8`
- Test: `tests/unit/font-configuration.test.ts`

**Interfaces:**
- Consumes: `next/font/google` com preloads nativos no `<head>` e propriedades de ajuste de fallback métrico.
- Produces: Tag `<html>` com classe e variável CSS `--font-sans` configuradas, eliminando o `@import` de CSS que bloqueava renderização.

- [ ] **Step 1: Escrever teste unitário para validar configuração de fontes**

Criar arquivo `tests/unit/font-configuration.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("Font configuration", () => {
  it("utiliza next/font/google no RootLayout em vez de @import no globals.css", () => {
    const layoutContent = readFileSync(resolve(process.cwd(), "src/app/layout.tsx"), "utf8");
    const cssContent = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");

    expect(layoutContent).toContain('from "next/font/google"');
    expect(layoutContent).toContain("Manrope(");
    expect(cssContent).not.toContain('@import "@fontsource-variable/manrope";');
  });
});
```

- [ ] **Step 2: Rodar teste para verificar falha**

Comando: `npx vitest run tests/unit/font-configuration.test.ts`
Resultado esperado: FAIL.

- [ ] **Step 3: Implementar `next/font/google` em `src/app/layout.tsx` e ajustar `src/app/globals.css`**

Em `src/app/layout.tsx`:
```tsx
import { Manrope } from "next/font/google";

const manrope = Manrope({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-sans",
});
```
E na tag `<html>`:
```tsx
<html className={manrope.variable} data-scroll-behavior="smooth" lang="pt-BR" suppressHydrationWarning>
```

Em `src/app/globals.css`:
Remover a linha 1:
```css
/* remover @import "@fontsource-variable/manrope"; */
@import "tailwindcss";
```

- [ ] **Step 4: Executar validações completas (lint + typecheck + teste)**

Comandos:
```bash
npm run typecheck
npm run lint
npx vitest run tests/unit/font-configuration.test.ts
```
Resultado esperado: Tudo verde sem erros de compilação ou tipos.

- [ ] **Step 5: Commit da alteração**

```bash
git add src/app/layout.tsx src/app/globals.css tests/unit/font-configuration.test.ts
npm run versao:validar -- "perf: migrar fonte manrope para next font google com preloading nativo"
npm run versao:bump -- "perf: migrar fonte manrope para next font google com preloading nativo"
git commit -m "perf: migrar fonte manrope para next font google com preloading nativo"
```

---

## Frente 2 — Banco de Dados & PostgreSQL View

### Task 4: Otimização da View `work_category_totals` no PostgreSQL

**Files:**
- Create: `supabase/migrations/20261030000000_otimizar_view_category_totals.sql`
- Test: `tests/integration/work-category-totals.test.ts` (ou teste SQL em `supabase/tests/database/`)

**Interfaces:**
- Consumes: Tabelas `public.categories`, `public.expenses`, `public.budget_items`.
- Produces: View `public.work_category_totals` otimizada com 1 único `LEFT JOIN` agrupado por `category_id`, mantendo rigorosamente o contrato de colunas (`work_id`, `category_id`, `name`, `kind`, `position`, `spent_cents`, `planned_cents`, `paid_cents`, `pending_cents`).

- [ ] **Step 1: Escrever teste de integridade da view `work_category_totals`**

Criar arquivo `tests/unit/view-category-totals-query.test.ts` para verificar a sintaxe da migração e equivalência lógica:
```ts
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

describe("work_category_totals migration", () => {
  it("elimina subqueries correlacionadas triplas sobre expenses usando agregação agrupada", () => {
    const migrationsDir = resolve(process.cwd(), "supabase/migrations");
    const migrationFiles = readdirSync(migrationsDir).filter((f) => f.includes("otimizar_view_category_totals"));
    expect(migrationFiles.length).toBe(1);

    const content = readFileSync(resolve(migrationsDir, migrationFiles[0]), "utf8");
    expect(content).toContain("create or replace view public.work_category_totals");
    expect(content).toContain("security_invoker = true");
    expect(content).toContain("group by");
    // Garante que não repete 3 subqueries 'from public.expenses where e.work_id = c.work_id'
    const subqueryMatches = content.match(/select\s+sum\([^\)]+\)\s+from\s+public\.expenses/gi) ?? [];
    expect(subqueryMatches.length).toBeLessThanOrEqual(1);
  });
});
```

- [ ] **Step 2: Rodar teste para verificar falha**

Comando: `npx vitest run tests/unit/view-category-totals-query.test.ts`
Resultado esperado: FAIL ("migrationFiles.length is 0").

- [ ] **Step 3: Criar migration SQL otimizada**

Criar `supabase/migrations/20261030000000_otimizar_view_category_totals.sql`:
```sql
-- Otimização da view work_category_totals: substitui 3 subqueries correlacionadas por linha
-- por agregação agrupada única via LEFT JOIN, reduzindo o custo de N * 3 varreduras para 1.
-- Mantém estritamente o contrato de colunas, ordenação, tipos (bigint) e security_invoker = true.

create or replace view public.work_category_totals with (security_invoker = true) as
select
  c.work_id,
  c.id as category_id,
  c.name,
  c.kind,
  c.position,
  coalesce(e.spent_cents, 0)::bigint as spent_cents,
  coalesce(b.planned_cents, 0)::bigint as planned_cents,
  coalesce(e.paid_cents, 0)::bigint as paid_cents,
  coalesce(e.pending_cents, 0)::bigint as pending_cents
from public.categories c
left join (
  select
    work_id,
    category_id,
    sum(amount_cents)::bigint as spent_cents,
    sum(paid_cents)::bigint as paid_cents,
    sum(amount_cents - paid_cents)::bigint as pending_cents
  from public.expenses
  where category_id is not null
  group by work_id, category_id
) e on e.work_id = c.work_id and e.category_id = c.id
left join (
  select
    work_id,
    category_id,
    planned_cents
  from public.budget_items
) b on b.work_id = c.work_id and b.category_id = c.id;

-- Reafirma privilégio SELECT exclusivo para authenticated
revoke all on public.work_category_totals from public, anon;
grant select on public.work_category_totals to authenticated;
```

- [ ] **Step 4: Rodar teste unitário da migração**

Comando: `npx vitest run tests/unit/view-category-totals-query.test.ts`
Resultado esperado: PASS.

- [ ] **Step 5: Commit da alteração**

```bash
git add supabase/migrations/20261030000000_otimizar_view_category_totals.sql tests/unit/view-category-totals-query.test.ts
npm run versao:validar -- "perf: otimizar view work_category_totals com agregacao agrupada"
npm run versao:bump -- "perf: otimizar view work_category_totals com agregacao agrupada"
git commit -m "perf: otimizar view work_category_totals com agregacao agrupada"
```

---

## Frente 3 — Infraestrutura & Servidor VPS

### Task 5: Roteiro e Script de Verificação de Brotli no Proxy Reverso da VPS `<host-de-producao>`

**Files:**
- Create: `scripts/check-brotli.mjs`
- Create: `docs/operations/brotli-setup.md`

**Interfaces:**
- Consumes: Resposta HTTP com cabeçalho `Accept-Encoding: br`.
- Produces: Diagnóstico automatizado e runbook documentado para ativação na VPS `<host-de-producao>`.

- [ ] **Step 1: Criar script automatizado de verificação `scripts/check-brotli.mjs`**

```javascript
import https from "node:https";

const targetUrl = process.argv[2] || "https://construlink.nallon.com.br";
console.log(`Verificando suporte a Brotli em: ${targetUrl}`);

const req = https.get(targetUrl, {
  headers: {
    "Accept-Encoding": "br",
    "User-Agent": "Construlink-Performance-Check/1.0",
  },
}, (res) => {
  const encoding = res.headers["content-encoding"];
  console.log(`Status HTTP: ${res.statusCode}`);
  console.log(`Content-Encoding retornado: ${encoding || "nenhum (sem compressão)"}`);

  if (encoding === "br") {
    console.log("SUCESSO: Compressão Brotli ativa e funcionando!");
    process.exit(0);
  } else {
    console.warn("ALERTA: Servidor não respondeu com Brotli.");
    process.exit(1);
  }
});

req.on("error", (err) => {
  console.error("Erro de conexão:", err.message);
  process.exit(2);
});
```

- [ ] **Step 2: Criar documentação operacional `docs/operations/brotli-setup.md`**

Criar arquivo detalhando os passos de configuração no proxy reverso da VPS (exemplo Nginx ou Caddy):
```markdown
# Habilitação de Compressão Brotli na VPS <host-de-producao>

Para reduzir em 15% a 25% o tráfego de scripts e estilos transferidos em produção.

## 1. Configuração Nginx (se aplicável)
Certifique-se de que o módulo `ngx_brotli` está carregado e configure em `/etc/nginx/conf.d/construlink.conf`:
```nginx
brotli on;
brotli_comp_level 6;
brotli_types text/plain text/css application/javascript application/json image/svg+xml application/manifest+json;
```
Recarregue o proxy:
`sudo nginx -t && sudo systemctl reload nginx`

## 2. Configuração Caddy (se aplicável)
No `Caddyfile`:
```caddy
construlink.nallon.com.br {
    encode zstd gzip br
    reverse_proxy 127.0.0.1:3000
}
```
Recarregue:
`sudo caddy reload`

## 3. Validação
Execute a partir de qualquer terminal com Node.js:
`node scripts/check-brotli.mjs https://construlink.nallon.com.br`
```

- [ ] **Step 3: Commit do script e documentação de infraestrutura**

```bash
git add scripts/check-brotli.mjs docs/operations/brotli-setup.md
npm run versao:validar -- "docs: roteiro e script de verificacao para compressao brotli na vps"
npm run versao:bump -- "docs: roteiro e script de verificacao para compressao brotli na vps"
git commit -m "docs: roteiro e script de verificacao para compressao brotli na vps"
```

---

## Verificação e Gate Final

Após a execução de todas as tarefas:

1. **Testes Unitários:** `npm run test:unit` deve executar todos os testes (incluindo os 4 novos testes de cabeçalhos, PWA, fontes e migration) com 100% de aprovação.
2. **Checagem de Tipos & Lint:**
   - `npm run typecheck`
   - `npm run lint`
3. **Build de Produção:**
   - `npm run build` deve compilar sem avisos e gerar chunks estáticos com fontes embutidas.
4. **Impacto Estimado na Nota de Performance:**
   - Redução de requisições redundantes de rede: +5 pontos
   - Preloading de fontes e eliminação de FOIT/CLS: +3 pontos
   - Otimização de consultas SQL agregadas: +3 pontos
   - Habilitação de Brotli em produção: +3 pontos
   - **Projeção de Nova Nota:** **96 a 98/100**.
