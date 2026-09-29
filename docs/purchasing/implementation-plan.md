# T17 — cotações, pedidos e entregas

## Contratos e decisão

O livro financeiro existente representa compromissos e custos realizados com `operations`, `operation_items`, `finance_events`, `commitment_effects` e `recognition_effects`. O executor atual já trata `recognize` de forma idempotente, serializa pelo bloqueio da obra e permite ajustes assinados com quantidade zero. A T17 grava nesse mesmo livro e não altera o dispatcher compartilhado.

Uma cotação enviada é um retrato imutável dos preços e condições informados pelo usuário. Confirmar uma cotação selecionada cria atomicamente um pedido e uma operação confirmada. O compromisso inclui materiais/serviços, frete e desconto: frete acrescenta um efeito positivo; desconto é rateado deterministicamente por valor bruto dos itens como efeito negativo de quantidade zero. O rateio usa método dos maiores restos, desempate por posição e código do item.

Cada entrega chama o comando financeiro existente para reconhecer as quantidades físicas. Na mesma transação, acrescenta os efeitos de frete e desconto proporcionais ao valor bruto acumulado recebido. Assim, o saldo dos efeitos e o custo reconhecido chegam ao líquido contratado sem contar pagamentos como novo custo. Cada ação tem chave idempotente e os snapshots/linhas financeiros são somente inclusão.

As condições de pagamento ficam registradas como texto de referência do fornecedor; gerar parcelas/obrigações segue o fluxo financeiro já existente e é separado da confirmação/recebimento do pedido nesta entrega. Não há carga de cotações reais, coleta automática de fornecedores nem dados fictícios em produção.

## Sequência e critérios verificáveis

1. Test-first: validar schemas monetários, alocações de desconto, payloads e invariantes de entrada com testes unitários RED/GREEN.
2. Modelar a migration aditiva: cotações/itens, pedidos/itens, entregas/itens, RLS, imutabilidade, RPCs autenticadas e execução transacional com o executor de menor privilégio. Não aplicar migration nesta tarefa.
3. Cobrir pgTAP: propriedade por obra, escrita direta negada, confirmação idempotente, total bruto/frete/desconto, entregas parciais, valor líquido reconhecido uma única vez, quantidades excedentes e chaves conflitantes.
4. Cobrir integração local e E2E dos fluxos de cotar → comparar → confirmar → receber parcialmente → conferir o livro. Não rodar integração que dependa da migration até a validação consolidada do projeto.
5. Implementar rota responsiva `/obras/[workId]/compras` e ações server-side autenticadas: cadastro de cotação, comparação, confirmação, entrega e histórico. Nenhum item de navegação global é alterado.
6. Executar Vitest direcionado, ESLint/typecheck dos arquivos próprios e revisão estática da migration. Registrar falhas/limites de execução sem declarar validação que não ocorreu.

## Riscos e limites

- A confirmação e a entrega devem bloquear a linha da obra antes de checar idempotência e saldos, para serializar escritas concorrentes.
- O adaptador de recebimento deve passar uma única chave e chamar o reconhecedor do livro na mesma transação SQL; não chamar RPC por HTTP dentro da transação.
- Frete e desconto são alocados contra o valor bruto dos itens. As regras e arredondamento precisam permanecer determinísticos e ser compartilhados entre SQL e TypeScript.
- O pedido confirmado não gera obrigação de pagamento automaticamente. As condições comerciais ficam visíveis como texto e o usuário usa o módulo financeiro para cadastrar vencimentos/parcelas.
- Nenhuma migration, reset ou gravação no Supabase compartilhado será executada nesta T17.
