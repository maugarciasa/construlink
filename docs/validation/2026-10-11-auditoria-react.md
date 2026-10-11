# Correções da auditoria React — 11/10/2026

Branch local: `codex/correcao-auditoria-react`. Base: `f1c269fd0083296738cd4c08e504b39f90a55d0b`. Fontes atuais: `010ea61`. Nenhum merge, push, deploy ou alteração remota foi executado.

## Escopo e estado

- A1: fornecedores distintos na origem, por view `security_invoker`; paginação e ordenação pt-BR mantidas. Migration aditiva deve preceder a aplicação em uma publicação futura.
- A3: seleção com mais de cinco arquivos interrompida antes de compressão; erro após compressão impede leitura automática e manual. Trocar a seleção invalida respostas de OCR anteriores, além da compressão pendente.
- A4: categorias e despesas do relatório lidas em paralelo após validar a obra. Filtros, ordem, paginação, limite de 5.000 e precedência de erros preservados.
- A2: **concluída**, com RPC condicional após autorização para concluir. Testes focados, benchmark e gate completo aprovados.

## A2: rejeição por regressão medida

Mesmo ambiente de produção local, Supabase exclusivo em 574xx, piso de latência de fetch de 220 ms, cinco aquecimentos e 30 amostras por papel, navegação a partir da lista de obras. Milissegundos; métrica de conteúdo detecta a chegada do título e não mede CPU SQL nem interação em produção.

| Papel | Mediana antes | Mediana candidata | p95 antes | p95 candidata |
| --- | ---: | ---: | ---: | ---: |
| Dono | 337,1 | 492,7 | 345,6 | 502,6 |
| Lançador | 714,0 | 714,3 | 728,7 | 729,1 |

A candidata aguardava `loadWork` antes de iniciar as leituras financeiras: eliminou leituras descartadas, mas adicionou uma dependência no caminho do dono. Aumento de aproximadamente 46% excedia o limite de 135% da referência. Jev selecionou retirar aquela implementação. Ela permanece rejeitada e nenhum baseline foi aumentado.

### A2: nova implementação e comparação

Na retomada, Jev selecionou `rpc_condicional`. `get_work_summary(uuid)` usa `STABLE SECURITY INVOKER`, `search_path` vazio e EXECUTE apenas para authenticated. Obra e papel vêm da sessão atual, respeitando as políticas existentes. Launcher não executa as seis consultas descartadas; viewer executa as três financeiras; owner executa as seis. Uma única chamada evita acrescentar uma ida ao banco para o dono. Não há cache de papel nem mudança de RLS, layout ou streaming.

Nova referência e candidata medidas com a mesma configuração anterior: produção local, 220 ms, cinco aquecimentos e 30 amostras por papel. A detecção continua sendo a chegada do título; a funcionalidade financeira é validada separadamente pelos E2E. Valores em ms:

| Papel | Mediana antes | Mediana depois | p95 antes | p95 depois |
| --- | ---: | ---: | ---: | ---: |
| Dono | 343,7 | 345,6 | 357,2 | 349,1 |
| Lançador | 718,2 | 484,3 | 733,2 | 493,4 |

Dono permanece estável (mediana +0,6%, p95 -2,3%); lançador tem redução de 32,7% no p95 local. Isto não é uma medição de produção nem prova de redução de CPU SQL.

Testes reais verificam os três papéis, isolamento, revogação, obra arquivada e 1.001 pendências sem truncamento. Sondas transacionais de banco lançam QUERY_CANCELED se uma consulta dispensável executar: launcher pula finanças e viewer pula ajustes, com controles positivos nos papéis que precisam dessas leituras. As sondas são revertidas ao final do teste. Falhas financeiras permanecem null e disparam o aviso existente; não viram totais zero. `summarizePayables` continua responsável por vencimentos e totais.

A revisão independente apontou apenas o ID inválido gerando erro genérico em vez de 404. Teste reproduziu a falha; validação de UUID antes da RPC restaurou o 404. Cinco testes do loader aprovados após a correção.

Evidências: [referência atual](react-audit-2026-10-11/summary-rpc-before.json), [nova candidata](react-audit-2026-10-11/summary-rpc-after.json). Para publicação futura, aplicar as duas migrations aditivas (view de A1 e RPC de A2) antes do app. A versão antiga funciona com ambas presentes; rollback do app não exige remoção dessas estruturas.

## Validação

