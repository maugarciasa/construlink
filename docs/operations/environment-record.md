# Registro do ambiente de validação e desempenho

## Produção

| Item | Valor |
| --- | --- |
| Domínio | `https://construlink.nallon.com.br` |
| Aplicação | VPS `nexus`, `docker compose` em `/opt/construlink`, container `construlink-app`; imagem enviada por `docker save \| ssh` (registro do host em `/root/VPS.md`) |
| Banco, Auth e Storage | Projeto Supabase exclusivo de produção (ref só no painel e no `supabase link`; bucket privado `receipts`) |
| Backup gerenciado / PITR | Nenhum: `pitr_enabled: false` e lista de backups físicos vazia (`supabase backups list`, 2026-10-09) |
| Cópia externa | Banco em 2026-10-08 (roles, schema e dados por `db dump --db-url`), guardado pelo dono fora do repositório e sem criptografia ainda; fotos do bucket `receipts` ainda não copiadas. Rotina em [backup.md](backup.md) |

## Registro de deploys

Uma linha por publicação, escrita na hora (o rollback volta para a linha anterior). O ID da imagem vem de `docker inspect construlink-app --format {{.Image}}` na VPS; as migrations, de `supabase migration list --linked`.

| Data | Commit (tag) | Digest da imagem | Última migration aplicada | Verificação |
| --- | --- | --- | --- | --- |
| 2026-10-08 (conferido) | `3673c72` (`deploy-2026-10-08`) | `sha256:13b8f04fc87c` | `20261008050000` | `/api/health/release` respondeu o SHA |
| 2026-10-08 | `c0c98de` (`deploy-2026-10-08-2`) | `sha256:990a91e97c84` | `20261008060000` | Script `release-c0c98de-deploy.py` na VPS (saúde e smoke test) e `verify-release.mjs` passaram; rollback para `sha256:13b8f04fc87c` |
| 2026-10-09 | `78e13de` (`deploy-2026-10-09`) | `sha256:02d917cb27d7` | `20261008060000` (sem migration nova) | Script `release-78e13de-deploy.py` na VPS (saúde e smoke test) e `verify-release.mjs` passaram; rollback para `sha256:990a91e97c84` |
| 2026-10-09 | `981a3a4` (`deploy-2026-10-09-2`) | `sha256:5f2cdecd4f32` | `20261009010000` (aplicadas `20261009000000` e `20261009010000` antes, pelo dono, com backup) | Script `release-981a3a4-deploy.py` na VPS (saúde e smoke test) e `verify-release.mjs` passaram; rollback para `sha256:02d917cb27d7` |
| 2026-10-09 | `8d8d0e7` (`deploy-2026-10-09-3`) | `sha256:81e49ace9526` | `20261009010000` (sem migration nova) | Script `release-8d8d0e7-deploy.py` na VPS (saúde e smoke test) e `verify-release.mjs` passaram; rollback para `sha256:5f2cdecd4f32` |
| 2026-10-09 | sem troca de imagem | — | `20261009020000` (aplicada pelo agente via CLI, `--project-ref`, depois do dump em `construlink-backup-2026-10-09b`) | `migration list` confirma; `verify-release.mjs` da release em produção passou |
| 2026-10-09 | `090e007` (`deploy-2026-10-09-4`) | `sha256:9d5cd37e868a` | `20261009020000` (sem migration nova) | Script `release-090e007-deploy.py` na VPS (saúde e smoke test) e `verify-release.mjs` passaram; CSP com nonce conferida (12 de 12 scripts com o nonce em `/`, `/entrar` e `/recuperar-senha`; service worker registrado); inclui os achados menores do #43; rollback para `sha256:81e49ace9526` |
| 2026-10-09 | `384f85d` (`deploy-2026-10-09-5`) | `sha256:b601c41a2f64` | `20261009020000` (sem migration nova) | Script `release-384f85d-deploy.py` na VPS (saúde e smoke test) e `verify-release.mjs` passaram; CSS novo da auditoria mobile servido (`budget-progress`, `danger-soft`, `desktop-only`); rollback para `sha256:9d5cd37e868a` |
| 2026-10-09 | sem troca de imagem | — | `20261010000000` (aplicada pelo agente via CLI, `--project-ref`, depois do dump em `C:\Users\Mau\construlink-backups\2026-10-09-pre-lancador`: roles, schema e dados; a cópia do bucket `receipts` falhou com "Unsupported operation" na CLI 2.118) | `migration list` confirma; `created_by` e o gatilho `expenses_reject_non_owner_identity_change` existem em produção |
| 2026-10-09 | `55f19f3` (`deploy-2026-10-09-6`) | `sha256:1845ad4348b6` | `20261010000000` (sem migration nova) | Script `release-55f19f3-deploy.py` na VPS (saúde e smoke test) e `verify-release.mjs` passaram; papel lançador; rollback para `sha256:b601c41a2f64` (`384f85d`, deploy da #49 feito por outra sessão) |
| 2026-10-09 | sem troca de imagem | — | `20261010010000` (aplicada pelo agente via CLI, `--project-ref`, depois do dump em `C:\Users\Mau\construlink-backup-2026-10-09d`: schema e dados) | `migration list` e `db push --dry-run` antes; `postgres` tem DELETE em `auth.users` (pré-requisito da exclusão de conta); `delete_my_account` definer e `export_my_data` invoker, os dois sem `execute` para `anon` |
| 2026-10-09 | `b8ede01` (`deploy-2026-10-09-7`) | `sha256:6416134b37f7` | `20261010010000` (sem migration nova) | Script `release-b8ede01-deploy.py` na VPS (saúde e smoke test) e `verify-release.mjs` passaram; Minha conta, `/privacidade` (200) e `/api/conta/exportar` (401 sem sessão) conferidos; rollback para `sha256:1845ad4348b6` |
| 2026-10-10 | `abcd936` (`deploy-2026-10-10`) | `sha256:b43786103197` | `20261010011000` (aplicada antes por outra sessão, depois do dump em `C:\Users\Mau\construlink-backups\2026-10-09-pre-alerta`) | Script `release-abcd936-deploy.py` na VPS (saúde e smoke test) e `verify-release.mjs` passaram; alerta de vencimento ligado: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` e `CRON_SECRET` gerados na própria VPS (nunca exibidos) e gravados no `.env` (cópia anterior em `.env.before-alerta-20261010T080159Z`), hash do segredo em `app_private.job_secrets`, cabeçalho em `/opt/construlink/cron-vencimentos.header` (modo 600, dono `mau`), cron do usuário `mau` às 11:00 UTC (08:00 BRT) com log em `/opt/construlink/logs/cron-vencimentos.log`; `POST /api/cron/vencimentos` respondeu 200 `{"groups":0,"sent":0,"gone":0,"failed":0}` e 401 sem segredo; rollback para `sha256:6416134b37f7` |
| 2026-10-10 | sem troca de imagem | — | `20261010020000` (aplicada pelo agente via CLI, `--project-ref`, depois do dump em `C:\Users\Mau\construlink-backups\2026-10-10-pre-link-publico`: roles, schema e dados) | `migration list` e consulta somente leitura confirmam: tabela `work_public_links` (0 linhas), função `get_public_summary`, `anon` executa a função e não lê a tabela |
| 2026-10-10 | `09b173d` (`deploy-2026-10-10-2`) | `sha256:63304aea6991` | `20261010020000` (sem migration nova) | Script `release-09b173d-deploy.py` na VPS (saúde e smoke test) e `verify-release.mjs` passaram; `/transparencia/<token inexistente>` responde 404 com `Cache-Control: no-store`; link público de transparência; rollback para `sha256:b43786103197` (`abcd936`) |
| 2026-10-10 | sem troca de imagem | — | `20261010030000` (aplicada pelo agente via CLI, `--project-ref`, depois do dump em `C:\Users\Mau\construlink-backups\2026-10-10-pre-push-endpoint`: roles, schema e dados) | `migration list` e `db push --dry-run` antes (só a migration nova, sem seed); o schema remoto confirma a constraint `push_subscriptions_endpoint_service` (`NOT VALID`, nenhuma inscrição existente apagada) e o gatilho `push_subscriptions_keep_recent` (função sem `execute` para `anon` e `authenticated`) |
| 2026-10-10 | `ccc1c2c` (`deploy-2026-10-10-3`) | `sha256:c72c978ec829` | `20261010030000` (sem migration nova) | Imagem gerada localmente com os três `NEXT_PUBLIC_*` de produção e enviada por `docker save \| ssh nexus docker load`; script `release-ccc1c2c-deploy.py` na VPS (saúde e smoke test) e `verify-release.mjs` passaram; inclui a auditoria de frontend (#59) e o endpoint de push no banco (#60): `/entrar` serve as abas com `auth-tabpanel` e o CSS servido tem `--input-border` nos dois temas; rollback para `sha256:63304aea6991` (`09b173d`) |
| 2026-10-10 | `2a0de63` (`v1.2.0`) | `sha256:898ccab218e4` | `20261010030000` (sem migration nova) | Imagem gerada localmente com os três `NEXT_PUBLIC_*` de produção e enviada por `docker save \| ssh nexus docker load`; script `release-2a0de63-deploy.py` na VPS (saúde e smoke test) e `verify-release.mjs` passaram; versão 1.2.0 com as miniaturas WebP da galeria de Notas (#62), geradas com `sharp`, que carrega e redimensiona dentro do container de produção; notas anteriores seguem mostrando o original; rollback para `sha256:c72c978ec829` (`ccc1c2c`) |
| 2026-10-10 | sem troca de imagem | — | `20261010031000` (aplicada pelo agente via CLI, `--project-ref`, depois do dump em `C:\Users\Mau\construlink-backups\2026-10-10-pre-diario`: roles, schema e dados) | `migration list` e `db push --dry-run` antes (só a migration nova, sem seed); o schema remoto confirma RLS ligado em `work_files`, `work_diary_entries` e `work_phases`, o bucket privado `work-files` (15 MiB) e as quatro policies `work_files*` em `storage.objects` |
| 2026-10-10 | `ee7eb3b` (`deploy-2026-10-10-4`) | `sha256:f041781d9b5d` | `20261010031000` | Imagem gerada localmente com os três `NEXT_PUBLIC_*` de produção e enviada por `docker save \| ssh nexus docker load`; script `release-ee7eb3b-deploy.py` na VPS (saúde e smoke test) e `verify-release.mjs` passaram; diário de obra com fotos, cronograma por fases e arquivos da obra (#65); `/obras/<id>/diario` e `/obras/<id>/cronograma` redirecionam para `/entrar` sem sessão e o log do container não tem `request_error`; rollback para `sha256:898ccab218e4` (`2a0de63`) |
| 2026-10-11 | sem troca de imagem | — | `20261010234000` (aplicadas pelo agente via CLI, `--project-ref`, `20261010230000` a `20261010234000`, depois do dump em `C:\Users\Mau\construlink-backups\2026-10-11-pre-plano04-bcd`: roles, schema e dados) | `migration list` e `db push --dry-run` antes (só as cinco migrations novas, sem seed; a remota `20261010224421` da #67 já era prefixo); o schema remoto confirma RLS ligado em `work_measurements`, `work_quotes`, `work_quote_offers`, `work_stock_items` e `work_stock_moves`, a view `work_stock_balance` com `security_invoker=true` e a coluna `work_public_links.show_progress` |
| 2026-10-11 | `e314ffc` (`deploy-2026-10-11`) | `sha256:f5ee2bdbe614` | `20261010234000` | Imagem gerada localmente com os três `NEXT_PUBLIC_*` de produção e enviada por `docker save \| ssh nexus docker load`; script `release-e314ffc-deploy.py` na VPS (saúde e smoke test) e `verify-release.mjs` passaram; fecha o plano 04: medição por profissional (#68), documentos com validade e cotações (#69), estoque, andamento no link público e exportação LGPD das tabelas novas (#70); `/obras/<id>/medicao`, `/documentos`, `/cotacoes` e `/estoque` redirecionam para `/entrar` sem sessão e o log do container não tem `request_error`; rollback para `sha256:d32123e9766b` (`1b6faea`, deploy da #67 feito por outra sessão) |

## Histórico (anterior à 1.0.0)

Data: 29/09/2026. O restante deste arquivo descreve o modelo financeiro anterior à simplificação 1.0.0 (tabelas e RPCs que não existem mais) e fica só como histórico.

## Ambiente local

| Componente | Valor observado |
| --- | --- |
| SO/host | Windows 11 Pro, build 26200; AMD Ryzen 7 5700X3D, 16 CPUs lógicas, 47,9 GiB de RAM reconhecida pelo runtime |
| Runtime declarado pelo projeto | Node `>=24 <25` (`package.json`) |
| Runtime do PATH atual | Node v26.7.0; fora da faixa declarada. Para garantir conformidade com o engine `node: >=24 <25`, a execução local de scripts, testes e benchmarks deve ser feita via wrapper `scripts/run-node24.ps1` |
| Runtime compatível disponível | Node v24.19.0 em `C:\Users\Mau\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe` |
| Wrapper recomendado local | `scripts/run-node24.ps1` (injetor do Node 24.19.0 no PATH para execução de comandos npm/vitest no host Windows) |
| Supabase CLI / Docker | Shim Scoop `supabase` 2.117.0; `npx --no-install supabase` 2.118.0; Docker CLI e Engine 29.8.0 |
| Banco local | Supabase isolado `construlink-local-20260928-a83d`; PostgreSQL 17.6, container `supabase_db_construlink-local-20260928-a83d` |
| Limites do container do banco | Docker reports CPU quota `0` e memory limit `0` (sem limite explícito no container) |
| Endpoint usado | Supabase API loopback em `127.0.0.1:56321`; PostgreSQL loopback em `127.0.0.1:56322` |
| Ambiente remoto | Em 29/09/2026 nenhum; a produção atual está no topo deste arquivo |

O benchmark usa somente o projeto local isolado `construlink-local-20260928-a83d`, container `supabase_db_construlink-local-20260928-a83d`. A captura inicial do plano ocorreu como `supabase_admin` local. Depois, a comparação de `ANALYZE` usou uma cópia descartável chamada `mo_acceptance_perf_20260928_01`, criada por `pg_dump -Fc`/`pg_restore`, conferida pelo nome e owner `supabase_admin`, e removida após a medição. O original `postgres` não recebeu `ANALYZE`; a verificação final confirmou a cópia ausente e o arquivo `/tmp/mo_acceptance_perf_20260928_01.dump` ausente. Não houve acesso a projeto Supabase externo. `tests/helpers/scenario.ts` confirma `project_id`, API loopback e porta antes de criar fixtures autenticadas.

Para garantir a execução no Node v24 conforme especificado em `package.json` (`"node": ">=24 <25"`), o padrão recomendado no ambiente local Windows é invocar através do wrapper:
```powershell
powershell -ExecutionPolicy Bypass -File scripts/run-node24.ps1 npm run test:integration -- tests/integration/performance-summary.test.ts
```

## Benchmark de 10.000 eventos

O teste `tests/integration/performance-summary.test.ts` monta uma obra e usuário fictícios. Uma operação válida cria o item e o compromisso inicial. Em seguida, SQL local exclusivo do fixture insere 9.999 eventos sintéticos de reconhecimento e seus efeitos assinados de um centavo. O estado esperado é conferido antes da cronometragem: 10.000 eventos, 9.999 efeitos reconhecidos, R$ 99,99 reconhecidos e R$ 0,01 ainda comprometido. A consulta usa a sessão autenticada do proprietário.

Para cada leitura, o teste faz 5 chamadas de aquecimento e cronometra 20 chamadas sequenciais com `performance.now()`. Calcula p95 pelo elemento de posto `ceil(0,95 × n)`. Não há cache de aplicação. A medida cobre a chamada autenticada ao read model pelo cliente Supabase, incluindo ida e volta HTTP local, execução SQL, JSON e validação da resposta; não mede carregamento completo ou pintura do navegador.

| Leitura | Meta | Resultado mais recente Node 24.19.0 | Estado |
| --- | --- | --- | --- |
| `fetchFinancialSummary` / RPC `financial_summary` | p95 < 1.000 ms | Execução integral mais recente Node 24.19.0 (via `scripts/run-node24.ps1` em 30/09/2026): p95 **680,39 ms**; mediana 576,69 ms; mínimo 514,26 ms; máximo 690,32 ms | **Passou** |
| `fetchFinancialActivity(limit: 50)` / RPC `financial_activity` | p95 < 2.000 ms | Execução integral mais recente (via `scripts/run-node24.ps1` em 30/09/2026): p95 **22,66 ms**; mediana 18,37 ms; mínimo 16,63 ms; máximo 29,36 ms | **Passou** |

Quatro execuções anteriores em Node 24 tiveram p95 de resumo entre 1.391,37 e 2.935,79 ms; todas falharam o limite. Após o teste passar a executar `ANALYZE` nas tabelas da fixture depois da semeadura em lote e antes da janela cronometrada, quatro execuções passaram: p95 834,48 ms, 716,69 ms, 791,81 ms e 764,00 ms. A meta permaneceu em 1.000 ms; isso comprova o gate local do teste, não latência de produção nem estabilidade sob carga concorrente. Na rodada padronizada com o wrapper `scripts/run-node24.ps1` em 30/09/2026, a marca atingida foi p95 **680,39 ms**, confirmando a folga abaixo de 1.000 ms.

## Diagnóstico histórico e decomposição anterior (29/09/2026)

Antes das duas execuções focalizadas aprovadas acima, após a suíte E2E terminar 23/23 e a liberação do banco ser confirmada, uma leitura somente de dados confirmou o banco `postgres|supabase_admin` no container local isolado, ausência da cópia `mo_acceptance_perf_20260928_01` e de seu archive, zero eventos/categoria/escopo/fornecedor da fixture de performance e zero chamada `financial_summary` ativa. A rodada histórica foi executada uma vez, sem a comparação A/B opcional, no Node 24.19.0 compatível com `package.json`.

Naquela chamada medida pelo helper, o resumo teve p95 de 1.273,18 ms em 20 amostras, mediana 652,81 ms, mínimo 578,39 ms e máximo 1.283,31 ms. Com 20 observações, as duas posições mais lentas excederam 1,2 s; isso descreve a cauda daquela rodada, não sua causa. A lista inicial teve p95 21,99 ms. O teste falhou apenas no gate do resumo; o limite não foi alterado.

O perfil separado, executado depois da medição-base, registrou RPC bruto p95 670,05 ms e mediana 619,19 ms; Zod parse-only p95 0,1024 ms e mediana 0,0591 ms. Uma chamada HTTP observada retornou 200 com 2.951 bytes, sem `Server-Timing`, `x-kong-proxy-latency: 0` e `x-kong-upstream-latency: 614` (headers em 616,45 ms, RPC cliente em 617,16 ms). Essa única amostra localiza pouco trabalho no gateway e validação do cliente, mas não é um p95 nem representa necessariamente as duas requisições lentas da fase-base. Não há ganho app-side mensurável em reduzir o parse ou payload; a latência do RPC/upstream tem cauda variável, sem causa de subcomponente comprovada. Nenhum SQL, policy, migration ou RLS foi alterado.

Um snapshot histórico de `pg_stat_statements` continha 97 chamadas do wrapper PostgREST de `financial_summary`, com média de 1.042,89 ms e máximo de 1.871,07 ms. O snapshot mistura execuções da suíte local, não foi resetado e não fornece p95 isolado; é evidência auxiliar de custo SQL/upstream, não um gate. A rodada da suíte completa indicada pelo coordenador usou Node 26.7.0 (fora do engine `>=24 <25`) e mediu resumo p95 1.772,96 ms/lista 232,86 ms; fica registrada como diagnóstico de carga de suíte e runtime não suportado.

Após o benchmark, outra verificação somente de leitura encontrou zero evento e dimensões da fixture, zero clone, archive ausente e zero RPC ativa. Havia 55 usuários genéricos `test-*@example.test` antes e depois da rodada; foram preservados por serem estado preexistente sem associação demonstrada ao teste de performance. A comparação de policy permanece inconclusiva: a fase candidate produziu `NaN`/`null` e os snippets do plano não continham predicados suficientes para validar a hipótese. Por isso não se propôs alteração de policy.

O teste imprime e verifica os resultados esperados antes de cronometrar: 10.000 eventos no total, 9.999 efeitos reconhecidos, R$ 99,99 reconhecidos e R$ 0,01 ainda comprometido. A leitura é autenticada e as fixtures são removidas pelo cleanup do teste. O comando de benchmark terminou com falha no gate do resumo, como esperado; os tempos reportados vieram das 20 amostras antes da captura diagnóstica do plano.

O resultado de Node 26.7.0 (resumo p95 1.434,03 ms; lista p95 14,87 ms) foi mantido apenas como diagnóstico fora do runtime declarado. Ele não substitui o gate executado em Node 24: as falhas iniciais e as três aprovações posteriores estão registradas separadamente acima. `EXPLAIN ANALYZE` direto da função PL/pgSQL costuma mostrar apenas um `Function Scan`; a [documentação Supabase para analisar consultas aninhadas em funções](https://supabase.com/docs/guides/troubleshooting/running-explain-analyze-on-functions) orienta habilitar `auto_explain.log_nested_statements` e inspecionar o log.

## Evidência do plano, comparação de estatísticas e limites

`auto_explain` observou estimativas baixas em relação ao realizado: por exemplo, uma etapa estimou cerca de 370 linhas e processou 9.999; uma leitura estimou 3.333 eventos e processou 10.000. Há nested loops e novas leituras/bitmap heap scans em `recognition_effects`, além de scan de `finance_events` e ordenação top-N para eventos recentes. O plano justifica investigar estatísticas e estratégia de agregação, mas não prova sozinho qual delas é a causa do p95.

Na cópia descartável, a consulta direta ao RPC pelo `psql` foi medida em uma sessão autenticada, com claim do dono, 5 aquecimentos e 20 amostras por fase. Antes de `ANALYZE`: mediana 440,224 ms, p95 540,33 ms. Depois de analisar `recognition_effects`, `finance_events`, `operation_items` e `operations`: mediana 477,449 ms, p95 577,003 ms. `pg_stats` tinha 0 linhas para essas quatro tabelas antes e 46 depois. O resultado não mostra melhora mensurável com estatísticas atualizadas. Essas chamadas SQL não incluem HTTP/PostgREST/parse do cliente e não substituem o p95 da API; os números não são diretamente comparáveis como gate.

Um resultado API histórico teve p95 de 2.108,35 ms, enquanto a sessão SQL direta na cópia teve p95 abaixo de 600 ms. A comparação confirma diferença entre caminhos, mas não identifica sua causa. `fetchFinancialSummary` mede o RPC Supabase e a validação Zod; o corpo tem listas limitadas (até 10 categorias, 12 meses, 10 vencimentos e 8 eventos). O perfil opcional `CONSTRULINK_CAPTURE_RPC_PROFILE=true` separa p95 do RPC bruto, parse Zod, tempo de fetch até headers, duração total do RPC, bytes do corpo e headers de timing. Esses dados pertencem às medições históricas, não à execução focal mais recente.

O teste atual executa `ANALYZE` após o seed em lote e antes da cronometragem. Nas medições históricas, estatísticas ausentes foram uma hipótese plausível para as estimativas baixas do plano original, mas a comparação direta pós-`ANALYZE` não demonstrou ganho de tempo. Uma hipótese alternativa é o custo por linha da policy financeira: ela chama `public.owns_work(work_id)` diretamente, e o plano capturado mostra essa chamada como filtro em scans de milhares de linhas. Nenhuma policy foi alterada e não há A/B que comprove essa hipótese.

A comparação foi isolada em DB/arquivo temporários e o DB original permaneceu sem atualização de estatísticas. `ANALYZE` coleta estatísticas e as grava no catálogo `pg_statistic`, conforme a [documentação PostgreSQL 17](https://www.postgresql.org/docs/17/sql-analyze.html). A captura anterior com profiling e `auto_explain` levou cerca de 87,8 s e inclui overhead de análise/instrumentação; esse tempo não é p95 do usuário e foi excluído das medições da tabela.

## Índices observados

O schema atual inclui `finance_events_work_occurred_idx (work_id, occurred_on DESC, id)`, `finance_events_actor_idx (work_id, actor_id, recorded_at DESC, id)`, `recognition_effects_work_occurred_idx (work_id, occurred_on, id)`, `recognition_effects_item_idx (work_id, operation_item_id, occurred_on, id)` e `recognition_effects_event_idx (work_id, finance_event_id, id)`. A existência desses índices, isoladamente, não prova que o planner os escolheu nem identifica o trecho dominante do resumo. Nenhum índice ou cache foi adicionado com base apenas no p95 externo do cliente.

## Limites de interpretação

- A execução focal mais recente foi feita com Node 24.19.0, dentro do engine declarado, e passou o gate local; as falhas históricas permanecem registradas acima.
- API local sobre loopback não representa latência de rede, recursos ou configuração de produção.
- Os eventos são dados fictícios; o teste avalia agregação e isolamento do proprietário, não volume real de tráfego.
- A meta mede uma leitura do resumo e a primeira página de 50 eventos. O teste não mede interação concorrente, tempo de carregamento completo da rota nem RPO/RTO.
- Nenhum projeto remoto ou conta de produção foi acessado.
