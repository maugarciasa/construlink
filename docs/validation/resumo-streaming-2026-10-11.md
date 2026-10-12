> Integração final: a RPC condicional de resumo da PR #73 substitui a implementação de streaming abaixo. A integração preserva a RPC atual e reaproveita a regressão de edição dos ajustes sob CSP. O componente antigo e seus testes específicos não integram a árvore final. As medições abaixo são históricas, não validação do merge.

# Resumo: ajustes do dono fora do caminho crítico

Base: `f1c269fd0083296738cd4c08e504b39f90a55d0b` (main em 2026-10-11).

O Resumo aguardava membros, convites e links públicos antes de devolver o conteúdo
financeiro. Essas consultas também eram executadas para visitantes compartilhados
e lançadores, embora seus resultados não fossem renderizados.

Os ajustes agora ficam em um componente de servidor assíncrono dentro de Suspense,
renderizado somente para o dono. As três consultas continuam paralelas. Validação
da obra, acesso e leituras financeiras permanecem aguardadas; não há cache global,
mudança de RLS, migração nem alteração das regras de valores e erros financeiros.
Os formulários e seus dados mantêm o comportamento anterior após o carregamento.

## Validação

- Antes da alteração, dois testes de regressão falharam: ajustes pendentes bloqueavam
  a página e as consultas exclusivas do dono eram executadas para um viewer.
- Depois: 71 arquivos / 406 testes unitários passaram, incluindo quatro testes que
  cobrem independência dos ajustes, acesso de viewer, espera das finanças e
  preservação dos dados das consultas paralelas.
- Lint, TypeScript, build de produção e `git diff --check` passaram.
- No conjunto de navegação, CSP (incluindo renomear a obra nos ajustes transmitidos),
  mobile, medição e isolamento entre contas passaram. Loading falhou.
- Uma hipótese de aguardar `prefetch.finished()` foi testada, mas a resposta não
  terminou e o teste atingiu seu timeout original de 60 segundos. Esse ajuste foi
  retirado. O teste de loading permanece sem alterações.
- O teste original de loading passou nos cinco destinos com a página original da
  base `f1c269f`, recompilada neste worktree e no mesmo banco descartável. A CPU
  continuava em 100%.
- A primeira tentativa de repetir o teste original no candidato foi interrompida
  antes de executar o teste: build e início do servidor excederam os 180 segundos
  do harness. Não se contabiliza como resultado de loading. A nova tentativa
  compila separadamente e usa `CONSTRULINK_E2E_REUSE_BUILD=1`, mantendo os timeouts
  do servidor e do teste. O build passou e o teste original passou nos cinco
  destinos, sem retries (27,8 segundos). A CPU continuava em 100%. A falha inicial
  não se reproduziu; sua causa não foi confirmada. Não se declara o gate completo
  aprovado com base nessa execução focada.

## Medição de desempenho

30 amostras por rota após cinco aquecimentos, latência mínima de fetch de 220 ms e
referência original de `navigation-benchmark.json.after`, sem alteração dos limites.
Resultados em milissegundos:

| Rota | Mediana do conteúdo | p95 do conteúdo | Limite de p95 | p95 do feedback |
| --- | ---: | ---: | ---: | ---: |
| Resumo | 345,5 | 523,2 | 464,94 | 35,5 |
| Despesas | 343,3 | 361,9 | 485,055 | 31,2 |
| Orçamento | 392,5 | 1019,9 | 485,595 | 40,4 |
| Categorias | 434,1 | 874,7 | 486,0 | 383,8 |
| Nova despesa | 353,4 | 417,9 | 482,76 | 39,1 |

Todas as medianas passaram. Resumo, Orçamento e Categorias reprovaram no p95 do
conteúdo; Categorias também excedeu o limite de 100 ms do feedback. O gate completo
**não passou**. Sua interrupção após o E2E impediu a execução subsequente de pgTAP e
integração; estes não são declarados aprovados nesta validação.

O monitor registrou CPU média de aproximadamente 99,8% durante a execução. Esta
coleta não comprova ganho controlado contra a main atual nem atribui todas as
falhas a uma causa. É necessária nova comparação em condições estáveis antes de
considerar a pendência de desempenho resolvida.

Foi usado somente o projeto descartável `construlink-navigation-gate`, API local
57421. Como a porta de banco 57422 estava ocupada por outro projeto, um adaptador
ignorado alterou exclusivamente a porta do banco gerado para 58422. Testes,
latência, referência e limites permaneceram iguais. O banco compartilhado e os
processos de outros projetos foram preservados.

Para a última verificação focada, foi reutilizado o mesmo schema descartável já
recriado pela tentativa anterior, que não chegou a executar testes. O teste criou
um novo dono, isolado por RLS, e removeu sua fixture ao terminar. A compilação usou
as credenciais públicas da API local, verificadas sem exibi-las. Essa execução
focada não substitui as cinco provas e medições exigidas numa única execução pelo
gate completo.

Os relatórios brutos e traces estão na pasta ignorada
`.superpowers/navigation-gate/` deste worktree. Não houve merge nem deploy.
