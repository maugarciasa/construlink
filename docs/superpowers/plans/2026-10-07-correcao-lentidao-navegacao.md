# Plano de correção da lentidão de navegação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Não executar este documento durante a tarefa de planejamento.

**Goal:** Dar resposta visual imediata aos cliques de navegação e reduzir a espera real por conteúdo, preservando autenticação, isolamento e atualização dos dados.

**Architecture:** Aproveitar o loading existente e eliminar dependências sequenciais comprovadamente desnecessárias entre leituras. Medir no build de produção antes/depois. Alterações em infraestrutura, autenticação e SQL dependem de evidência específica; não são pressupostos deste plano.

**Tech Stack:** Next.js 16.3.6, React 19.3, Node 24, Supabase, Vitest e Playwright.

**Spec:** Solicitação e diagnóstico desta conversa de 07/10/2026; escopo e critérios consolidados abaixo. Documento proposto para revisão, sem implementação ou publicação autorizada por sua criação.

## Evidências e limites

- Produção observada: `1d2aadf`, confirmada por `/api/health/release` e imagem `construlink:1d2aadf`.
- Navegação autenticada: Despesas 2,49 s; Orçamento 1,69 s; Categorias 2,07 s; Nova despesa 1,79 s. São amostras com overhead da automação, não percentis nem tempos exclusivos de rede.
- Após clicar em Categorias, o DOM ainda mostrava Orçamento sem indicador de carregamento. Abrir o modal Nova obra levou 0,39 s pelo mesmo tipo de automação.
- A release publicada não contém `loading.tsx`. O arquivo já existe no checkout, introduzido por `7bac9a6`; não duplicar essa implementação nem publicar todo o HEAD por conveniência.
- Dentro do container, liveness local aquecido respondeu em 3–8 ms; Auth health em 214–256 ms com upstream informado como 0 ms; JWKS em 227–432 ms com upstream de 0–17 ms.
- Isso comprova custo relevante fora do processamento informado por esses endpoints. Não comprova a região do projeto, SQL lento ou duração das consultas autenticadas. O cabeçalho upstream não cobre necessariamente todos os componentes internos do Supabase.
- Tentativas REST anônimas retornaram 401 por falta de privilégios. Não usar seus tempos como medição de consultas autorizadas e não conceder acesso anon para realizar testes.
- Categorias e Orçamento aguardam `loadWork(workId)` antes da consulta de conteúdo. Despesas e Nova despesa também têm essa primeira etapa antes de suas consultas paralelas.
- Layout compartilhado pode ser reutilizado na navegação. Não contabilizar `getUser()` ou a lista de obras como executados em todos os cliques sem observar isso.

## Restrições globais

- Criar checkout isolado na execução; o checkout atual está recebendo alterações concorrentes. Não sobrescrever, descartar ou incluir alterações de terceiros.
- Consultar Jev nas escolhas de abordagem conforme AGENTS.md; seu julgamento não substitui teste.
- Ler a documentação relevante em `node_modules/next/dist/docs/` antes de escrever código.
- Não remover RLS, validação de sessão, nem trocar `getUser()` por uma verificação mais fraca para economizar tempo.
- Não introduzir cache compartilhado de dados privados, `force-static`, cache de páginas privadas no service worker ou prefetch indiscriminado.
- Não registrar cookies, tokens, URLs assinadas, valores financeiros, nomes de usuários, parâmetros SQL ou IDs reais em logs de desempenho.
- Nenhuma escrita, fixture ou teste de salvar/excluir em produção. Exercitar mutações apenas no Supabase local isolado e staging autorizado.
- Publicação e migrações são etapas futuras; este plano não as executa.

## Critérios de aceite propostos

