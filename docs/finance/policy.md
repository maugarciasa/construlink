# Política financeira do Construlink

O financeiro é um controle gerencial da obra, não contabilidade fiscal. Os livros de compromisso, custo reconhecido, obrigação, crédito e caixa são fatos separados. Um contrato pode criar compromisso sem criar custo ou conta a pagar; receber e aceitar material ou serviço cria reconhecimento de custo; pagar uma parcela movimenta caixa e liquida obrigação, sem criar custo.

## Valores, datas e parcelas

BRL é a moeda do MVP. Valores finais são centavos inteiros (`bigint`) e trafegam como strings inteiras no JSON. Quantidade e preço unitário usam decimal textual e são positivos, com até 12 casas inteiras e seis decimais (`numeric(18,6)`). Não se usa aritmética binária para dinheiro. Parcelamentos e calendários mensais aceitam de 1 a 1200 ocorrências.

Datas de fato, registro e vencimento são separadas. Datas civis são `YYYY-MM-DD` no fuso da obra, inicialmente `America/Sao_Paulo`. Registro retroativo altera a competência do relatório sem apagar o instante e autor do registro. Caixa e reconhecimento futuros são proibidos; previsão fica em agenda própria.

O parcelamento distribui os centavos restantes nas primeiras parcelas e preserva o total. Por exemplo, 100 centavos em três parcelas resulta em 34, 33 e 33 centavos. Vencimentos mensais mantêm o dia original quando existe; se não existir, usam o último dia daquele mês. O calendário calcula cada mês a partir do dia original, então 31 de janeiro pode resultar em 28 ou 29 de fevereiro e voltar a 31 de março.

## Compromisso, custo e caixa

- Compromisso representa pedido ou contrato confirmado. Não é custo nem pagamento. Uma previsão ainda não faturada não entra em contas a pagar e permanece sem vencimento definido.
- O comando de compromisso do núcleo atual só aceita itens com quantidade e preço unitário; frete e desconto ficam em zero. A aprovação de cotações deve introduzir rateio explícito por maiores restos antes de usar esse caminho, sem alterar compromissos já confirmados.
- Custo reconhecido representa material recebido e aceito, serviço executado e aceito ou outra despesa cujo fato gerador foi confirmado. Material recebido é custo gerencial mesmo antes da instalação.
- Caixa registra dinheiro realmente movimentado na data informada. Pagar antes do recebimento é antecipação e não custo. Aplicar crédito de fornecedor liquida obrigação sem nova saída de caixa.
- Transferências entre contas da mesma obra têm duas pernas iguais e opostas e não geram custo ou fonte nova. Principal de financiamento não é custo nem receita operacional; juros e tarifas são custos de financiamento.
- Quando o banco paga o fornecedor diretamente, o lançamento exige um empréstimo da mesma obra e registra o desembolso efetivo como principal financiado. Esse pagamento liquida a obrigação sem saída do caixa do proprietário; o custo do item recebido continua reconhecido uma única vez.

## Descontos, devoluções, reembolsos e estornos

Desconto comercial é um ajuste da operação: reduz custo reconhecido e saldo remanescente conforme os itens afetados. Se pagamentos excederem o novo saldo, o excedente vira crédito recuperável do credor; não se subtrai somente do caixa. Multa e juros são itens de custo e obrigação explícitos, vinculados à origem.

Devolução vincula quantidade e valor ao recebimento aceito e reduz custo devolvido. Se ainda houver negociação, custo e crédito reclamado aparecem separados; uma recuperação incerta não é caixa disponível. Abatimento aceito reduz obrigação aberta e, na parte já paga, forma crédito a recuperar. O frete não reembolsável não é automaticamente devolvido. Uma substituição esperada exige novo compromisso explícito.

Reembolso é entrada real de caixa contra crédito recuperável, sem novo custo, e não pode exceder o crédito aceito disponível. Estorno corrige um registro errado e referencia a origem: estornar pagamento reabre a obrigação e reverte caixa, mas mantém custo. Reembolso real não é estorno. Eventos confirmados são imutáveis; correções são reversões vinculadas e, se necessário, um novo evento substituto.

Cancelamento só remove saldo não executado. Se houve recebimento, é necessário devolver ou ajustar o custo. Uma parcela paga não desaparece; alocações excedentes tornam-se crédito recuperável. Sem devolução efetiva de dinheiro, cancelamento não cria entrada de caixa.

## Indicadores

Orçamento ausente significa “não definido”, não zero. Custo realizado agrega reconhecimentos e ajustes líquidos pela data de competência. Total pago agrega liquidações efetivas líquidas de reversões; saída de caixa da obra é apresentada separadamente quando o financiador paga diretamente. Total a pagar soma apenas saldos positivos das parcelas. Compromissos não são somados novamente ao custo.

Saldo financeiro é saldo inicial declarado mais entradas menos saídas; transferências internas se anulam no consolidado. Crédito com fornecedores fica fora do caixa. Projeções identificam parcelas vencidas e compromissos sem vencimento e não duplicam antecipações. Custo estimado final só é confiável quando o restante do escopo tem estimativa revisada; do contrário é “estimativa parcial”. Execução financeira é custo realizado dividido por orçamento vigente positivo e não representa progresso físico.

Relatórios por etapa e ambiente somam `recognition_effects.amount_delta_cents` uma vez por item da operação e incluem reversões com sinal negativo. Usam as etapas e os ambientes atualmente vinculados ao item do orçamento; alterar essa classificação reclassifica o histórico exibido. Itens sem associação explícita aparecem em “Sem etapa” ou “Sem ambiente”. Pagamentos, parcelas, totais de entrega e medições não entram nesses recortes, pois liquidam ou espelham custos já reconhecidos. Filtros de período e dimensões limitam os recortes e eventos; indicadores consolidados continuam no snapshot da obra.

## Invariantes de registro

Parcelas e ajustes somam o valor vigente da obrigação; saldo de parcela nunca é negativo. Alocações e crédito não aplicado reconciliam com o valor líquido do pagamento. Cada comando é idempotente e atômico. Referências permanecem na mesma obra. Recebimento, obrigação e pagamento mantêm estados independentes. Nenhum valor reversível pode ser creditado ou estornado mais de uma vez. Orçamento aprovado é versionado e imutável. Totais são agregados sem depender da página carregada ou de junções que multipliquem linhas.
