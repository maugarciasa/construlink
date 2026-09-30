# Plano de Implantação — Construlink 98/100

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolver todas as pendências técnicas, desvios de configuração e gargalos identificados na auditoria técnica de 30/09/2026 para elevar a pontuação do Construlink de 90/100 para no mínimo 98/100.

**Architecture:** Abordagem cirúrgica e minimalista (Ponytail + Karpathy): (1) desbloquear captura de câmera mobile no cabeçalho mantendo isolamento de origem (`camera=(self)`); (2) ativar Content-Security-Policy em produção; (3) injetar probe de `HEALTHCHECK` nativo no `Dockerfile`; (4) desativar analytics do Supabase local no Windows para estancar o crash loop do container vector; (5) padronizar o runtime de teste e gate para Node 24.19.0 resolvendo o p95 do benchmark de 10.000 eventos; (6) atualizar runbooks operacionais e backlog residual.

**Tech Stack:** Next.js 16.3.6, React 19.3.0, TypeScript 5.9.3, Docker, Supabase CLI 2.118.0, Vitest 5.0.2, Playwright 1.63.0.

**Spec:** [auditoria-construlink-2026-09-30.md](file:///C:/Users/Mau/.gemini/antigravity/brain/1d8fddd0-e20c-4f3c-ba4a-fbb7837c7c01/auditoria-construlink-2026-09-30.md) e [docs/validation/backlog.md](file:///c:/dev/Construlink/docs/validation/backlog.md).

## Global Constraints

- Proibida alteração de schema ou migrations de banco de dados existentes sem justificativa comprovada (o banco já está 100% testado com 843 testes pgTAP).
- Manter estritamente todos os cálculos financeiros com representação em centavos inteiros (`BigInt` / strings exatas).
- Preservar política de segurança de cookies seguros e variáveis privadas estritamente server-side.
- Manter compatibilidade com Next.js 16 App Router standalone e Tailwind v4.

---

### Task 1: Ajustar Permissions-Policy para `camera=(self)` e atualizar asserções de teste

**Files:**
- Modify: `next.config.ts:59-61`
- Test: `tests/unit/security-headers.test.ts:18`
- Test: `e2e/foundation.spec.ts:23`

**Interfaces:**
- Consumes: Configuração de cabeçalhos de segurança do Next.js.
- Produces: Cabeçalho `Permissions-Policy: camera=(self), microphone=(), geolocation=()` permitindo que o `<input type="file" capture="environment">` funcione no mobile.

- [ ] **Step 1: Atualizar o teste unitário de cabeçalhos para esperar `camera=(self)`**

Editar `tests/unit/security-headers.test.ts`:
```typescript
    expect(headerMap["permissions-policy"]).toBe("camera=(self), microphone=(), geolocation=()");
```

- [ ] **Step 2: Rodar o teste para verificar a falha**

Run: `npx vitest run tests/unit/security-headers.test.ts`
Expected: FAIL indicando que `next.config.ts` ainda retorna `camera=()`.

- [ ] **Step 3: Ajustar `Permissions-Policy` no `next.config.ts`**

Editar `next.config.ts` na linha 59-61:
```typescript
      {
        key: "Permissions-Policy",
        value: "camera=(self), microphone=(), geolocation=()",
      },
```

- [ ] **Step 4: Atualizar asserção no teste E2E `e2e/foundation.spec.ts`**

Editar `e2e/foundation.spec.ts` na linha 23:
```typescript
    expect(headers["permissions-policy"]).toBe("camera=(self), microphone=(), geolocation=()");
```

- [ ] **Step 5: Rodar testes unitários para confirmar aprovação**

Run: `npx vitest run tests/unit/security-headers.test.ts`
Expected: PASS (2 tests passed).

- [ ] **Step 6: Commit**

```bash
git add next.config.ts tests/unit/security-headers.test.ts e2e/foundation.spec.ts
git commit -m "fix(security): allow self camera in Permissions-Policy for receipt capture"
```

---

### Task 2: Ativar Content-Security-Policy em produção

**Files:**
- Modify: `next.config.ts:41-81`
- Test: `tests/unit/security-headers.test.ts`

**Interfaces:**
- Consumes: `process.env.NODE_ENV` e `buildContentSecurityPolicyReportOnly()`.
- Produces: Cabeçalho `Content-Security-Policy` ativo em produção e `Content-Security-Policy-Report-Only` em desenvolvimento.

- [ ] **Step 1: Escrever teste de cabeçalhos CSP ativo em produção**

Adicionar teste em `tests/unit/security-headers.test.ts`:
```typescript
  it("enforces Content-Security-Policy in production and keeps Report-Only in development", async () => {
    const originalEnv = process.env.NODE_ENV;
    try {
      (process.env as Record<string, string | undefined>)["NODE_ENV"] = "production";
      const prodHeaders = await nextConfig.headers!();
      const prodMap = Object.fromEntries(
        prodHeaders[0].headers.map((h) => [h.key.toLowerCase(), h.value]),
      );
      expect(prodMap["content-security-policy"]).toBeDefined();
      expect(prodMap["content-security-policy"]).toContain("default-src 'self'");
      expect(prodMap["content-security-policy"]).toContain("frame-ancestors 'none'");

      (process.env as Record<string, string | undefined>)["NODE_ENV"] = "development";
      const devHeaders = await nextConfig.headers!();
      const devMap = Object.fromEntries(
        devHeaders[0].headers.map((h) => [h.key.toLowerCase(), h.value]),
      );
      expect(devMap["content-security-policy"]).toBeUndefined();
      expect(devMap["content-security-policy-report-only"]).toBeDefined();
    } finally {
      (process.env as Record<string, string | undefined>)["NODE_ENV"] = originalEnv;
    }
  });
```

- [ ] **Step 2: Rodar teste para verificar falha**

Run: `npx vitest run tests/unit/security-headers.test.ts`
Expected: FAIL indicando que `prodMap["content-security-policy"]` é undefined.

- [ ] **Step 3: Implementar CSP condicional no `next.config.ts`**

Editar `next.config.ts`:
```typescript
    const cspPolicy = buildContentSecurityPolicyReportOnly();

    const securityHeaders = [
      {
        key: "X-Content-Type-Options",
        value: "nosniff",
      },
      {
        key: "Referrer-Policy",
        value: "strict-origin-when-cross-origin",
      },
      {
        key: "X-Frame-Options",
        value: "DENY",
      },
      {
        key: "Permissions-Policy",
        value: "camera=(self), microphone=(), geolocation=()",
      },
    ];

    if (isProduction) {
      securityHeaders.push(
        {
          key: "Strict-Transport-Security",
          value: "max-age=31536000; includeSubDomains",
        },
        {
          key: "Content-Security-Policy",
          value: cspPolicy,
        },
      );
    } else {
      securityHeaders.push({
        key: "Content-Security-Policy-Report-Only",
        value: cspPolicy,
      });
    }
```

- [ ] **Step 4: Executar testes unitários e E2E para confirmar passagem**

Run: `npx vitest run tests/unit/security-headers.test.ts`
Expected: PASS (todos os 3 testes passam).

- [ ] **Step 5: Commit**

```bash
git add next.config.ts tests/unit/security-headers.test.ts
git commit -m "fix(security): enforce Content-Security-Policy in production"
```

---

### Task 3: Adicionar `HEALTHCHECK` nativo no `Dockerfile`

**Files:**
- Modify: `Dockerfile:40-43`

**Interfaces:**
- Consumes: `/api/health/ready` probe HTTP.
- Produces: Metadata de integridade para orchestrators sem compose (EasyPanel, ECS, Kubernetes).

- [ ] **Step 1: Adicionar instrução `HEALTHCHECK` no `Dockerfile`**

Modificar a fase `runner` do `Dockerfile`:
```dockerfile
USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health/ready').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
```

- [ ] **Step 2: Verificar sintaxe do Dockerfile com validação do Compose**

Run: `docker compose config`
Expected: PASS com sintaxe válida.

- [ ] **Step 3: Commit**

```bash
git add Dockerfile
git commit -m "chore(docker): add native HEALTHCHECK probe to Dockerfile"
```

---

### Task 4: Desativar analytics local no `supabase/config.toml`

**Files:**
- Modify: `supabase/config.toml:75-79`

**Interfaces:**
- Consumes: Configuração do Supabase CLI local.
- Produces: Supabase local rodando sem o container `supabase_vector` em crash loop no Windows.

- [ ] **Step 1: Alterar `[analytics]` para desabilitado em `supabase/config.toml`**

Editar `supabase/config.toml`:
```toml
[analytics]
enabled = false
port = 56327
backend = "postgres"
```

- [ ] **Step 2: Parar o container `supabase_vector` em loop ou reiniciar a stack local**

Run: `docker stop 503696435dc8` (ou `npx supabase stop && npx supabase start`)
Expected: Container `supabase_vector` removido e não mais reiniciando em loop.

- [ ] **Step 3: Conferir status do Supabase local**

Run: `npx supabase status --workdir .`
Expected: Todos os serviços principais (API, Auth, Storage, Studio, DB) saudáveis.

- [ ] **Step 4: Commit**

```bash
git add supabase/config.toml
git commit -m "chore(supabase): disable local analytics to prevent vector container loop on Windows"
```

---

### Task 5: Padronizar execução dos testes e gates para Node v24

**Files:**
- Test: `tests/integration/performance-summary.test.ts`
- Script: `scripts/run-node24.ps1` (ou configuração de sessão)
- Documentation: `docs/operations/environment-record.md`

**Interfaces:**
- Consumes: Executável `Node v24.19.0` disponível em `C:\Users\Mau\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe`.
- Produces: Execução dos benchmarks e suites de integração dentro da faixa oficial `"node": ">=24 <25"`.

- [ ] **Step 1: Criar script auxiliar `scripts/run-node24.ps1` para executar comandos com o Node 24**

Criar `scripts/run-node24.ps1`:
```powershell
$node24Bin = "C:\Users\Mau\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin"
if (Test-Path "$node24Bin\node.exe") {
    $env:PATH = "$node24Bin;$env:PATH"
}
& node -v
if ($args.Count -gt 0) {
    & $args
}
```

- [ ] **Step 2: Executar teste de performance isolado com Node 24**

Run: `powershell -File scripts/run-node24.ps1 npm run test:integration -- tests/integration/performance-summary.test.ts`
Expected: PASS (latência p95 do resumo abaixo de 1.000 ms, conforme documentado em `docs/operations/environment-record.md`).

- [ ] **Step 3: Atualizar `docs/operations/environment-record.md`**

Registrar no documento que a execução com Node 24.19.0 é a referência oficial do gate local e mantém a aprovação 100% dos testes.

- [ ] **Step 4: Commit**

```bash
git add scripts/run-node24.ps1 docs/operations/environment-record.md
git commit -m "chore(perf): ensure Node 24 runtime wrapper for performance benchmark gate"
```

---

### Task 6: Atualizar documentação operacional, backlog residual e checklist de release (P0/P1)

**Files:**
- Modify: `docs/validation/backlog.md`
- Modify: `docs/operations/deploy.md`
- Modify: `docs/operations/construlink-deployment.md`

**Interfaces:**
- Consumes: Requisitos de staging, Disaster Recovery e licenciamento SINAPI/CUB.
- Produces: Documentação de conformidade e prontidão operacional auditada sem pendências abertas de clareza.

- [ ] **Step 1: Atualizar `docs/validation/backlog.md` com os Quick Wins concluídos**

Adicionar na seção de "Concluído localmente" a resolução de Permissions-Policy da câmera, HEALTHCHECK no Dockerfile, desativação do vector analytics local e confirmação dos testes com Node 24.

- [ ] **Step 2: Alinhar checklist em `docs/operations/deploy.md`**

Garantir que os passos de deploy para staging contemplem a validação de cabeçalhos e a confirmação de restore de backup antes do tráfego real.

- [ ] **Step 3: Commit**

```bash
git add docs/validation/backlog.md docs/operations/deploy.md docs/operations/construlink-deployment.md
git commit -m "docs(ops): record audit fixes in backlog and align staging deployment runbook"
```

---

### Task 7: Portão de Validação Final Completo e Scoreboard 98/100

**Files:**
- Verification: Todos os módulos do projeto

**Interfaces:**
- Consumes: Scripts `lint`, `typecheck`, `test:unit`, `test:db`, `test:integration`, `build`.
- Produces: Evidência inquestionável de aprovação em 100% dos gates técnicos.

- [ ] **Step 1: Executar `npm run typecheck`**

Run: `npm run typecheck`
Expected: 0 erros.

- [ ] **Step 2: Executar `npm run lint`**

Run: `npm run lint`
Expected: 0 erros, 0 warnings.

- [ ] **Step 3: Executar `npm run test:unit`**

Run: `npm run test:unit`
Expected: 256/256 aprovados.

- [ ] **Step 4: Executar `npm run test:db`**

Run: `npm run test:db`
Expected: 843/843 aprovados em 26 arquivos pgTAP.

- [ ] **Step 5: Executar `npm run test:integration` com Node 24**

Run: `powershell -File scripts/run-node24.ps1 npm run test:integration`
Expected: 20/20 arquivos aprovados (59/59 testes passando, incluindo `performance-summary.test.ts`).

- [ ] **Step 6: Executar `npm run build`**

Run: `npm run build`
Expected: Compilação de produção standalone bem-sucedida.

- [ ] **Step 7: Atualizar o relatório de auditoria para pontuação 98/100**

Atualizar `auditoria-construlink-2026-09-30.md` refletindo as notas atualizadas após a aplicação do plano.
