@AGENTS.md

# Construlink — Instruções e Convenções para IA

Controle pessoal de gastos de obra: obras, despesas (com parcelas ou pagamentos parciais), orçamento por categoria, foto da nota com leitura por IA, profissionais, relatórios e compartilhamento só-leitura por convite. Produção no ar em `https://construlink.nallon.com.br`.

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
npm run test:coverage:all # unit + integração com pisos de cobertura (Supabase local ligado)
CONSTRULINK_E2E_CONFIG=valid npm run test:e2e # Playwright autenticado
npm run test:navigation  # opcional: Supabase descartável, E2E de navegação, pgTAP e integração
npm run build         # Next.js build
```

## Arquitetura & Convenções
1. **Estrutura Modular**:
   - `src/modules/<dominio>/`: Lógica de domínio segregada (um diretório por domínio; ver `src/modules/`). Regras de negócio em `service.ts` (funções sobre um `SupabaseClient`); `actions.ts` valida o formulário e chama o serviço (em `sharing` e `transparency` o Zod fica no `service.ts`). `works/queries.ts` concentra leituras de página (`loadWorkData`, com `notFound()`).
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
4. **Versionamento & Git**:
   - SemVer (`vMAJOR.MINOR.PATCH`) com o campo `version` do `package.json` como fonte única da verdade; ninguém o edita à mão.
   - Conventional Commits via `scripts/versao.mjs`: `feat:` sobe minor, qualquer outro tipo sobe patch, e `!` ou `BREAKING CHANGE:` sobem major (decisão do dono).
   - Comandos de versão: `npm run versao:validar -- "<msg>"` e `npm run versao:bump -- "<msg>"`.
   - `next.config.ts` injeta `NEXT_PUBLIC_VERSAO` em build e define `deploymentId` (versão com hífens) para proteção de version skew. O código consome via `VERSAO` de `@/lib/versao`.
   - Cabeçalhos de saúde (`/api/health/*`) retornam o header `x-versao: VERSAO`.
   - Commits e pushes diretos na `main` são bloqueados por hooks (`.githooks/`).
   - O fluxo oficial é: branch -> PR -> `gh pr merge <pr> --squash --match-head-commit <sha> --subject "<título> (#<pr>)"`. Confira antes o título da PR com `npm run versao:validar`. O gate (`bash scripts/merge-sem-actions.sh <pr>`) é opcional, não exigido em nenhuma PR (decisão do dono, 2026-12-26). No GitHub, a `main` só aceita PR com squash.
   - PR que toca `supabase/` só é mesclada (ou recebe `--banco-conferido`, no gate) depois de tipos gerados sem diferença com o código da PR. A suíte `test:e2e` completa não é exigida em nenhuma PR (decisão do dono, 2026-12-26): rode só os testes de tela da área alterada.
   - Migrations e administração do Supabase de produção (`construlink`, ref `rghklwmvjolbgjpsqaiv`): o agente tem autorização permanente do dono desde 2026-10-09. Use a sessão da CLI logada (`--project-ref rghklwmvjolbgjpsqaiv`), nunca senha ou connection string, e siga a ordem de `docs/operations/deploy.md#migrations-em-produção` (dump antes, migration antes da imagem). Operação que destrói dado de produção (`db reset --linked`, apagar linhas, bucket ou projeto, `--include-seed`) continua pedindo confirmação.
