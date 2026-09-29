# Construlink — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar uma aplicação pessoal de gestão de obra nas fases 0 a 5, utilizável diariamente, com finanças corretas e rastreáveis.

**Architecture:** Monólito modular Next.js e Supabase independente. PostgreSQL concentra transações financeiras, RLS e auditoria; módulos de compras, profissionais, progresso e documentos reutilizam os livros com integração por eventos tipados. IA e índices públicos são auxiliares e jamais registram fatos automaticamente.

**Tech Stack:** Next.js App Router, React, TypeScript strict, Tailwind, shadcn/ui, Lucide, Supabase PostgreSQL/Auth/Storage, Zod, React Hook Form, Recharts, Vitest, pgTAP, Playwright, Docker e EasyPanel.

**Spec:** [Arquitetura, modelo de dados e política financeira](../specs/2026-09-28-construlink-design.md).

## Global Constraints

- “Criar projeto, repositório, configuração e infraestrutura independentes do Nallon.”
- “Não modificar outros projetos existentes.”
- “Não inventar medidas, custos, quantitativos ou especificações técnicas não fornecidos.”
- “Não utilizar números de ponto flutuante para dinheiro.”
- “Operações que alteram saldos relacionados devem ser transacionais.”
- “Não permitir exclusão silenciosa de registros financeiros relevantes.”
- “Não usar dados financeiros fictícios em produção.”
- “Não implementar integrações avançadas na primeira fase.”
- “Não considerar a aplicação concluída apenas porque compila.”
- Sem contratação de infraestrutura ou publicação enquanto destino, acesso e custos não estiverem definidos.
- Este documento planeja a implementação; checkboxes ainda vazios não representam trabalho executado.

## Review Focus

1. Reenvio após timeout e pagamentos simultâneos: exatamente um efeito por comando, sem liquidar acima do saldo. T07/T08.
2. Dinheiro fracionário e meses curtos: preservar cada centavo e vencimentos civis. T02/T06.
3. Devolução de parcela paga e crédito já utilizado: não fabricar caixa ou permitir duplo reembolso. T09.
4. Totais acima de 1.000 registros e joins multiplicadores: mesmos totais no dashboard, detalhes e exportação. T11/T13.
5. Mudança de usuário, obra ou conta durante operação: impedir acesso cruzado em RPC, REST, anexos e cache. T03/T04/T10/T14.

## Entrega e ordem

| Fase | Tarefas | Saída verificável |
|---|---|---|
| 0 | T01–T05 | Projeto executável, contratos financeiros testáveis, banco protegido, login, obra e design system |
| 1 | T06–T16 | Orçamento, núcleo financeiro, comprovantes, indicadores, exportação e publicação validada |
| 2 | T17–T18 | Compras/cotações, fornecedores, profissionais, contratos, medições e liquidações corretas |
| 3 | T19–T20 | Progresso físico, diário, ocorrências, fotografias e biblioteca documental versionada |
| 4 | T21–T22 | Relatórios PDF/XLSX completos, instalação PWA responsiva e otimizações medidas |
| 5 | T23–T24 | SINAPI/CUB versionados e assistente IA opcional com revisão explícita |
| Liberação final | T25 | Regressão integral, backup/restauração, documentação e produção quando destinos forem autorizados |

Dependências: T01 → T02 → T03 → T04; T05 após T01. T06 após T03/T04. T07 após T02/T03/T06. T08 → T09 dependem de T07. T10 após T03/T04/T07. T11 após T08/T09. T12 integra T05–T11. T13 após T11. T14 integra T12/T13. T15 após T14. T16 (fase 1) fecha T15 e valida produção se o alvo existir. T17/T18 reutilizam T07–T13 e são independentes entre si após interface de `counterparties` definida; T19/T20 são independentes após Storage privado estável; T21 depende de T11/T12/T17/T18/T19/T20; T22 depende de T12/T20; T23/T24 dependem de T06/T11, são independentes e não podem alterar livros; T25 depende de T16–T24.

Não estimar calendário sem medir a primeira fatia e conhecer disponibilidade. Prioridade máxima é correção financeira e segurança; refinamento visual não substitui esses gates.

## Método de execução

Usar `subagent-driven-development` conforme solicitado quando a implementação for iniciada. Um responsável por tarefa, revisão do requisito e revisão técnica antes de avançar. Cada worker recebe a especificação, o contrato de entrada/saída e a propriedade explícita dos arquivos; deve preservar mudanças de outros workers.

Paralelismo permitido: T05 visual enquanto T02/T03 tratam domínio/banco; T10 anexos e T11 agregações após contrato financeiro estabilizado, desde que migrations tenham um único integrador. T08/T09 não são independentes. Não paralelizar schema, tipos gerados, lockfile ou núcleo financeiro. Revisão do plano atual é feita localmente, sem iniciar workers de implementação.

Cada tarefa: criar teste que expresse comportamento; executar e verificar falha pertinente; implementar o mínimo; verificar passagem; revisar diff; commit somente dos arquivos da tarefa. Testes dependentes de Docker/credenciais indisponíveis recebem status BLOQUEADO, nunca PASSOU.

## Contratos compartilhados

`Money` é string inteira em centavos na API e `bigint` nas funções puras. Todo comando financeiro inclui `version: 1`, `type`, `occurredOn` e `expectedVersion` quando altera agregado existente. A identidade do usuário vem da sessão, nunca do payload. Tipos específicos e erros estão na especificação; o schema SQL deve recusar campos desconhecidos onde puderem mudar semântica.

```ts
type Money = string;
type CommandResult = {
  eventId: string;
  aggregateId: string;
  aggregateVersion: number;
};
type FinancialSummary = {
  recognized: Money;
  paid: Money;
  payable: Money;
  cash: Money;
  remainingCommitment: Money;
  availableSupplierCredit: Money;
  estimatedFinal: Money | null;
  forecastStatus: 'complete' | 'partial' | 'stale';
};
```

Criar em T03 o helper de integração `createScenario()` em `tests/helpers/scenario.ts`, exclusivamente para Supabase local. Retorna IDs `workId`, `accountId`, `counterpartyId`, `scopeItemId` e métodos `command(key, payload): Promise<CommandResult>`, `summary(): Promise<FinancialSummary>`, `dispose(): Promise<void>`. O helper cria usuário fictício via admin local, mas comandos e consultas usam sessão authenticated real. Testes com `try/finally` ou `afterEach` sempre limpam o projeto local. `summary` começa disponível quando T11 é implementada; até lá testes consultam efeitos específicos e asserções pgTAP. Nunca usar mocks como prova de RLS ou transações.

## Task 1: Fundação reproduzível

**Responsável/arquivos:** `package.json`, `package-lock.json`, `tsconfig.json`, `next.config.ts`, `eslint.config.mjs`, `vitest.config.ts`, `playwright.config.ts`, `.gitignore`, `.env.example`, `.github/workflows/ci.yml`, `src/app/layout.tsx`, `README.md`, `tests/unit/environment.test.ts`.

