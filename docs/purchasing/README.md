# Cotações e pedidos

O módulo registra propostas recebidas, compara o total líquido, confirma uma proposta como pedido e acompanha recebimentos parciais. As propostas são snapshots imutáveis: uma correção cria uma revisão, preservando a anterior. Uma proposta ainda não aceita não altera compromissos, custos ou caixa.

## Política financeira

Ao confirmar uma cotação, o módulo chama o comando financeiro existente `confirm_commitment` dentro da mesma transação que grava o pedido. O compromisso reconhecido inclui preço, frete e desconto rateados entre os itens por maiores restos, com desempate estável pela ordem dos itens. O preço unitário efetivo é armazenado com seis casas e precisa reproduzir exatamente o valor em centavos aceito pelo livro financeiro; a proposta é recusada se isso não for possível.

O custo é reconhecido somente quando a quantidade é recebida. Cada entrega chama o comando financeiro `recognize` uma vez, com uma chave idempotente, e registra junto a quantidade, data e observações. Repetir a mesma chamada retorna o resultado já gravado. Pagamento liquida parcelas, não reconhece o custo novamente.

As condições de pagamento fornecidas pelo vendedor ficam salvas como texto informativo. A confirmação do pedido não gera parcelas ou obrigação automaticamente. Cadastre vencimentos e parcelas no módulo Financeiro para evitar uma obrigação paralela ou duplicada.

O cancelamento reduz apenas a quantidade não recebida e usa o comando financeiro `cancel`. O contrato financeiro atual exige que o valor cancelado seja alocado integralmente ao saldo de parcelas ainda abertas. Cadastre no Financeiro uma obrigação que cubra esse valor antes de cancelar. Pagamentos parciais são compatíveis quando ainda há saldo aberto suficiente; se o saldo a cancelar já foi pago, registre devolução ou reembolso no Financeiro primeiro. O módulo não cria crédito nem altera pagamentos diretamente.

Entregas e cancelamentos inferiores a um centavo na precisão do preço unitário são recusados. Em uma entrega parcial, informe quantidades que deixem cada parte reconhecida e o saldo restante representáveis em centavos. A quantidade total recebida nunca pode exceder o pedido.

Uma cotação pode reunir itens de um único domínio de custo, conforme o contrato de operações do financeiro. Atributos do escopo são salvos no snapshot e alterações posteriores exigem uma nova revisão antes da confirmação.

## Acesso e rastreabilidade

As tabelas de cotação, pedido e entrega são protegidas por RLS e permitem leitura apenas ao proprietário da obra. Escritas acontecem exclusivamente por RPC autenticada, com validação de obra, bloqueio transacional e chave idempotente. O histórico é somente de inclusão; correções devem ser feitas por nova revisão ou comando financeiro compensatório.

## Verificação

Após a migration ser aplicada ao banco local isolado, execute os testes unitários do módulo com `npx vitest run tests/unit/purchasing`, o teste pgTAP com `npm run test:db` e o teste de fluxo autenticado com `CONSTRULINK_E2E_CONFIG=valid npx playwright test e2e/purchasing.spec.ts`. Os testes de integração usam `tests/integration/purchasing.test.ts` no Supabase local isolado. Não rode reset ou aplique migrations em banco compartilhado para verificar este módulo.
