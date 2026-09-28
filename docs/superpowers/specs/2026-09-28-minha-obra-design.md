# Minha Obra — arquitetura e especificação

Data: 28/09/2026. Estado: proposta técnica para implementação; produto ainda não desenvolvido.

## 1. Objetivo e limite desta entrega

Aplicação pessoal para o proprietário controlar diariamente custos, obrigações, pagamentos, documentos e execução de uma residência. Execução deve concluir as fases 0 a 5 descritas pelo escopo. Cada tela publicada corresponde a funcionalidade real; nenhum botão simula integração incompleta.

Sem SaaS comercial, assinaturas, cobrança de clientes, equipes empresariais ou dependência do Nallon. Ter múltiplas obras não significa criar uma plataforma multitenant empresarial: cada obra pertence a um usuário; colaboração poderá ser avaliada posteriormente.

Configuração inicial sugerida, sempre editável e apresentada para confirmação: residência térrea, terreno 10 × 25 m, jardim/recuo frontal, garagem para dois carros, suíte master frontal com closet, escritório, estar/jantar/cozinha integrados, quarto adicional, banheiro social, suíte secundária, gourmet nos fundos e lavanderia. Sem piscina. Não preencher área construída, medidas dos cômodos, quantitativos, preços, datas ou orçamento presumidos. Ausência de orçamento significa “não definido”, não zero.

## 2. Inspeção verificada

| Item | Evidência em 28/09/2026 |
|---|---|
| Pasta | `C:\Users\Mau\Documents\ChatGPT\Construir` |
| Conteúdo inicial | Apenas `.git`; nenhum código de aplicação |
| Git | Branch `master`, sem commits e sem remotos cadastrados |
| Ferramentas disponíveis | Node v26.7.0; npm 11.19.0; Git 2.55.0.windows.3; Docker CLI 29.8.0; Supabase CLI 2.117.0 |
| Não verificado | Docker daemon, serviços locais, acesso ao EasyPanel, domínio, SMTP e projetos Supabase |
| Não realizado | Instalação de dependências, criação de recursos remotos, aplicação de migrations, deploy ou testes de software |

Usar este repositório vazio como raiz independente. Não mover para outra pasta nem modificar outros projetos. Selecionar e fixar versões estáveis compatíveis de Node/Next/React na implementação; o Node instalado não determina automaticamente o runtime de produção. Lockfile e imagem Docker devem tornar a seleção reproduzível.

## 3. Referência pública e fontes