- Base inalterada: 402 testes unitários; gate com cinco E2E de navegação, 474 verificações pgTAP e 143 testes de integração aprovados.
- Branch após retirar A2: 432 testes unitários em 74 arquivos aprovados; lint e TypeScript aprovados.
- Revisão independente encontrou uma corrida em A3. Teste de navegador reproduziu uma resposta antiga reaparecendo após substituir a seleção por seis arquivos (`#scan-error`: esperado 0, observado 1). Correção invalida a geração de OCR no evento de seleção, antes do trabalho assíncrono.
- Gate anterior (A1/A3/A4) **aprovado**: tipos gerados comparados sem escrita; build de produção aprovado; cinco E2E de navegação sem skips/retries e 150 amostras aprovados; 480 verificações pgTAP em 18 arquivos e 147 testes de integração em 27 arquivos aprovados. Provedores OpenAI e OpenRouter desativados.
- Gate final com A1–A4 **aprovado**, sem escrita de tipos ou mudança de baseline: 437 testes unitários em 75 arquivos; lint, tipos e build aprovados; cinco E2E de navegação sem skips/retries e 150 amostras dentro dos limites; 494 verificações pgTAP em 19 arquivos; 151 testes de integração em 28 arquivos; 74 E2E completos aprovados e os mesmos cinco skips previstos, sem retries. Provedores OpenAI/OpenRouter desativados. Stack exclusiva encerrada pelo runner.
- Navegação final: resumo com mediana 345,8 ms/p95 353,5 ms; maior p95 de feedback entre as cinco rotas, 71,8 ms (limite 100 ms). [Amostras finais](react-audit-2026-10-11/navigation-a2-final.json) e [resultado do gate](react-audit-2026-10-11/gate-a2-final.txt).
- Suíte completa: **74 E2E aprovados, cinco skips previstos, sem retries**. Os skips são CSP/loading/mobile navigation (exigem produção e passaram na fase anterior), benchmark geral (optativo e passou na fase anterior) e benchmark por papel (optativo, executado separadamente antes/depois de A2). Nenhum skip comprova aceite das correções.
- A3: o teste que falhava na revisão passou no desktop e celular após a correção. Seleção inválida não dispara Server Action; seleção válida posterior funciona. Compressão de foto grande, edição durante OCR/compressão e envio de comprovantes passaram.
- A4: exportações PDF/XLSX passaram, assim como filtros, isolamento de obra, exatamente 5.000 aceitas e 5.001 recusadas. Testes por barreiras comprovam sobreposição das leituras e ausência de resultado parcial em falhas.

Comandos: `npm run lint`, `npm run typecheck`, `npm run test:unit`; `CONSTRULINK_GATE_FULL=1` e `CONSTRULINK_AUDIT_METRICS=1` com `npm run test:navigation`, sem `CONSTRULINK_GATE_WRITE_TYPES`. O gate possui exclusão mútua e libera sua stack no `finally`. Configuração separada do benchmark por papel validada por descoberta de um teste.

### A1: transferência de dados e RLS

Com 2.500 despesas sintéticas e um único fornecedor, a leitura anterior exige três páginas de 1.000/1.000/500 linhas. A view devolve um nome em uma página. JSON serializado do conjunto: 92.501 bytes antes e 38 bytes depois; essa contagem exclui cabeçalhos, espaços de serialização do servidor e compressão HTTP.

A matriz de integração passou: dono e viewer veem fornecedores das despesas visíveis; launcher vê somente os próprios; usuário sem convite e membro removido não veem nomes. Mais de 1.000 nomes distintos não são truncados; variantes de caixa/acento/espaço permanecem distintas e somente nulos são omitidos.

O `EXPLAIN (ANALYZE, BUFFERS)` autenticado mostra leitura das 2.500 linhas, ordenação e `Unique` antes de devolver uma linha, com 19,13 ms nesta amostra local. Isso comprova redução da transferência, sem demonstrar melhora de CPU no banco.

Evidências brutas: [fornecedores e plano SQL](react-audit-2026-10-11/counterparty-metrics.json), [navegação final](react-audit-2026-10-11/navigation-final.json), [papéis antes](react-audit-2026-10-11/summary-before.json), [candidata A2 reprovada](react-audit-2026-10-11/summary-rejected.json). O benchmark optativo usa `CONSTRULINK_SUMMARY_BENCHMARK=1`, `CONSTRULINK_SUMMARY_MEASUREMENTS` e `playwright.summary.config.ts`, sempre com a stack exclusiva preparada; não integra a lista fixa dos cinco testes do gate de navegação.

Não há comprovação de melhora de CPU SQL ou de tempos em produção. Testes locais e dados sintéticos não equivalem a revalidação de produção.
