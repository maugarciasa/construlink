# Navegação — evidências de execução, 07/10/2026

## Escopo

Branch `codex/navigation-latency`, base publicada `1d2aadf`. Sem migração de banco, mudança de sessão/RLS, cache privado ou alteração de infraestrutura. Cinco páginas leem obra e conteúdo em paralelo usando o mesmo cliente por requisição. O helper só retorna depois de validar a obra. O formulário de edição, recibos e mutações continuam com os contratos anteriores.

Loading de `7bac9a6` reaproveitado, com reexport no segmento `[workId]`: o teste demonstrou que somente o loading compartilhado não cobria abrir a obra. Nenhuma mudança foi feita no checkout de trabalho original ou em produção nesta execução.

## Verificação

- Baseline: 151 testes unitários passaram.
- RED concorrência: helper sequencial não inicia leitura de conteúdo antes da resposta da obra, teste falhou por timeout da barreira.
- GREEN: 154 testes unitários e 28 testes de integração passaram, incluindo sessões reais e RLS local, obra de terceiro, UUID inexistente, ID inválido, arquivada e logout.
- E2E de negócios: seis testes passaram (criar/editar/excluir despesa, validações, orçamento, arquivar/reativar/excluir obra).
- E2E de produção: loading ausente reproduzido; depois do ajuste, resposta RSC retida em cinco destinos apresenta skeleton antes da resposta e conteúdo final após liberação.
- E2E segurança no build de produção: logout redireciona, segunda conta não vê a obra anterior nas cinco rotas.
- E2E final: três testes no build de produção passaram em 24,7 s (loading, segurança e mobile). Mobile simulado 390×844/touch: interromper Despesas pendente por Orçamento preserva último destino; filtro de mês e Limpar funcionam; cookies ausentes redirecionam ao login. Não substitui hardware real ou teste de token revogado no servidor.
- Após a configuração da instância exclusiva e o benchmark, os mesmos três testes passaram novamente em 28,1 s. Lint, TypeScript e verificação de diff também passaram com a configuração final.
- Lint e TypeScript passaram. Build de produção passou nas execuções do runner.
- Revisão independente: sem achado concreto no helper/RLS/páginas; corrigido teste que aguardava prefetch no runner `next dev`. Testes de prefetch são explicitamente restritos ao runner de produção.

## Benchmark controlado

Node 24.19.0, Next 16.3.6, Chromium local, build de produção, Supabase exclusivo desta execução na porta 57421, sessão real. Harness separado aplica piso de 220 ms por fetch ao Supabase; não altera app, banco nem configuração de produção. Não mede a distribuição real do serviço remoto.

Cada rota: cinco aquecimentos e 30 amostras; nova navegação de documento para limpar cache do router e aguardar prefetch antes de clicar. Relógio `performance.now()` do browser do evento click até heading renderizado no próximo frame; não inclui latência do controlador Playwright. Mede navegação com shell preparado, não primeira visita fria.

Baseline com páginas originais de `1d2aadf`, sem loading nem paralelização. O módulo de consultas mantém o novo export para compilar os testes presentes no checkout, mas as páginas originais não o chamam:

| Rota | Mediana | p95 | Amostras com feedback |
|---|---:|---:|---:|
| Resumo | 483,1 ms | 494,6 ms | 0/30 |
| Despesas | 476,3 ms | 487,5 ms | 0/30 |
| Orçamento | 475,0 ms | 482,6 ms | 0/30 |
| Categorias | 477,6 ms | 488,5 ms | 0/30 |
| Nova despesa | 477,6 ms | 485,8 ms | 0/30 |

As duas versões usam a mesma instância exclusiva, sem outros testes simultâneos deste agente. Nenhum resultado deste ensaio comprova p95 em produção.

Após a correção, 30 amostras por rota:

| Rota | Mediana conteúdo | p95 conteúdo | Redução da mediana | Mediana feedback | p95 feedback |
|---|---:|---:|---:|---:|---:|
| Resumo | 332,1 ms | 344,4 ms | 31,3% | 22,7 ms | 25,7 ms |
| Despesas | 343,0 ms | 359,3 ms | 28,0% | 28,7 ms | 36,2 ms |
| Orçamento | 343,8 ms | 359,7 ms | 27,6% | 29,5 ms | 38,9 ms |
| Categorias | 344,3 ms | 360,0 ms | 27,9% | 30,5 ms | 36,5 ms |
| Nova despesa | 342,5 ms | 357,6 ms | 28,3% | 28,4 ms | 38,1 ms |