Consulta pública à [ConstruApp](https://constru.app.br/) em 28/09/2026: a página anuncia orçamento, financeiro, cotações, medições, etapas, fotos, relatórios, SINAPI e CUB. Há formulário público para estimativa por área, estado e padrão. Os fluxos autenticados e a correção dos cálculos internos não foram verificados. Isso serve como inventário conceitual, não como prova de comportamento ou modelo financeiro a reproduzir.

Adotar a ligação entre orçamento, execução e financeiro e a facilidade de registro móvel. Excluir portal comercial do cliente, propostas comerciais, assinaturas digitais, ponto e almoxarifado do MVP. Criar identidade, textos e componentes próprios; não reutilizar ativos da referência.

Fontes técnicas consultadas:

- [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security): políticas por proprietário, grants mínimos e testes positivos/negativos.
- [Supabase Storage](https://supabase.com/docs/guides/storage/security/access-control): controle de acesso aos objetos.
- [Supabase backups](https://supabase.com/docs/guides/platform/backups): backup do banco não inclui os objetos do Storage; preservar ambos.
- [Next.js self-hosting](https://nextjs.org/docs/app/guides/self-hosting): referência para hospedagem própria.
- O índice `https://supabase.com/changelog.md` retornou erro na consulta. Rever changelog e APIs efetivas antes de fixar versões na execução.

## 4. Abordagens consideradas

| Opção | Vantagem | Custo ou risco | Decisão |
|---|---|---|---|
| CRUD direto pelo navegador | Pouco código inicial | Escritas relacionadas e regras financeiras podem ser contornadas | Rejeitada para financeiro |
| Monólito modular Next.js + Supabase + comandos SQL transacionais | Uma aplicação, domínio centralizado e fácil operação | Exige contratos e testes de banco rigorosos | Adotada |
| API separada, filas e microsserviços | Escala organizacional | Mais infraestrutura e transações distribuídas sem necessidade atual | Rejeitada |

O modelo é um controle gerencial de construção, não um sistema contábil fiscal. Usar registros financeiros tipados e imutáveis, com correções por eventos vinculados; não implantar event sourcing genérico, ERP contábil completo ou filas no MVP.

## 5. Arquitetura

```mermaid
flowchart TD
  U[Proprietário: celular ou desktop] --> N[Next.js App Router]
  N --> A[Supabase Auth: sessão validada no servidor]
  N --> V[Zod: validação e autorização]
  V --> Q[RPCs transacionais e consultas agregadas]
  Q --> P[PostgreSQL: RLS, constraints e auditoria]
  N --> S[Storage privado: anexos e URLs temporárias]
  C[CI: testes e build] --> I[Imagem Docker imutável]
  I --> E[EasyPanel: HTTPS e health checks]
  E --> N
  P --> B[Backup criptografado do banco]
  S --> O[Backup separado dos objetos]
```

- Next.js App Router, React, TypeScript strict. Server Components para leitura inicial; Client Components somente onde há interação, formulários e gráficos.
- Tailwind, shadcn/ui, Lucide, React Hook Form, Zod e Recharts. Componentes locais com tokens próprios.
- Supabase Auth e PostgreSQL; cliente servidor usando sessão do usuário. Validação de sessão no servidor em cada ação sensível; não confiar somente no middleware ou layout.
- Leituras com RLS. Escritas financeiras somente pelos comandos transacionais descritos abaixo. Não encadear inserts do navegador para simular uma transação.
- Vitest para funções puras; pgTAP e cliente Supabase local para banco/RLS; Playwright para fluxos reais.
- Docker apenas para a aplicação em produção, com Supabase gerenciado independente. Supabase local para desenvolvimento/testes. Hospedar Supabase inteiro no VPS não é o padrão escolhido.
- Sem cache compartilhado de dados privados. Agregações em SQL, paginação por cursor para listas e exportações completas por snapshot consistente.

### Fronteiras e estrutura prevista

```text
src/
  app/
    (auth)/entrar/page.tsx
    (auth)/recuperar-senha/page.tsx
    auth/callback/route.ts
    (private)/layout.tsx
    (private)/obras/page.tsx
    (private)/obras/[obraId]/page.tsx
    (private)/obras/[obraId]/configuracoes/page.tsx
    (private)/obras/[obraId]/orcamento/page.tsx
    (private)/obras/[obraId]/financeiro/page.tsx
    (private)/obras/[obraId]/financeiro/novo/page.tsx
    (private)/obras/[obraId]/financeiro/[lancamentoId]/page.tsx
    (private)/obras/[obraId]/contas-a-pagar/page.tsx
    (private)/obras/[obraId]/contas/page.tsx
    api/health/live/route.ts
    api/health/ready/route.ts
    api/exports/[exportId]/route.ts
    globals.css
  components/ui/
  components/layout/
  lib/supabase/{server,client}.ts
  lib/{money,dates,errors}.ts
  modules/auth/
  modules/works/
  modules/budget/
  modules/finance/{schemas,commands,queries,types}.ts
  modules/finance/components/
  modules/documents/
  modules/dashboard/
  modules/exports/
  types/database.generated.ts
supabase/
  config.toml
  migrations/
  tests/
tests/{unit,integration,helpers}/
e2e/
scripts/{backup,restore-check}.mjs
docs/{architecture,finance,design,operations,validation}/
.github/workflows/ci.yml
Dockerfile
compose.yaml
.dockerignore
.env.example
README.md
```

Módulos e telas surgem com funcionalidade testada. Comprovantes usam um subconjunto na fase 1; biblioteca completa fica na fase 3. Exportação integral de dados é fase 1; relatórios PDF/XLSX ficam na fase 4.

## 6. Política financeira

### 6.1 Três datas e três fatos distintos

1. **Compromisso:** pedido/contrato confirmado pelo proprietário, inclusive obrigação simples no MVP. Não é custo nem pagamento.
2. **Custo reconhecido:** material efetivamente recebido e aceito na obra; serviço ou diária efetivamente executado e aceito; documentação/taxa quando o fato gerador é confirmado pelo usuário. Terreno entra como aquisição separada quando o usuário confirma o reconhecimento. Não inferir reconhecimento pela emissão de boleto, assinatura do contrato ou pagamento.
3. **Caixa:** dinheiro efetivamente movimentado na data informada. Baixar parcela não cria custo.

Guardar `occurred_on` (data do fato), `recorded_at` (instante UTC de registro) e data de vencimento separadamente. Datas civis no fuso da obra, inicialmente `America/Sao_Paulo`. Proibir caixa e reconhecimento futuros; previsão futura usa agenda própria. Lançamento retroativo recalcula relatórios por competência, preservando quando e por quem foi registrado.

Materiais recebidos são custo gerencial da obra, mesmo antes de instalação. Não há estoque ou capitalização contábil no MVP. Progresso físico não deriva automaticamente do percentual gasto.

### 6.2 Dinheiro e quantidades

- Moeda única BRL no MVP. Dinheiro persistido em `bigint` de centavos; transporte JSON como string inteira; operações TypeScript com `bigint`. Nunca `parseFloat`, soma em `number` ou arredondamento binário financeiro.
- Tipos Supabase/PostgREST gerados podem mapear PostgreSQL `bigint` e `numeric(18,6)` para TypeScript `number`; não ler esses valores financeiros diretamente no cliente, pois a precisão pode perder-se no JSON antes da conversão. Consultas financeiras serializam centavos e decimais exatos como texto no SQL (RPC/view) e só então convertem na aplicação.
- Quantidade `numeric(18,6)`; preço unitário em reais `numeric(18,6)` para permitir preços menores que um centavo. Multiplicação e conversão para centavos no PostgreSQL, arredondamento comercial por item. Entrada/saída decimal textual; testes equivalentes na camada pura.
- Frete e desconto comerciais rateados por valor bruto, método de maiores restos, desempate por ID estável. Soma do rateio igual ao total original. Total comercial não negativo. Desconto maior que base é rejeitado.
- Parcelamento distribui restos de centavos pelas primeiras parcelas. Ex.: 100 centavos/3 = 34, 33, 33. Vencimento mensal em dia inexistente usa último dia do mês, exibido antes da confirmação.
- Conversão para `number` permitida somente na projeção visual dos gráficos, com limite seguro e indicação de escala. Totais, tooltips e exportações usam valores exatos.

### 6.3 Invariantes obrigatórios

| ID | Regra |
|---|---|
| F01 | Uma operação comercial tem itens e valor líquido confirmado; parcelas não são itens de custo. |
| F02 | Quantidade recebida líquida não excede quantidade contratada vigente; valor reconhecido é derivado dos recebimentos/aceites e ajustes. |
| F03 | Toda obrigação tem parcelas; soma dos valores originais e ajustes das parcelas = valor vigente da obrigação. |
| F04 | Saldo de parcela = valor vigente − liquidações líquidas; nunca negativo. Crédito do fornecedor fica separado, sem mascarar contas vencidas. |
| F05 | Pagamento registra saída e alocações na mesma transação. Soma das alocações + saldo de adiantamento não aplicado = valor líquido disponível desse pagamento. |
| F06 | Pagamento e aplicação de adiantamento não alteram custo. Um pagamento pode liquidar várias parcelas do mesmo credor e obra. |
| F07 | Transferência entre contas da mesma obra gera duas pernas iguais e opostas, sem custo ou nova fonte de recurso. |
| F08 | Nenhum evento confirmado pode ser apagado ou ter valor sobrescrito. Corrigir por reversão vinculada e, se necessário, substituição. |
| F09 | Cada comando usa chave idempotente por usuário/obra. Repetir payload retorna resultado original; mesma chave com payload diferente dá conflito. |
| F10 | Validação, locks, registros de efeitos e auditoria acontecem na mesma transação; falha em qualquer etapa não deixa efeitos parciais. |
| F11 | Todas as referências de negócio pertencem à mesma obra; FKs compostas impedem vínculo entre obras mesmo do mesmo usuário. |
| F12 | Recebimento, obrigação e pagamento guardam estados independentes; “pago” não implica “recebido”. |
| F13 | Crédito, devolução ou estorno não pode exceder saldo reversível da origem. A mesma parcela de valor não pode ser revertida duas vezes. |
| F14 | Orçamento inicial aprovado é imutável. Revisão cria nova versão aprovada e não altera custo, dívida ou caixa. |
| F15 | Principal de financiamento não é custo nem receita operacional. Juros/tarifas são custos do escopo financiamento. |
| F16 | Totais não dependem da página carregada, do limite REST ou da junção multiplicadora de itens × parcelas × pagamentos. |

### 6.4 Operações e tratamento de exceções

**Despesa à vista:** formulário solicita descrição, credor, classificação, data, valor e conta; pergunta se material/serviço já foi recebido. Comando único cria operação, item, obrigação, parcela e pagamento; cria reconhecimento somente se recebido. Se não recebido, identificar visualmente como pagamento antecipado.

**Obrigação parcelada:** confirmar a responsabilidade de pagar constitui obrigação no controle gerencial, mesmo sem recebimento. A operação pode ser apenas um compromisso ainda não faturado: nesse caso não integra contas a pagar; permanece na previsão de valores sem vencimento definido. Não mostrar esse controle como balanço contábil fiscal.

**Adiantamento sem obrigação:** saída vinculada ao credor e obra, sem custo e sem inventar parcela. Ao criar obrigação, aplicar o crédito por alocação sem nova saída. Obrigações pagas antes do recebimento também aparecem como antecipadas; o indicador de antecipação não é somado ao custo.

**Entrega parcial:** reconhecer apenas os itens/quantidades aceitos. Frete comercial integra custo conforme o rateio recebido; frete contratado separadamente reconhece por serviço aceito. A devolução de material não devolve automaticamente frete não reembolsável.

**Desconto comercial:** alterar operação por ajuste; reduzir custo já reconhecido e remanescente na proporção correspondente aos itens afetados. Se houver pagamento excedente, converter excesso em crédito recuperável do credor. Desconto por antecipação efetivamente concedido segue esse tratamento, com motivo registrado. Nunca subtrair somente do caixa.

**Juros/multa por atraso:** item de custo adicional e obrigação explícita, vinculados à origem e classificados em financiamento/encargos; pagamento apenas liquida. Principal original permanece rastreável.

**Cancelamento:** cancelar apenas saldo não executado quando não existe devolução. Se houver recebimento, exigir devolução/ajuste de custo correspondente. Parcela paga não desaparece: desassociar alocações excedentes e constituir crédito recuperável na mesma transação. Sem devolver dinheiro, não criar entrada de caixa.

**Devolução:** evento vincula quantidade/valor à aceitação original, reduz custo devolvido e ajusta compromisso. Se substituição for esperada, registrar novo compromisso explícito ou estimativa restante; não presumir economia definitiva. Reduzir obrigação aberta quando o credor aceitar abatimento; na parte já paga, gerar crédito a recuperar. Permitir devolução ainda em negociação sem baixar dívida: custo e crédito reclamado aparecem separados, sem tratar recuperação incerta como caixa disponível.

**Reembolso:** entrada de caixa contra crédito recuperável, sem reconhecimento de custo adicional. Valor nunca excede crédito aceito disponível. Registrar separadamente recebimento, compensação em outra obrigação do mesmo credor e baixa de crédito não recuperável; eventual perda vira ajuste de custo identificado.

**Estorno:** correção de registro errado, total ou parcial, vinculada à origem. Estorno de pagamento reabre obrigação e reverte caixa; custo permanece. Reembolso real não é estorno. Quando há dependências consumidas (adiantamento aplicado, crédito compensado), bloquear reversão isolada e informar dependências; desfazer em ordem inversa em comando transacional explícito.

**Edição:** rascunho sem efeitos é editável. Confirmado exige correção auditada. Categorias, ambientes, etapas e contas vinculados são arquivados, nunca removidos em cascata. Reclassificação mantém histórico anterior. Não excluir obra com registros financeiros; arquivar.

**Financiamento:** desembolso do banco aumenta caixa e principal de dívida, vinculado à fonte. Cronograma de amortização gera obrigações de principal, sem custo. Juros/tarifas geram itens próprios. Amortização reduz dívida e caixa. Empréstimo pago diretamente ao fornecedor registra liquidação sem caixa próprio e aumento da dívida; não fabricar entrada/saída na conta bancária. MVP permite lançar manualmente principal, encargos e cronograma; não calcula tabelas SAC/Price nem integra banco.

**Contas:** cada conta pertence a uma obra, podendo representar subconta gerencial de uma conta bancária real. Não prometer conciliação bancária. Transferência entre obras fica fora do MVP; movimentos precisam ser registrados explicitamente como retirada/aporte em cada obra, sem custo. Saldo inicial exige declaração do usuário; é caixa inicial, não receita. Saldo negativo informado é permitido com alerta, para não impedir registro fiel de fatos reais.

### 6.5 Indicadores e projeção

Todas as métricas têm obra, escopo e data de referência explícitos. Separar acumulado da obra dos movimentos no período selecionado.

| Indicador | Fonte e fórmula |
|---|---|
| Orçamento inicial | Soma dos itens da primeira versão aprovada; ausente = não definido |
| Orçamento vigente | Soma dos itens da versão aprovada atual |
| Custo realizado R | Soma dos reconhecimentos e ajustes líquidos por data de competência |
| Total pago | Liquidações monetárias efetivas, inclusive pagamento direto do financiador, líquidas de estornos/reembolsos comerciais; aplicação de crédito não conta novamente |
| Saída de caixa da obra | Pagamentos saídos das contas; mostrar separada do total pago quando há financiador direto |
| Total a pagar | Soma dos saldos positivos das parcelas; separar construção, terreno, documentação, encargos e principal de dívida |
| Compromissos assumidos | Total comercial líquido confirmado; inclui parcela já realizada, não somar a R |
| Compromisso ainda a realizar K | Valor confirmado que falta reconhecer, por item; descontar cancelamentos e evitar subtrair recebimentos duas vezes |
| Saldo financeiro | Saldos iniciais + entradas efetivas − saídas efetivas; transferências internas zeram no consolidado |
| Crédito com fornecedores | Adiantamentos livres + créditos recuperáveis disponíveis; apresentado fora do caixa |
| Previsão de desembolsos | Parcelas abertas por vencimento; atrasadas em grupo próprio; compromissos não faturados em grupo “sem vencimento”, deduzindo antecipações aplicáveis sem duplicar parcelas |
| Custo estimado final EAC | R + K + U, onde U = estimativa manual versionada do escopo ainda não contratado |
| Variação orçamentária | EAC − orçamento vigente; valor positivo significa estouro. Mostrar também comparação com inicial |
| Execução financeira | R / orçamento vigente, apenas quando orçamento > 0; não equivale a progresso físico |

U deve ser vinculado aos mesmos itens estáveis de escopo usados no orçamento e compromissos. Ao contratar parte do escopo, exigir atualização simultânea de U ou marcar a projeção “desatualizada”; nunca consumir U silenciosamente por valor, pois preço contratado pode divergir do previsto. Mostrar cobertura: itens sem estimativa, data da revisão e autoria. Sem estimativa de todo o restante, exibir “estimativa parcial”, nunca custo final confiável. Sugestão baseada no orçamento é rascunho, requer revisão. Orçamento não é previsão automaticamente.

Construção, terreno, documentação e encargos de financiamento são dimensões separadas. Consolidado apresenta investimento registrado a custo histórico; não equivale ao valor de mercado do imóvel. Principal da dívida aparece à parte. Não deduzir financiamentos dos custos da obra.

### 6.6 Exemplos de aceite (somente testes)

| Caso | Resultados esperados |
|---|---|
| Compra recebida de R$ 10.000, duas parcelas de R$ 5.000 | Custo 10.000; pago 0; a pagar 10.000 |
| Pagamento de R$ 2.000 da primeira parcela | Custo 10.000; pago 2.000; a pagar 8.000 |
| Quitação dos R$ 8.000 restantes | Custo 10.000; pago 10.000; a pagar 0 |
| Compra de R$ 10.000 ainda não recebida, com R$ 2.000 pagos | Custo 0; pago 2.000; a pagar 8.000; K 10.000 |
| Receber 40% homogêneos dessa compra | Custo 4.000; K 6.000; pagamento e dívida inalterados |
| Devolver R$ 1.000 de compra integralmente recebida e paga, crédito aceito | Custo 9.000; pago líquido ainda 10.000; crédito 1.000; caixa não muda |
| Receber reembolso de R$ 1.000 | Custo 9.000; pago líquido 9.000; crédito 0; caixa aumenta 1.000 |
| Cancelar R$ 3.000 sem execução ou pagamento | Compromisso, K e dívida reduzem 3.000; custo/caixa não mudam |
| Estornar pagamento errado de R$ 2.000 | A pagar aumenta 2.000; caixa aumenta 2.000; custo não muda |
| Aporte de R$ 50.000 e transferência interna de R$ 5.000 | Caixa consolidado 50.000; custo 0 |
| Crédito bancário de R$ 20.000, amortização 1.000 e juros 100 | Principal devedor 19.000; caixa líquido 18.900; custo financeiro 100; custo de construção 0 |
| R 4.000, K 6.000 e U 3.000 | EAC 13.000, independentemente de parcelas pagas |

Cada linha é cenário independente salvo quando menciona explicitamente continuação. Nenhum desses valores é orçamento sugerido nem dado a inserir em produção.

## 7. Modelo de dados

### 7.1 Convenções

UUID em chaves; `work_id` obrigatório em entidades da obra; `unique(work_id,id)` em pais e FK composta nos filhos. `created_at`, `created_by` e controle de versão nos agregados editáveis. Valores dos efeitos são assinados; valores de comandos normais devem ser positivos. Ajustes negativos exigem evento e origem válida. `on delete restrict` para relações financeiras. RLS também em tabelas auxiliares e exportações.

Não manter campos de saldo manualmente editáveis. Estados derivados são calculados em views/consultas; snapshots de revisão são imutáveis. IDs estáveis dos itens de orçamento sobrevivem às versões para comparação histórica.

### 7.2 Entidades da fase 0/1

| Entidade | Campos e responsabilidade |
|---|---|
| `works` | owner_id, nome, status, timezone, características conhecidas editáveis; owner imutável no MVP |
| `stages`, `categories`, `environments` | work_id, nome, ordem, archived_at; etapas com status e datas básicas, sem medir avanço nesta fase |
| `scope_items` | item estável do escopo, tipo material/mão de obra/serviço, categoria, etapa, ambiente e dimensão patrimonial |
| `budget_versions`, `budget_lines` | versão rascunho/aprovada, motivo, approved_at, is_initial e is_current; índices únicos parciais garantem uma inicial e uma vigente por obra; linhas referenciam scope_item, quantidade, unidade e preço |
| `counterparties` | credor/beneficiário mínimo: nome e identificação opcional; cadastro completo de fornecedor/profissional só na fase 2 |
| `financial_accounts`, `funding_sources` | contas por obra; origem próprio/doação/empréstimo/outra, sem tratar aporte como receita operacional |
| `operations`, `operation_items` | compromisso simples ou futuro pedido/contrato; itens ligados ao escopo; estado rascunho/confirmado/encerrado e revisões auditadas |
| `finance_events` | tipo, obra, autor, data do fato, data do registro, motivo, evento de origem, chave idempotente e versão do contrato |
| `commitment_effects` | deltas de quantidade/valor confirmado por item e evento; base de compromisso vigente |
| `recognition_effects` | quantidade/valor aceito ou devolvido por item e evento; base única do custo |
| `obligations`, `installments` | origem, credor, tipo comercial/principal/encargo, número, vencimento e valor inicial |
| `installment_adjustments` | deltas de valor e alteração auditada de vencimento por evento |
| `payments`, `payment_allocations` | valor, credor, origem caixa/crédito bancário direto; alocações assinadas às parcelas por evento, sem gerar custo |
| `supplier_credit_effects` | crédito originado de pagamento livre ou valor desassociado; deltas de concessão, aplicação, restituição e perda, com origem obrigatória |
| `cash_entries` | conta, valor assinado, evento, tipo e referência de pagamento/fonte; duas pernas para transferência |
| `loans`, `loan_effects` | credor financeiro, principal contratado informativo; deltas de liberação e amortização efetivas |
| `forecast_versions`, `forecast_lines` | data, autor, escopo coberto, restante não contratado U por scope_item e validade frente aos compromissos |
| `documents`, `document_links` | obra, caminho Storage único, hash, tamanho, MIME, estado pending/ready/rejected; FKs explícitas para evento/operação/pagamento, exatamente um alvo por vínculo |
| `audit_log` | autor, comando, origem, timestamp, motivo, valores anteriores/novos sanitizados; sem segredos ou conteúdo dos anexos |
| `command_requests` | unique(work_id, actor_id, idempotency_key), payload_hash, resultado e evento produzido |
| `export_snapshots` | usuário/obra, instante de corte, filtros, payload canônico privado ou caminho de artefato, expires_at |
| `suppliers`, `supplier_contacts` | contraparte da obra, canais de contato e atributos de fornecedor; preserva contraparte financeira estável |
| `quotes`, `quote_items`, `quote_revisions` | propostas recebidas de fornecedores, validade, preços, frete, descontos, condições e estado; uma comparação não cria obrigação |
| `purchase_orders`, `purchase_items`, `deliveries`, `delivery_items` | pedido confirmado, itens e entregas parciais; aprovação gera compromisso por referência idempotente e recebimento chama reconhecimento |
| `professional_contracts`, `contract_lines` | prestador, escopo, valores e método de cobrança por diária, preço unitário ou valor fixo |
| `work_measurements`, `measurement_lines` | quantidade executada e aceite por período e linha de contrato; aprovação reconhece custo uma única vez |
| `work_updates`, `stage_progress`, `incidents`, `photos` | diário, progresso físico manual/versionado, ocorrências e fotografia privada com data e etapa |
| `document_revisions`, `document_tags` | arquivo documental versionado, tipo, etapa, ambiente, validade/garantia e referências sem exclusão em cascata |
| `report_runs` | snapshot privado, filtros, versão de template, job status e artefato temporário PDF/CSV/XLSX |
| `reference_datasets`, `reference_rates`, `reference_imports` | origem, região, competência, unidade, código oficial, licença/termo, hash da fonte e revisão humana de importação |
| `assistant_requests`, `assistant_outputs` | provedor/modelo/versão, dados enviados minimizados, resultado proposto, revisão, tokens/custo reportados e expiração; sem mutação financeira automática |

Os efeitos representam livros gerenciais distintos, não parcelas a somar em um único total. `finance_events` agrupa efeitos relacionados atomicamente. Crédito livre é derivado dos deltas de `supplier_credit_effects`; aplicar crédito gera liquidação na parcela mas não cria outro `payment` nem `cash_entry`.

### 7.3 Diagrama lógico

```mermaid
erDiagram
  USERS ||--o{ WORKS : possui
  WORKS ||--o{ STAGES : organiza
  WORKS ||--o{ CATEGORIES : classifica
  WORKS ||--o{ ENVIRONMENTS : localiza
  WORKS ||--o{ SCOPE_ITEMS : delimita
  SCOPE_ITEMS }o--o| STAGES : etapa
  SCOPE_ITEMS }o--|| CATEGORIES : categoria
  SCOPE_ITEMS }o--o| ENVIRONMENTS : ambiente
  WORKS ||--o{ BUDGET_VERSIONS : versiona
  BUDGET_VERSIONS ||--|{ BUDGET_LINES : contem
  SCOPE_ITEMS ||--o{ BUDGET_LINES : referencia
  WORKS ||--o{ OPERATIONS : assume
  COUNTERPARTIES ||--o{ OPERATIONS : fornece
  OPERATIONS ||--|{ OPERATION_ITEMS : contem
  SCOPE_ITEMS ||--o{ OPERATION_ITEMS : vincula
  OPERATION_ITEMS ||--o{ COMMITMENT_EFFECTS : compromete
  OPERATION_ITEMS ||--o{ RECOGNITION_EFFECTS : reconhece
  OPERATIONS ||--o{ OBLIGATIONS : origina
  OBLIGATIONS ||--|{ INSTALLMENTS : parcela
  INSTALLMENTS ||--o{ INSTALLMENT_ADJUSTMENTS : ajusta
  INSTALLMENTS ||--o{ PAYMENT_ALLOCATIONS : liquida
  PAYMENTS ||--o{ PAYMENT_ALLOCATIONS : aloca
  PAYMENTS ||--o{ SUPPLIER_CREDIT_EFFECTS : origina
  FINANCIAL_ACCOUNTS ||--o{ CASH_ENTRIES : movimenta
  FINANCE_EVENTS ||--o{ CASH_ENTRIES : agrupa
  FINANCE_EVENTS ||--o{ RECOGNITION_EFFECTS : agrupa
  FINANCE_EVENTS ||--o{ COMMITMENT_EFFECTS : agrupa
  FINANCE_EVENTS ||--o{ PAYMENT_ALLOCATIONS : agrupa
  FINANCE_EVENTS ||--o{ SUPPLIER_CREDIT_EFFECTS : agrupa
  WORKS ||--o{ LOANS : financia
  LOANS ||--o{ LOAN_EFFECTS : movimenta
  FUNDING_SOURCES ||--o{ CASH_ENTRIES : aporta
  FORECAST_VERSIONS ||--o{ FORECAST_LINES : estima
  SCOPE_ITEMS ||--o{ FORECAST_LINES : vincula
  DOCUMENTS ||--o{ DOCUMENT_LINKS : anexa
  FINANCE_EVENTS ||--o{ DOCUMENT_LINKS : comprova
  FINANCE_EVENTS ||--o{ AUDIT_LOG : audita
  COMMAND_REQUESTS ||--o| FINANCE_EVENTS : produz
  WORKS ||--o{ EXPORT_SNAPSHOTS : exporta
```

Diagrama resumido: toda tabela da obra carrega `work_id`, inclusive quando a linha não aparece. Alocação originada de crédito tem payment_id original rastreável e credit_source_id; exatamente uma modalidade de origem é permitida. Principal de empréstimo pode originar obrigação sem operation_id, mas deve ter loan_id; constraints impedem origens ambíguas.

Extensão do diagrama: `quotes` pertence a obra e fornecedor; itens de orçamento e cotação podem mapear a `scope_items`. `purchase_orders` nasce de cotação aceita ou entrada manual, com FK única para cotação aprovada e versão imutável. Cada `deliveries` tem evento financeiro de reconhecimento associado. Contrato profissional possui muitas medições; apenas medição aceita cria reconhecimento. Progresso físico é separado dos `recognition_effects`. Documento possui revisões ordenadas e objeto imutável. Relatórios e importações sempre preservam o dataset de origem. Resultado de IA é uma sugestão auditável, sem chave estrangeira que escreva diretamente nas tabelas do livro.

### 7.4 Comandos e concorrência

API financeira: `execute_financial_command(p_work_id uuid, p_key uuid, p_command jsonb) returns jsonb`. Discriminante `type`, `version: 1`, datas ISO civis e valores textuais em centavos. Tipos permitidos: `record_expense`, `confirm_commitment`, `create_obligation`, `recognize`, `pay`, `advance`, `apply_credit`, `adjust`, `cancel`, `return`, `refund`, `reverse`, `transfer`, `fund`, `draw_loan`, `repay_loan`. Cada tipo tem schema Zod e validação SQL equivalente; dispatch estático sem SQL dinâmico.

Retorno: `{ eventId, aggregateId, aggregateVersion }`. Erros estáveis: `UNAUTHENTICATED`, `NOT_FOUND`, `VALIDATION`, `CONFLICT`, `DEPENDENCIES`, `INSUFFICIENT_REVERSIBLE_AMOUNT`. Não informar existência de objeto pertencente a outro usuário.

Como o cliente não recebe DML financeiro direto, usar wrapper público `SECURITY INVOKER` e implementação financeira em schema não exposto, `SECURITY DEFINER` com role dedicada `NOLOGIN NOBYPASSRLS`, sem propriedade das tabelas e com privilégios estritamente necessários. Revogar EXECUTE de PUBLIC/anon; conceder apenas a rota explicitamente necessária a authenticated, com USAGE de schema quando requerido pelo wrapper. Chamadas diretas à implementação não podem contornar verificações. A implementação valida `auth.uid()`, propriedade da obra, referências e schemas; `search_path` fixo e nomes qualificados. Políticas RLS de mutação incluem explicitamente a role executora e o predicado de proprietário; políticas apenas `TO authenticated` não bastam para a role dedicada. Não usar service_role para operações do proprietário. Verificar essa fronteira por testes diretos RPC e REST.

MVP serializa mutações por obra: primeiro lock da linha `works`, depois chave idempotente e agregados necessários em ordem determinística. Isso simplifica concorrência num produto pessoal. `expectedVersion` detecta formulário desatualizado; reconfirmação é explícita. Transferências só dentro da obra. Todos os caminhos de escrita precisam passar pela mesma ordem. Resposta perdida após commit pode ser repetida com mesma chave. Auditoria e efeitos não sobrevivem a rollback.

Índices: `works(owner_id)`, filhos `(work_id,id)`, todas as FKs utilizadas, parcelas `(work_id,due_on,id)`, efeitos `(work_id,occurred_on,id)`, `(work_id,operation_item_id)`, alocações por parcela, documentos por obra e origem, comando com chave única. Agregar subconsultas separadamente antes de joins. Uma chamada de resumo lê todos os indicadores sob o mesmo snapshot SQL.

## 8. Segurança e arquivos

- Login por e-mail/senha e recuperação; cadastro público fechado. Criar primeiro usuário por procedimento administrativo do projeto próprio. Dois usuários fictícios somente em ambiente de teste.
- Owner de obra validado no banco. RLS de leitura e escrita com `USING` e `WITH CHECK`; não confiar em `user_metadata`, owner_id enviado pelo cliente ou filtros da UI.
- RLS e grants são parte de cada migration, nunca tarefa deixada para depois. Views com `security_invoker` ou inacessíveis diretamente; testes como authenticated/anon, não apenas postgres.
- Cookies e redirects configurados para HTTPS, proteção de origem nas mutações, nenhuma mutação via GET. Limitar tentativas de login e tamanho de payload. CSP e headers compatíveis com Next/Supabase.
- Publishable key pode estar no cliente. Senha de banco, chaves secret/service_role e tokens administrativos nunca em `NEXT_PUBLIC_*`, bundles, logs ou repositório.
- Storage privado `work-documents`; caminho `{ownerId}/{workId}/{documentId}/{randomName}`. Política verifica cadastro do documento e obra, não apenas prefixo informado pelo usuário.
- MVP aceita PDF, JPEG, PNG e WebP até 15 MiB; detectar assinatura real do arquivo e MIME no servidor, rejeitar SVG/HTML/executáveis, nome original sanitizado. Captura móvel precisa mostrar formato incompatível e alternativa. Não prometer antivírus se não houver serviço instalado.
- Upload tem três passos: reserva privada `pending`, envio, confirmação com tamanho/hash/MIME verificados. Falha mantém estado de tentativa e permite repetir. Arquivo não confirmado não vira comprovante válido. Limpeza de órfãos antigos só remove `pending` sem vínculo confirmado.
- URLs de leitura assinadas por 60 segundos após autorização, sem logs de URL. URL emitida permanece utilizável até expirar; não prometer revogação instantânea. Comprovantes financeiros confirmados são preservados/versionados.
- Log de auditoria é imutável para usuário aplicativo; administrador do banco continua tecnicamente privilegiado. Backup externo protege contra perda, não transforma auditoria em prova criptográfica inviolável.

## 9. Design system e fluxos

Direção: arquitetura residencial contemporânea, superfície mineral, acento verde-petróleo, números com alta legibilidade. Nada de copiar cores/layout comercial da referência. Uma família tipográfica auto-hospedada, tamanhos 14/16/20/28/36 px, números tabulares em métricas e tabelas. Escala espacial 4/8/12/16/24/32 px. Bordas discretas, raios 8/12/16 px, sombras curtas, animação breve com `prefers-reduced-motion`.

Paleta candidata: fundo claro `#F6F7F4`, superfície `#FFFFFF`, texto `#18211E`, acento `#145C4D`; fundo escuro `#111815`, superfície `#1A2420`, texto `#EFF5F1`, acento `#79C5AC`. Tokens semânticos para texto secundário, bordas, foco, sucesso, atenção e erro devem passar contraste antes da aprovação visual. Valores sugeridos, não contraste certificado.

Desktop: sidebar com obra ativa, Visão geral, Financeiro, Contas a pagar, Orçamento e Configurações; header contextual com ação “Registrar despesa”. Mobile: navegação inferior Visão geral / Financeiro / Registrar / Mais; seleção de obra clara; formulários em coluna única. Nada de menus “em breve”.

Dashboard: linha inicial com custo realizado, pago e a pagar; orçamento e projeção logo abaixo com explicação; caixa e antecipações separados. Gráfico mensal permite alternar custo por competência e pagamentos por caixa. Despesas por categoria, vencimentos, desvios e movimentações. Cada indicador abre lista com o mesmo filtro. Valores ausentes nunca simulam números.

Formulário rápido: descrição, valor, classificação e data; recebimento confirmado e modo à vista/parcelado/adiantamento determinam campos adicionais. Parcelas editáveis antes da confirmação; revisão mostra “custo agora”, “a pagar” e “sai da conta”. Zod no cliente ajuda, servidor e banco decidem. Dinheiro sem atualização otimista definitiva; sucesso somente após commit, mesma chave em nova tentativa por falha de rede.

Padrões obrigatórios: labels permanentes, foco visível, teclado completo, erros junto ao campo e resumo acessível, toasts anunciados, skeleton sem números falsos, estado vazio com ação útil, confirmação com motivo para estorno/cancelamento. Alvos de toque de 44 px, zoom 200%, tabelas sem depender de cor. Gráficos têm resumo textual e tabela equivalente.

Validar renderização real em 360, 390, 768 e 1440 px, light/dark; Playwright e inspeção humana. WCAG 2.2 AA como meta. Não declarar acessibilidade ou responsividade apenas pela leitura de CSS.

## 10. Limites e decisões pendentes de ambiente

Sem estimativa de custo da construção, de prazo de obra ou de metragem não informada. Sem integrações bancárias, conciliação automática, cálculo fiscal, cálculo estrutural, IA, SINAPI, CUB, offline financeiro ou colaboração no MVP. Previsões dependem de entradas revisadas pelo proprietário.

### Escopo das fases 2 a 5

- Compras: cotações comparáveis, importação manual de preços ofertados, pedido, frete/desconto rateados, parcela de entrega e fechamento/cancelamento; pedido aprovado cria compromisso uma vez.
- Profissionais: contrato fixo/diária/medição, adiantamento e medição enviada/aprovada/rejeitada; só aceitação explícita reconhece execução. Sem folha de pagamento, assinatura legal ou cálculo tributário.
- Execução física: diário, marcos, fotos, ocorrência e progresso manual 0–100 por etapa; datas previstas/reais e trilha de mudanças. Indicador físico nunca deriva do custo financeiro.
- Documentos completos: projetos, plantas, notas, contratos, comprovantes, fotografias e garantias versionados, com expiração lembrete sem alerta externo obrigatório.
- Relatórios: resumo da obra, orçado x realizado, despesas por período/etapa/ambiente/categoria, contas, fornecedores e profissionais. PDF/XLSX gerado a partir de snapshot, filtros e valores idênticos à aplicação; CSV na fase 1.
- PWA: instalação, manifest, ícones próprios e cache de shell não autenticado; nenhuma cache local ou sincronização offline de informação financeira/privada.
- SINAPI/CUB: importar datasets de fonte oficial verificada e permitida. Toda taxa é identificada por fonte, código, unidade, estado/região, competência e hash do arquivo. Pesquisa CAIXA em 28/09/2026 encontrou arquivos ZIP mensais XLSX/PDF desde 2025, mas sua Nota 12/2025 informa preços/custos zerados desde a competência outubro/2025. Composição e preço são dados distintos; preço 0/ausente jamais gera orçamento ou estimativa enganosa. Sindicatos estaduais publicam CUB mensal em PDFs; pesquisa não encontrou API pública nem licença explícita de reutilização. O direito de armazenar/redistribuir datasets não ficou comprovado. Enquanto não houver licença/autorização comprovada, não automatizar scraping nem incorporar tabelas de terceiros ao produto; qualquer importador fica restrito ao espaço privado do usuário, sem redistribuição, e exige revisão de permissão. Fontes: [portal SINAPI Caixa](https://www.caixa.gov.br/poder-publico/modernizacao-gestao/sinapi/Paginas/default.aspx), [Nota SINAPI 12/2025](https://www.caixa.gov.br/Downloads/sinapi-historico-de-encargos-e-notas/Notas_SINAPI.pdf), [arquivo CUB SindusCon-SP](https://sindusconsp.com.br/servicos/cub/) e [CUB SindusCon-Rio](https://www.sinduscon-rio.com.br/wp/servicos/custo-unitario-basico/).
- Assistente IA: pesquisa oficial em 28/09/2026 recomenda OpenAI Responses API com Structured Outputs e JSON Schema strict; não existe provedor preferido, chave ou orçamento neste workspace. Implementar server-side, mas manter desativado até o titular configurar segredo, teto de gasto e consentir com fornecedor/envio de dados. Usar store:false e explicar que isso não desativa retenção separada de logs de abuso; dados não são usados para treino por padrão segundo documentação da API. A resposta é rascunho editável de orçamento/etapa/categoria, sem conexão ao comando financeiro; validação Zod/semântica e ação humana antes de salvar. [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs), [Data controls](https://developers.openai.com/api/docs/guides/your-data), [Spend limits](https://developers.openai.com/api/docs/guides/spend-limits).
- Alertas e projeção: regras determinísticas disponíveis mesmo sem IA. Resultado probabilístico exibe fonte, momento de cálculo, intervalo e premissas; nenhuma cifra prevista é apresentada como custo certo.

Antes do deploy real, identificar repositório remoto próprio, projeto Supabase independente, serviço EasyPanel, domínio, SMTP, armazenamento de backup e orçamento de infraestrutura. Esses dados bloqueiam publicação, não o desenvolvimento local. Não criar recurso pago por suposição. Nenhum serviço existente do Nallon será reutilizado ou alterado.
