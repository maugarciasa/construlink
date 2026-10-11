# Correção da auditoria React/Next.js — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task; use `subagent-driven-development` only if that execution method is explicitly selected. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolver os quatro achados da auditoria sem alterar identidade visual, contratos de negócio ou permissões de acesso.

**Architecture:** Deduplicar fornecedores no banco com uma view `security_invoker`, mantendo o contrato do serviço. No resumo, escolher as leituras conforme o papel; no formulário, rejeitar fotos inválidas antes do trabalho desnecessário; na exportação, sobrepor leituras independentes após validar a obra. Usar o runner isolado existente para validar banco, tipos e fluxos completos.

**Tech Stack:** Next.js 16.3.8, React 19.3.0, TypeScript 5.9.3, Supabase/Postgres, Vitest 5.0.2, Playwright 1.63.0 e Node >=24 <25.

**Spec:** Especificação autocontida na seção seguinte, derivada dos quatro achados confirmados nesta conversa em 11/10/2026, sobre o commit `f1c269f`. Este documento é uma proposta de execução; o pedido atual autoriza criar o plano, não implementar ou publicar.

## Especificação e evidências

| ID | Problema confirmado | Evidência local | Resultado exigido |
|---|---|---|---|
| A1 | `listCounterparties` transfere despesas repetidas antes de deduplicar | 2.500 despesas, um nome, três consultas | Transferir nomes distintos, preservando lista completa e RLS |
| A2 | Resumo do lançador aguarda dados descartados | Se categorias ficam pendentes, `LauncherHome` não inicia despesas | Nenhuma leitura financeira/configuração descartada no caminho do lançador |
| A3 | Seleção inválida de fotos ainda processa arquivos e chama leitura | Seis arquivos: seis chamadas de compressão e um `onReady`, limite cinco | Rejeitar quantidade antes da compressão e impedir OCR de seleção inválida |
| A4 | Exportação aguarda categorias antes de consultar despesas | Consulta de despesas começa somente após liberar categorias | Categorias e despesas começam sem esperar uma pela outra |

As provas foram executadas com dependências simuladas; 27 testes existentes passaram em cinco arquivos. Não há benchmark atual de produção nem ganho em milissegundos demonstrado. Não confundir número de requisições com custo SQL: a view ainda precisa processar as linhas visíveis no banco.

## Global Constraints

- Escopo atual: somente este plano. Execução, merge, migração remota e deploy são etapas distintas.
- Preservar alterações de terceiros; conferir Git e usar worktree isolada na execução. Não executar `git reset` ou limpeza ampla.
- Antes de editar Next.js, ler os guias relevantes em `node_modules/next/dist/docs/`, conforme `AGENTS.md`.
- Consultar Jev quando novas evidências exigirem escolher outra abordagem. As decisões abaixo valem enquanto o contexto não mudar.
- Preservar autenticação, RLS, `created_by`, papéis owner/viewer/launcher e comportamento de obra arquivada.
- Não adicionar cache global de dados privados, `service_role` no app, dependências ou alterações visuais.
- Fornecedores: igualdade textual exata, nomes não nulos, ordenação final `localeCompare(..., 'pt-BR')`, sem cortar lista em 1.000 registros e sem normalizar caixa/espaços silenciosamente.
- Fotos: cinco arquivos no máximo e 15 MiB somados **após** compressão. Arquivos grandes que ficam válidos após reduzir devem continuar aceitos. PDF e fallback de compressão permanecem suportados.
- Relatórios: limite atual de 5.000 despesas, filtros, ordem estável, valores e formatos PDF/XLSX preservados.
- Somente banco descartável exclusivo para fixtures/reset. Não resetar projeto compartilhado nem usar produção para testes.
- Gate atual: cinco testes de navegação, sem skips/retries; 30 amostras por cada uma das cinco rotas; mediana/p95 de conteúdo <=135% da referência; feedback p95 <=100 ms. Não aumentar baseline para acomodar regressão.
- Não usar `scripts/merge-sem-actions.sh` como simples comando de teste: ele termina executando merge remoto.

## Review Focus

