# Construlink simples: controle pessoal de gastos de obra

Data: 2026-10-07
Status: aguardando revisão do dono

## 1. Objetivo

O Construlink hoje é uma aplicação de gestão de obra com modelo financeiro
contábil (compromisso, obrigação, reconhecimento, parcelas, alocações, contas
com saldo), orçamento versionado, compras com cotação e entrega, contratos e
medições de profissionais, referências de custo, documentos, relatórios e
diário de obra. São 22 páginas, 10 módulos e 55 server actions. Lançar uma
despesa exige item de orçamento, fornecedor, parcelas e conta com saldo.

O dono usa o app sozinho, sem intenção comercial, e quer apenas registrar as
compras da própria obra e saber quanto gastou. A produção quase não tem dados;
o dono relança o que precisar à mão.

Este documento define a versão simplificada: o que fica, o que sai, o modelo
de dados novo, as telas e a ordem de execução.

## 2. Escopo

### Fica

- Obras (criar, arquivar, excluir).
- Despesas: lançamento em um formulário, lista com filtros, edição e exclusão.
- Totais: gasto por obra, por categoria e por mês.
- Orçamento simples: valor previsto por categoria, comparado ao gasto.
- Mão de obra: pagamento a profissional é uma despesa cuja categoria é do tipo
  "mão de obra". Sem contrato, medição ou aprovação.
- Comprovante: foto da nota anexada à despesa, com leitura por IA que preenche
  o formulário (scanner já existente em `src/modules/assistant`).
- Autenticação Supabase, layout, sidebar, barra inferior móvel, PWA.

### Sai

- Módulos `budget` (versionado), `finance` (contábil), `purchasing`,
  `professionals`, `progress`, `references`, `reports`, `exports`,
  `documents` (biblioteca) e `dashboard`.
- Páginas de evolução, orçamento versionado, financeiro contábil, contas,
  contas a pagar, eventos, compras, profissionais, documentos, referências e
  relatórios.
- Configuração de obra com etapas e ambientes; cadastro de obra com tipo,
  lote, ambientes e características.
- Assistente de orçamento por IA (`requestAssistantDraft`). O módulo
  `assistant` fica só com o scanner de nota e o transporte do provedor.
- Todo o esquema SQL atual (60 migrações, funções em `app_private`, triggers
  contábeis) e os testes pgTAP, Vitest e Playwright dos módulos removidos.

## 3. Modelo de dados

Esquema novo, em uma única migração baseline. Todas as tabelas no schema
`public`, com RLS habilitada e política única por tabela: o usuário
autenticado só acessa linhas cujo `owner_id = auth.uid()`. Sem funções
`SECURITY DEFINER`, sem schema `app_private`, sem triggers de regra de
negócio. Valores monetários em centavos (`bigint`). Identificadores `uuid`.
Timestamps `timestamptz` com `created_at` e `updated_at` (trigger genérico
`set_updated_at`).

### `works`

| Coluna | Tipo | Notas |
| --- | --- | --- |
| id | uuid | PK |
| owner_id | uuid | FK `auth.users`, obrigatório |
| name | text | obrigatório |
| status | text | `active` ou `archived`, padrão `active` |
| created_at, updated_at | timestamptz | |

### `categories`

| Coluna | Tipo | Notas |
| --- | --- | --- |
| id | uuid | PK |
| owner_id | uuid | |
| work_id | uuid | FK `works`, `on delete cascade` |
| name | text | único por obra |
| kind | text | `material`, `labor` ou `other` |
| position | int | ordem de exibição |

Padrões criados junto com a obra: Materiais (material), Mão de obra (labor),
Serviços (other), Documentação (other), Outros (other).

### `expenses`

| Coluna | Tipo | Notas |
| --- | --- | --- |
| id | uuid | PK |
| owner_id | uuid | |
| work_id | uuid | FK `works`, cascade |
| category_id | uuid | FK `categories`, `on delete restrict` |
| occurred_on | date | obrigatório, padrão hoje |
| amount_cents | bigint | > 0 |
| description | text | obrigatório |
| counterparty | text | fornecedor ou profissional, livre, opcional |
| notes | text | opcional |
| created_at, updated_at | timestamptz | |

Índices: `(work_id, occurred_on desc)` e `(work_id, category_id)`.

