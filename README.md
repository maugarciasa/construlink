# Construlink

Controle pessoal de gastos de obra: registre as compras da sua obra e veja quanto gastou, por categoria e por mês. Aplicação web privada, de uso individual; o dono pode convidar alguém para acompanhar uma obra só com leitura. Este repositório é independente; não reutiliza banco, credenciais ou infraestrutura de outros projetos.

## O que faz

- **Obras:** criar, renomear, arquivar, reativar e excluir (só sem despesas).
- **Despesas:** lançamento em um formulário (data, valor, descrição, categoria, fornecedor ou profissional, observação), lista com filtro por mês e categoria, edição e exclusão.
- **Resumo:** gasto total, gasto do mês, previsto contra gasto por categoria e gasto dos últimos 12 meses.
- **Orçamento:** valor previsto por categoria.
- **Mão de obra:** pagamento a profissional é uma despesa em categoria do tipo "mão de obra".
- **Nota:** foto anexada à despesa; o botão "Ler nota" preenche o formulário por IA (opcional). Falha na leitura não impede o lançamento. A galeria "Notas" reúne as fotos da obra.
- **Parcelas e contas a pagar:** compra parcelada vira uma despesa por parcela, com vencimento; despesas em aberto podem ser marcadas como pagas.
- **Profissionais e relatórios:** acordos com profissionais, relatório por período e categoria, exportação em PDF e planilha.
- **Compartilhamento:** convite por link de uso único; o convidado só lê.
- **Áudio:** o botão "Gravar áudio" no formulário entende uma frase falada ("comprei 3 sacos de cimento por 150 reais no Depósito Central, ontem") e preenche valor, descrição, fornecedor, categoria e data para você conferir e salvar. Opcional; a transcrição usa a OpenAI.
- Autenticação Supabase, PWA e layout para celular.

## IA opcional

Sem chaves, "Ler nota" e "Gravar áudio" ficam desligados e o formulário funciona à mão. Variáveis (servidor, nunca `NEXT_PUBLIC_`):

| Variável | Para quê |
| --- | --- |
| `OPENAI_API_KEY` e `CONSTRULINK_AI_MODEL` | Provedor principal (imagem e texto). Modelo com visão e saída JSON estruturada. |
| `OPENROUTER_API_KEY` e `CONSTRULINK_OPENROUTER_MODEL` | Provedor reserva: se o principal falhar ou responder algo ilegível, tenta este. Funciona sozinho também. |
| `CONSTRULINK_TRANSCRIBE_MODEL` | Modelo de transcrição de voz (padrão `gpt-4o-mini-transcribe`). O áudio exige `OPENAI_API_KEY`. |
| `CONSTRULINK_AI_MAX_OUTPUT_TOKENS` | Limite de saída, 1 a 4096 (padrão 1024). |

Limite de 10 leituras por minuto por usuário.

## Stack e versões

- Node.js 24.x, Next.js 16, React 19, Tailwind CSS 4 e TypeScript strict. As versões exatas estão em `package.json`.
- Supabase CLI do projeto (`node_modules/.bin/supabase`); Postgres, Auth e Storage locais usam o projeto `construlink-local-20260928-a83d` e portas próprias.
- Vitest 5 e Playwright 1. Docker é necessário para o Supabase local e para os testes de banco, integração e E2E.

## Executar localmente

No PowerShell, na raiz do repositório:

```powershell
npm ci
npx supabase start --workdir .
npx supabase status --workdir .
Copy-Item .env.example .env.local
```

Copie a URL da API e a chave publicável local do `status` para `.env.local`. O Studio local fica em `http://127.0.0.1:56323`. Signup público fica desativado.

`npm run db:reset:local` recria o banco local aplicando a baseline e o `supabase/seed.sql`, que cria o usuário `dev@construlink.test` (senha no próprio seed, só para desenvolvimento local) e uma obra de exemplo. Antes de executar, confira o `project_id` em `supabase/config.toml`. Nunca aponte este comando para um projeto remoto.

```powershell
npm run dev
```

Abra `http://localhost:3000`. `NEXT_PUBLIC_*` é público e entra no bundle; segredos nunca recebem esse prefixo.

## Banco

A baseline `supabase/migrations/20261007000000_baseline_simples.sql` cria `works`, `categories`, `expenses`, `budget_items` e `receipts`, com RLS por `owner_id`, FKs compostas que impedem referência entre donos ou obras diferentes, views de totais (`security_invoker`) e o bucket privado `receipts`. Valores em centavos. As migrations seguintes acrescentam parcelas, acordos com profissionais, convites e membros (`work_invites`, `work_members`, com leitura só por `SELECT`), criação de despesa idempotente (`create_expense_once`), a cota diária de IA (`consume_ai_call`, contadores em `app_private`) e regras que o app também aplica: obra arquivada não recebe despesa e o bucket só aceita os formatos e o tamanho das notas. O papel `anon` não tem privilégio em nenhuma tabela de `public`: quem não entrou não lê nada nem pela API. Testes pgTAP em `supabase/tests/`, inclusive um de catálogo que fixa os privilégios e o `search_path` das funções `SECURITY DEFINER`.

## Verificação

```powershell
npm run lint
npm run typecheck
npm run test:unit
npm run test:db
npm run test:integration
$env:CONSTRULINK_E2E_CONFIG = 'valid'; npm run test:e2e
npm run build
npm run test:navigation
```

`test:navigation` sobe um Supabase descartável próprio (portas 574xx) e é opcional. O E2E sem `CONSTRULINK_E2E_CONFIG=valid` roda só o smoke e pula os cenários autenticados.

## Branch, PR e merge (sem GitHub Actions)

O GitHub Actions não é portão: `.github/workflows/ci.yml` só roda por disparo manual. O fluxo é:

1. `git switch -c <prefixo>/descricao` (`feat/`, `fix/`, `chore/`, `docs/`). Commit e push direto na `main` são bloqueados pelos hooks em `.githooks/`, ativados pelo `npm ci` via script `prepare`.
2. `git push -u origin <prefixo>/descricao`; o `pre-push` roda o typecheck quando a árvore está limpa.
3. `gh pr create --fill --base main`.
4. `gh pr merge <pr> --squash --match-head-commit <sha> --subject "<título> (#<pr>)"`. PR que toca `supabase/` exige antes conferir os tipos gerados. No GitHub, a `main` só aceita PR com squash e recusa force-push e exclusão.

Gate opcional, no lugar do passo 4: `bash scripts/merge-sem-actions.sh <numero-da-pr>` roda audit, lint, typecheck, testes unitários, build e `test:navigation` (E2E de navegação, pgTAP e integração num banco descartável) num worktree isolado no commit exato da PR, passa o gitleaks e faz squash merge preso a esse commit. PR que toca `supabase/` pede `--banco-conferido`.

## Produção

No ar em `https://construlink.nallon.com.br`. Migrations entram antes da imagem, na ordem de [deploy](docs/operations/deploy.md#migrations-em-produção); cada deploy ganha uma linha em [environment-record.md](docs/operations/environment-record.md). Runbooks em [implantação](docs/operations/construlink-deployment.md), [deploy](docs/operations/deploy.md), [backup](docs/operations/backup.md) e [PWA](docs/operations/pwa.md). O design desta versão está em [docs/superpowers/specs/2026-10-07-simplificacao-uso-pessoal-design.md](docs/superpowers/specs/2026-10-07-simplificacao-uso-pessoal-design.md).

## Licença

Distribuído sob a [licença MIT](LICENSE).
