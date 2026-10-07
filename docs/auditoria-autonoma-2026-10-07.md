# Auditoria autônoma de bugs — 2026-10-07

Foram concluídas exatamente três rodadas, sem correções. Base: HEAD `d0c1d4b`, com alterações preexistentes em `next-env.d.ts` e `supabase/config.toml` preservadas. Produção não foi acessada.

A aplicação auditada é de gestão de obras: orçamento, profissionais/contratos/medições, compras/entregas, financeiro/contas/aportes, documentos, referências e evolução/cronograma. Não foram encontrados módulos autônomos de vendas, estoque comercial, CRM de clientes ou agenda de atendimentos; não se classificou ausência desses módulos como bug.

## Lista consolidada, em ordem de correção

| # | Prioridade | Bug | Módulo | Impacto | Evidência | Confiança | Rodada |
|---|---|---|---|---|---|---|---|
| 1 | P1 | Scanner ignora orçamento e contabilização de IA | Financeiro / IA | Chamadas pagas repetidas sem consumir o limite mensal da aplicação | `finance/actions.ts:425–457` chama diretamente o provedor; ensaio com orçamento de US$ 0,000001 fez 3 chamadas e 0 RPCs de reserva/registro | Alta | 2 |
| 2 | P1 | Erro após commit pode trocar a chave de repetição e duplicar lançamento | Financeiro / formulários | Aporte ou despesa pode ser lançado novamente após perda da resposta | `daily-workflows.tsx:150`, `finance/actions.ts:301–335`, página de contas:42; falha simulada produziu valores confirmados `1000, 2000, 2000` centavos | Alta no mecanismo; sem E2E de rede | 3 |
| 3 | P1 | RLS torna invisível a configuração do verificador de documentos | Documentos / fotos / referências / exportação | Credencial correta é rejeitada; reserva, confirmação, abertura mediada e importação falham | Migration `20260930142908`:5 e helper `20260928044920`:52–79; configuração visível ao postgres, invisível ao executor; verificação retorna false | Alta; reproduzido no banco | 3 |
| 4 | P1 | Criação e aditivo de contrato omitem `p_reason` obrigatório | Profissionais / OS | Impede salvar contratos pela aplicação | `professionals/commands.ts:39–40`; PostgREST local devolveu `404/PGRST202`; remoção confirmada em `d67fced` | Alta; reproduzido na API | 1 |
| 5 | P1 | Preenchimento de nota com um item ignora total líquido | Despesas / scanner | Valor proposto pode exceder a nota e virar custo/obrigação incorretos | `daily-workflows.tsx:102–108`; quantidade 2 e total R$ 18 preenchem R$ 20 com preço unitário R$ 10, ou R$ 36 quando preço unitário é zero | Alta; função executada | 1 |
| 6 | P2 | PDF é enviado como `input_image` | Scanner / provedor IA | Formato oferecido pela interface não é enviado no contrato aceito pela API | `provider-transport.ts:143–158`; captura local mostra `input_image` com `data:application/pdf`; API requer `input_file` | Alta; contrato e payload conferidos | 2 |
| 7 | P2 | Datas vazias invalidam filtros financeiros | Histórico / contas a pagar | Filtrar só fornecedor/estado/categoria ou apenas uma data abre “Filtros inválidos” | Página financeira:44–45 preserva `""`; `finance/activity.ts:55–56` aceita data ou ausência, não string vazia | Alta; schema executado | 1 |
| 8 | P2 | Limite global de 500 oculta registros operáveis sem paginação | Profissionais | Medições somem do painel; créditos/parcela abertos podem ficar fora dos seletores | Migration `20260929210000`:1555,1592,1617; 501 rascunhos persistidos, apenas 500 retornados | Alta; reproduzido no banco | 3 |
| 9 | P2 | Status de atraso usa fuso da sessão do banco | Contas a pagar | Parcela pode aparecer vencida antes da hora ou permanecer aberta após vencer na obra | Migration `20260928045040`:82 usa `current_date`; ensaio retornou `open` para vencimento anterior ao dia da obra | Alta; reproduzido no banco | 2 |
| 10 | P3 | Logout elimina a página offline e não a repõe | PWA / autenticação | Próxima navegação sem rede retorna erro do navegador em vez da página de contingência | `public/sw.js:7–12,29,44`; worker instalado respondeu 200 antes da limpeza e `Response.error()` depois | Alta; worker executado em VM | 3 |

Total: **10 bugs — P0: 0; P1: 5; P2: 4; P3: 1.**

Top 10 para corrigir primeiro: **1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10**. A ordem considera abuso financeiro, duplicação de lançamentos, abrangência entre módulos, bloqueio de operações e frequência. Não foi confirmado vazamento entre tenants nem impacto que justifique P0.

## Evidências e cenários

### 1. Limite financeiro de IA contornado pelo scanner