1. Um lançador não pode descobrir fornecedores presentes apenas nas despesas de outros usuários — coberto em A1, com controle positivo do dono.
2. Mais de 1.000 fornecedores distintos não podem desaparecer por limite do PostgREST — coberto em A1 com 1.001 nomes.
3. Remover consultas do lançador não pode liberar conteúdo de obra inacessível nem ultrapassar o orçamento de desempenho do dono — coberto em A2.
4. Seleções rápidas de arquivos, seleção vazia e imagens grandes compressíveis não podem disparar OCR antigo ou deixar o formulário preso — coberto em A3.
5. Falha de uma consulta paralela não pode produzir relatório parcial ou esconder excesso de linhas — coberto em A4.

## Decisões registradas com Jev

- Prioridade: fornecedores primeiro, pelo custo repetido na criação/edição de despesas.
- A1: view `security_invoker` com nomes distintos; descartados RPC nova e autocomplete remoto porque alterariam mais interfaces.
- A2: resolver papel primeiro somente na página de resumo; manter `loadWorkData` das demais páginas. A possível perda de sobreposição para o dono precisa ser medida.
- Validação: modo completo opt-in no runner isolado existente; evitar um segundo mecanismo manual de lock/stack.
- A3 e A4 seguem diretamente os achados: guarda antecipada e paralelização após autorização.

## Preparação da execução

- [ ] Registrar `git rev-parse HEAD`, `git status --short` e `git worktree list`. Se a base mudou, conferir novamente os quatro pontos antes de aplicar o plano.
- [ ] Reutilizar/criar worktree apropriada conforme `using-git-worktrees`; instalar dependências pelo lockfile sem atualizar versões.
- [ ] Ler `AGENTS.md`, os guias locais de fetching/Server Components e as skills Supabase antes das alterações relacionadas.
- [ ] Capturar baseline do gate de navegação do checkout de execução e guardar SHA/resultados fora do arquivo de referência. O baseline antigo da auditoria não é uma medição de desempenho.

## Task 1 — A1: nomes distintos na origem e validação isolada

**Arquivos de produto:**

- Criar migration em `supabase/migrations/`, com sufixo `work_counterparties`; o timestamp real será gerado pelo CLI durante a execução.
- Modificar `src/modules/expenses/service.ts`, função `listCounterparties`.
- Regenerar `src/types/database.generated.ts` a partir do schema isolado atualizado.
- Consumidores a preservar: `src/app/(private)/obras/[workId]/despesas/nova/page.tsx`, `src/app/(private)/obras/[workId]/despesas/[expenseId]/page.tsx` e `src/app/(private)/obras/[workId]/profissionais/page.tsx`.

**Arquivos de validação:**

- Criar `tests/integration/counterparties.test.ts` e `tests/unit/expenses-counterparties.test.ts`.
- Criar `supabase/tests/work_counterparties.test.sql`.
- Modificar `scripts/navigation-gate.mjs` para modo completo opt-in; manter o modo padrão.
- Estender `tests/unit/navigation-gate.test.ts` para o modo completo.

**Interfaces:** manter `listCounterparties(db: Db, workId: string): Promise<string[]>`. Nova relação de leitura: `public.work_counterparties(work_id uuid, counterparty text)`.

- [ ] Escrever teste de integração reproduzível usando `createScenario` de `tests/helpers/scenario.ts`. Inserir 2.500 despesas em lotes de 500, sob usuário autenticado A, e verificar a redução na própria relação; antes da migration, a consulta deve falhar por relação ausente.

```ts
const rows = Array.from({ length: 2500 }, (_, i) => ({
  owner_id: s.userA.id,
  work_id: s.workA,
  category_id: s.categoryA,
  occurred_on: '2026-10-11',
  amount_cents: 100,
  description: `Compra ${i}`,
  counterparty: 'Fornecedor único',
}));
for (let from = 0; from < rows.length; from += 500) {
  const inserted = await s.userA.client.from('expenses').insert(rows.slice(from, from + 500));
  expect(inserted.error).toBeNull();
}
const result = await s.userA.client.from('work_counterparties')
  .select('counterparty').eq('work_id', s.workA);
expect(result.error).toBeNull();
expect(result.data).toEqual([{ counterparty: 'Fornecedor único' }]);
expect(await listCounterparties(s.userA.client, s.workA)).toEqual(['Fornecedor único']);
```

