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
- Lint e TypeScript passaram. Build de produção passou nas execuções do runner.
- Revisão independente: sem achado concreto no helper/RLS/páginas; corrigido teste que aguardava prefetch no runner `next dev`. Testes de prefetch são explicitamente restritos ao runner de produção.

## Benchmark controlado

Node 24.19.0, Next 16.3.6, Chromium local, build de produção, Supabase local isolado na porta 56321, sessão real. Harness separado aplica piso de 220 ms por fetch ao Supabase; não altera app, banco nem configuração de produção. Não mede a distribuição real do serviço remoto.

Cada rota: cinco aquecimentos e 30 amostras; nova navegação de documento para limpar cache do router e aguardar prefetch antes de clicar. Relógio `performance.now()` do browser do evento click até heading renderizado no próximo frame; não inclui latência do controlador Playwright. Mede navegação com shell preparado, não primeira visita fria.

Baseline com build original imutável, sem loading nem paralelização:

| Rota | Mediana | p95 | Amostras com feedback |
|---|---:|---:|---:|
| Resumo | 492,5 ms | 505,9 ms | 0/30 |
| Despesas | 480,5 ms | 492,1 ms | 0/30 |
| Orçamento | 478,7 ms | 493,9 ms | 0/30 |
| Categorias | 481,7 ms | 493,9 ms | 0/30 |
| Nova despesa | 481,1 ms | 493,4 ms | 0/30 |

A baseline coincidiu parcialmente com execução de outros testes locais; comparação tem esse possível ruído. Nenhum resultado deste ensaio comprova p95 em produção.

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

## Pendências de release

- Medidas de SQL/autenticação reais de produção ainda indisponíveis. O connector Supabase passou a estar disponível durante a execução, mas `get_project` e um SELECT de extensão em `execute_sql` no projeto confirmado retornaram "You do not have permission to perform this action". Nenhuma consulta foi executada. Não se concluiu que SQL é lento nem que deve haver migração regional.
- Homologação de imagem/digest em staging e smoke de leitura após deploy não realizados.
- Cobertura de navegação fria e p95 em rede/dispositivo reais continua pendente.
- `npm audit --omit=dev`: zero vulnerabilidades. Audit completo: cinco high pré-existentes na cadeia `eslint-config-next`/`@next/eslint-plugin-next`/`fast-glob`/`micromatch`/`braces`. Remediação automática sugeriu downgrade incompatível para 14.2.35; não aplicado.
- Rollback proposto: conservar imagem `construlink:1d2aadf` e configuração atual; sem migrations nesta mudança. Confirmar compatibilidade e digest no preparo de publicação, sem misturar alterações posteriores de schema/formulário.

Não declarar produção corrigida antes de publicar a release testada e verificar SHA e navegação no domínio real.
