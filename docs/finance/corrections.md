# Correções financeiras append-only

Os comandos `cancel`, `return`, `adjust`, `refund` e `reverse` criam novos eventos. Eventos, pagamentos, parcelas, alocações, efeitos de custo e de compromisso não são editados nem apagados. Cada chamada passa pelo mesmo bloqueio da obra antes de conferir idempotência e saldos; referências e alocações são limitadas à obra do usuário autenticado. Uma falha de validação aborta a transação inteira, inclusive evento, auditoria e chave de idempotência.

## Cancelamento

`cancel` reduz somente a quantidade ainda não reconhecida de um item confirmado. O valor em centavos precisa corresponder à quantidade pelo preço unitário e ao arredondamento acumulado do item. O comando exige rateio explícito por parcelas e reduz apenas saldos em aberto. Se houver custo reconhecido, parcela já paga ou valor sem rateio seguro, a operação é rejeitada. Cancelamento parcial mantém a operação confirmada; o status vira `cancelled` quando nenhum saldo comprometido ou reconhecido permanece. Pagamento e caixa nunca são apagados nem compensados pelo cancelamento.

## Devolução e desconto

`return` exige item e quantidade previamente reconhecidos. O custo e o compromisso são reduzidos pelo mesmo delta negativo. O valor é distribuído explicitamente entre parcelas em aberto e pagamentos de origem que financiaram a obrigação; as parcelas recebem ajustes negativos, e a parte paga vira um crédito reclamado. Frete fica fora do rateio por item e não é reduzido nem reembolsado automaticamente. Se houve desconto por preço antes da devolução, a devolução é bloqueada porque a base exata por unidade não pode ser inferida com segurança.

`adjust` no modo `discount` reduz custo reconhecido e compromisso para um item específico, sem alterar a quantidade. O valor exige rateio explícito entre saldo aberto e pagamentos anteriores. A parcela paga cria uma reivindicação aceita no mesmo evento, pois o desconto já está acordado. Frete continua fora desse rateio.

Reivindicações são guardadas em `supplier_credit_claims`; decisões parciais e imutáveis ficam em `supplier_credit_claim_decisions`. Enquanto o fornecedor não aceitar, o valor não entra no saldo de crédito utilizável. Cada aceitação cria um efeito `grant`; a rejeição fecha apenas a parcela decidida. A soma das decisões nunca excede a reivindicação.

## Reembolso

`refund` consome somente o saldo livre de um efeito `grant` aceito. Registra pagamento/entrada de caixa positiva na conta escolhida e um efeito negativo que consome o crédito. Não altera custo. Reembolsos parciais são possíveis; repetição com outra chave não pode exceder o saldo.

## Estorno

`reverse` sempre informa o evento e pagamento de origem. Para pagamentos em dinheiro de `pay` e `record_expense`, recebe alocações explícitas por parcela, grava alocações negativas e uma perna de caixa positiva. Isso reabre a obrigação e compensa a saída de caixa sem remover o custo reconhecido. O total estornado não pode exceder alocação líquida ainda reversível nem valores já reivindicados como crédito.

Também é permitido estornar parcialmente um `advance` enquanto o crédito concedido ainda estiver livre; o comando retira o crédito e repõe o caixa. Um estorno de `refund` retira caixa e restaura o crédito original, limitado ao valor daquele reembolso específico ainda não estornado. Reversões de pagamentos `bank_direct`, de operações de financiamento ou de outros tipos de evento são rejeitadas: o modelo atual não tem vínculos suficientes para reabrir todas as obrigações e fontes sem rateio implícito.

## Limites conhecidos

- A migração de compromisso existente cria compras sem frete e sem desconto agregado; ajustes novos continuam ligados a itens. Frete não reembolsável permanece registrado no valor original.
- Uma devolução depois de um desconto de preço no mesmo item exige uma base explícita de avaliação por unidade, ainda indisponível; o comando retorna erro em vez de estimar rateio.
- Cancelamento e devolução precisam identificar parcelas e pagamentos correspondentes. O sistema não escolhe FIFO nem reparte valores silenciosamente.
- Os efeitos corrigem livros gerenciais, não substituem nota de crédito, conciliação bancária ou escrituração fiscal.

Os casos executáveis ficam em `supabase/tests/reversals.test.sql`, `tests/integration/reversals.test.ts` e `tests/unit/finance-adjustments.test.ts`.