Cada teste deve ter cenário próprio e cleanup em `afterEach`/`finally`; importar `listCounterparties` do serviço e os helpers de Vitest. Após gerar tipos, remover qualquer adaptação temporária usada exclusivamente para executar o teste vermelho de relação ausente.

- [ ] Adicionar casos de integração: 1.001 nomes distintos; nulos; variantes de caixa e acento; nome duplicado; lista vazia; usuário sem convite; viewer; launcher com um fornecedor próprio e outro exclusivo do dono; membro removido. Reutilizar `createInvite`/`acceptInvite` do teste `tests/integration/launcher.test.ts`; sessões reais para RLS, sem validar permissões usando cliente administrativo.
- [ ] No teste unitário, simular duas páginas de nomes e uma falha na segunda página: não devolver lista parcial; preservar o retorno atual `[]` em falha. Verificar `.from('work_counterparties')`, filtro de obra e paginação ordenada. Não exigir uma requisição quando houver mais de 1.000 nomes distintos.
- [ ] Criar migration por `supabase migration new work_counterparties`, após conferir `--help` do CLI instalado. Não reescrever migrations existentes. Conteúdo proposto:

```sql
create view public.work_counterparties
with (security_invoker = true) as
select distinct work_id, counterparty
from public.expenses
where counterparty is not null;

revoke all on public.work_counterparties from public, anon, authenticated;
grant select on public.work_counterparties to authenticated;
```

O schema deve continuar usando as políticas de `expenses`; não criar policy mais permissiva. Em pgTAP, verificar existência, `security_invoker=true`, SELECT para authenticated, ausência de privilégios para anon/PUBLIC e ausência de escrita para authenticated. Testar resultados sob papéis/sessões, não apenas metadados.

- [ ] Substituir somente a leitura de `listCounterparties`:

```ts
export async function listCounterparties(db: Db, workId: string): Promise<string[]> {
  const rows = await readAllPages((from, to) =>
    db.from('work_counterparties').select('counterparty')
      .eq('work_id', workId).order('counterparty').range(from, to),
  );
  return (rows ?? [])
    .flatMap((row) => row.counterparty === null ? [] : [row.counterparty])
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
}
```

Conferir collation determinística do banco: se DISTINCT não preservar igualdade textual exata, investigar antes de aceitar a mudança. Não adicionar índice automaticamente; medir plano/custo com fixtures de muitos lançamentos e de muitos nomes distintos, sob o papel autenticado correto.

- [ ] Acrescentar modo opt-in ao runner existente, dentro do lock e do `try/finally` já presentes:

```js
const fullValidation = process.env.CONSTRULINK_GATE_FULL === '1';
const writeTypes = process.env.CONSTRULINK_GATE_WRITE_TYPES === '1';
if (writeTypes && !fullValidation) {
  throw new Error('Writing types requires full isolated validation');
}
const excluded = ['realtime', 'studio', 'postgres-meta', 'logflare', 'vector', 'supavisor', 'imgproxy'];
if (!fullValidation) excluded.push('mailpit');
```

Usar `excluded.join(',')` no start existente. Após reset isolado e **antes do build/testes**, no modo completo chamar o CLI `gen types typescript --local --schema public --workdir scratch`, capturar stdout sem credenciais, conferir sucesso e presença de `export type Database`, normalizar whitespace como `scripts/generate-db-types.mjs`. Por padrão comparar com o arquivo versionado e falhar em divergência; somente com `CONSTRULINK_GATE_WRITE_TYPES=1` escrever o resultado nesse arquivo. Assim os tipos vêm da mesma stack que recebeu a migration, sem acionar o gerador da raiz compartilhada.

Depois do benchmark, pgTAP e integração já existentes, executar E2E completo com o ambiente isolado e sem reaproveitar o build de performance:

