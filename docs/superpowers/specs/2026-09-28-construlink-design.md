# Construlink — arquitetura e especificação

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

### 7.2 Entidades e nomes no banco

As tabelas citadas nesta seção usam os nomes reais das migrations `supabase/migrations/*.sql`. A nomenclatura de domínio do restante desta especificação é apenas um alias quando indicada abaixo; migrations aplicadas são a fonte de verdade do esquema.

| Domínio | Tabelas reais e responsabilidade |
|---|---|
| Obra e orçamento | `works`, `stages`, `categories`, `environments`, `scope_items`, `budget_versions`, `budget_lines`, `forecast_versions`, `forecast_lines`. Etapas guardam datas/status; progresso físico é persistido separadamente. |
| Livros financeiros | `counterparties`, `financial_accounts`, `funding_sources`, `operations`, `operation_items`, `finance_events`, `commitment_effects`, `recognition_effects`, `obligations`, `installments`, `installment_adjustments`, `payments`, `payment_allocations`, `supplier_credit_effects`, `cash_entries`, `loans`, `loan_effects`, `supplier_credit_claims`, `supplier_credit_claim_decisions`. Compromisso, reconhecimento, obrigação, liquidação, crédito e caixa são efeitos separados. |
| Auditoria e idempotência | `command_requests`, `audit_log`, `purchasing_command_requests`. Uma requisição de comando aponta para o evento produzido; eventos e decisões permanecem auditáveis. |
| Compras (aliases de domínio: fornecedores, cotações, pedidos, entregas) | `supplier_quotes`, `supplier_quote_items`, `supplier_quote_decisions`, `supplier_orders`, `supplier_order_items`, `supplier_deliveries`, `supplier_delivery_items`. O fornecedor é uma `counterparty`; não há tabela SQL separada `suppliers`. Pedido aprovado referencia cotação, evento financeiro e `operations`; entrega referencia pedido e evento. |
| Profissionais | `professional_profiles`, `professional_contracts`, `professional_contract_versions`, `professional_contract_lines`, `professional_measurements`, `professional_measurement_lines`, `professional_measurement_revisions`, `professional_advances`, `professional_contract_credits`. Prestador financeiro é uma `counterparty`; linhas e medições referenciam versões/escopo e eventos do livro. |
| Evolução física | `stage_progress_heads`, `stage_progress_revisions`, `construction_journal_entries`, `construction_occurrence_resolutions`, `construction_photo_details`. Foto guarda metadados e referencia um `documents`; bytes ficam no Storage privado. |
| Arquivos | `documents`, `document_links`, `document_library_items`, `document_library_versions`, `document_library_settings`, `app_private.document_upload_claims`, `app_private.document_verifier_config`. `documents` é a referência de metadados/objeto privado; a biblioteca reúne versões imutáveis e metadados de busca/garantia. As duas tabelas `app_private` apoiam a confirmação segura de uploads. |
| Referências | `cost_reference_datasets`, `cost_reference_versions`, `cost_reference_items`. Estes são os nomes reais para o conceito anterior `reference_datasets`/`reference_rates`/`reference_imports`; cada versão guarda proveniência declarada e hash. |
| Exportações e relatórios | `export_snapshots` persiste snapshots privados de exportação. Relatórios financeiros usam a RPC `financial_report_snapshot`; não existe tabela `report_runs` nem artefato persistente de job no esquema atual. |
| Assistente | `assistant_requests` guarda apenas metadados de uso. `app_private.assistant_monthly_budgets` guarda o teto provisionado. Não há `assistant_outputs`: prompts e rascunhos são transitórios e não persistidos. |

Os efeitos representam livros gerenciais distintos, não parcelas a somar em um único total. `finance_events` agrupa efeitos relacionados atomicamente. Crédito livre é derivado dos deltas de `supplier_credit_effects`; aplicar crédito gera liquidação na parcela mas não cria outro `payment` nem `cash_entry`.

### 7.3 Diagramas ER das relações persistidas

Os diagramas abaixo resumem as relações estruturais de chave estrangeira presentes nas migrations e usam nomes SQL exatos. FKs repetidas de autoria (`created_by`/`actor_id`) não são desenhadas em cada tabela. Cardinalidades opcionais correspondem a FKs anuláveis; relações de domínio sem FK declarada e read models/RPCs não são tratados como tabelas.

#### Obra, orçamento e livros financeiros