**Entrada:** repositório vazio inspecionado. **Saída:** Next.js independente e scripts reproduzíveis. Nenhum remoto herdado.

- [ ] Conferir cwd e `git status`, criar branch `codex/construlink-mvp`, sem alterar branch de outro projeto. Verificar documentação atual e fixar versões compatíveis, inclusive runtime Docker; manter registro em README.
- [ ] Criar teste de leitura estrita de configuração: URL Supabase inválida falha; variáveis secretas não integram objeto público.
- [ ] Criar projeto Next com App Router e `src/`, TypeScript strict e Tailwind; instalar dependências da stack com lockfile. Separar `server-only` de código público.
- [ ] Definir scripts abaixo, com integração local separada da suíte pura:

```json
{
  "dev": "next dev",
  "build": "next build",
  "start": "next start",
  "lint": "eslint .",
  "typecheck": "tsc --noEmit",
  "test:unit": "vitest run tests/unit",
  "test:integration": "vitest run tests/integration",
  "test:db": "supabase test db",
  "test:e2e": "playwright test"
}
```

- [ ] CI roda instalação imutável, lint, tipos, unitários, E2E e build. Os jobs de banco/integração ficam guardados só até T03 criar Supabase local e harness; T03 deve remover a condição e exigir os gates de banco/integração para liberar as fases 0/1. Nenhum dado financeiro vai no CI compartilhado; usar só fixtures efêmeras. Smoke inicial cobre configuração explícita controlada, sem segredo.
- [ ] Executar `npm run lint`, `npm run typecheck`, `npm run test:unit`, `npm run build`; registrar versões/saídas e commit `chore: initialize Construlink application`.

## Task 2: Dinheiro, datas e oráculos financeiros

**Arquivos:** `src/lib/money.ts`, `src/lib/dates.ts`, `src/modules/finance/types.ts`, `src/modules/finance/schemas.ts`, `tests/unit/money.test.ts`, `tests/unit/dates.test.ts`, `docs/finance/policy.md`.

**Entrada:** F01–F16. **Saída:** `parseBRL(text): bigint`, `splitInstallments(total, count): bigint[]`, `monthlyDueDates(firstISO, count): string[]`, `DecimalQuantity` e schema `numeric(18,6)`; Money e schemas compartilhados.

- [ ] Criar estes testes e executar `npm run test:unit -- tests/unit/money.test.ts` antes de implementar:

```ts
expect(parseBRL('1.234,56')).toBe(123456n);
expect(splitInstallments(100n, 3)).toEqual([34n, 33n, 33n]);
expect(() => parseBRL('NaN')).toThrow();
expect(monthlyDueDates('2027-01-31', 3))
  .toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
```

- [ ] Implementar parsing por grupos decimais, sem `Number` intermediário. Rejeitar campos ambíguos, mais de duas casas para valor monetário final, overflow e parcela não positiva. Bloquear texto BRL bruto acima de 128 caracteres e centavos canônicos acima de 20 caracteres antes de converter com `BigInt`. Preço unitário e quantidade são texto decimal validado em escala até seis casas/precisão 18 e no máximo 12 inteiras; quantidade de entrada é estritamente positiva.
- [ ] Implementar partilha com quociente/resto inteiro e calendário civil; rejeitar ano ISO zero por incompatibilidade com PostgreSQL. `splitInstallments` rejeita totais fora do int64 positivo. Bloquear `count` fora de 1–1200 antes de alocar arrays de parcelas/datas (limite operacional máximo de 100 anos para impedir exaustão de memória). Adicionar invariantes de soma, limites de int64, rollover de ano e exemplos de anos bissextos.
- [ ] Documentar exemplos financeiros da especificação, distinguindo estorno, devolução, desconto e adiantamento; copiar política sem inventar valores reais.
- [ ] Rodar unitários, revisar entradas BRL e commit `feat: define exact money and financial contracts`.

## Task 3: Schema, migrations, RLS e harness local

**Arquivos:** `supabase/config.toml`, `supabase/migrations/`, `supabase/tests/schema.test.sql`, `supabase/tests/rls.test.sql`, `src/types/database.generated.ts`, `tests/helpers/scenario.ts`, `tests/integration/isolation.test.ts`.

**Entrada:** entidades e política da especificação. **Saída:** banco local recriável, RLS/grants, índices, fixtures e tipos reais.

- [ ] Descobrir comandos efetivos com `supabase --help`, `supabase migration --help` e `supabase test --help`. Escolher project_id e portas locais exclusivos; não usar projeto remoto vinculado a outro repo.
- [ ] Criar migrations com `supabase migration new <nome>` usando estes nomes lógicos, em ordem: `works_and_classification`, `budget_and_scope`, `financial_books`, `financial_commands`, `private_documents`, `dashboard_exports`. Os timestamps reais serão gerados pela CLI; não inventar histórico aplicado.
- [ ] Criar testes que falham sem tabelas/políticas: anon sem acesso; usuário B sem leitura/escrita/RPC sobre A; FK entre obras rejeitada; alteração de owner e exclusão financeira rejeitadas.
- [ ] Implementar entidades, constraints e índices da especificação. Exemplo estrutural a repetir nos relacionamentos, usando entidades reais:

```sql
alter table public.operation_items
  add constraint operation_items_work_id_id_key unique (work_id, id);
alter table public.recognition_effects
  add constraint recognition_effects_item_fk
  foreign key (work_id, operation_item_id)
  references public.operation_items(work_id, id) on delete restrict;
```

- [ ] Criar RLS em toda tabela exposta; grants mínimos por operação. Tabelas financeiras: sem INSERT/UPDATE/DELETE para authenticated; RPC privilegiada dedicada, sem bypass genérico. Auditar assinatura, search_path, role e EXECUTE de cada função.
- [ ] Criar helper local com bloqueio explícito quando URL não for loopback/projeto efêmero permitido. Preparar fixtures sem produção, sem seed automático de dinheiro no deploy.
- [ ] Recriar banco somente local descartável, executar `npm run test:db` e `npm run test:integration`, gerar tipos pela CLI, verificar diff, remover do workflow CI os guards introduzidos por T01 e tornar banco/integração gates obrigatórios; provar CI sem config incompleta e commit `feat: add isolated financial schema and RLS`.

**Gate:** se policies só funcionarem com service_role, a tarefa falha.

## Task 4: Autenticação, primeira obra e classificações

**Arquivos:** `src/lib/supabase/server.ts`, `src/lib/supabase/client.ts`, `src/modules/auth/`, `src/modules/works/`, rotas de autenticação, `src/app/(private)/layout.tsx`, rotas `obras`/`configuracoes`, `e2e/onboarding.spec.ts`.

