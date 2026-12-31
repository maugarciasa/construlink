# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e [Versionamento Semântico](https://semver.org/lang/pt-BR/). A versão vive em `package.json`; o SHA do commit publicado aparece em `/api/health/release`.

## [1.33.6] - 2026-12-31

### Removido
- Código, tipos exportados e leitura de view sem uso.

### Segurança
- Dependências atualizadas para corrigir vulnerabilidades.

<!-- 1.24.4 a 1.33.5 reconstruídas a partir dos commits. Não há tags 1.28 a 1.30: o que entrou nesse intervalo está na 1.31.0. -->

## [1.33.5] - 2026-12-26

### Corrigido
- Seta de voltar, cor dos links e acabamento no celular.

## [1.33.4] - 2026-12-26

### Alterado
- Dependências atualizadas e código sem uso removido.

## [1.33.3] - 2026-12-26

### Corrigido
- Despesa vencida, produtos em parcelas, histórico de preços e miniaturas do diário.

## [1.33.2] - 2026-12-26

### Corrigido
- Rolagem lateral do rodapé.

## [1.33.1] - 2026-12-26

### Corrigido
- Preços, parcelas, diário, projeção e nota de despesa paga.

## [1.33.0] - 2026-12-25

### Adicionado
- Recuperação de ações e busca de despesas, com leitura melhor no celular.

### Corrigido
- Backup espera o Docker; CI assume trava de gate morto e dispensa E2E em PR só de documentação ou backup.

## [1.32.1] - 2026-12-23

### Corrigido
- Perda dos produtos ao editar uma despesa; backup completo.

## [1.32.0] - 2026-12-23

### Adicionado
- Revisão do celular e nova despesa sem rolagem.

### Alterado
- Repositório preparado para código aberto, com licença no README.

## [1.31.2] - 2026-11-29

### Corrigido
- Achados de auditoria geral e desempenho.

## [1.31.1] - 2026-11-29

### Corrigido
- Usabilidade dos produtos nas despesas.

## [1.31.0] - 2026-11-29

### Adicionado
- Produtos estruturados nas despesas.
- Curva S do acompanhamento financeiro acumulado.
- Inteligência de negócio, detecção de duplicidade, assistente e login.
- Aviso de atualização do PWA, layout compacto e navegação para celular.

### Alterado
- Desempenho: cache de assets, PWA, autenticação e consultas SQL.
- Refinamento visual e ergonomia no celular.

### Corrigido
- Acessibilidade, contraste, alvos de toque, sobreposição de campos, câmera e fluxo offline.

## [1.27.1] - 2026-10-28

### Corrigido
- CI, configuração de testes e dependências.

## [1.27.0] - 2026-10-28

### Adicionado
- Instalação do PWA com guia para iOS e imagem de compartilhamento.

## [1.26.0] - 2026-10-28

### Alterado
- Experiência e ergonomia no celular.

## [1.25.1] - 2026-10-27

### Corrigido
- Marca do cabeçalho aparecia vazia em várias telas.

## [1.25.0] - 2026-10-27

### Adicionado
- Marcar despesa como paga só pelo dono, convite por e-mail, tetos de IA e armazenamento, controle de envio de avisos.

### Segurança
- Guarda de papel única.

## [1.24.9] - 2026-10-27

### Corrigido
- Medição, total filtrado, login, fila offline, formulário de despesa e PWA offline.

## [1.24.8] - 2026-10-27

### Alterado
- Scripts de deploy e Dependabot.

### Segurança
- Guarda única de papel nas ações e backup de produção cifrado.

## [1.24.7] - 2026-10-27

### Corrigido
- Botão Sair duplicado no cabeçalho, contraste do esqueleto de voz e testes E2E.

## [1.24.6] - 2026-10-26

### Corrigido
- Falha do provedor de IA passa a ser registrada; logo mais leve; compose com cron e cabeçalho.

### Segurança
- Teto de R$ 1 bilhão nas colunas de dinheiro.

## [1.24.4] - 2026-10-26

### Corrigido
- Mensagem de erro duplicada e alvos de toque do rodapé e do Voltar.

## [1.24.3] - 2026-10-25