```mermaid
erDiagram
  AUTH_USERS ||--o{ WORKS : owner_id
  WORKS ||--o{ STAGES : work_id
  WORKS ||--o{ CATEGORIES : work_id
  WORKS ||--o{ ENVIRONMENTS : work_id
  WORKS ||--o{ SCOPE_ITEMS : work_id
  STAGES o|--o{ SCOPE_ITEMS : stage_id
  CATEGORIES ||--o{ SCOPE_ITEMS : category_id
  ENVIRONMENTS o|--o{ SCOPE_ITEMS : environment_id
  WORKS ||--o{ BUDGET_VERSIONS : work_id
  BUDGET_VERSIONS ||--o{ BUDGET_LINES : budget_version_id
  SCOPE_ITEMS ||--o{ BUDGET_LINES : scope_item_id
  WORKS ||--o{ FORECAST_VERSIONS : work_id
  FORECAST_VERSIONS ||--o{ FORECAST_LINES : forecast_version_id
  SCOPE_ITEMS ||--o{ FORECAST_LINES : scope_item_id
  WORKS ||--o{ COUNTERPARTIES : work_id
  WORKS ||--o{ FINANCIAL_ACCOUNTS : work_id
  WORKS ||--o{ FUNDING_SOURCES : work_id
  COUNTERPARTIES o|--o{ FUNDING_SOURCES : counterparty_id
  WORKS ||--o{ OPERATIONS : work_id
  COUNTERPARTIES o|--o{ OPERATIONS : counterparty_id
  OPERATIONS ||--o{ OPERATION_ITEMS : operation_id
  SCOPE_ITEMS o|--o{ OPERATION_ITEMS : scope_item_id
  WORKS ||--o{ FINANCE_EVENTS : work_id
  FINANCE_EVENTS o|--o{ FINANCE_EVENTS : origin_event_id
  FINANCE_EVENTS ||--o{ COMMITMENT_EFFECTS : finance_event_id
  OPERATION_ITEMS ||--o{ COMMITMENT_EFFECTS : operation_item_id
  FINANCE_EVENTS ||--o{ RECOGNITION_EFFECTS : finance_event_id
  OPERATION_ITEMS ||--o{ RECOGNITION_EFFECTS : operation_item_id
  WORKS ||--o{ LOANS : work_id
  COUNTERPARTIES o|--o{ LOANS : counterparty_id
  FUNDING_SOURCES o|--o{ LOANS : funding_source_id
  OPERATIONS o|--o{ OBLIGATIONS : operation_id
  LOANS o|--o{ OBLIGATIONS : loan_id
  COUNTERPARTIES o|--o{ OBLIGATIONS : counterparty_id
  OBLIGATIONS ||--o{ INSTALLMENTS : obligation_id
  INSTALLMENTS ||--o{ INSTALLMENT_ADJUSTMENTS : installment_id
  FINANCE_EVENTS ||--o{ INSTALLMENT_ADJUSTMENTS : finance_event_id
  FINANCE_EVENTS ||--o{ PAYMENTS : finance_event_id
  COUNTERPARTIES o|--o{ PAYMENTS : counterparty_id
  FINANCIAL_ACCOUNTS o|--o{ PAYMENTS : financial_account_id
  FINANCE_EVENTS ||--o{ SUPPLIER_CREDIT_EFFECTS : finance_event_id
  COUNTERPARTIES ||--o{ SUPPLIER_CREDIT_EFFECTS : counterparty_id
  PAYMENTS o|--o{ SUPPLIER_CREDIT_EFFECTS : payment_id
  SUPPLIER_CREDIT_EFFECTS o|--o{ SUPPLIER_CREDIT_EFFECTS : source_effect_id
  FINANCE_EVENTS ||--o{ PAYMENT_ALLOCATIONS : finance_event_id
  INSTALLMENTS ||--o{ PAYMENT_ALLOCATIONS : installment_id
  PAYMENTS o|--o{ PAYMENT_ALLOCATIONS : payment_id
  SUPPLIER_CREDIT_EFFECTS o|--o{ PAYMENT_ALLOCATIONS : credit_effect_id
  FINANCE_EVENTS ||--o{ CASH_ENTRIES : finance_event_id
  FINANCIAL_ACCOUNTS ||--o{ CASH_ENTRIES : financial_account_id
  PAYMENTS o|--o{ CASH_ENTRIES : payment_id
  FUNDING_SOURCES o|--o{ CASH_ENTRIES : funding_source_id
  LOANS o|--o{ CASH_ENTRIES : loan_id
  FINANCE_EVENTS ||--o{ LOAN_EFFECTS : finance_event_id
  LOANS ||--o{ LOAN_EFFECTS : loan_id
  FINANCE_EVENTS ||--o{ SUPPLIER_CREDIT_CLAIMS : finance_event_id
  OPERATIONS ||--o{ SUPPLIER_CREDIT_CLAIMS : operation_id
  COUNTERPARTIES ||--o{ SUPPLIER_CREDIT_CLAIMS : counterparty_id
  PAYMENTS o|--o{ SUPPLIER_CREDIT_CLAIMS : payment_id
  SUPPLIER_CREDIT_CLAIMS ||--o{ SUPPLIER_CREDIT_CLAIM_DECISIONS : claim_id
  FINANCE_EVENTS ||--o{ SUPPLIER_CREDIT_CLAIM_DECISIONS : finance_event_id
  WORKS ||--o{ COMMAND_REQUESTS : work_id
  FINANCE_EVENTS ||--o{ COMMAND_REQUESTS : finance_event_id
  FINANCE_EVENTS ||--o{ AUDIT_LOG : finance_event_id
  WORKS ||--o{ PURCHASING_COMMAND_REQUESTS : work_id
  AUTH_USERS ||--o{ PURCHASING_COMMAND_REQUESTS : actor_id
```