`scanReceiptAction` valida usuário, obra, tamanho/MIME e a presença de configuração. Depois chama `createOpenAiAssistantProvider` e `scanReceiptImage` diretamente. Não chama `reserve_assistant_request`, `finish_assistant_request` nem um limitador de frequência. O retorno de tokens do provedor também não é contabilizado nesse fluxo.

O contraste é `src/modules/assistant/workflows.ts:101–130`: o assistente de texto calcula a reserva e consulta o orçamento no banco antes da chamada paga. Ler um orçamento positivo em `readAssistantConfig` não controla consumo acumulado.

Validação: ação real carregada por transpilation TypeScript, sessão/obra/provedor substituídos por doubles; orçamento configurado de US$ 0,000001; três requisições sequenciais; resultado `providerCalls: 3, rpcCalls: 0`. Nenhuma chamada paga real foi realizada. Exploração exige usuário autenticado com obra e IA configurada.

### 2. Perda da chave após falha de resposta

O formulário usa `state.nextIdempotencyKey ?? initial`. A ação ignora `_state` e devolve apenas `{error}` em falha. A página de contas gera `randomUUID()` como prop inicial a cada renderização, enquanto um sucesso retorna outra chave pelo estado e revalida a própria página.

Sequência: um aporte termina com sucesso; o formulário passa a usar a chave retornada pela ação. O segundo aporte confirma no banco, mas a resposta da RPC se perde. O catch devolve somente erro; o formulário abandona a chave do segundo aporte e volta à prop inicial. Reenviar passa outra chave à RPC, de modo que a idempotência por chave do banco não reconhece a repetição.

Ensaio: `fundAccountAction` real, armazenamento idempotente simulado e erro injetado após registrar o segundo comando. Valores registrados: `[1000, 2000, 2000]`; `retryKeyChanged: true`. A atualização de props na revalidação foi modelada conforme a página e a documentação Next instalada. Não houve teste de perda de pacotes em navegador. A mesma expressão aparece nos formulários de compras, profissionais e estorno; isso é uma única causa raiz, não bugs separados.

### 3. RLS do verificador

A migration habilita RLS em `app_private.document_verifier_config`, mas não cria política para `construlink_finance_executor`. Esse papel não é proprietário da tabela nem possui BYPASSRLS. A função `has_document_verifier_credential` é SECURITY DEFINER pertencente justamente a esse executor; portanto sua consulta passa a retornar zero linhas.

Prova local em `BEGIN ... ROLLBACK`: gravar hash conhecido e configurar o header correspondente; `count(*)` como postgres = 1; `has_document_verifier_credential()` = false; `count(*)` como executor = 0. Consultas ao catálogo confirmaram ausência de policy nessa tabela.

Consequências rastreadas: `reserve_private_document`, `claim_private_document_upload`, `confirm_private_document`, `document_workflow_record`, importação de referências e recuperação do arquivo fonte dependem dessa verificação. Exportar obra com anexos prontos também passa por `getDocumentUrl`. Não há evidência de perda física dos arquivos.

Regressão introduzida em `2b62ecf`. As falhas atuais das suítes SQL de documentos/referências e da integração de Storage confirmam o efeito. Não é apenas ausência de segredo no ambiente: a prova usa segredo/hash corretos dentro da mesma transação.

### 4. Contrato incompatível entre aplicação e RPC

A assinatura instalada contém 14 argumentos, incluindo `p_reason text` sem default. O schema valida `reason`, a Server Action o fornece ao adaptador, mas `saveProfessionalContract` não o repassa à RPC. Captura dos argumentos do adaptador: `Object.hasOwn(args, 'p_reason') === false`. Enviar esse payload à API local retorna `404/PGRST202`, antes de executar o corpo SQL.

`git show d67fced -- src/modules/professionals/commands.ts` mostra a remoção de `p_reason: input.reason` no mesmo trecho que passou a mapear as linhas. Os testes de integração de profissionais passam porque chamam a RPC diretamente com `p_reason`; os unitários de contratos verificam schemas. Existe E2E do fluxo de criação, mas ele não foi executado nesta auditoria.

### 5. Total da nota versus total proposto

Com apenas uma linha, o preenchimento preserva a quantidade e usa o preço unitário bruto. Não reconcilia `data.totalCents` nem `item.totalCents` com descontos/acréscimos. Se preço unitário vier zero, usa o total da linha como preço unitário e ainda multiplica pela quantidade.

Função real executada com uma linha, quantidade 2, total líquido 1800 centavos: preço unitário 1000 gera campos `2 × 10,00` (R$ 20); preço unitário 0 gera `2 × 18,00` (R$ 36). O schema de extração permite preço unitário zero. O usuário ainda precisa enviar o formulário; não se afirmou lançamento automático sem confirmação.

### 6. PDF fora do contrato da API

A ação permite `application/pdf`, mas `generateMultimodal` sempre cria `type: 'input_image'`. Um fetch substituto capturou a requisição real gerada: `[{"type":"input_image","image_url":"data:application/pdf;base64,..."}]`.

