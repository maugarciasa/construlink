# Correções da auditoria React — 11/10/2026

Branch local: `codex/correcao-auditoria-react`. Base: `f1c269fd0083296738cd4c08e504b39f90a55d0b`. Fontes da aplicação validadas: `b392409`. Nenhum merge, push, deploy ou alteração remota foi executado.

## Escopo e estado

- A1: fornecedores distintos na origem, por view `security_invoker`; paginação e ordenação pt-BR mantidas. Migration aditiva deve preceder a aplicação em uma publicação futura.
- A3: seleção com mais de cinco arquivos interrompida antes de compressão; erro após compressão impede leitura automática e manual. Trocar a seleção invalida respostas de OCR anteriores, além da compressão pendente.
- A4: categorias e despesas do relatório lidas em paralelo após validar a obra. Filtros, ordem, paginação, limite de 5.000 e precedência de erros preservados.
- A2: **bloqueada e retirada**. A página do resumo continua igual à base. Os testes de navegação/papéis e o benchmark optativo permanecem como suporte de validação.

## A2: rejeição por regressão medida

Mesmo ambiente de produção local, Supabase exclusivo em 574xx, piso de latência de fetch de 220 ms, cinco aquecimentos e 30 amostras por papel, navegação a partir da lista de obras. Milissegundos; métrica de conteúdo detecta a chegada do título e não mede CPU SQL nem interação em produção.

| Papel | Mediana antes | Mediana candidata | p95 antes | p95 candidata |
| --- | ---: | ---: | ---: | ---: |
| Dono | 337,1 | 492,7 | 345,6 | 502,6 |
| Lançador | 714,0 | 714,3 | 728,7 | 729,1 |

A candidata aguardava `loadWork` antes de iniciar as leituras financeiras: eliminou leituras descartadas, mas adicionou uma dependência no caminho do dono. Aumento de aproximadamente 46% excede o limite de 135% da referência. Jev selecionou retirar A2 e concluir a validação das três mudanças independentes. Nenhum baseline foi aumentado. A2 precisa de outro desenho e novas provas antes de entrega.

## Validação

- Base inalterada: 402 testes unitários; gate com cinco E2E de navegação, 474 verificações pgTAP e 143 testes de integração aprovados.
- Branch após retirar A2: 432 testes unitários em 74 arquivos aprovados; lint e TypeScript aprovados.
- Revisão independente encontrou uma corrida em A3. Teste de navegador reproduziu uma resposta antiga reaparecendo após substituir a seleção por seis arquivos (`#scan-error`: esperado 0, observado 1). Correção invalida a geração de OCR no evento de seleção, antes do trabalho assíncrono.
- Gate final **aprovado**: tipos gerados comparados sem escrita; build de produção aprovado; cinco E2E de navegação sem skips/retries e 150 amostras aprovados; 480 verificações pgTAP em 18 arquivos e 147 testes de integração em 27 arquivos aprovados. Provedores OpenAI e OpenRouter desativados.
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