**Entrada:** schema com owner. **Saída:** login/logout/recuperação, obra editável, etapas/categorias/ambientes e seleção de obra.

- [ ] Escrever E2E sem sessão: rota privada redireciona; após login, cadastrar primeira obra e recarregar preserva os dados.
- [ ] Configurar Supabase SSR conforme documentação da versão fixada, validar sessão no servidor e parametrizar URLs de recuperação para local/staging/produção. Fechar signup público.
- [ ] Implementar cadastro com configuração residencial sugerida editável; nenhum preço ou metragem de cômodo preenchidos. Editar etapas, categorias e ambientes; arquivar itens vinculados.
- [ ] Cobrir diretamente API e UI com segundo usuário e segunda obra. Verificação visual mínima:

```ts
await expect(page.getByRole('heading', { name: 'Sua primeira obra' })).toBeVisible();
await page.getByLabel('Nome da obra').fill('Obra de teste');
await page.getByRole('button', { name: 'Criar obra' }).click();
await page.reload();
await expect(page.getByRole('heading', { name: 'Obra de teste', exact: true })).toBeVisible();
```

- [ ] Testar recuperação com e-mail local capturado, expiração de sessão e tentativa de reutilizar cache após logout/login de outro usuário. Rodar Playwright, integração e commit `feat: add private onboarding and work setup`.

## Task 5: Design system e navegação

**Arquivos:** `src/app/globals.css`, `src/components/ui/`, `src/components/layout/`, `docs/design/system.md`, `e2e/accessibility.spec.ts`.

**Entrada:** direção visual da especificação. **Saída:** tokens light/dark, shell e componentes de formulário/tabela/feedback utilizáveis.

- [ ] Criar cenários visuais para 360/390/768/1440 px e ambos os temas. Testar menu por teclado, foco ao abrir/fechar drawer e zoom 200%.
- [ ] Implementar tokens semânticos e componentes shadcn adaptados, sem criar páginas de módulos futuros. Ação “Registrar despesa” fica no dashboard quando T12 a conectar.
- [ ] Implementar labels, mensagens de erro, estados vazios, skeletons, tipografia numérica e movimento reduzido. Teste base:

```ts
await page.keyboard.press('Tab');
await expect(page.getByRole('link', { name: 'Ir para conteúdo' })).toBeFocused();
await page.emulateMedia({ reducedMotion: 'reduce' });
```

- [ ] Inspecionar screenshots renderizadas e medir contraste; registrar problemas encontrados/corrigidos. Automação sem inspeção não comprova direção premium.
- [ ] Rodar Playwright visual/acessibilidade e commit `feat: establish Construlink design system`.

## Task 6: Orçamento inicial, versões e estimativa restante

**Arquivos:** `src/modules/budget/`, `src/app/(private)/obras/[obraId]/orcamento/page.tsx`, `supabase/tests/budget.test.sql`, `tests/integration/budget.test.ts`, `e2e/budget.spec.ts`, migration gerada `budget_commands`.

**Entrada:** scope_items e versões. **Saída:** `publish_budget(workId, draftId, expectedVersion)` e `publish_forecast(workId, draftId)` transacionais, baseline preservada.

- [ ] Testar orçamento ausente versus zero explícito, quantidade decimal, item com preço unitário fracionário e duas publicações concorrentes.
- [ ] Implementar rascunho, linhas, unidade, material/mão de obra/serviço, classificação e publicação. Publicar primeira versão fixa baseline; alterações posteriores criam versão com motivo. Exemplo pgTAP do contrato após fixture de orçamento:

```sql
select is((select count(*) from public.budget_versions
  where work_id = current_setting('test.work_id')::uuid
    and is_initial), 1::bigint, 'one immutable baseline');
```

- [ ] Criar revisão manual de U por item de escopo, com cobertura e data; vincular compromisso a item sem consumir U por preço automaticamente. Mudança posterior invalida projeção anterior.
- [ ] Testar que revisão de orçamento não altera efeitos financeiros, e que reclassificar preserva leitura histórica. Rodar banco/integração/E2E e commit `feat: add versioned budgets and cost forecasts`.

## Task 7: Motor transacional, compromisso e reconhecimento

**Arquivos:** `src/modules/finance/{schemas,commands,types}.ts`, implementação SQL privada e wrapper público em migration `commitment_commands`, `supabase/tests/commitment.test.sql`, `tests/integration/commands.test.ts`.

**Entrada:** contratos, classificações e orçamento. **Saída:** `execute_financial_command` com `confirm_commitment`, `create_obligation`, `recognize` e base auditável.

- [ ] Criar testes RED para obrigação de 1.000.000 centavos em duas parcelas, custo inicial zero, reconhecimento integral e parcial. Assumir quantidade 10, preço 100000 centavos por unidade exclusivamente na fixture.
- [ ] Implementar dispatcher estático, autenticação, lock da obra, idempotência, validation SQL, inserts de efeitos e auditoria na mesma transação. Command JSON de referência:

```json
{
  "version": 1,
  "type": "confirm_commitment",
  "occurredOn": "2026-09-28",
  "counterpartyId": "00000000-0000-4000-8000-000000000001",
  "items": [{
    "scopeItemId": "00000000-0000-4000-8000-000000000002",
    "quantity": "10",
    "unitPrice": "1000.000000"
  }]
}
```

IDs exemplificam formato; testes usam IDs efetivamente retornados por `createScenario`. `recognize` recebe `operationId`, `expectedVersion` e `items: [{operationItemId, quantity}]`; valor reconhecido deriva do saldo do item, não de valor livre enviado pelo navegador. `create_obligation` recebe origem, credor e `installments: [{dueOn, amount}]`, validando total e origem.

- [ ] Provar que repetir chave/payload retorna mesmo eventId e mantém contagem dos efeitos; chave repetida com payload diferente falha. Injetar erro antes da auditoria e verificar rollback completo.
- [ ] Receber 4/10 unidades reconhece 400000 centavos e mantém K 600000; segunda entrega não pode superar saldo. Rodar banco e integração, revisar privilégios e commit `feat: add atomic commitments and recognition`.

## Task 8: Pagamentos, caixa, aportes e financiamento

**Arquivos:** handlers financeiros e migration `payment_cash_commands`, `supabase/tests/payments.test.sql`, `tests/integration/payments.test.ts`, `tests/integration/concurrency.test.ts`, `src/modules/finance/components/account-form.tsx`.

**Entrada:** obrigações, parcelas e reconhecimentos. **Saída:** `record_expense`, `pay`, `advance`, `apply_credit`, `transfer`, `fund`, `draw_loan`, `repay_loan`.