A documentação oficial define PDF em `input_file`, com `filename` e `file_data` para base64: https://developers.openai.com/api/docs/guides/file-inputs . Não foi enviado documento a serviço externo para reproduzir a rejeição.

### 7. Filtros sem data

Formulário HTML GET envia campos de data vazios como `from=&to=`. A página repassa ambos sem converter `""` em ausência. O schema `z.iso.date().optional()` os rejeita. Mesmo escolher somente fornecedor ou estado falha; preencher apenas uma extremidade do intervalo também falha. Execução de `financialActivityFiltersSchema.safeParse` com essas strings retornou false.

### 8. Truncamento de profissionais

`professional_overview` limita listas globais da obra a 500 e não recebe offset/cursor. A UI depende exclusivamente delas. Os seletores de aplicação de crédito filtram por contrato/saldo apenas depois de receber o subconjunto; o limite de parcelas é aplicado antes de eliminar quitadas. Assim, 500 parcelas antigas podem ocupar a resposta e excluir uma parcela nova aberta.

Prova local: criar contrato e 501 rascunhos pelas RPCs, consultar contagem e overview, reverter a transação. Saída: `persisted_drafts=501`, `exposed_drafts=500`. Não há outra página de detalhe de medição que permita recuperar o rascunho omitido pela navegação normal do módulo. A evidência demonstra ocultação, não exclusão dos registros.

### 9. Data civil incorreta para atraso

`financial_payables` usa `due_on < current_date` sem consultar `works.timezone`. O formulário, por outro lado, deriva a data da obra. Prova com obra `Pacific/Kiritimati` e sessão `Etc/GMT+12`: data da sessão 2026-10-06, data da obra 2026-10-08, vencimento 2026-10-07, status devolvido `open`. A mesma causa faz uma obra brasileira ficar adiantada em relação ao vencimento quando a sessão está em UTC perto da meia-noite UTC.

Fixture criada por comando financeiro real; transação revertida. Não foi alterado o fuso global do servidor.

### 10. Contingência offline após logout

O logout envia `CLEAR_PWA_SHELL`, que remove o cache inteiro. O precache ocorre somente em `install`; registrar de novo o mesmo service worker não força reinstalação. Navegações online não repõem `/offline.html`. Na próxima falha de rede, o fallback não encontra a página e retorna `Response.error()`.

O worker real foi executado em VM reutilizando o harness dos testes: instalação → navegação offline = HTTP 200; mensagem de limpeza → navegação offline = tipo `error`. Não houve demonstração de vazamento de dados; o problema é perda da contingência prometida.

## Execução das três rodadas e limites

- Rodada 1: ações/formulários, contratos e medições, despesa/pagamento/aporte/estorno, compras/entregas/cancelamento, orçamento, classificação, documentos e progresso. Confirmados #4, #5 e #7.
- Rodada 2: catálogo SQL, políticas RLS, funções privilegiadas, ownership, FKs compostas, comandos financeiros, integrações IA/Storage, exportação e fuso. Confirmados #1, #6 e #9.
- Rodada 3: commits recentes, migrations instaladas, diferenças aplicação/RPC, testes versus adaptadores, falha após commit, limites de volume e navegação offline. Confirmados quatro problemas novos: #2, #3, #8 e #10. A origem histórica de #4 foi validada sem duplicá-lo.

Resultados:

- `npm run test:unit`: **57 arquivos, 293 testes aprovados**.
- `supabase test db --local --workdir .`: **26 arquivos, 825 asserções executadas, FAIL**. `document_workflows` interrompe na credencial inválida; `reference_imports` recebe 42501 onde esperava chegar à validação 23503. Relacionados a #3.
- Integração focada: isolation, concurrency, professionals, purchasing, payments, reversals; **6 arquivos, 18 testes aprovados, 2 falhas**. Storage falha por #3. O teste que exige cadastro público fechado conflita com `enable_signup=true` já presente no working tree; não foi contado como bug.
- Banco local: **55 migrations** e **62/62 tabelas públicas com RLS**; nenhuma função pública SECURITY DEFINER executável por anon; nenhuma função SECURITY DEFINER nos schemas inspecionados sem search_path explícito. Isso não equivale a garantia universal de isolamento.
- Validações adicionais por execução de funções reais, inspeção de payload, catálogo e SQL transacional descritas acima. Nenhuma correção, migration nova ou chamada paga de IA.
- As provas SQL específicas usam rollback. Os testes de integração usam fixtures locais e limpeza própria; a fixture extra criada pelo teste de signup que falhou foi identificada e removida individualmente.
- Não foram executados E2E em navegador, build de produção ou testes contra produção. Não foram inspecionados logs/dados de clientes reais. Os resultados descrevem o checkout e o banco local, não afirmam que a mesma versão está implantada.

Único artefato persistente criado pela auditoria: este relatório. Alterações locais anteriores preservadas.
