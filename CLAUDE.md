@AGENTS.md

# Construlink — Instruções e Convenções para IA

Controle pessoal de gastos de obra (versão 1.0 simplificada): obras, despesas, orçamento por categoria e foto da nota.

## Stack & Versões
Versões exatas em `package.json`; aqui só as linhas principais.
- **Node.js**: 24.x
- **Framework**: Next.js 16 (App Router, standalone output), React 19
- **Linguagem**: TypeScript 5 (strict mode)
- **Estilização**: Tailwind CSS 4
- **Banco/Auth/Storage**: Supabase Postgres 17, Supabase CLI do projeto (`node_modules/.bin/supabase`), `@supabase/ssr`
- **Testes**: Vitest (unit e integração), Playwright (E2E), pgTAP (SQL)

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
```

## Arquitetura & Convenções
1. **Estrutura Modular**:
   - `src/modules/<dominio>/`: Lógica de domínio segregada (um diretório por domínio; ver `src/modules/`). Regras de negócio em `service.ts` (funções sobre um `SupabaseClient`); `actions.ts` só valida o formulário e chama o serviço.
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
   - O fluxo oficial é: branch -> PR -> `bash scripts/merge-sem-actions.sh <pr>`.
   - PR que toca `supabase/` só recebe `--banco-conferido` depois de `test:db`, `test:integration` e `test:e2e` verdes com o código da PR.