1. Em teste de rede lenta controlada, cada link de navegação mostra feedback antes do término da resposta dinâmica; meta de feedback p95 até 200 ms com medição dentro do navegador, após aquecimento do shell.
2. Em ambiente comparável, reduzir pelo menos 30% da mediana do tempo clique→conteúdo nas rotas otimizadas, sem piorar o p95 mais de 10%. São metas a validar, não resultados prometidos.
3. Se a meta não for atingida, registrar a camada dominante e manter a redução de latência como pendente; não declarar sucesso apenas porque aparece um skeleton.
4. Usuário sem sessão é redirecionado; usuário de outra conta não vê conteúdo; obra inexistente mantém 404; salvar e retornar apresenta dados atuais.
5. A release homologada e a publicada têm SHA/digest verificados; medidas e limitações acompanham a entrega.

## Review Focus

- Sessão expirada durante navegação: continuar protegendo conteúdo (tarefas 2 e 4).
- ID de obra de outro usuário ou inexistente: consultas paralelas não podem revelar dados nem renderizar conteúdo antes da validação (tarefa 4).
- Cliques rápidos e retorno: sem travar navegação nem mostrar resultado de destino anterior como atual (tarefas 2 e 5).
- Falha/timeout em uma leitura: loading não pode se tornar espera infinita ou lista vazia enganosa (tarefas 3 e 4).
- Navegação após mutação e logout/login de outra conta: dados atuais e nenhuma reutilização indevida de conteúdo privado (tarefas 4 e 5).

## Tarefa 1 — Fixar base e estabelecer baseline

**Arquivos:** inspecionar `playwright.config.ts`, `e2e/helpers.ts`, `e2e/local-supabase.ts`, `package.json`; criar relatório `docs/validation/navigation-performance.md` na execução.

**Interface:** entrega tabela por release, rota e cenário com tempo de feedback, clique→conteúdo, duração RSC, número de chamadas e ambiente.

- [ ] Revalidar release pública e estado Git. Selecionar base isolada compatível com o schema publicado; inventariar a diferença até HEAD e dependências de `7bac9a6`.
- [ ] Registrar Node, Next, dispositivo, rede, região conhecida do app e região do projeto obtida do painel — sem inferir região pelo ponto de presença Cloudflare.
- [ ] Medir build `next build`/`next start`, nunca comparar performance de `next dev` com produção. O Playwright atual inicia `next dev`: não usar esse runner como benchmark final.
- [ ] Medir Resumo, Despesas, Orçamento, Categorias e Nova despesa, além do modal Nova obra como controle. Separar primeira visita e navegação aquecida, com 5 aquecimentos e 30 amostras sequenciais por cenário, sem teste de carga.
- [ ] Registrar mediana e p95 com relógio do navegador e eventos de rede, sem tempo de round-trip da ferramenta de automação. Usar conta de teste em staging; produção permite apenas amostragem de leitura reduzida.
- [ ] Salvar baseline e identificar quais rotas têm requisições no clique e quais são atendidas pelo cache do router.

## Tarefa 2 — Validar feedback visual já implementado

**Arquivos:** `src/app/(private)/loading.tsx`; se a reutilização do limite compartilhado não cobrir todas as transições, adicionar limites nas páginas relevantes ou feedback nos links em `src/components/layout/navigation-links.tsx` e `src/components/layout/mobile-bottom-bar.tsx`. Criar `e2e/navigation-loading.spec.ts`.

**Interface:** manter contratos dos componentes; expor estado acessível `role="status"`, `aria-busy="true"` e texto “Carregando…”.

- [ ] Reaproveitar o loading existente. Verificar que seus elementos skeleton têm caixa visível com o CSS compilado.
- [ ] Escrever regressão com resposta RSC de destino retida por uma barreira controlada: após clicar, exigir indicador visível e navegação ainda utilizável; liberar resposta e exigir heading final e fim do indicador. O teste não deve depender de sleeps ou de um limite de 200 ms no CI.
- [ ] Executar a regressão contra a base sem loading e confirmar a falha pelo indicador ausente, depois contra a alteração selecionada.
- [ ] Testar transições entre irmãos e URLs com query string. Um loading no layout compartilhado não é aceito como cobertura comprovada de todos os cliques.
- [ ] Se a regressão ainda falhar, consultar a documentação local de `loading` e `useLinkStatus`; selecionar com Jev o menor ajuste que passe a regressão. Não acrescentar um atraso artificial para tornar skeleton visível.
- [ ] Testar sessão expirada e navegação interrompida por novo clique; a navegação mais recente deve prevalecer.
- [ ] Entrega independente: feedback validado, ainda sem alegação de consulta mais rápida.