### Corrigido
- Categorias: o erro mostrado na linha é o da última ação (salvar ou excluir), não mais um erro antigo de salvar escondendo o de excluir.
- Botões Estornar e Corrigir do histórico de pagamentos ganham nome acessível com a data do pagamento, para leitores de tela distinguirem os itens.
- Valor digitado com ponto nos centavos (ex.: 1.23) segue recusado, agora com a dica "Use vírgula nos centavos, ex.: 1.234,56" em despesas, profissionais e cotações.

## [1.24.2] - 2026-10-24

### Segurança
- Next.js 16.3.8 -> 16.4.3: corrige execução remota de código sem autenticação no Image Optimization com SVG (GHSA-2464-fhr4-w9xw) e em funções `use cache` (GHSA-673q-mjm6-r5xr), além de negação de serviço em Server Actions (GHSA-p3m5-59mp-jv5r).
- Zod 4.6.5 -> 4.6.7: corrige exaustão de memória ao validar coleções grandes (GHSA-mrhx-c7xc-m3w5).
- React 19.3.1, supabase-js 2.118.0 e Vitest 5.0.5 (dev, avisos do Vite e do mocker). `npm audit` sem vulnerabilidades.

### Corrigido
- Falha de rede ao ler nota, transcrever áudio ou registrar pagamento mostra "Sem sinal" em vez de trocar a página pela tela de erro e perder o que foi digitado.
- Orçamento: apagar o valor previsto salva zero em vez de "Valor previsto inválido".
- Nova despesa: sem categoria escolhida, a mensagem é "Escolha a categoria" (era "Invalid UUID"), e a página avisa quando a obra ainda não tem categorias.

## [1.24.1] - 2026-10-20

### Otimizado
- Redução máxima do scroll e ganho de tela útil em Nova Despesa mobile:
  - Ocultação da barra inferior global (`.mobile-bottom-bar`) na tela de criação de despesa via `:has(.expense-page-head)`, liberando ~65px de altura útil.
  - Ancoragem direta da barra de ações na borda inferior real (`bottom: calc(var(--sab) + 0.5rem)`).
  - Seletor de pagamento compacto em 3 colunas horizontais (`grid-cols-3`), reduzindo 80px de altura vertical.
  - Compactação de paddings e gaps verticais no formulário e cabeçalho da página.
  - Teclado inteligente: `autoCapitalize="sentences"`, `autoCorrect="on"` e `enterKeyHint="next"`.
  - Code splitting e dynamic import (`next/dynamic`) das rotinas de áudio (`VoiceRecorder`) e leitor de QR Code (`NfeKeyField`), aliviando o carregamento inicial da página.

## [1.24.0] - 2026-10-20

### Adicionado
- Padronização e otimização do fluxo mobile de Nova Despesa:
  - Link de retorno direto "Voltar para despesas" no cabeçalho da página.
  - Pré-visualização com confirmação e remoção ágil de fotos capturadas nos atalhos rápidos do topo.
  - Chips de toque rápido com os fornecedores mais recentes da obra abaixo do campo de fornecedor.
  - Feedback visual limpo e centralizado de preenchimento automático por leitura de nota ou áudio.
  - Padronização visual dos seletores de pagamento com estado ativo destacado.
  - Integração do botão Cancelar na barra de ações fixa, mantendo as opções de navegação acessíveis em qualquer ponto da rolagem.

## [1.23.1] - 2026-10-18

### Corrigido
- Exibição garantida da versão no rodapé (`.app-footer` com `Construlink · v{VERSAO}`) em todas as telas da área privada no layout principal.
- Habilitação irrestrita do rodapé da barra lateral desktop (`.app-sidebar-footer`) em todas as resoluções de desktop.
- Remoção de `scrollbar-gutter: stable` no `html`, eliminando a calha/barra de rolagem fantasma em páginas cujo conteúdo cabe perfeitamente na viewport.

## [1.23.0] - 2026-10-18

### Alterado
- Otimização e redução de scroll vertical em todo o site (Compact UI):
  - Cabeçalho e área de conteúdo da aplicação com paddings e gaps mais compactos.
  - Cartões e cabeçalhos de página com espaçamentos otimizados mantendo alvos de toque acessíveis (>= 44px).
  - Landing page com proporções mais compactas nos blocos Hero, Preview, Processo e Rodapé, reduzindo a rolagem necessária.
  - Telas de autenticação (entrar, cadastrar, recuperar senha) e privacidade otimizadas para caber na viewport sem scroll desnecessário.
  - Resumo da obra com paddings e gaps refinados nos cartões de métricas.

