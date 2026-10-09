@AGENTS.md

# Construlink — Instruções e Convenções para IA

Controle pessoal de gastos de obra: obras, despesas (com parcelas), orçamento por categoria, foto da nota com leitura por IA, profissionais, relatórios e compartilhamento só-leitura por convite. Produção no ar em `https://construlink.nallon.com.br`.

## Stack & Versões
Versões exatas em `package.json`; aqui só as linhas principais.
- **Node.js**: 24.x
<<<<<<< HEAD
- **Framework**: Next.js 16.3.x (App Router, standalone output; versão exata no `package.json`), React 19.3.0
- **Linguagem**: TypeScript 5.9.3 (strict mode)
- **Estilização**: Tailwind CSS 4.3.3
- **Banco/Auth/Storage**: Supabase Postgres 17, Supabase CLI 2.118.0, `@supabase/ssr` 0.12.7
- **Testes**: Vitest 5.0.2 (unit e integração), Playwright 1.63.0 (E2E), pgTAP (SQL)
=======
- **Framework**: Next.js 16 (App Router, standalone output), React 19
- **Linguagem**: TypeScript 5 (strict mode)
- **Estilização**: Tailwind CSS 4
- **Banco/Auth/Storage**: Supabase Postgres 17, Supabase CLI do projeto (`node_modules/.bin/supabase`), `@supabase/ssr`
- **Testes**: Vitest (unit e integração), Playwright (E2E), pgTAP (SQL)
>>>>>>> 635a2d19f3e1bd026633ded014f036e7c4af5a0b

## Comandos de Verificação
```bash
npm run lint          # ESLint (flat config)
npm run typecheck     # tsc --noEmit
npm run test:unit     # Vitest testes unitários
npm run test:db       # pgTAP no Supabase local
npm run test:integration # Vitest testes de integração
CONSTRULINK_E2E_CONFIG=valid npm run test:e2e # Playwright autenticado
npm run test:navigation  # gate de navegação (o script de merge roda)
npm run build         # Next.js build
npm run test:navigation # Gate do merge: Supabase descartável, E2E de navegação, pgTAP e integração
$env:CONSTRULINK_E2E_CONFIG = 'valid'; npm run test:e2e # E2E autenticado
```

## Arquitetura & Convenções
1. **Estrutura Modular**:
<<<<<<< HEAD
   - `src/modules/<dominio>/`: Lógica de domínio segregada (ver a pasta; hoje assistant, auth, dashboard, expenses, professionals, pwa, reports, shared, sharing, works). Regras de negócio em `service.ts` (funções sobre um `SupabaseClient`); `actions.ts` só valida o formulário e chama o serviço. `works/queries.ts` concentra leituras de página (`loadWorkData`, com `notFound()`).
=======
   - `src/modules/<dominio>/`: Lógica de domínio segregada (um diretório por domínio; ver `src/modules/`). Regras de negócio em `service.ts` (funções sobre um `SupabaseClient`); `actions.ts` só valida o formulário e chama o serviço.
>>>>>>> 635a2d19f3e1bd026633ded014f036e7c4af5a0b
   - `actions.ts`: Server Actions (`"use server"`). Toda entrada DEVE ser validada com Zod antes de qualquer query ou mutação.
   - Componentes interativos recebem `"use client"` estrito e ficam isolados dos Server Components que realizam data fetching.
2. **Banco & RLS**:
   - Toda tabela pública DEVE ter Row Level Security (RLS) habilitada.
   - Segredos de sistema ou configurações internas residem em schemas protegidos como `app_private`.
   - Funções `SECURITY DEFINER` devem fixar explicitamente o `search_path`.
3. **Segurança**:
   - Segredos (chaves privadas, tokens) nunca recebem prefixo `NEXT_PUBLIC_` e são acessíveis apenas em tempo de execução no servidor (`server-only`).
   - Cookies de autenticação usam `secure: true` e `sameSite: "lax"` em produção.
   - Rotas de redirecionamento pós-auth devem usar `safeNextPath` para evitar open redirects.
4. **Git & Deploy**:
   - Commits e pushes diretos na `main` são bloqueados por hooks (`.githooks/`).
<<<<<<< HEAD
   - O fluxo oficial é: branch -> PR -> `bash scripts/merge-sem-actions.sh <pr>`. No GitHub, a `main` só aceita PR com squash.
   - Migrations em produção: só pelo dono, na ordem de `docs/operations/deploy.md#migrations-em-produção`, antes da imagem.
=======
   - O fluxo oficial é: branch -> PR -> `bash scripts/merge-sem-actions.sh <pr>`.
   - PR que toca `supabase/` só recebe `--banco-conferido` depois de `test:db`, `test:integration` e `test:e2e` verdes com o código da PR.
>>>>>>> 635a2d19f3e1bd026633ded014f036e7c4af5a0b
