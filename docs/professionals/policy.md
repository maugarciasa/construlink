# Política de contratos e medições profissionais

## Reconhecimento financeiro

Rascunhos de medição não alteram orçamento, custo, obrigação ou caixa. Ao aprovar uma medição, o sistema grava uma única operação financeira `record_expense` e a obrigação parcelada dentro da mesma transação que marca a medição como aprovada. O custo é reconhecido pela quantidade aprovada, usando o preço unitário da versão contratual vinculada à medição. A aprovação exige informar o vencimento acordado.

Uma parcela paga, total ou parcialmente, liquida a obrigação por meio do módulo financeiro existente. O pagamento não reconhece novamente o custo. Adiantamentos usam o comando financeiro `advance`: registram a saída efetiva de caixa e criam crédito vinculado ao contrato, sem reconhecer custo. A aplicação desse crédito reduz a parcela sem uma segunda saída de caixa.

## Contratos e escopo

Cada contrato guarda versões imutáveis. Um aditivo acrescenta uma versão completa com motivo, vigência, condição de pagamento e linhas de escopo; não altera versões anteriores. Cada linha guarda o nome e a unidade do escopo como estavam no momento do contrato e referencia o item de construção correspondente. O preço pode ser por unidade, diária ou valor fixo. Diárias devem ser inteiras; uma linha fixa representa uma unidade. Quantidades e preços são decimais controlados de até seis casas e os totais são calculados em centavos pelo PostgreSQL.

A medição guarda a versão contratual usada. Revisões de rascunho são registradas em snapshots imutáveis. A aprovação grava ator, horário, vencimento, valores e identificadores do evento, operação e obrigação financeiros. A produção aprovada consome o saldo de quantidade da linha. Um aditivo não pode remover uma linha já medida, trocar sua unidade/modelo ou reduzir sua quantidade abaixo do que foi aceito. Rascunhos precisam ser revisados e aprovados antes de criar um aditivo, para evitar medições vinculadas a uma versão que deixou de ser a vigente.

## Cancelamentos e estornos

Cancelar uma medição aprovada não apaga registros. O sistema chama o comando financeiro existente `return`, que reverte custo e compromisso de forma auditável. Valores ainda em aberto reduzem a parcela. Valores já pagos geram crédito aceito para o profissional. Se a operação tiver alterações financeiras posteriores, ou houver créditos já aplicados à obrigação, o cancelamento integrado é recusado; reverta primeiro os ajustes relacionados no fluxo financeiro e depois tente novamente. A medição aprovada continua no histórico com seu evento de aprovação e o evento separado de cancelamento.

## Saldos mostrados

- **Valor contratado nesta versão**: soma das linhas da versão atual.
- **Custo aceito**: soma das medições atualmente aprovadas; medições canceladas deixam de compor esse indicador.
- **Saldo de escopo**: valor, ao preço da versão vigente, da quantidade ainda não aprovada.
- **Em aberto a pagar**: obrigação atual menos ajustes e pagamentos/créditos alocados.
- **Parcelas liquidadas**: pagamentos alocados nas obrigações do contrato.
- **Adiantado em caixa**: adiantamentos efetivamente registrados no caixa.
- **Crédito disponível**: crédito do profissional ainda não aplicado.

Esses indicadores têm significados distintos; não devem ser somados como se fossem custos independentes. O custo é reconhecido na aprovação, a obrigação representa o valor devido e caixa registra pagamentos e adiantamentos.

## Controles

As tabelas são legíveis pelo proprietário da obra sob RLS; escritas passam por RPCs com validação server-side e verificação de propriedade. As RPCs de aprovação, adiantamento, uso de crédito e cancelamento chamam comandos do livro financeiro existente dentro da transação, preservando idempotência e evitando duplicação de efeitos. Valores enviados pelo cliente são validados como texto decimal ou centavos e convertidos para `numeric`/inteiros no servidor. Documentos e comprovantes continuam sujeitos às políticas privadas do módulo documental.
