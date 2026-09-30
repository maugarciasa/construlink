# Backlog residual de implantação

Estado baseado nas evidências locais registradas em 29/09/2026. P0 bloqueia release operacional ou contradiz um critério obrigatório. P1 exige autorização, fonte externa ou validação complementar; não autoriza distribuição nem chamada paga por padrão. Responsáveis são papéis, não pessoas designadas.

## P0 — concluir antes de declarar release operacional

| Classe | Pendência e estado | Dependências | Responsável | Critério verificável de conclusão |
|---|---|---|---|---|
| Bloqueio externo | Provisionar destino isolado de staging. Nenhum Supabase remoto, EasyPanel, domínio ou credenciais de implantação está configurado. | Proprietário define serviços, domínio, SMTP e custos; operador recebe acesso; segredo fica em gerenciador seguro. | Proprietário da obra e operador de infraestrutura | Projeto Supabase e serviço EasyPanel exclusivos do Construlink estão acessíveis; identificadores e URL não secretos ficam registrados; testes confirmam isolamento de projetos existentes. Não incluir chaves ou tokens no relatório. |
| Bloqueio externo | Demonstrar recuperação integral de banco, Auth e Storage privado. O restore local confirmou usuário, marcador Auth, hash armazenado, metadados do objeto e bucket privado; os bytes também foram baixados e reenviados com SHA-256 igual. Login no Auth conectado à base restaurada, ponto de corte consistente e RPO/RTO continuam sem prova. | Staging disponível, conjunto de backup criptografado de banco mais objetos com inventários/hash e metas de recuperação acordadas pelo proprietário antes do ensaio. | Operador de infraestrutura/DBA e proprietário da obra | Em destino vazio de staging: login Auth funciona; segundo usuário não acessa a obra; documentos privados restaurados abrem sob sessão autorizada e tamanho/SHA-256 conferem; totais financeiros conferem com o ponto de corte; registrar RPO/RTO observados e compará-los às metas aprovadas. |
| Bloqueio externo | Executar release em staging e, depois, produção somente quando destino e acesso estiverem disponíveis. | Staging e restore integral concluídos; gates CI locais e migrations revisadas. | Release engineer e proprietário da obra | Imagem identificada por digest e construída do commit validado; migrations aplicadas no destino correto; smoke autenticado, RLS, Storage privado, fluxo financeiro, readiness e E2E aprovados; registrar SHA, digest, URL e resultados. Sem esses dados, manter release operacional como pendente. |

## P1 — validar fontes e serviço opcional

| Classe | Pendência e estado | Dependências | Responsável | Critério verificável de conclusão |
|---|---|---|---|---|
| Bloqueio externo | Confirmar permissão de uso dos dados SINAPI/CUB. As páginas oficiais confirmam publicação dos relatórios SINAPI pela CAIXA e a divulgação mensal de CUB prevista no art. 54 da Lei 4.591/1964, mas não estabelecem aqui uma licença explícita para armazenamento/redistribuição no app. A amostra CAIXA de agosto/2026 para SP foi lida localmente; isso não comprova direitos de uso, CUB ou outras séries. | Termos/licença vigentes do publicador para cada fonte, competência e finalidade. | Proprietário da obra; responsável por dados/licenciamento | Registrar evidência oficial que autorize as operações pretendidas. Se a permissão não existir, manter apenas arquivos enviados privadamente pelo usuário, sem dataset distribuído, scraping automático ou alegação de licença. |
| Bloqueio externo | Habilitar e validar chamada real do assistente somente após consentimento, provedor e teto de custo aprovados. Hoje a funcionalidade permanece desligada sem credenciais/orçamento. | Chave server-side; modelo e preço vigentes; consentimento sobre envio; limite mensal por usuário provisionado. | Proprietário da obra e operador de IA/segurança | Uma chamada opt-in em ambiente isolado respeita o teto configurado; custo real fica registrado; texto do prompt/rascunho não é persistido; nenhuma chamada altera orçamento ou livros financeiros. Sem aprovação, preservar estado desligado. |

## Concluído localmente em 30/09/2026

| Item | Evidência |
|---|---|
| Permissão de câmera | `Permissions-Policy` atualizada para `camera=(self), microphone=(), geolocation=()`, liberando captura de fotos pelo receipt scanner diretamente na mesma origem. |
| CSP | `Content-Security-Policy` estrita ativa em produção (`default-src 'self'`, `frame-ancestors 'none'`) e mantida em `Content-Security-Policy-Report-Only` em desenvolvimento. |
| Container Docker | Instrução nativa `HEALTHCHECK` adicionada ao `Dockerfile` no estágio `runner` chamando `/api/health/ready` com intervalo de 30s. |
| Estabilidade Supabase local | Desativação do analytics em `supabase/config.toml` (`[analytics] enabled = false`), eliminando o loop de reinício do container `supabase_vector` no Windows. |
| Runtime padronizado Node 24 | Script `scripts/run-node24.ps1` adicionado; benchmark de 10.000 eventos aprovado com p95 de 680,39 ms (< 1.000 ms). |

## Concluído localmente em 29/09/2026

| Item | Evidência |
|---|---|
| Gate de desempenho | Quatro execuções em Node 24.19.0, com fixture autenticada de 10.000 eventos, 5 aquecimentos e 20 amostras, passaram: resumo p95 834,48 ms, 716,69 ms, 791,81 ms e 764,00 ms; atividade inicial p95 abaixo de 30 ms. A meta permaneceu `<1.000 ms`/`<2.000 ms`. |
| Reconciliamento da aceitação | `acceptance.md`, `release.md` e `environment-record.md` registram a mesma execução mais recente: resumo p95 764,00 ms, atividade inicial p95 23,61 ms, data e runtime suportado. |
| Segurança do destino de backup | Testes confirmam rejeição sem resíduos para destino dentro do repositório, e rejeição de caminhos com links simbólicos; 12 testes unitários de `operations-backup.test.ts` passaram. |
| Restore local parcial | Dump/restauração PostgreSQL preservou marcador Auth e metadados Storage; cópia privada dos bytes foi baixada, reenviada e conferida por SHA-256. Limites ainda abertos estão descritos no item de recuperação acima e em `operations/backup.md`. |

## Fora do backlog de publicação

Não provisionar serviços pagos, publicar imagem, aplicar migrations remotas ou enviar conteúdo a um provedor externo até que as dependências listadas estejam disponíveis e autorizadas. A conclusão local de módulos e testes não substitui os critérios P0 acima.