Feedback apareceu nas 150/150 navegações medidas. A mediana de chegada do conteúdo caiu entre 27,6% e 31,3%; o p95 caiu entre 25,5% e 30,4%. O resultado demonstra melhora sob latência controlada, sem estimar ganho percentual no domínio publicado. Consultas antes sequenciais foram sobrepostas; o custo remoto remanescente continua existindo.

Resumos numéricos preservados em `navigation-benchmark.json`. Execuções completas: baseline passou em 6,1 min, versão corrigida em 5,5 min.

Duas coletas pós-mudança no banco local compartilhado foram invalidadas: no meio do percurso, a obra usada pelo benchmark passou a retornar 404 e um SELECT local confirmou zero registros para seu UUID. A causa da remoção não foi atribuída; esses resultados e a baseline anterior não entram na comparação. O harness passou a falhar imediatamente no heading inesperado e a limitar a espera por marca de performance a 10 s. Jev escolheu repetir ambas as versões em uma instância exclusiva.

## Comandos reproduzíveis

```powershell
npm ci
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration
$env:CONSTRULINK_E2E_CONFIG='valid'
$env:CONSTRULINK_E2E_PORT='3119'
npx playwright test -c playwright.performance.config.ts navigation-loading navigation-security navigation-mobile
$env:CONSTRULINK_NAVIGATION_BENCHMARK='1'
$env:CONSTRULINK_E2E_REUSE_BUILD='1'
npx playwright test -c playwright.performance.config.ts navigation-performance --reporter=line
```

O runner exige Supabase local. `CONSTRULINK_E2E_REUSE_BUILD=1` só pode ser usado depois de build das mesmas fontes e mesmas variáveis públicas. Remova-o ao mudar fontes. O harness de latência só existe no processo de teste. O runner usa `next start`; o Next emite aviso por `output: standalone`. Homologação final de imagem deve usar `server.js`, conforme Dockerfile.

O gate atual prepara automaticamente uma instância exclusiva com `npm run test:navigation`. Para execução manual equivalente, antes do runner:

```powershell
$isolated = '.superpowers/navigation-gate'
New-Item -ItemType Directory -Force "$isolated/supabase/migrations" | Out-Null
Copy-Item supabase/seed.sql "$isolated/supabase/seed.sql"
Copy-Item supabase/migrations/20261007000000_baseline_simples.sql "$isolated/supabase/migrations/"
$config = (Get-Content supabase/config.toml -Raw).Replace('construlink-local-20260928-a83d', 'construlink-navigation-gate') -replace '563([0-9]{2})', '574$1'
Set-Content "$isolated/supabase/config.toml" $config
node node_modules/supabase/dist/supabase.js start --workdir $isolated --exclude realtime,studio,postgres-meta,logflare,vector,supavisor,imgproxy,mailpit
$env:CONSTRULINK_E2E_NAVIGATION_ISOLATED='1'
Remove-Item Env:CONSTRULINK_E2E_REUSE_BUILD -ErrorAction SilentlyContinue
# Executar runner acima. Ao terminar, parar somente esta instância:
node node_modules/supabase/dist/supabase.js stop --project-id construlink-navigation-gate
```

O modo padrão continua na porta 56321. O modo exclusivo valida projeto e porta próprios e nunca aceita domínio remoto para criar usuários de teste. Não executar reset no banco compartilhado.

## Pendências de release

- Medidas de SQL/autenticação reais de produção ainda indisponíveis. O connector Supabase passou a estar disponível durante a execução, mas `get_project` e um SELECT de extensão em `execute_sql` no projeto confirmado retornaram "You do not have permission to perform this action". Nenhuma consulta foi executada. Não se concluiu que SQL é lento nem que deve haver migração regional.
- Homologação de imagem/digest em staging e smoke de leitura após deploy não realizados.
- Cobertura de navegação fria e p95 em rede/dispositivo reais continua pendente.
- `npm audit --omit=dev`: zero vulnerabilidades. Audit completo: cinco high pré-existentes na cadeia `eslint-config-next`/`@next/eslint-plugin-next`/`fast-glob`/`micromatch`/`braces`. Remediação automática sugeriu downgrade incompatível para 14.2.35; não aplicado.
- Rollback proposto: conservar imagem `construlink:1d2aadf` e configuração atual; sem migrations nesta mudança. Confirmar compatibilidade e digest no preparo de publicação, sem misturar alterações posteriores de schema/formulário.

Não declarar produção corrigida antes de publicar a release testada e verificar SHA e navegação no domínio real.