## [1.22.0] - 2026-10-18

### Adicionado
- Exibição da versão (`v{VERSAO}`) no rodapé da landing page pública e nos rodapés de navegação da área privada (barra lateral desktop e gaveta mobile).

## [1.21.0] - 2026-10-18

### Adicionado
- Sistema de versionamento SemVer clonado do Nallon com alinhamento retroativo dos 126 commits da `main` (21 features entregues desde o marco `1.0.0`):
  - `package.json` como fonte única da versão; bump derivado de Conventional Commits (`feat:` -> minor, outros -> patch, `!` -> major).
  - Utilitário e testes `scripts/versao.mjs` com validação de mensagens e bump automatizado (`npm run versao:bump`).
  - Injeção em build no `next.config.ts` (`NEXT_PUBLIC_VERSAO` e `deploymentId` para proteção de version skew).
  - Módulo `src/lib/versao.ts` e cabeçalho `x-versao` emitido nas rotas de saúde `/api/health/*`.
  - Exibição de versão na tela de Conta (`/conta`) e validação de títulos de PRs em `scripts/merge-sem-actions.sh`.
- Despesa com pagamentos parciais: lance o valor total uma vez ("Vou pagar aos poucos") e registre cada pagamento na tela da despesa. O saldo, o percentual quitado e a situação (Pendente, Parcialmente paga, Quitada) se atualizam sozinhos; só o dono registra, corrige ou estorna, e o estorno mantém o lançamento no histórico.
- Resumo da obra, link público, alertas de vencimento, relatórios (PDF e XLSX) e profissionais passam a contar o pago e o saldo pelos pagamentos efetivos, sem duplicar o valor contratado.

### Banco
- Migration `20261016000000_pagamento_parcial.sql`: só acrescenta (colunas `partial` e `paid_cents` em `expenses`, tabela `expense_payments`, duas funções de escrita); compatível com a imagem anterior.

## [1.2.1] - 2026-10-11

### Corrigido
- Seleções de mais de cinco fotos são recusadas antes da compressão; trocar a seleção invalida respostas antigas da leitura da nota.

### Desempenho
- Fornecedores distintos são lidos na origem, mantendo as permissões de cada usuário.
- O resumo consulta somente os dados usados pelo papel atual, em uma chamada ao banco, sem regressão medida para o dono.
- Categorias e despesas do relatório são carregadas em paralelo após validar acesso à obra.

### Validação
- Gate completo isolado: tipos, navegação, banco, integração e E2E; migrations aditivas devem preceder a aplicação.

## [1.2.0] - 2026-10-10

