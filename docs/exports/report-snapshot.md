# Snapshot e exportação de relatórios

Os relatórios financeiros da obra e os downloads PDF, XLSX e CSV usam a RPC `public.financial_report_snapshot`. A página e a rota de download fazem uma única chamada para essa RPC; o resumo, as dimensões, os eventos, as contas a pagar e os totais de fornecedores e profissionais recebem o mesmo instante de geração e o mesmo snapshot de instrução PostgreSQL. A função é `STABLE`, executa como `SECURITY INVOKER`, verifica a propriedade da obra e só pode ser executada pelo papel `authenticated`.

Valores financeiros atravessam o limite SQL/JSON como texto inteiro em centavos. As rotinas de renderização formatam BRL para leitura sem converter o valor contábil para ponto flutuante. Pagamento e saída de caixa são apresentados separadamente do custo reconhecido; uma liquidação altera o saldo de parcelas, mas não reconhece o custo de novo.

## Filtros e referência

`from` e `to` filtram eventos, dimensões de custo, métricas de fornecedores/profissionais e vencimentos das parcelas. Para parcelas, o período se refere ao vencimento civil, incluindo ajustes de vencimento. O filtro de contraparte se aplica às seções correspondentes. Eventos `recognize` obtêm a contraparte pela linha de item e operação. Eventos `create_obligation`, que não criam efeitos financeiros próprios, resolvem a obrigação pelo `obligationId` no resultado imutável de `command_requests` e herdam os itens da operação e sua contraparte. Decisões de crédito do fornecedor (`accept` e `reject`) herdam dimensões dos itens da operação associada ao claim e a contraparte do próprio claim; a linha permanece no relatório mesmo sem `supplier_credit_effects`, como ocorre em rejeições. Categoria, etapa e ambiente filtram eventos e os efeitos de custo/compromisso por item. Nas linhas de evento, `commitmentCents` e `recognizedCents` somam somente efeitos dos itens correspondentes ao filtro; `paidCents` e `cashCents` permanecem integrais porque pagamento/caixa não têm rateio persistido por item. Os filtros dimensionais também não filtram parcelas nem os totais pagos ou de caixa por fornecedor/profissional. Não some totais integrais de parcelas, pagamento ou caixa de várias consultas por categoria/etapa/ambiente. O payload declara essa política em `dimensionFiltersApplied`: `events`, `recognizedCostsAndCommitments` e `eventCommitmentAndRecognition` são `true`; `eventPaidAndCash`, `payables` e `supplierPaidAndCash` são `false`. A página e os três exports mostram o aviso quando há filtro dimensional. `from`/`to` e contraparte continuam aplicáveis às métricas: parcelas são filtradas por vencimento, pagamentos pelo evento de alocação e caixa pela data do lançamento contábil.

`settledCents` soma alocações líquidas de pagamento e de crédito aplicadas à parcela e é exibido como **Liquidado**. `paidCents` inclui apenas alocações líquidas cujo `payment_id` está preenchido; alocações por crédito, adiantamentos e reembolsos sem rateio em parcela não viram pagamento. `cashCents` soma os lançamentos assinados do livro de caixa vinculados à contraparte, incluindo pagamentos, adiantamentos, reembolsos e estornos. Assim, crédito reduz o saldo a pagar sem aumentar `paidCents`, reversões reduzem pagamentos líquidos e reembolsos/estornos afetam o caixa pela linha assinada.

O timestamp `generatedAt` e a data civil `asOf` são gerados pela RPC. Isso evita divergências entre o fuso da obra e o fuso da sessão do navegador. A versão do documento (`templateVersion`) permite reconhecer a forma do payload que os três formatos renderizam.

## Limites explícitos

- Eventos: a RPC usa uma consulta auxiliar owner-scoped em `app_private` para ler até 5.001 linhas em um único statement, retorna no máximo 5.000 e marca `eventsTruncated` quando a linha adicional existe. A RPC pública `financial_activity` continua limitada a 100 por chamada.
- Parcelas a pagar: no máximo 5.000 linhas; contagem e totais consideram todo o conjunto e `truncated` sinaliza que a lista foi limitada.
- Fornecedores e profissionais: no máximo 1.000 linhas por seção; contagem e totais consideram todo o conjunto e `truncated` sinaliza a limitação.
- Esses limites evitam truncamento silencioso. O download é síncrono, autenticado e `private, no-store`; nenhum snapshot financeiro duplicado é persistido.

Campos textuais de XLSX permanecem células string, sem fórmula ou hyperlink. O CSV neutraliza campos iniciados por `=`, `+`, `-` ou `@`; os centavos continuam valores de texto exatos. O PDF, o XLSX e o CSV derivam do mesmo objeto de relatório.

## Verificação T21

Validação executada contra o Supabase local isolado `construlink-local-20260928-a83d`; nenhuma instância remota foi vinculada. PgTAP confere a janela exata de 1.501 reconhecimentos mais eventos financeiros e decisões de crédito. A integração verifica os eventos no recorte dimensional, soma os efeitos de reconhecimento por consulta SQL paginada e testa decisões de crédito aceitas/rejeitadas, isolamento, centavos, saldo parcial e não duplicação de custo. O Playwright é executado na porta `3001` neste ambiente porque a porta `3000` já pertence a outro projeto local.

Comandos focados e resultados registrados em [task-21-report.md](../../.superpowers/sdd/2026-09-28-construlink-implementation/task-21-report.md). O estado de testes e eventuais limitações também está no ledger de execução SDD.