`AUTH_USERS` representa `auth.users` do Supabase. Os diagramas omitem as FKs de `work_id` repetidas nos filhos quando outra aresta já indica a relação composta com o mesmo agregado; migrations também impõem igualdade de obra nessas referências. Principal de empréstimo pode originar obrigação sem `operation_id`; a constraint exige origem compatível.

#### Compras e profissionais

```mermaid
erDiagram
  WORKS ||--o{ SUPPLIER_QUOTES : work_id
  COUNTERPARTIES ||--o{ SUPPLIER_QUOTES : counterparty_id
  SUPPLIER_QUOTES o|--o{ SUPPLIER_QUOTES : supersedes_quote_id
  SUPPLIER_QUOTES ||--o{ SUPPLIER_QUOTE_ITEMS : quote_id
  SCOPE_ITEMS ||--o{ SUPPLIER_QUOTE_ITEMS : scope_item_id
  SUPPLIER_QUOTES ||--o| SUPPLIER_QUOTE_DECISIONS : quote_id
  FINANCE_EVENTS o|--o{ SUPPLIER_QUOTE_DECISIONS : finance_event_id
  SUPPLIER_QUOTES ||--o| SUPPLIER_ORDERS : quote_id
  FINANCE_EVENTS ||--o{ SUPPLIER_ORDERS : finance_event_id
  OPERATIONS ||--o| SUPPLIER_ORDERS : operation_id
  SUPPLIER_ORDERS ||--o{ SUPPLIER_ORDER_ITEMS : order_id
  SUPPLIER_QUOTE_ITEMS ||--o{ SUPPLIER_ORDER_ITEMS : quote_item_id
  OPERATION_ITEMS ||--o| SUPPLIER_ORDER_ITEMS : operation_item_id
  SUPPLIER_ORDERS ||--o{ SUPPLIER_DELIVERIES : order_id
  FINANCE_EVENTS ||--o| SUPPLIER_DELIVERIES : finance_event_id
  SUPPLIER_DELIVERIES ||--o{ SUPPLIER_DELIVERY_ITEMS : delivery_id
  SUPPLIER_ORDER_ITEMS ||--o{ SUPPLIER_DELIVERY_ITEMS : order_item_id
  WORKS ||--o{ PROFESSIONAL_PROFILES : work_id
  COUNTERPARTIES ||--o| PROFESSIONAL_PROFILES : counterparty_id
  WORKS ||--o{ PROFESSIONAL_CONTRACTS : work_id
  COUNTERPARTIES ||--o{ PROFESSIONAL_CONTRACTS : counterparty_id
  PROFESSIONAL_CONTRACTS ||--o{ PROFESSIONAL_CONTRACT_VERSIONS : contract_id
  PROFESSIONAL_CONTRACTS ||--o{ PROFESSIONAL_CONTRACT_LINES : contract_id
  PROFESSIONAL_CONTRACT_VERSIONS ||--o{ PROFESSIONAL_CONTRACT_LINES : contract_version_id
  SCOPE_ITEMS ||--o{ PROFESSIONAL_CONTRACT_LINES : scope_item_id
  PROFESSIONAL_CONTRACTS ||--o{ PROFESSIONAL_MEASUREMENTS : contract_id
  PROFESSIONAL_CONTRACT_VERSIONS ||--o{ PROFESSIONAL_MEASUREMENTS : contract_version_id
  OPERATIONS o|--o{ PROFESSIONAL_MEASUREMENTS : operation_id
  OBLIGATIONS o|--o{ PROFESSIONAL_MEASUREMENTS : obligation_id
  FINANCE_EVENTS o|--o{ PROFESSIONAL_MEASUREMENTS : approval_or_cancellation_event
  PROFESSIONAL_MEASUREMENTS ||--o{ PROFESSIONAL_MEASUREMENT_LINES : measurement_id
  PROFESSIONAL_CONTRACT_LINES ||--o{ PROFESSIONAL_MEASUREMENT_LINES : contract_line_id
  PROFESSIONAL_MEASUREMENTS ||--o{ PROFESSIONAL_MEASUREMENT_REVISIONS : measurement_id
  PROFESSIONAL_CONTRACTS ||--o{ PROFESSIONAL_ADVANCES : contract_id
  FINANCE_EVENTS ||--o| PROFESSIONAL_ADVANCES : finance_event_id
  PAYMENTS ||--o{ PROFESSIONAL_ADVANCES : payment_id
  SUPPLIER_CREDIT_EFFECTS ||--o{ PROFESSIONAL_ADVANCES : credit_effect_id
  PROFESSIONAL_CONTRACTS ||--o{ PROFESSIONAL_CONTRACT_CREDITS : contract_id
  SUPPLIER_CREDIT_EFFECTS ||--o| PROFESSIONAL_CONTRACT_CREDITS : credit_effect_id
  FINANCE_EVENTS ||--o{ PROFESSIONAL_CONTRACT_CREDITS : source_event_id
```