### `budget_items`

| Coluna | Tipo | Notas |
| --- | --- | --- |
| id | uuid | PK |
| owner_id | uuid | |
| work_id | uuid | FK `works`, cascade |
| category_id | uuid | FK `categories`, cascade |
| planned_cents | bigint | >= 0 |

Único por `(work_id, category_id)`.

### `receipts`

| Coluna | Tipo | Notas |
| --- | --- | --- |
| id | uuid | PK |
| owner_id | uuid | |
| expense_id | uuid | FK `expenses`, cascade |
| storage_path | text | caminho no bucket `receipts` |
| mime_type | text | |
| size_bytes | int | |
| created_at | timestamptz | |

Bucket `receipts` privado; política de Storage limita leitura e escrita a
objetos cujo prefixo é o `owner_id` do usuário.

### Totais

View `work_category_totals`: por `work_id` e `category_id`, soma de
`amount_cents` e `planned_cents` (join com `budget_items`). View
`work_month_totals`: por `work_id` e mês de `occurred_on`. Ambas com
`security_invoker = true`, para herdar a RLS das tabelas.

Não há tabela de fornecedores. A sugestão de fornecedor no formulário vem de
`select distinct counterparty from expenses where work_id = $1`.

## 4. Código

### Módulos

- `src/modules/works`: criar, renomear, arquivar, reativar, excluir obra;
  listar obras. Categorias padrão criadas na mesma action de criação.
- `src/modules/expenses` (novo): despesas, categorias, orçamento, totais e
  comprovantes.
- `src/modules/assistant`: só scanner de nota, transporte do provedor e
  schemas de extração. O schema de saída do scanner passa a devolver
  `counterpartyName`, `issueDate`, `totalCents` e `description` (resumo dos
  itens); o campo `suggestedScopeItemId` e a lista de itens saem.
- `src/modules/auth`: inalterado.

### Server actions (alvo: 12)

works: `createWork`, `updateWork`, `archiveWork`, `unarchiveWork`,
`deleteWork`.
expenses: `saveExpense` (cria ou edita), `deleteExpense`, `saveCategory`,
`deleteCategory`, `saveBudgetItem`, `uploadReceipt`, `scanReceipt`.

Toda action valida entrada com Zod antes de tocar o banco, como hoje.
`deleteCategory` falha com mensagem clara se houver despesa vinculada.
`deleteWork` exige a obra sem despesas; caso contrário, arquivar.

### Schemas Zod principais

- `expenseInputSchema`: `workId`, `categoryId`, `occurredOn` (data ISO),
  `amountCents` (inteiro > 0), `description` (1 a 200), `counterparty`
  (opcional, até 150), `notes` (opcional, até 500), `id` (opcional, para
  edição).
- `categoryInputSchema`: `workId`, `name`, `kind`.
- `budgetItemInputSchema`: `workId`, `categoryId`, `plannedCents` (>= 0).
- `workInputSchema`: `name`.

## 5. Telas e navegação

### Fora da obra

- `/entrar`, `/recuperar-senha`, `/atualizar-senha`: inalteradas.
- `/obras`: lista de obras ativas com gasto total; arquivadas em seção
  recolhida. Botão "Nova obra" abre um diálogo com só o nome.

### Dentro da obra (`/obras/[workId]`)

Sidebar com 4 links: Resumo, Despesas, Orçamento, Categorias. Barra inferior
móvel: Resumo, Despesas, botão central "Nova despesa", Orçamento, Mais.

- **Resumo** (`/obras/[workId]`): gasto total, gasto no mês atual, tabela
  previsto vs gasto por categoria com barra de progresso, gasto por mês nos
  últimos 12 meses.
- **Despesas** (`/obras/[workId]/despesas`): lista ordenada por data, filtros
  por mês e categoria, total do filtro. Cada linha abre edição. Botão "Nova
  despesa".
- **Nova despesa / editar** (`/obras/[workId]/despesas/nova` e
  `/obras/[workId]/despesas/[expenseId]`): um formulário com data (padrão
  hoje), valor, descrição, categoria (select), fornecedor ou profissional
  (texto com sugestões), observação, foto da nota (câmera ou arquivo). Botão
  "Ler nota" dispara o scanner e preenche valor, data, descrição e
  fornecedor; o usuário confere e salva. Salvar e excluir na mesma tela.