- [ ] Testar parcelamento de R$ 10.000 reconhecido: pagar 2.000, depois 8.000; custo sempre 10.000. Testar antecipação sem recebimento: custo zero.
- [ ] `pay` recebe accountId, counterpartyId, amount e `allocations: [{installmentId, amount}]`. Bloquear excesso; separar opção explícita de adiantamento. Criar saída e alocações atomicamente.
- [ ] `record_expense` compõe compromisso, obrigação, reconhecimento opcional e pagamento numa transação, reutilizando handlers internos; nunca chamar RPCs independentes do servidor.
- [ ] Implementar crédito livre/aplicação sem segunda saída e transferência com duas pernas. `fund` registra fonte e conta; `draw_loan` cria efeito de dívida e caixa ou liquidação direta de fornecedor; `repay_loan` separa principal e encargos.
- [ ] Teste concorrente executa duas chamadas `pay` de 800000 sobre saldo 1000000 com chaves distintas. A versão concorrente pode falhar por CONFLICT ou saldo insuficiente, mas exatamente uma passa:

```ts
const settled = await Promise.allSettled([payFirst(), paySecond()]);
expect(settled.filter(x => x.status === 'fulfilled')).toHaveLength(1);
```

`payFirst`/`paySecond` são funções locais do teste que chamam a RPC com os IDs da mesma fixture e o valor acima. Verificar no banco saldo final 200000, uma saída de 800000 e custo inalterado.

- [ ] Cobrir financiamento do exemplo da especificação, aporte e transferência; conferir somas de alocações e créditos. Rodar banco/integração e commit `feat: settle obligations without duplicating costs`.

## Task 9: Correções, cancelamentos, devoluções e estornos

**Arquivos:** handlers financeiros e migration `financial_adjustments`, `supabase/tests/reversals.test.sql`, `tests/integration/reversals.test.ts`, `docs/finance/corrections.md`.

**Entrada:** operações confirmadas e pagamentos. **Saída:** `adjust`, `cancel`, `return`, `refund`, `reverse` com origem, motivo e limites reversíveis.

- [ ] Criar testes de cancelamento sem execução, cancelamento parcial, devolução paga e não paga, frete não reembolsável, desconto antes/depois de recebimento, estorno parcial e duplo estorno.
- [ ] Implementar cada operação conforme política. `return` informa linhas da aceitação, quantidades, destino substituição/encerramento e estado de crédito reclamado/aceito. `refund` usa crédito aceito disponível, accountId e amount; `reverse` exige originalEventId, amount ou linhas e reason.
- [ ] Caso determinante: após devolução aceita de 100000 sobre compra paga de 1000000, verificar custo 900000, caixa inalterado e crédito 100000. Reembolso posterior move caixa, sem novo custo.
- [ ] Impedir remover registro referenciado e editar confirmado. Correção deve apontar dependências, sem cascata silenciosa. Teste de reembolso excedente:

```ts
await expect(refundCredit('100001')).rejects.toMatchObject({ code: 'VALIDATION' });
await refundCredit('100000');
await expect(refundCredit('1')).rejects.toMatchObject({ code: 'VALIDATION' });
```

`refundCredit(amount)` é helper local que monta `refund` para crédito de 100000 e chama `scenario.command` com nova chave. Confirmar valores no banco após cada rejeição.

- [ ] Testar estorno bloqueado de crédito já consumido, lançamento retroativo e auditoria completa. Rodar banco/integração e commit `feat: preserve financial history through corrections`.

## Task 10: Comprovantes privados

**Arquivos:** `src/modules/documents/`, migration `document_policies`, `tests/integration/storage.test.ts`, `e2e/receipts.spec.ts`.

**Entrada:** evento financeiro existente e proprietário validado. **Saída:** upload privado confirmado, vínculo e leitura temporária.

- [ ] Testar usuário B tentando upload/download/URL assinada do usuário A e troca de workId no caminho. Testar arquivo falso, grande, incompleto e URL expirada.
- [ ] Implementar `reserveDocument`, `confirmDocument` e `getDocumentUrl`: reserva → upload privado → verificação → estado ready. Escopo por sessão em todas as etapas, sem caminho escolhido livremente pelo cliente.
- [ ] Validar MIME por conteúdo, limite de 15 MiB e hash; apresentar erro recuperável sem desfazer lançamento financeiro já confirmado. Anexo não é condição para contabilizar pagamento.
- [ ] Asserções de E2E após upload:

```ts
await expect(page.getByText('Comprovante anexado')).toBeVisible();
await page.reload();
await expect(page.getByRole('button', { name: 'Abrir comprovante' })).toBeVisible();
```

- [ ] Testar interrupção e nova tentativa sem duplicar vínculo; URL pública deve falhar. Rodar integração e E2E, commit `feat: store private financial receipts`.

## Task 11: Agregações financeiras e dashboard

**Arquivos:** migration `financial_summary`, `src/modules/finance/queries.ts`, `src/modules/dashboard/`, `tests/integration/summary.test.ts`, `supabase/tests/summary.test.sql`.

**Entrada:** efeitos e forecast. **Saída:** `financial_summary(workId, asOf)` retorna FinancialSummary e indicadores detalhados; consultas mensais/categorias/prazos.

- [ ] Criar fixture com 1.501 despesas de 1 centavo, múltiplas parcelas/alocações e dois usuários. Somar no SQL; assertiva após T11:

```ts
expect((await scenario.summary()).recognized).toBe('1501');
```

- [ ] Implementar agregações independentes por livro e join apenas de resultados já agrupados. Incluir escopo construção/terreno/documentação/financiamento e principal à parte. Consistência de todos os indicadores no mesmo snapshot.
- [ ] Nunca selecionar `bigint` nem `numeric(18,6)` financeiro bruto via PostgREST/JSON; criar RPC/view owner-scoped que serialize centavos e decimais como texto no SQL. Testar inteiro acima de `Number.MAX_SAFE_INTEGER` e decimal com 18 algarismos; revogar leitura bruta de colunas monetárias se necessária para impedir conversão prematura em `number`.
- [ ] Separar competência e caixa, acumulados e período; não atribuir adiantamento sem classificação às categorias de custo. Cartões explicam quando a projeção é parcial ou antiga.
- [ ] Implementar EAC R+K+U e alertas determinísticos: vencido, saldo de caixa insuficiente para próximos vencimentos e EAC acima de orçamento definido. Sem AI e sem limiar percentual inventado.
- [ ] Testar junção multiplicadora, orçamento zero/ausente, retroatividade, créditos, financiamento direto e projeção desatualizada. Rodar banco/integração e commit `feat: calculate consistent financial summaries`.

## Task 12: Fluxos financeiros completos na interface

**Arquivos:** rotas financeiro/novo/detalhe/contas-a-pagar/contas, `src/modules/finance/components/`, `src/app/(private)/obras/[obraId]/page.tsx`, `e2e/finance.spec.ts`.

**Entrada:** comandos e consultas verificados. **Saída:** registrar, pagar, receber, corrigir, filtrar e consultar histórico em mobile/desktop.

