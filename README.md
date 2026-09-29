# Construlink

Aplicação web privada para organizar orçamento e construção residencial. Este repositório é independente; não reutiliza banco, credenciais ou infraestrutura de outros projetos.

## Stack e versões

- Node.js 24.x para desenvolvimento, CI e container.
- Next.js 16.3.6, React 19.3.0, Tailwind CSS 4.3.3 e TypeScript strict.
- Supabase CLI 2.118.0; PostgreSQL/Auth/Storage locais usam o projeto `construlink-local-20260928-a83d` e portas próprias.
- Vitest 5.0.2 e Playwright 1.63.0. Versões resolvidas estão no `package-lock.json`.
- Docker é necessário para o Supabase local e testes de banco/integração.

## Executar localmente

No PowerShell, na raiz do repositório:

```powershell
npm ci
npx supabase start --workdir .
npx supabase status --workdir .
Copy-Item .env.example .env.local
```

Confirme que o status aponta para o projeto local e copie a URL da API e a chave publicável local para `.env.local`. A aplicação usa `http://127.0.0.1:56321`; o Studio local fica em `http://127.0.0.1:56323` e o capturador de e-mail em `http://127.0.0.1:56324`. Signup público fica desativado; para uso local, crie um usuário de teste pelo Studio.

Depois, em outro terminal:

```powershell
npm run dev
```

Abra `http://localhost:3000`. `NEXT_PUBLIC_*` é público e entra no bundle. Nunca use senha de banco, secret key ou service role nessas variáveis. O app não precisa de uma chave administrativa para operações autenticadas.

`npm run db:reset:local` recria o banco local e remove os dados nele. Antes de executar, confira `supabase/config.toml`, o `project_id` local e os destinos exibidos por `supabase status`. Não aponte estes comandos para um projeto remoto.

## Verificação

```powershell
npm run lint
npm run typecheck
npm run test:unit
npm run test:db
npm run test:integration
$env:CONSTRULINK_E2E_CONFIG = 'valid'; npm run test:e2e
npm run build
```

O E2E sem `CONSTRULINK_E2E_CONFIG=valid` roda apenas o smoke sem configuração e pula os cenários autenticados. A configuração `valid` é apenas para os testes locais controlados; ela não configura uma instalação ou produção.

## Branch, PR e merge (sem GitHub Actions)

O GitHub Actions não é portão: `.github/workflows/ci.yml` só roda por disparo manual. O fluxo é:

1. `git switch -c <prefixo>/descricao` (`feat/`, `fix/`, `chore/`, `docs/`). Commit e push direto na `main` são bloqueados pelos hooks em `.githooks/`, ativados pelo `npm install`/`npm ci` via script `prepare`.
2. `git push -u origin <prefixo>/descricao`; o `pre-push` roda o typecheck quando a árvore está limpa.
3. `gh pr create --fill --base main`.
4. `bash scripts/merge-sem-actions.sh <numero-da-pr>`: roda audit, lint, typecheck, testes unitários e build num worktree isolado no commit exato da PR, passa o gitleaks no intervalo da PR e faz squash merge preso a esse commit. PR que toca `supabase/` exige antes `npm run test:db`, `npm run test:integration` e o E2E autenticado com o Supabase local, e então `--banco-conferido`.

`git commit --no-verify` e `git push --no-verify` existem como escape; o script de merge continua cobrando o portão.

## Estado de implementação

A aplicação local cobre as fases 0–5 descritas no plano, incluindo controle financeiro diário, compras, profissionais, progresso, documentos privados, relatórios, PWA, importação manual de referências e assistente opcional. Testes unitários, SQL, integração e E2E passaram no ambiente local isolado. Ela não foi publicada; staging, release remoto e restore integral continuam sem comprovação.

O plano, decisões, invariantes, critérios e limitações estão em [plano de implementação](docs/superpowers/plans/2026-09-28-construlink-implementation.md), [especificação](docs/superpowers/specs/2026-09-28-construlink-design.md) e [política financeira](docs/finance/policy.md). Consulte também [registro de validação e implantação](docs/validation/release.md), [matriz de aceitação](docs/validation/acceptance.md), [backlog residual priorizado](docs/validation/backlog.md), [runbook de implantação](docs/operations/construlink-deployment.md), [backup e restauração](docs/operations/backup.md), [importação SINAPI/CUB](docs/references/imports.md) e [política da assistente](docs/assistant/policy.md).