```js
if (fullValidation) {
  run(process.execPath, [playwright, 'test', '-c', 'playwright.config.ts', '--retries=0', '--reporter=line'], {
    env: { ...env, CONSTRULINK_NAVIGATION_BENCHMARK: '0', CONSTRULINK_E2E_REUSE_BUILD: '0' },
  });
}
```

Manter Mailpit somente nesse modo para os testes de e-mail, manter chaves de IA reais desabilitadas, preservar recusa de stack já ativa e limpeza no `finally`. Testes do runner devem demonstrar que modo padrão não gera/escreve tipos nem roda E2E completo, e que falha em qualquer fase não é anunciada como sucesso.

- [ ] Executar modo completo com escrita de tipos na primeira preparação; depois repetir somente as fases necessárias se houver falhas. Antes de fechar a branch, rodar modo completo sem escrita, para detectar drift. Usar `try/finally` em PowerShell para restaurar as variáveis de ambiente.

```powershell
$env:CONSTRULINK_GATE_FULL='1'
$env:CONSTRULINK_GATE_WRITE_TYPES='1'
try { npm run test:navigation } finally {
  Remove-Item Env:CONSTRULINK_GATE_FULL -ErrorAction SilentlyContinue
  Remove-Item Env:CONSTRULINK_GATE_WRITE_TYPES -ErrorAction SilentlyContinue
}
```

**Aceite A1:** 2.500 despesas repetidas retornam uma linha na view e um nome no serviço; mais de 1.000 nomes não truncam; matriz RLS passa; criação/edição/profissionais mantêm sugestões e livre digitação. Registrar requisições, bytes e plano SQL; não afirmar melhoria de CPU sem medição.

- [ ] Revisar diff e registrar uma unidade de commit local focada, se commits estiverem autorizados na execução. Não publicar.

## Task 2 — A2: resumo por papel sem trabalho descartado

**Arquivos:** modificar `src/app/(private)/obras/[workId]/page.tsx`; criar `tests/unit/work-summary-loading.test.ts`; estender `e2e/summary.spec.ts` e `e2e/launcher.spec.ts`. Manter `src/modules/works/queries.ts` e `src/modules/dashboard/launcher-home.tsx` como dependências sem mudança de contrato.

**Interfaces:** consumir `loadWork(workId)` que retorna `{db, work, role}`; continuar entregando `LauncherHome({db, work, accepted})` e os mesmos dados para os componentes do proprietário.

- [ ] Criar teste de página com mock de `loadWork` resolvendo launcher e stubs das seis leituras que registram chamadas. Invocar a função da página e exigir que ela retorne um elemento `LauncherHome` sem tocar em totais, contas a pagar, membros, convites ou links. Não executar o corpo de `LauncherHome` no mock da fábrica JSX; a renderização assíncrona do filho é uma etapa distinta.

```ts
expect(element.type).toBe(LauncherHome);
expect(listMembers).not.toHaveBeenCalled();
expect(listPendingInvites).not.toHaveBeenCalled();
expect(listPublicLinks).not.toHaveBeenCalled();
expect(loadPayables).not.toHaveBeenCalled();
expect(db.from).not.toHaveBeenCalled();
```

Neste teste `db` é apenas o cliente devolvido pelo mock de `loadWork`; as leituras reais de autorização são cobertas em `navigation-queries.test.ts` e integração. Acrescentar casos owner/viewer e acesso negado, controlando as promises com barreiras, sem temporizadores de desempenho em testes unitários.

- [ ] Trocar a carga inicial pela estrutura abaixo, mantendo as queries financeiras existentes literalmente dentro do ramo autorizado:

```tsx
const { db, work, role } = await loadWork(workId);
if (role === 'launcher') {
  return <LauncherHome accepted={convite === 'aceito'} db={db} work={work} />;
}
const isOwner = role === 'owner';
const [categoriesResult, monthsResult, payables, members, invites, publicLinks] = await Promise.all([
  db.from('work_category_totals').select('category_id, name, spent_cents, planned_cents, position').eq('work_id', workId).order('position'),
  db.from('work_month_totals').select('month, spent_cents, paid_cents, pending_cents').eq('work_id', workId),
  loadPayables(db, workId, today),
  isOwner ? listMembers(db, workId) : Promise.resolve(null),
  isOwner ? listPendingInvites(db, workId) : Promise.resolve(null),
  isOwner ? listPublicLinks(db, workId) : Promise.resolve(null),
]);
```