- [ ] Escrever E2E à vista, parcelado, pagamento parcial e antecipação; validar totais depois de reload e conferir o mesmo evento pela integração.
- [ ] Implementar formulário rápido e confirmação com impacto em custo/dívida/caixa. Obrigações mostram recebido/pago independentemente. Recibo opcional e pagamento parcial são operações diretas.
- [ ] Implementar filtros por competência, pagamento, vencimento, etapa, ambiente, categoria, credor e estado. Filtros em URL; datas sem deslocamento de fuso.
- [ ] Detalhe apresenta operação, parcelas, reconhecimentos, pagamentos e linha do tempo, com ações de correção que exigem motivo. Erro de conflito preserva formulário, atualiza saldo e solicita nova confirmação de valores.
- [ ] Garantir ação diretamente na tela inicial:

```ts
await page.getByRole('button', { name: 'Registrar despesa', exact: true }).click();
await expect(page.getByRole('heading', { name: 'Registrar despesa' })).toBeVisible();
```

- [ ] Inspecionar light/dark e viewports definidos; operar tudo por teclado; testar rede interrompida após commit e retry com mesma chave. Rodar E2E, commit `feat: deliver daily financial workflows`.

## Task 13: Exportação completa do MVP

**Arquivos:** `src/modules/exports/`, `src/app/api/exports/[exportId]/route.ts`, migration `export_snapshots`, `tests/integration/export.test.ts`, `e2e/export.spec.ts`.

**Entrada:** projeções confiáveis e registros auditáveis. **Saída:** CSV de listas filtradas; pacote ZIP com JSON/CSV de todos os dados da obra e manifest dos anexos. PDF/XLSX analítico fica na fase 4.

- [ ] Testar exportação com 1.501 linhas, acentos, vírgulas, quebras de linha, texto começando com `=`, `+`, `-`, `@` e tentativa de baixar exportação alheia.
- [ ] Criar snapshot consistente em transação SQL, com instante e filtros, e materializar payload privado temporário. Arquivos gerados referenciam esse snapshot; não paginar dados vivos sujeitos a alterações durante a exportação.
- [ ] JSON preserva centavos como strings e IDs; CSV pt-BR usa encoding documentado e neutraliza fórmula em campos textuais, sem alterar valores numéricos reais. Exemplo de contrato a testar:

```ts
expect(csvTextCell('=1+1')).toBe("'=1+1");
expect(csvTextCell('Concreto')).toBe('Concreto');
```

- [ ] Disponibilizar pacote separado dos objetos anexados, com manifest de hash/tamanho e erro explícito se houver objeto ausente. Links temporários não contam como cópia dos arquivos. Limpar artefatos temporários após 24 h; nunca apagar originais.
- [ ] Comparar totais e contagens do snapshot com SQL; exportação é portabilidade, não substitui backup de Auth/configuração. Rodar integração/E2E e commit `feat: export complete owner data`.

## Task 14: Matriz de aceitação e revisão integral

**Arquivos:** `e2e/acceptance.spec.ts`, `tests/integration/acceptance.test.ts`, `docs/validation/acceptance.md`.

**Entrada:** T01–T13. **Saída:** evidência por requisito, sem bugs críticos ou altos em aberto.

- [ ] Executar os 14 fluxos obrigatórios da seção de rastreabilidade abaixo em ambiente local isolado.
- [ ] Executar comandos de validação, na configuração de CI:

```text
npm ci
npm run lint
npm run typecheck
npm run test:unit
npm run test:db
npm run test:integration
npm run test:e2e
npm run build
```

- [ ] Cobrir todos os casos da matriz financeira abaixo, incluindo RLS via acesso direto, sem UI. Anotar comando, versão, ambiente, resultado e caminho da evidência; nenhum resultado inventado.
- [ ] Revisar chamadas privilegiadas, schema gerado, precisão, exposição de segredo e logs. Testar 10.000 eventos fictícios locais: meta p95 de resumo < 1 s e lista inicial < 2 s no ambiente documentado; medir, não presumir. Se falhar, analisar query plan e índices antes de cache.
- [ ] Pedir revisão independente de implementação pelo workflow escolhido, corrigir achados bloqueantes e repetir somente testes afetados mais gates exigidos. Commit `test: verify MVP financial and access guarantees`.

## Task 15: Docker, EasyPanel, backup e staging

**Arquivos:** `Dockerfile`, `.dockerignore`, `compose.yaml`, `next.config.ts`, rotas health, `scripts/backup.mjs`, `scripts/restore-check.mjs`, `docs/operations/deploy.md`, `docs/operations/backup.md`.

**Entrada:** gates locais aprovados; destinos independentes identificados. **Saída:** imagem imutável, staging validado e restauração demonstrada.

- [ ] Configurar `output: 'standalone'`; Docker multi-stage, `npm ci`, build, cópia de standalone/static/public, usuário sem root, porta 3000, imagem base fixada. Nenhum `.env`, dump ou fixture no contexto final.
- [ ] Implementar liveness sem consulta externa e readiness com verificação mínima de dependência/schema, sem vazar dados. `/api/health/ready` retorna HTTP 503 se ambiente/schema incompatível; release SHA disponível para validar versão publicada.
- [ ] Seguir [runbook de implantação](../../operations/construlink-deployment.md). Criar serviço EasyPanel e Supabase exclusivos; separar staging e produção. Nenhuma migration automática em cada boot da aplicação.
- [ ] Validar artefato local com `docker build -t construlink:local .` e `docker compose up -d`; executar smoke HTTP, login e financeiro contra banco local/efêmero explicitamente selecionado.
- [ ] Implementar backup consistente de banco + objetos e restauração em destino isolado, incluindo Auth/roles/configuração. Testar RLS, autenticação, hashes e indicadores restaurados. Guardar relatório e tempo real; meta RPO 24 h/RTO 4 h precisa de evidência.
- [ ] Publicar imagem por digest em staging, aplicar migrations revisadas, executar a suíte E2E com fixtures de staging e testar rollback de imagem. Se configuração pública embutida mudar entre ambientes, gerar imagem de produção do mesmo commit/pipeline e validar o artefato específico, conforme runbook. Commit `ops: package and validate isolated deployment`.

## Task 16: Entrada em operação e entrega

**Arquivos:** `README.md`, `docs/validation/release.md`, `docs/operations/deploy.md`, `docs/backlog.md`.

**Entrada:** staging e restauração aprovados, destino real e acesso definidos. **Saída:** produto instalado com instruções e evidência de uso real.