## Tarefa 3 — Medir o caminho autenticado

**Arquivos:** `src/lib/supabase/server.ts`, `src/modules/works/queries.ts`, `src/app/(private)/layout.tsx`; se necessário, criar instrumentação restrita a staging em `src/lib/navigation-timing.ts` e teste `tests/unit/navigation-timing.test.ts`.

**Interface:** eventos de staging com nomes fixos de operação, duração, sucesso/código de erro e correlação aleatória por requisição. Não retornar métricas privadas no HTML.

- [ ] Preferir traces e logs já disponíveis. Obter acesso de leitura a métricas/logs Supabase para consultas autenticadas; ausência desse acesso não bloqueia tarefa 2, mas bloqueia atribuir lentidão ao SQL ou decidir migração de região.
- [ ] Se faltarem tempos, instrumentar staging com opt-in explícito, desativado por padrão. Medir separadamente sessão, obra, lista de obras e dados da página; não alterar o app publicado durante diagnóstico.
- [ ] Quando usar wrapper de fetch, preservar Request/init, headers, cookies, sinal de cancelamento, body e resposta. Testar uma requisição bem-sucedida, uma rejeitada e uma abortada, verificando ausência de campos sensíveis no evento.
- [ ] Correlacionar duração fim a fim com métricas do gateway/Auth/PostgREST e banco. Não somar operações paralelas como se fossem sequenciais.
- [ ] Produzir waterfall autenticado por rota. Identificar tempo de transporte/gateway, processamento, redundâncias e dependências reais.
- [ ] Critério de saída: escolher otimização de aplicação sustentada pelo waterfall ou registrar exatamente o acesso faltante. Não substituir esse gate por health checks.

## Tarefa 4 — Reduzir consultas sequenciais dispensáveis

**Arquivos candidatos:** `src/modules/works/queries.ts`, `src/app/(private)/obras/[workId]/page.tsx`, `src/app/(private)/obras/[workId]/categorias/page.tsx`, `src/app/(private)/obras/[workId]/orcamento/page.tsx`, `src/app/(private)/obras/[workId]/despesas/page.tsx`, `src/app/(private)/obras/[workId]/despesas/nova/page.tsx`. Criar `tests/unit/navigation-queries.test.ts`; estender `tests/integration/works-service.test.ts` apenas se necessário ao contrato alterado.

**Interface:** preservar retorno `{ db, work }` de `loadWork`, seus chamadores e o resultado de cada página; novos helpers devem ficar no módulo responsável, sem camada genérica de cache.

- [ ] Começar pela rota de maior impacto demonstrado. Quando as consultas já puderem usar o `workId` da URL e estiverem protegidas por RLS, iniciar leitura da obra e leitura do conteúdo no mesmo grupo, renderizando somente após validar a obra.
- [ ] Se precisar reutilizar o cliente, permitir passá-lo ao helper sem recriá-lo. Não compartilhar cliente autenticado entre requisições.
- [ ] Escrever teste com promessas controladas: ambas as leituras devem começar antes de liberar qualquer resposta. Conferir resultado completo somente após as duas; se a obra não existir, não devolver conteúdo.
- [ ] Validar em integração usuário proprietário, outro usuário, sessão ausente, ID inexistente, ID inválido, obra arquivada e falha em uma consulta. Preservar regras vigentes, filtros, limites e tratamento de erro.
- [ ] Manter as consultas paralelas que já existem; não substituir `Promise.all` por sequência nem aumentar payload para economizar uma chamada.
- [ ] Remover chamadas redundantes somente se observadas e sem efeito necessário de segurança. Deduplicação, quando comprovadamente útil, deve ser restrita à mesma requisição autenticada.
- [ ] Medir novamente com o mesmo protocolo. Não modificar todas as páginas antes de provar resultado na primeira.
- [ ] Testar salvar/retornar e logout/login entre duas contas no ambiente isolado; preservar invalidação e ausência de vazamento de dados.