Atualizar import para `loadWork`, retirar a definição duplicada de `isOwner` e corrigir o comentário que equipara paralelismo a uma única ida ao banco. Não serializar as seis leituras entre si. Não modificar `loadWorkData` das demais páginas.

- [ ] Testar dono com totais e ajustes, viewer com totais sem ajustes, launcher com somente despesas próprias; convite aceito, obra arquivada, obra inexistente e usuário sem acesso. Falhas nos totais continuam exibindo erro, nunca zero inventado.
- [ ] Executar testes novos e `navigation-queries.test.ts`; usar o gate final para navegação/RLS. Medir owner e launcher antes/depois no mesmo build de produção, dados e latência controlada, com 30 amostras cada. O gate histórico cobre owner, não comprova launcher.

**Aceite A2:** launcher executa somente autorização e sua leitura de despesas; viewer não busca ajustes do dono. Registrar explicitamente eventual aumento de latência do owner: esta abordagem adiciona uma dependência após `loadWork`. Se ultrapassar budgets do projeto, bloquear esta entrega e consultar Jev com as medições para escolher novo desenho; não compensar mudando baseline.

- [ ] Revisar diff e registrar entrega local independente, mantendo possibilidade de retirar apenas A2 se a validação de desempenho reprovar.

## Task 3 — A3: rejeição antecipada de fotos inválidas

**Arquivos:** modificar `src/modules/expenses/use-receipt-photos.ts` e `src/modules/expenses/expense-form.tsx`; estender `tests/unit/expenses-receipt-photos.test.ts` e `e2e/receipt-scanner.spec.ts`. Não alterar qualidade/algoritmo de `shrink-photo.ts` nem o diário nesta entrega.

**Interfaces:** preservar o retorno do hook e `photosError(files: File[]): string`. O callback `onReady` permanece sem argumentos e só pode rodar para uma seleção atual, não vazia e válida após compressão.

- [ ] Reproduzir no teste do hook: seis arquivos implicam zero chamadas a `shrinkPhoto` e zero chamadas a `onReady`. Testar o fluxo real de `onPick`, não apenas a função `photosError`. Usar mocks de hooks com estado/refs persistentes para contagem, e browser para o ciclo React real; não adicionar biblioteca de testes apenas para este patch.

```ts
expect(shrinkPhoto).not.toHaveBeenCalled();
expect(onReady).not.toHaveBeenCalled();
```

No browser, selecionar seis arquivos pelo input, verificar mensagem de limite e nenhuma Server Action de OCR. Interceptar requests após terminar login/criação de obra; contar somente POST com header `next-action` no trecho sem outras ações. Não executar OCR externo real.

- [ ] Após incrementar `pick.current` e atualizar nomes, antes de `Promise.all`, adicionar a guarda; depois da compressão, bloquear callback em erro:

```ts
if (picked.length > MAX_RECEIPT_FILES) {
  setPreparingPhotos(false);
  setPhotoError(photosError(picked));
  return;
}
if (!picked.length) {
  setPreparingPhotos(false);
  return;
}
// Manter compressão, verificação current !== pick.current e DataTransfer existentes.
const error = photosError(photos);
setPreparingPhotos(false);
setPhotoError(error);
if (!error && photos.length) ready.current();
```

Não chamar `photosError(picked)` para rejeitar tamanho antes da compressão: fotos grandes podem encolher. Manter a verificação de geração antes de alterar DOM/estado após await. Em `clear()`, invalidar a geração pendente e zerar `preparingPhotos` se o teste de limpeza durante preparação demonstrar necessidade; não permitir callback tardio.

- [ ] No formulário, impedir releitura manual de seleção inválida: desabilitar o botão com `scanning || photos.preparingPhotos || Boolean(photos.photoError)` e validar os arquivos atuais no início de `readReceipt`:

```ts
const selected = Array.from(fileRef.current?.files ?? []);
if (!selected.length || photosError(selected)) return;
const file = selected[0];
```

Importar `photosError` do módulo do hook. Não usar `photos.preparingPhotos` como guarda dentro de `readReceipt`: o callback automático pode rodar antes do próximo render, ainda vendo o estado anterior. O controle de geração do hook e a validação dos arquivos atuais protegem esse caminho.

- [ ] Cobrir: cinco arquivos válidos -> uma leitura da primeira foto; seis -> nenhuma compressão/leitura; tamanho pós-compressão >15 MiB -> nenhuma leitura; original >15 MiB que reduz para dentro do limite -> aceito; PDF válido; seleção vazia; seleção A lenta substituída por B válida/inválida; leitura manual bloqueada enquanto prepara; callback usa os campos atualizados do formulário.
- [ ] Rodar `node node_modules/vitest/vitest.mjs run tests/unit/expenses-receipt-photos.test.ts tests/unit/expenses-shrink-photo.test.ts`; executar E2E da foto no modo completo isolado.

**Aceite A3:** seleção rejeitada não gera trabalho de compressão quando a quantidade já é inválida, nem OCR automático/manual; seleção válida preserva preenchimento e envio. Não mudar limites ou mensagens existentes.

- [ ] Revisar diff e registrar entrega local focada após provas.

## Task 4 — A4: exportação com leituras paralelas

**Arquivos:** modificar `src/modules/reports/service.ts`; criar `tests/unit/reports-service-concurrency.test.ts`; estender `tests/integration/reports-service.test.ts` se faltar algum caso da matriz abaixo. Reutilizar `tests/unit/reports-build-report.test.ts`, `tests/unit/reports-files.test.ts` e `e2e/reports.spec.ts`.

**Interfaces:** manter `loadReportData(db, workId, filters, maxRows = MAX_REPORT_ROWS): Promise<LoadReportResult>`. Extrair no mesmo arquivo um helper privado `readReportExpenses(db: Db, workId: string, filters: ReportFilters, maxRows: number): Promise<ServiceResult<ExpenseRow[]>>` com o loop de despesas existente.

- [ ] Criar teste com categorias pendentes e chamada de despesas observável. Liberar a obra; aguardar um turno de microtasks; exigir que ambas tenham começado antes de resolver categorias. Inverter o bloqueio para provar simetria. Confirmar que nenhuma inicia antes de autorizar/existir a obra.

```ts
expect(started).toContain('work_category_totals');
expect(started).toContain('expenses');
expect(completed).toBe(false);
```

`started` deve ser alimentado quando cada query thenable for executada, não apenas ao construir o builder. `completed` acompanha a promise de `loadReportData`; resolver barreiras em `finally` para não deixar teste pendurado.

- [ ] Mover para `readReportExpenses` o `dateRange`, loop de páginas, filtros, ordem e verificação de limite atuais; retornar `{ ok: true, data: expenses }` no sucesso. Após a validação inicial da obra, usar:

```ts
const [categories, expenseResult] = await Promise.all([
  readAllPages((from, to) => db.from('work_category_totals')
    .select('category_id, name, planned_cents, position')
    .eq('work_id', workId).order('position').order('category_id').range(from, to)),
  readReportExpenses(db, workId, filters, maxRows),
]);
if (!categories) return fail(GENERIC_ERROR);
if (!expenseResult.ok) return expenseResult;
const expenses = expenseResult.data;
```

Manter a montagem do resultado existente. Não paralelizar páginas de uma mesma consulta, não antecipar leitura antes de autenticação/autorização na API e não alterar bibliotecas PDF/XLSX.

- [ ] Testar falha de categorias, falha de despesas, falha em página posterior, rejeição de rede, 5.000 aceitas e 5.001 recusadas; preservar erro de categorias quando ambas retornarem erros de serviço. Não capturar rejeições transformando-as em resultado parcial.
- [ ] Rodar unitários de concorrência/build/arquivos e a integração de relatórios no banco exclusivo. E2E deve baixar PDF e XLSX, mantendo filtros, nomes, MIME e totais; não comparar bytes de arquivos com metadados variáveis.