- [ ] Confirmar identificadores de repositório, Supabase, domínio e serviço EasyPanel. Qualquer custo novo exige decisão do proprietário; não reutilizar outros sistemas.
- [ ] Publicar a imagem de produção validada, construída do mesmo commit/pipeline homologado e com configuração pública do destino, além de migrations compatíveis, sem seed financeiro. Validar HTTPS, release SHA, readiness, login, privacidade e acesso móvel.
- [ ] Criar primeiro usuário e cadastrar obra com características fornecidas, somente após confirmar dados de operação. Primeiro lançamento financeiro deve ser real e fornecido pelo usuário; sem esse dado, validação financeira real fica NÃO TESTADA, não substituída por dinheiro fictício.
- [ ] Observar primeiro registro legítimo, reload, saldo, histórico, comprovante e exportação. Confrontar com o comprovante informado; corrigir por estorno se houve erro, nunca apagar silenciosamente.
- [ ] Entregar links para repositório, aplicação, arquitetura/ER, migrations, política financeira, testes, instalação, Docker, backup, limitações e backlog. Marcar quais verificações foram locais, staging e produção.
- [ ] Release só recebe “MVP concluído” com todos os fluxos funcionais, saldos corretos, auditoria preservada, backup restaurável e nenhum bloqueador conhecido. Sem acesso/dados reais, entregar “MVP validado em staging; produção pendente”.

## Task 17: Cotações, fornecedores, pedidos e entregas

**Arquivos:** `src/modules/purchasing/`, migrations `supplier_quotes_orders`, RLS/pgTAP da fase, rotas fornecedor/cotação/pedido, `tests/integration/purchasing.test.ts`, `e2e/purchasing.spec.ts`.

**Entrada:** counterparts estáveis, scope_items e comandos `confirm_commitment`/`recognize`. **Saída:** comparação, pedido vinculado, entrega parcial que reutiliza os livros e histórico.

- [ ] Testar cotação concorrente e inclusão de fornecedor de usuário adversário. Criar 2 propostas locais com preços diferentes e assertir que mera comparação produz custo, dívida e caixa iguais a zero.
- [ ] Implementar fornecedor, cotação revisionada, itens, validade, frete, descontos e forma de pagamento; rateio deve coincidir centavo a centavo e citar o algoritmo do núcleo. Não misturar desconto de cotação recusada ao custo.
- [ ] Aprovar uma cotação gera um único pedido e compromisso; repetir aprovação com mesma chave idempotente não duplica o valor. Cotação recusada permanece auditável.
- [ ] Entrega parcial exige quantidade aceita, data e responsável. `deliveries` aponta para itens e gera reconhecimento pelo comando comum; segunda confirmação da entrega falha ou retorna o mesmo evento.
- [ ] Cancelar saldo não entregue exige motivo e chama cancelamento financeiro. Devolução entregue usa `return`; não permitir deletar o pedido para apagar compromisso.
- [ ] E2E compara fornecedores, aprova uma proposta, recebe parte e verifica orçamento, custo, dívida e histórico após reload. Testar mobile e concorrência. Commit `feat: manage supplier quotes and partial deliveries`.

## Task 18: Prestadores, contratos, medições e diárias

**Arquivos:** `src/modules/professionals/`, migration `professional_contracts_measurements`, RLS/pgTAP, rotas profissionais/contratos/medições, `tests/integration/professionals.test.ts`, `e2e/professionals.spec.ts`.

**Entrada:** counterparties e núcleo financeiro. **Saída:** contrato imutável por versão, medição/diária aprovada, adiantamentos e saldos sem duplicação.

- [ ] Escrever teste para contrato de diária e contrato unitário com produção e pagamento parcial. Criar medição em rascunho e provar que não gera custo ou conta a pagar antes da aprovação.
- [ ] Implementar profissional, termos do contrato, linhas de escopo por unidade/diária/valor fixo, vigência e alterações versionadas. Somatório medido não ultrapassa saldo de escopo contratado, salvo aditivo explícito.
- [ ] Aprovar medição chama reconhecimento idempotente no livro de custos. Gerar obrigação somente de acordo com o gatilho contratual registrado; não inventar regra automática de vencimento.
- [ ] Adiantamento usa conta ou crédito do núcleo. Pagamento da medição liquida parcela já criada; não cria custo. Saldo do contrato apresenta contratado, produzido/aceito, pago, retido e restante separadamente.
- [ ] Cancelar medição aprovada usa ajuste/estorno apropriado. Preservar quem mediu/aprovou e documento relacionado.
- [ ] E2E percorre cadastro, contrato, diária/medição, aprovação, antecipação e saldo. Isolamento RLS e soma conferida por consulta SQL. Commit `feat: track professional contracts and measurements`.

## Task 19: Acompanhamento físico e diário da construção

**Arquivos:** `src/modules/progress/`, migrations `work_progress_journal`, rotas execução/diário, `tests/integration/progress.test.ts`, `e2e/progress.spec.ts`.

**Entrada:** obra, etapas e Storage privado. **Saída:** cronograma físico, progresso manual com histórico, registros diários e ocorrências; nenhum efeito financeiro implícito.

- [ ] Testar 0%, 100%, datas inválidas, alteração concorrente e histórico preservado. Assertir que atualizar etapa não altera efeitos financeiros.
- [ ] Implementar datas previstas/reais e estados não iniciada/em andamento/concluída/atrasada derivados, com data local da obra. Data real só aparece após ação explícita.
- [ ] Progresso é um valor informado 0–100 pelo proprietário, acompanhado de data/nota/autoria; edição cria revisão. Não promediar etapas sem peso informado e não derivar progresso de dinheiro gasto.
- [ ] Implementar diário com data, texto, etapa, clima/campo opcional quando fornecido, ocorrência, prioridade e resolução. Não gerar medidas/condições ambientais.
- [ ] Fotos usam fluxo privado comprovado, metadata de captura apenas se presente e descrição/etapa opcional. Sem EXIF inferido como data ou localização oficial.
- [ ] E2E cria diário e atualiza progresso em mobile, verifica a linha do tempo após reload e prova invariância do livro financeiro. Commit `feat: record physical construction progress`.

## Task 20: Biblioteca documental, fotos e garantias

**Arquivos:** `src/modules/documents/`, migration `document_versions_links`, RLS/pgTAP, UI de documentos, `tests/integration/documents.test.ts`, `e2e/documents.spec.ts`.

**Entrada:** Storage privado e vínculos de evento/operação. **Saída:** projeto/planta/contrato/nota/comprovante/foto/garantia catalogado, privado, versionado e filtrável.

- [ ] Testar conteúdo inválido, leitura sem sessão, link entre obras, substituição de versão e expiração. Confirmar que atualizar arquivo não substitui o blob comprovante referenciado por evento passado.
- [ ] Implementar categoria, obra, etapa, ambiente, datas e partes relacionadas; tags e filtros acessíveis em mobile.
- [ ] Revisão cria novo `document_revision` com hash próprio, autor, motivo e timestamp. Revisão anterior permanece recuperável conforme política de retenção.
- [ ] Garantia registra item/produto, emissor, início/fim e link documental; aviso aparece dentro do app em janela configurável, sem e-mail externo pressuposto.
- [ ] Fotos e anexos têm limite e MIME alinhados com tarefa 10; preservar privacidade e remover metadado EXIF somente via decisão informada ao usuário.
- [ ] Rodar testes adversariais Storage/RLS, E2E light/dark e teclado. Commit `feat: catalog private project documents and warranty`.