## Tarefa 5 — Homologar e preparar publicação

**Arquivos:** relatório `docs/validation/navigation-performance.md`, procedimentos existentes `docs/operations/deploy.md`; criar `playwright.performance.config.ts` somente se necessário para runner do build de produção.

**Interface:** entrega SHA/digest candidato, relatório antes/depois, resultados dos gates e rollback de imagem compatível.

- [ ] Executar `npm run lint`, `npm run typecheck`, `npm run test:unit` e `npm run build` no checkout isolado.
- [ ] Com Supabase local preparado, executar testes de integração afetados e E2E autenticado. No PowerShell: `$env:CONSTRULINK_E2E_CONFIG='valid'`, seguido de `npm run test:e2e -- e2e/navigation-loading.spec.ts e2e/work-lifecycle.spec.ts e2e/expenses.spec.ts`.
- [ ] Rodar benchmark em staging com imagem de produção. Configuração de performance deve usar `next start`, ambiente explicitamente isolado e nenhuma criação de fixture no domínio público.
- [ ] Comparar feedback e tempo real de conteúdo separadamente, incluindo mobile, rede lenta, primeiro clique após hidratação, cliques rápidos e dados após mutação.
- [ ] Se transporte/gateway continuar dominante, confirmar regiões e medir alternativas próximas usando ambiente de teste. Se SQL dominar, examinar plano e estatísticas das consultas autenticadas com RLS. Submeter a Jev as alternativas apoiadas pelos resultados.
- [ ] Migração regional, índices ou RPC agregadora exigem plano específico com custo, backup, compatibilidade e rollback; não fazer essas mudanças por presunção nesta etapa.
- [ ] Preparar release mínima sem mudanças concorrentes de despesas/schema. Registrar digest anterior e novo, migrations exigidas (idealmente nenhuma) e procedimentos de reversão.
- [ ] Publicar somente no escopo de execução autorizado pelo usuário. Depois verificar `/api/health/release`, readiness, navegação de leitura e métricas comparáveis. Manter pendente qualquer gate não executado.

## Ordem e conclusão

Jev selecionou: baseline → feedback existente → medição autenticada → redução de sequência → homologação/publicação. Feedback pode ser entregue independentemente, mas não encerra o objetivo de reduzir a espera real.

Execução recomendada: sequencial no mesmo agente, em checkout isolado, por depender do waterfall e da validação da primeira rota. Não há razão para delegar alterações concorrentes nas mesmas páginas.

## Registro da execução autorizada posteriormente

- Implementação em checkout isolado, branch `codex/navigation-latency`, base `1d2aadf`.
- Baseline e testes locais executados; consultar `docs/validation/navigation-performance.md` para comandos, medidas e escopo.
- Loading compartilhado precisou de limite adicional em `[workId]`, demonstrado por regressão em build de produção.
- Cinco páginas usam leituras paralelas preservando RLS e validação da obra; sem mudanças SQL ou de autenticação.
- Ruling: o E2E que depende de prefetch roda via `playwright.performance.config.ts`; não no runner `next dev` indicado inicialmente na tarefa 5.
- Métricas SQL de produção bloqueadas por permissão no connector Supabase; não há atribuição de lentidão a SQL ou região.
- As caixas acima são o checklist original; não equivalem a conclusão integral. Homologação de staging, release/digest, publicação e metas em produção permanecem pendentes até evidência específica.