#### Evolução física, arquivos, referências e exportações

```mermaid
erDiagram
  WORKS ||--o{ STAGE_PROGRESS_HEADS : work_id
  STAGES ||--o| STAGE_PROGRESS_HEADS : stage_id
  STAGE_PROGRESS_HEADS ||--o{ STAGE_PROGRESS_REVISIONS : work_id_and_stage_id
  WORKS ||--o{ CONSTRUCTION_JOURNAL_ENTRIES : work_id
  STAGES o|--o{ CONSTRUCTION_JOURNAL_ENTRIES : stage_id
  CONSTRUCTION_JOURNAL_ENTRIES ||--o| CONSTRUCTION_OCCURRENCE_RESOLUTIONS : entry_id
  WORKS ||--o{ DOCUMENTS : work_id
  DOCUMENTS ||--o{ DOCUMENT_LINKS : document_id
  FINANCE_EVENTS o|--o{ DOCUMENT_LINKS : finance_event_id
  OPERATIONS o|--o{ DOCUMENT_LINKS : operation_id
  PAYMENTS o|--o{ DOCUMENT_LINKS : payment_id
  DOCUMENTS ||--o| CONSTRUCTION_PHOTO_DETAILS : document_id
  STAGES o|--o{ CONSTRUCTION_PHOTO_DETAILS : stage_id
  CONSTRUCTION_JOURNAL_ENTRIES o|--o{ CONSTRUCTION_PHOTO_DETAILS : journal_entry_id
  WORKS ||--o{ DOCUMENT_LIBRARY_ITEMS : work_id
  STAGES o|--o{ DOCUMENT_LIBRARY_ITEMS : stage_id
  ENVIRONMENTS o|--o{ DOCUMENT_LIBRARY_ITEMS : environment_id
  COUNTERPARTIES o|--o{ DOCUMENT_LIBRARY_ITEMS : counterparty_id
  DOCUMENT_LIBRARY_ITEMS ||--o{ DOCUMENT_LIBRARY_VERSIONS : library_item_id
  DOCUMENTS ||--o| DOCUMENT_LIBRARY_VERSIONS : document_id
  WORKS ||--o| DOCUMENT_LIBRARY_SETTINGS : work_id
  WORKS ||--o{ COST_REFERENCE_DATASETS : work_id
  COST_REFERENCE_DATASETS ||--o{ COST_REFERENCE_VERSIONS : dataset_id_and_kind
  COST_REFERENCE_VERSIONS ||--o{ COST_REFERENCE_ITEMS : version_id
  WORKS ||--o{ EXPORT_SNAPSHOTS : work_id
  AUTH_USERS ||--o{ EXPORT_SNAPSHOTS : actor_id
  WORKS ||--o{ ASSISTANT_REQUESTS : work_id
  AUTH_USERS ||--o{ ASSISTANT_REQUESTS : user_id
  AUTH_USERS ||--o| ASSISTANT_MONTHLY_BUDGETS : user_id
  DOCUMENTS ||--o| DOCUMENT_UPLOAD_CLAIMS : document_and_work_id
  AUTH_USERS ||--o{ DOCUMENT_UPLOAD_CLAIMS : actor_id
  DOCUMENT_VERIFIER_CONFIG {
    boolean singleton PK
  }
```