## Task 21: Relatórios PDF/XLSX e visões analíticas

**Arquivos:** `src/modules/reports/`, migrations `report_snapshots`, rotas de relatórios/job download, templates, `tests/integration/reports.test.ts`, `e2e/reports.spec.ts`.

**Entrada:** queries do dashboard, compras, contratos, progresso e snapshot. **Saída:** relatório resumo, orçado x realizado, períodos, categorias, etapas, ambientes, contas, fornecedores e profissionais em PDF e XLSX.

- [ ] Comparar resultado tabular com consulta SQL para cada dimensão, filtro, período/fuso e valor ausente. Testar 1.501 registros para evitar limite REST.
- [ ] Materializar snapshot consistente com timestamp, filtros e template versionado; geração pode ser síncrona em amostra pequena ou job com estados pending/running/ready/error para exportação extensa.
- [ ] PDF e XLSX mostram escopo e janela temporal, moeda BRL, valores exatos, distinção entre custo e caixa e totais iguais ao snapshot. Legendas descrevem métricas.
- [ ] Neutralizar células XLSX com fórmulas externas ou texto malicioso; tratar strings e datas civis sem fórmula executável. Saídas/arquivos privados com URL temporária.
- [ ] Testar retry de job e expiração sem duplicar/reter dados indefinidamente. Playwright inicia relatório, aguarda estado e abre download. Commit `feat: export financial and construction reports`.

## Task 22: PWA sem cache financeiro offline

**Arquivos:** `src/app/manifest.ts`, `src/app/sw.ts` ou solução de service worker mantida, ícones de marca original, `tests/unit/pwa.test.ts`, `e2e/pwa.spec.ts`.

**Entrada:** aplicação mobile testada. **Saída:** app instalável que abre shell; transações e documentos exigem rede.

- [ ] Escrever teste de manifest e service worker: URL privada não entra em CacheStorage, API autenticada não é respondida do cache, logout limpa cache autorizado.
- [ ] Criar ícones SVG mestre e PNG por ferramenta/recurso versionado; nome e visual independentes da referência. Definir cores theme/background consistentes com tokens.
- [ ] Configurar worker de shell mínimo e fallback offline que avisa indisponibilidade sem mostrar cópia antiga de valores/dados. Bypass total de `/api/*`, `/financeiro/*`, Storage e documentos.
- [ ] Oferecer instalação quando browser dá suporte; UX não afirma que iOS/desktop oferecem o mesmo prompt nativo.
- [ ] Playwright simula offline após autenticação e prova que nenhuma transação ou informação financeira privada é mostrada/cacheada. Conferir Lighthouse/browser em instalação permitida; declarar limitações do ambiente. Commit `feat: add privacy-safe installable PWA shell`.

## Task 23: Importação versionada de SINAPI e CUB

**Arquivos:** `src/modules/reference-prices/`, migration `reference_datasets`, `scripts/import-reference-dataset.mjs`, UI de importação/consulta, `tests/integration/reference-prices.test.ts`, documentação da fonte/licença.

**Entrada:** pesquisa de documentação oficial corrente, CSV/arquivo oficial realmente acessível e licença ou termos permitidos. **Saída:** catálogo consultável com competência, região/unidade e procedência, sem alterar orçamento publicado.

- [ ] Identificar publicações oficiales atualizadas da Caixa/SINAPI e fonte oficial CUB autorizada. Registrar URL direta, data de acesso, hash, campos, forma de uso e restrições de distribuição. Se acesso/licença não forem comprovados, parar importação e reportar exatamente o bloqueio.
- [ ] Criar parser de arquivo com schema tipado, decimal exato, unidade e recusa de código/região/competência ausentes; validar encoding e linha rejeitada com número/causa, sem ignorar silenciosamente.
- [ ] Testar importação do mesmo SHA duas vezes (idempotente), revisão posterior concorrente e fonte corrompida. Consulta retorna valor/fonte/competência identificáveis.
- [ ] Guardar linha de orçamento referenciada ao dataset versionado, mas congelar preço/código/unidade na versão do orçamento. Atualização futura só sugere delta em rascunho e requer aprovação.
- [ ] Sem buscar raspagem periódica não autorizada ou dados sem licença. Se API oficial estável não existir, entregar importação repetível de arquivos oficiais e dizer isso na UI/documentação.
- [ ] Validar valores contra documento fonte e segunda leitura independente. Commit `feat: import versioned SINAPI and CUB references`.

## Task 24: Assistente de IA com consentimento e revisão

**Arquivos:** `src/modules/assistant/`, servidor de provedor, migration `assistant_requests`, `.env.example` sem valores, `tests/unit/assistant-validation.test.ts`, `tests/integration/assistant.test.ts`, `e2e/assistant.spec.ts`.

**Entrada:** orçamentos e dimensões da obra fornecidos conscientemente. **Saída:** rascunho estruturado, editável e explicável; nenhuma operação financeira automática.

- [ ] Antes do adapter, verificar API oficial atual, termos de dados/retention, localização, política de uso de conteúdo e preço vigente. Pedir segredos via env segura ou configurar provedor local; não criar consumo pago em produção sem credencial e orçamento explícitos.
- [ ] Escrever teste com saída de modelo inválida e prompt injection em texto de documento. O schema rejeita parâmetros/IDs externos e nunca chama comandos de financeiro.
- [ ] Mandar ao provedor só texto necessário, sem CPF/dados bancários/documentos anexados por padrão. UI exige confirmação antes de enviar descrição da obra; informar fornecedor selecionado.
- [ ] Validar resposta Zod, limitar token/tempo/valor conforme config server-only, registrar modelo/versão/custo reportado e descartar texto bruto conforme retenção curta documentada.
- [ ] Resposta oferece rascunho de categoria/etapa/linha estimada com referência para conferência. Requer ação humana para persistir; orçamento aprovado não é editado automaticamente.
- [ ] Testes executam com mock apenas no adapter externo; integração do domínio verifica política contra banco real e prova nenhuma mutação financeira. Se API/custo/credencial faltar, deixar IA desativada explicitamente, sem botão decorativo. Commit `feat: suggest reviewed construction inputs with AI`.

## Task 25: Regressão e liberação das fases 0–5

**Arquivos:** `docs/validation/release.md`, `docs/operations/*`, README, suite integrada e pipeline.

**Entrada:** tarefas T01–T24 revisadas. **Saída:** pacote comprovado, instalação replicável, recuperação demonstrada e relatório final por fase.