### Segurança
- Endpoint de Web Push restrito a serviços de push conhecidos no app, no envio do cron e no banco (constraint), com no máximo 10 inscrições por usuário: impede o servidor de fazer requisições a endereços arbitrários (#59, #60).
- `/avisos` passa a renovar a sessão no proxy, como as demais rotas privadas (#59).

### Corrigido
- Formulários (combinado, categorias, nova obra, ajustes da obra, orçamento, avisos) não apagam mais o que foi digitado quando o servidor recusa o envio (#59).
- O link de confirmação do cadastro levava a uma página inexistente; agora abre a lista de obras (#59).
- Gravar áudio: o microfone desliga e a transcrição não é chamada ao sair da tela; toque duplo não abre duas gravações (#59).
- A transcrição por voz não sobrescreve mais valores preenchidos pela leitura da nota, pela calculadora ou pela chave NF-e enquanto gravava (#59).
- Erro ao carregar dados aparece como aviso, não como R$ 0,00 ou lista vazia, em Obras, no resumo da obra e em Notas; página de Notas além da última volta para a última (#59).
- Obra arquivada: o botão "Nova despesa" do rodapé some e a tela de nova despesa redireciona (#59).
- Contraste e acessibilidade (WCAG 2.2 AA): texto de sucesso, botão contornado no tema escuro, hover do botão principal e borda dos campos (3:1); o link "Ir para conteúdo" não fica visível com movimento reduzido; abas de entrar/cadastrar com teclado; erros ligados aos campos; avisos de status anunciados por leitor de tela (#59).
- O limite de pedidos de recuperação de senha usa o endereço que o proxy viu (último valor do `X-Forwarded-For`), e a memória do limitador tem teto.
- As chaves de criação idempotente só apontam para despesa do próprio dono, e as com mais de 90 dias são apagadas.
- A limpeza dessas chaves roda numa função do banco: ninguém consegue apagar a própria chave pela API para forçar uma despesa duplicada numa retentativa.
- Contraste de cor (WCAG 2.2 AA): texto de destaque, status e botão de perigo nos temas claro e escuro agora chegam a 4,5:1 (novos tokens `--danger-text`, `--success-text`, `--warning-text`, `--danger-solid`).
- Formulário de despesa: o rótulo "Fotografar ou escolher a nota" não estoura mais a tela a 320 px.
- Ajustes da obra e categorias: o botão "Salvar" não quebra em duas linhas, e os campos passam para a linha de baixo com texto grande.
- Cartões de despesa a 320 px: a data não quebra no meio. Linhas de categoria sem cantos arredondados soltos.
- Texto ampliado a 200%: cabeçalho e barra inferior não se sobrepõem mais e a tabela oculta do gráfico não gera rolagem lateral.
- Páginas de entrar, cadastrar e recuperar senha agora têm a região principal (`<main>`) e links com alvo de toque de 44 px.
- Teclado virtual: o campo focado não fica mais atrás do cabeçalho fixo nem da barra inferior (`scroll-padding`).
- Violação de CSP no navegador: o zod passa a rodar sem JIT (`eval`).
- Salvar despesa com categoria apagada em outra aba dizia "Categoria tem despesas"; agora diz que a categoria ou a obra não existe mais.
- Excluir despesa apagava as fotos antes da despesa: se a exclusão falhasse depois, a despesa ficava sem as fotos. Agora a despesa sai primeiro e as fotos depois.
- Editar uma despesa para movê-la a uma obra arquivada passa a ser recusado pelo banco, como já era na criação.
- Ações de obra, despesa, categoria e áudio validam os identificadores antes de consultar o banco.
- O log de erros do banco não registra mais como erro o acesso negado a quem não entrou (HTTP 401).
- O HEALTHCHECK do `Dockerfile` e do `compose.yaml` usa `/api/health/live`: uma queda do Supabase não reinicia mais o container em loop.
- `.gitleaksignore` aponta para o commit que está na `main`, e a varredura do histórico inteiro volta a passar.

### Adicionado
- Papel lançador (mestre de obras): lança e edita as próprias despesas, com foto da nota, sem ver orçamento, combinados, relatórios nem despesas de outras pessoas (#50).
- Alerta de vencimento por Web Push: aviso por obra de contas a pagar que vencem em N dias, no dia ou vencidas, no máximo uma vez por dia por despesa e tipo; tela "Avisos" para ativar no aparelho e escolher a antecedência (#54).
- Link público de transparência: `/transparencia/<token>` mostra, sem login, um resumo da obra (gasto total, pago e a pagar, por categoria e, se ligado, o previsto), e o dono desliga quando quiser (#57).
- Miniaturas WebP na galeria de Notas, geradas no envio: a galeria deixa de baixar a foto inteira para cada quadrado; notas antigas e PDFs continuam com o original (#62).
- Projeto `mobile` (Pixel 7) no Playwright para os fluxos centrais de despesa, conta e leitura de nota (#59).
- Página "Minha conta": baixar todos os dados em JSON e excluir a conta com a senha atual (apaga fotos, obras, despesas e acessos de convidados).
- Política de privacidade pública em `/privacidade`, com link na landing, no cadastro e na conta.
- Cada erro de servidor gera uma linha JSON `request_error` no log do container, sem query string; o log do Docker passa a rodar em 5 arquivos de 10 MB.
- Log no servidor de toda chamada ao banco que falha (código e rota, sem dados) e das falhas na recuperação de senha.
- O bucket `receipts` e a tabela `receipts` passam a impor no banco os mesmos formatos, tamanho e caminho que o app usa.
- O gate de merge (`npm run test:navigation`) roda também pgTAP e os testes de integração no banco descartável.
- Teste de que a leitura por IA só chama o provedor depois de reservar a cota.
- Runbooks: ordem das migrations em produção, registro de deploys e rotina de backup da produção (banco e fotos).
- Páginas de "Página não encontrada" e "Algo deu errado" no padrão do app.
- Teste E2E `frontend-audit.spec.ts`: axe (WCAG 2.2 AA) e rolagem lateral em todas as páginas, a 320, 390 e 768 px, nos dois temas.

### Mudado
- A CSP de produção deixa de aceitar script inline qualquer (`'unsafe-inline'`): cada resposta leva um nonce novo, gerado no `src/proxy.ts`, e só os scripts com esse nonce rodam (`'strict-dynamic'`). Todas as páginas passam a renderizar por requisição.
- O papel `anon` não tem mais privilégio em nenhuma tabela ou view de `public`, e `authenticated` perdeu `TRUNCATE`, `TRIGGER` e `REFERENCES`. Um pgTAP de catálogo fixa isso e confere o `search_path` das funções `SECURITY DEFINER`.
- Os totais por categoria e a leitura de foto por convidado passam a usar os índices; uma pasta de foto que não é uuid não gera mais erro.
- CSP com `form-action 'self'`.
- Interno: `getSession`, `formText`/`brlToCents`, mês (`monthRange`, `MONTH_PATTERN`), limites de foto e paginação com uma fonte só; a fila offline para pelo código `signed_out`, e a escolha de fotos virou o hook `useReceiptPhotos`.
- Fotos de nota acima de 1 MiB são reduzidas no aparelho (até 2048 px, JPEG) antes da leitura e do envio; PDF e foto pequena seguem como estão.
- Lista de despesas paginada em 50 por página; o total continua cobrindo todo o filtro.
- Edição de despesa, Notas, Profissionais e Relatórios carregam obra e conteúdo em paralelo, e as fotos da despesa são assinadas numa chamada só.
- Filtros de Despesas, Notas e Relatórios navegam sem recarregar a página (`next/form`); o layout busca sessão e obras ao mesmo tempo.
- O cliente Supabase e o zod só são baixados quando a pessoa envia um formulário de acesso ou sai da conta, cortando cerca de 140 KiB de JavaScript das páginas.
- `robots.txt` libera as páginas (que exigem login) e bloqueia só `/api/`; antes bloqueava tudo e o SEO do Lighthouse ficava em 63.
- `next-env.d.ts` deixa de ser versionado (o Next o gera a cada `dev` e `build`); `.gitignore` e `.dockerignore` passam a cobrir arquivos de ferramenta, logs e subpastas.
- `compose.yaml` repassa as variáveis opcionais de IA.

### Removido
- Hook `useCommandKey` sem uso, cerca de 300 linhas de CSS da versão anterior e a rota inexistente `/configuracoes` no proxy.

## [1.1.2] - 2026-10-07

### Corrigido
- Navegação nas páginas da obra: consulta da obra e leitura do conteúdo em paralelo, preservando a sessão e as políticas de acesso.
- Indicador de carregamento ao abrir uma obra e navegar entre suas páginas, sem bloquear novos cliques.
- Next.js e sua configuração de lint atualizados para 16.3.8, corrigindo os avisos de segurança identificados pelo portão de publicação.

### Mudado
- Inclui as melhorias já integradas de redirecionamento de usuários autenticados, filtros e tabelas no celular e leitura automática da foto da nota.

## [1.1.1] - 2026-10-07

### Corrigido
- Foto da nota: o campo forçava a câmera (`capture`) e não deixava escolher da galeria. Agora o celular oferece câmera, galeria e arquivos.

## [1.1.0] - 2026-10-07

### Adicionado
- Despesa por áudio: o botão "Gravar áudio" transcreve a fala (OpenAI) e extrai valor, descrição, fornecedor, categoria e data, preenchendo o formulário para conferência antes de salvar. Datas relativas ("ontem") usam a data de hoje; categoria só é escolhida se o nome bater exatamente com uma da obra.
- Provedor reserva OpenRouter para a leitura de nota e para o áudio: `OPENROUTER_API_KEY` e `CONSTRULINK_OPENROUTER_MODEL`. Se o principal falhar ou responder algo ilegível, o próximo é tentado.

### Mudado
- `Permissions-Policy` passa a liberar o microfone na própria origem (`microphone=(self)`).

## [1.0.0] - 2026-10-07

Versão simplificada para uso pessoal: registrar as compras da obra e saber quanto foi gasto. Design em `docs/superpowers/specs/2026-10-07-simplificacao-uso-pessoal-design.md`.

### Mudado
- Esquema SQL recriado do zero em uma única migração baseline (`20261007000000_baseline_simples.sql`): obras, categorias, despesas, orçamento por categoria e comprovantes, com RLS por dono, FKs compostas, views de totais e bucket privado `receipts`. **Não há migração dos dados antigos**: faça backup (`supabase db dump`) antes de recriar o banco de produção.
- Despesa agora é um único formulário (data, valor, descrição, categoria, fornecedor ou profissional, observação, foto da nota). Pagamento a profissional é uma despesa na categoria "Mão de obra".
- Navegação reduzida a Resumo, Despesas, Orçamento e Categorias; barra inferior móvel com "Nova despesa".
- Scanner de nota ("Ler nota") devolve só fornecedor, data, valor e descrição, e preenche o formulário para conferência. Sem orçamento mensal de IA nem registro de uso no banco: apenas limite de 10 leituras por minuto. `SUPABASE_SECRET_KEY`, `CONSTRULINK_DOCUMENT_VERIFIER_SECRET` e as variáveis `CONSTRULINK_AI_*` de custo e entrada não são mais usadas.

### Removido
- Módulos de orçamento versionado, financeiro contábil (parcelas, contas, eventos), compras, profissionais com contratos e medições, evolução da obra, referências de custo, relatórios, exportações, biblioteca de documentos, painel e assistente de orçamento por IA, com suas páginas, testes e dependências (`exceljs`, `pdfkit`, `archiver`, `recharts`, `saxes`, `react-hook-form`).
- Tela de configurações e cadastro de obra com tipo, lote, ambientes e etapas.

## [0.4.0] - 2026-10-07

### Adicionado
- Arquivar e reativar obra (`works.status = 'archived'`): sai da lista e do menu, preserva todo o histórico. Obras arquivadas aparecem em "Obras arquivadas" na lista de obras.
- Excluir obra, somente enquanto ela não tem registro algum além da configuração inicial (`delete_empty_work`, migration `20261007160000`). A verificação percorre o catálogo, então tabelas novas ligadas a `works` passam a bloquear a exclusão sem mudar a função. Nenhum trigger de imutabilidade ou auditoria é desligado.

### Corrigido
- Profissionais: o limite de 500 registros por lista, aplicado à obra inteira, ocultava medições, adiantamentos, créditos e parcelas e deixava os totais parciais. Agora o limite é por contrato (25, 50 ou 100, com "Mostrar mais") e os totais vêm do banco (migration `20261007150000`).

## [0.3.0] - 2026-10-07

### Corrigido
- Scanner de notas respeita o orçamento de IA, envia PDF como `input_file`, e exige revisão quando o total da nota diverge do total proposto.
- Chaves de idempotência preservadas entre retentativas em despesas, aportes, estornos, compras e profissionais; evita lançamento duplicado após perda de resposta.
- Verificador de documentos volta a ser legível pelo executor interno (RLS em `app_private.document_verifier_config`); migration `20261007123011` precisa ser aplicada no banco de produção.
- Contrato de profissional envia o motivo obrigatório à RPC.
- Filtros financeiros aceitam datas vazias; contas a pagar usam a data civil da obra (fuso de `works.timezone`) para decidir atraso (migration `20261007090000`).
- Service worker mantém a página offline após logout (cache `construlink-shell-v2`).
- Rótulos dos formulários de etapas, categorias e ambientes associados aos campos (acessibilidade).

### Adicionado
- Configurações da obra sincronizam ambientes; itens de classificação podem ser reativados e excluídos quando não referenciados (migration `20261007080000`).
- Cadastro rápido de item de orçamento e ambiente no formulário de despesa.

### Não incluído
- Exclusão completa de obra (`delete_work`) e paginação de registros de profissionais ficaram fora: a primeira desliga triggers de imutabilidade e auditoria e precisa de desenho próprio; a segunda ainda não está ligada à interface.

## [0.2.0] - 2026-10-07

Primeira versão publicada em produção (https://construlink.nallon.com.br).

### Corrigido
- `/auth/callback` redireciona para a origem pública (`NEXT_PUBLIC_APP_URL`), não para `0.0.0.0:3000` atrás do proxy (#11).
- `/api/health/ready` cai para `/auth/v1/health` quando o Supabase hospedado restringe a raiz OpenAPI (#10).
- `source-map-js` 1.2.2, corrige GHSA-68fv-2mgg-jv7q (#12).

## [0.1.0]

Versão inicial do repositório: orçamento, financeiro, compras, profissionais, documentos e relatórios de obra.