`financial_report_snapshot` é uma RPC `SECURITY INVOKER` com escopo da obra sobre os livros de origem; não existe entidade persistida `report_runs`. `assistant_requests` registra apenas metadados de uso; o texto gerado é transitório e não há tabela de saída. `DOCUMENT_VERIFIER_CONFIG` é configuração singleton sem FK. O armazenamento em `storage.objects` e as tabelas da aplicação aparecem separados: os bytes privados não são uma relação PostgreSQL com `documents`.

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
- SINAPI/CUB: importar arquivos de origem verificada e uso permitido. Cada item mantém fonte declarada, código, unidade, região, competência e hash do arquivo. A Nota SINAPI 12/2025 relatou preços/custos zerados para a competência outubro/2025; isso é um achado histórico daquela publicação, não uma regra para competências posteriores. A leitura manual local do arquivo oficial CAIXA de agosto/2026 para SP encontrou preços positivos. Essa amostra comprova apenas aquela competência/UF; cada importação precisa validar valores contra seu arquivo-fonte e não presume disponibilidade geral. Composição e preço são dados distintos; preço zero ou ausente nunca entra em orçamento nem em estimativa. Sindicatos estaduais divulgam CUB e a autorização para guardar/redistribuir os dados não está comprovada. Não automatizar scraping nem incorporar tabelas de terceiros sem permissão explícita; enquanto isso, importações são privadas, originadas de arquivo fornecido pelo usuário, e exigem proveniência e revisão. Fontes: [portal SINAPI Caixa](https://www.caixa.gov.br/poder-publico/modernizacao-gestao/sinapi/Paginas/default.aspx), [Nota SINAPI 12/2025](https://www.caixa.gov.br/Downloads/sinapi-historico-de-encargos-e-notas/Notas_SINAPI.pdf), [arquivo CUB SindusCon-SP](https://sindusconsp.com.br/servicos/cub/) e [CUB SindusCon-Rio](https://www.sinduscon-rio.com.br/wp/servicos/custo-unitario-basico/).
- Assistente IA: pesquisa oficial em 28/09/2026 recomenda OpenAI Responses API com Structured Outputs e JSON Schema strict; não existe provedor preferido, chave ou orçamento neste workspace. Implementar server-side, mas manter desativado até o titular configurar segredo, teto de gasto e consentir com fornecedor/envio de dados. Usar store:false e explicar que isso não desativa retenção separada de logs de abuso; dados não são usados para treino por padrão segundo documentação da API. A resposta é rascunho editável de orçamento/etapa/categoria, sem conexão ao comando financeiro; validação Zod/semântica e ação humana antes de salvar. [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs), [Data controls](https://developers.openai.com/api/docs/guides/your-data), [Spend limits](https://developers.openai.com/api/docs/guides/spend-limits).
- Alertas e projeção: regras determinísticas disponíveis mesmo sem IA. Resultado probabilístico exibe fonte, momento de cálculo, intervalo e premissas; nenhuma cifra prevista é apresentada como custo certo.

Antes do deploy real, identificar repositório remoto próprio, projeto Supabase independente, serviço EasyPanel, domínio, SMTP, armazenamento de backup e orçamento de infraestrutura. Esses dados bloqueiam publicação, não o desenvolvimento local. Não criar recurso pago por suposição. Nenhum serviço existente do Nallon será reutilizado ou alterado.

Pendências residuais, separadas por prioridade e dependência, ficam em [backlog de validação e implantação](../../validation/backlog.md).