- [ ] Atualizar rastreabilidade além dos 14 fluxos MVP: cotação/entrega, medição, andamento físico, documentos/garantias, relatórios/PWA, fonte referenciada e sugestão de IA revisada.
- [ ] Executar CI completo, regressão financeira/isolamento, restaurar backups do banco+Storage e verificar documentos/relatórios no restore. Teste pode encerrar com itens BLOQUEADOS somente se a evidência de destino inacessível estiver registrada; status final precisa dizer produção indisponível.
- [ ] Rever privacidade de dados de IA, licença/reference import, service worker, signed URLs, abuse rate limits e conteúdo exportado. Corrigir severidade crítica/alta antes de liberar.
- [ ] Medir render em viewports claros/escuros e conteúdo com `prefers-reduced-motion`, teclado, contraste e estados de erro/vazio.
- [ ] Validar fase 0–5 por código, teste e build em target disponível. Se staging/EasyPanel/credenciais/custos não foram disponibilizados, concluir release testado localmente e registrar deploy/IA/SINAPI/CUB com estado exato; não declarar 100%.
- [ ] Produzir relatório de implantação com SHA, migrations, versões, comandos/saídas, ambientes, backup restore, pendências e URL final quando existir. Commit `release: complete construction management phases`.

## Rastreabilidade dos 14 fluxos MVP

| Fluxo obrigatório | Tarefa | Evidência esperada |
|---|---|---|
| 1. Autenticar | T04 | Login, logout, recuperação, sessão inválida |
| 2. Primeira obra | T04 | Persistência após reload e owner correto |
| 3. Orçamento inicial | T06 | Baseline imutável |
| 4. Criar/editar etapas | T04 | Edição e arquivamento de referência vinculada |
| 5. Categorias e ambientes | T04 | Cadastro, filtro e isolamento |
| 6. Despesa à vista | T07/T08/T12 | Custo, obrigação e caixa corretos |
| 7. Obrigação parcelada | T07/T12 | Soma exata de parcelas |
| 8. Pagamento parcial | T08/T12 | Saldo residual, custo inalterado |
| 9. Comprovante | T10 | Privado e persistente |
| 10. Contas a pagar | T11/T12 | Abertas/vencidas/quitação coerentes |
| 11. Filtrar despesas | T12 | Datas e dimensões corretas |
| 12. Indicadores | T11/T12 | SQL, cartões e detalhes equivalentes |
| 13. Histórico | T07/T09/T12 | Origem, motivo, autor e efeitos |
| 14. Exportar dados | T13 | Dados completos, precisos e privados |

## Matriz mínima de testes de aceite

| Cenário | Camada | Resultado obrigatório |
|---|---|---|
| Compra parcelada | SQL + integração + E2E | Custo 10.000 antes/depois de pagar 10.000 |
| Pagamento parcial | SQL + integração + E2E | Parcela e total a pagar reduzem somente pelo pago |
| Antecipação | SQL + integração + E2E | Caixa reduz, custo não surge antes de recebimento |
| Cancelamento | SQL + integração | Só saldo cancelável; crédito se já pago |
| Estorno | SQL + integração + E2E | Efeito inverso rastreável, sem dupla reversão |
| Registro vinculado | SQL + E2E | Exclusão bloqueada; correção/arquivamento explícitos |
| Precisão | Unitário + SQL | Um centavo preservado; decimal unitário exato |
| Orçamento | SQL + E2E | Inicial preservado, vigente revisado |
| Usuários e obras | SQL + REST/RPC + E2E | Negação de acesso e vínculo cruzado |
| Upload privado | Integração + E2E | Privacidade, expiração, conteúdo/tamanho e retry |
| Dashboard | SQL + integração | >1.000 registros, sem multiplicação por joins |
| Concorrência | Integração real | Sem sobrepagamento/dupla devolução |
| Timeout/retry | Integração + E2E | Mesmo comando, único evento |
| Financiamento | SQL + integração | Principal separado; juros custo próprio |
| Devolução/desconto | SQL + integração | Custo, crédito e caixa tratados separadamente |
| Projeção | SQL + E2E | R+K+U sem sobreposição; incompleta sinalizada |
| Datas retroativas | Unitário + SQL | Competência e registro distinguíveis |
| Exportação | Integração + E2E | Snapshot completo; sem fórmula executável em texto |
| Restauração | Operacional | Login/RLS/arquivos/totais após restore isolado |
| UI real | Playwright + inspeção | Light/dark e quatro viewports utilizáveis |

## Sequência crítica e gates de cada fase

| ID / fase | Escopo | Dependência e critério de aceite |
|---|---|---|
| Fase 0 | T01–T05 | App inicializável, ambiente local recriável, Auth, isolamento, design e first-work E2E |
| Fase 1 | T06–T16 | Todos os fluxos MVP, integridade financeira, exportação, testes de aceitação e staging quando disponível |
| Fase 2 | T17–T18 | Pedidos e medições mudam livros uma única vez; cotações simples e pagamentos testados end-to-end |
| Fase 3 | T19–T20 | Histórico físico separado do financeiro; fotos/documentos permanecem privados e versionados |
| Fase 4 | T21–T22 | Relatório comparável à SQL; worker PWA não guarda dados privados offline |
| Fase 5 | T23–T24 | Toda fonte oficial licenciada/referenciada; IA revisada e sem escrita automática ou gasto não autorizado |
| Operação | T25 | Restauração de banco+arquivos e release com evidência por target |

## Revisão crítica do plano

Revisado em 28/09/2026 contra o pedido. Ajustes incorporados:

- Comprovantes e exportação básica entram na fase 1, apesar dos módulos completos ficarem em fases posteriores.
- Compromisso simples, reconhecimento parcial e ajustes existem no núcleo do MVP; telas de compras/contratos não são pré-requisito para correção financeira.
- RLS não basta quando há RPC privilegiada: role, grants, ownership e chamadas diretas têm testes próprios.
- Estorno não representa reembolso. Pagamento cancelado sem dinheiro devolvido gera crédito, não caixa fictício.
- EAC não usa “orçamento menos gasto” como previsão automática. Cobertura e atualização do escopo restante são explícitas.
- Banco e Storage têm backups distintos, com restore integrado testado.
- Pagamento por financiador direto não fabrica movimentação nas contas do proprietário.
- Idempotência, concorrência, totais acima do limite REST e datas civis são gates, não melhorias opcionais.

**Estado em 29/09/2026:** as fases 0–5 foram implementadas e exercitadas localmente; a evidência por fluxo e as limitações estão em `docs/validation/acceptance.md`. T25 tem restore local parcial, mas continua aberto para login Auth conectado à base restaurada, ponto de corte/RPO/RTO, staging e release. O backlog verificável está em `docs/validation/backlog.md`. As caixas deste plano são o checklist original de execução e não substituem a matriz atual de aceitação.