- **Orçamento** (`/obras/[workId]/orcamento`): uma linha por categoria com
  campo de valor previsto, salvo ao sair do campo. Mostra gasto e diferença.
- **Categorias** (`/obras/[workId]/categorias`): lista com nome e tipo;
  adicionar, renomear, excluir (bloqueado se houver despesa).

A tela de configurações gerais (`/configuracoes`) some; o que restava
(etapas, ambientes) não existe mais.

## 6. Scanner de nota

Fluxo: o usuário escolhe a foto no formulário. O cliente envia o arquivo para
a action `scanReceipt`, que chama o provedor já configurado e devolve os
campos extraídos. O formulário preenche os campos vazios e marca os
preenchidos pela IA para conferência. Ao salvar a despesa, a foto sobe para
o bucket `receipts` via `uploadReceipt` e a linha em `receipts` é criada.
Falha do scanner não bloqueia o lançamento: o usuário preenche à mão.

Limites atuais de tamanho e tipo de arquivo e o controle de taxa em
`src/lib/rate-limit.ts` permanecem.

## 7. Tratamento de erro

- Validação Zod devolve mensagem por campo; o formulário exibe junto ao campo.
- Erros de banco (restrição de FK, unicidade de categoria) viram mensagens
  curtas em português: "Categoria já existe", "Categoria tem despesas".
- Scanner: mensagem "Não consegui ler a nota, preencha à mão" e formulário
  continua utilizável.

## 8. Testes

- pgTAP: RLS de cada tabela (dono vê, outro usuário não vê), políticas do
  bucket, views de totais com dois cenários.
- Vitest unit: schemas Zod (casos válidos e inválidos), formatação de
  valores, agregação de totais por mês.
- Vitest integration: `saveExpense` cria e edita, `deleteCategory` bloqueia
  com despesa, `createWork` cria categorias padrão.
- Playwright: criar obra, lançar despesa e conferir no resumo; editar e
  excluir despesa; `receipt-scanner.spec.ts` adaptado ao formulário novo;
  `accessibility.spec.ts` e `pwa.spec.ts` mantidos.

Portões em cada PR: `npm run lint`, `npm run typecheck`, `npm run test:unit`,
`npm run test:db`, `npm run test:integration`, `npm run build`.

## 9. Migrações e produção

- As 60 migrações em `supabase/migrations` são apagadas e substituídas por
  uma baseline `20261007000000_baseline_simples.sql` com todo o esquema da
  seção 3.
- `supabase/seed.sql` passa a criar um usuário de teste e uma obra de
  exemplo para desenvolvimento local e E2E.
- Produção: o dono faz backup (`supabase db dump`) se quiser guardar os
  dados antigos, depois o banco é recriado com a baseline. O deploy da fase
  5 só acontece depois desse reset, feito pelo dono.

## 10. Fases de execução

Cada fase é um PR, com o app funcional ao final. Fluxo: branch, PR,
`bash scripts/merge-sem-actions.sh <pr>`.

1. **Base**: baseline SQL, seed, testes pgTAP, módulo `expenses` com
   actions, schemas e testes unitários e de integração. Páginas antigas
   continuam no repo mas deixam de compilar contra o banco novo; a fase é
   validada por testes, não pelo build completo.
2. **Telas**: obras, resumo, despesas, orçamento, categorias, navegação
   reduzida, ação rápida. Páginas antigas removidas das rotas para o build
   voltar a passar.
3. **Scanner e comprovantes**: schema de extração reduzido, action
   `scanReceipt` adaptada, upload para o bucket, E2E do scanner.
4. **Limpeza**: remoção dos módulos, componentes, testes, docs e
   dependências não usados; `README.md` reescrito; `CHANGELOG.md` com
   1.0.0.
5. **Produção**: reset do banco pelo dono, deploy, verificação manual dos
   três fluxos principais.

Fases 1 e 2 podem ser um único PR se o build quebrado entre elas for
inconveniente; a decisão fica para o plano de implementação.

## 11. Fora de escopo

- Múltiplos usuários por obra, compartilhamento, papéis.
- Parcelas, contas bancárias, saldo, fluxo de caixa.
- Exportação para planilha ou PDF.
- Migração de dados da versão atual.