**Aceite A4:** despesas e categorias se sobrepõem após validar obra; conteúdo funcional idêntico, sem truncamento ou vazamento. Prova por barreiras e resultados, sem assert frágil de duração em unitário.

- [ ] Revisar diff e registrar entrega local focada.

## Validação final e entrega

- [ ] Executar `npm run lint`, `npm run typecheck`, `npm run test:unit` e `npm run build` na worktree de implementação.
- [ ] Rodar `CONSTRULINK_GATE_FULL=1` via PowerShell, **sem** `CONSTRULINK_GATE_WRITE_TYPES`, para conferir tipos + cinco testes de navegação/benchmark + pgTAP + integração + E2E completo na stack exclusiva. Registrar testes que forem deliberadamente pulados por configuração; nenhum skip pode ser usado como prova de um critério deste plano.
- [ ] Registrar SHA, comandos, contagens, RLS por papel, número de requisições/linhas de A1 e tempos owner/launcher. Criar `docs/validation/2026-10-11-auditoria-react.md` somente durante a execução, com resultados reais e limitações.
- [ ] Inspecionar diff para assegurar que só os quatro problemas e o suporte de validação foram alterados. Não incluir mudanças automáticas de dependências ou baseline.
- [ ] Entregar para revisão com cada critério marcado apenas após prova. Um gate falho mantém a tarefa correspondente incompleta; não declarar produção corrigida.

## Integração, publicação e rollback futuros

Somente após autorização própria dessas etapas: aplicar primeiro a migration aditiva da view, conferir grants/RLS e então publicar o app que a consome. Versão antiga continua funcionando com a view presente. Se houver rollback de aplicação, conservar a view inicialmente; não apagar dados ou reverter migrations automaticamente. A2–A4 podem ser revertidos de forma independente.

Não executar migration remota, merge ou deploy como parte da criação deste plano. A publicação futura deve seguir `docs/operations/deploy.md`, com verificação de SHA/digest e smoke no ambiente publicado.

## Fontes de implementação

### Retomada autorizada de A2 — 11/10/2026

Após `conclua o que falta`, Jev escolheu `rpc_condicional`: substituir somente o carregamento do resumo por `get_work_summary(uuid)`, uma chamada `STABLE SECURITY INVOKER` com `search_path` vazio, EXECUTE apenas para authenticated e RLS existente. A função resolve obra e papel na sessão atual; launcher não executa as seis consultas descartadas, viewer executa apenas as três financeiras, owner executa todas. Sem cache de papel, mudança de políticas, Suspense ou alteração de baseline.

Esta decisão substitui a implementação sequencial de A2, rejeitada por regressão de 46%. Erros de cada conjunto permanecem distintos de resultados vazios. O loader valida o JSON, reutiliza `summarizePayables` e mantém a apresentação. A coleção de pendências não recebe limite de 1.000; as outras preservam o limite anterior da API.

Aceite adicional: testes de integração reais para os três papéis, obra alheia/inexistente/revogada/arquivada e 1.001 pendências; pgTAP com sondas de falha que provam que as consultas dispensáveis não são executadas; tipos gerados; comparação local com cinco aquecimentos e 30 amostras por papel, piso de 220 ms e produção local; gate completo sem alterar a referência. Migration aditiva local deve preceder o app em publicação futura. Merge, push, banco remoto e deploy continuam fora do escopo.

- Skill `vercel-react-best-practices`: `async-defer-await`, `async-parallel`, `js-early-exit` e fronteiras Server/Client.
- Guia instalado: `node_modules/next/dist/docs/01-app/01-getting-started/06-fetching-data.md`; [documentação oficial de fetching](https://nextjs.org/docs/app/getting-started/fetching-data).
- [Supabase: views e RLS](https://supabase.com/docs/guides/database/postgres/row-level-security#views-and-rls): view deve respeitar políticas das tabelas subjacentes.
- Gates atuais verificados em `scripts/navigation-gate.mjs`, `scripts/navigation-gate-validation.ts` e `scripts/merge-sem-actions.sh`. Há cinco testes de navegação atualmente; não reutilizar contagens de relatos antigos.
