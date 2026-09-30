# Construlink — runbook de implantação e recuperação

Atualizado em 29/09/2026. As fases 0–5 têm implementação local; implantação remota, restore integral e credenciais continuam pendentes. O estado de release e as evidências recentes estão em [release.md](../validation/release.md) e [acceptance.md](../validation/acceptance.md).

## 1. Ambientes independentes

| Ambiente | Aplicação | Dados | Finalidade |
|---|---|---|---|
| Desenvolvimento | Next.js local | Supabase local com project_id e portas próprios | Implementação e testes com dados fictícios |
| Gate local (`merge-sem-actions.sh`) | Worktree efêmero isolado | Supabase efêmero / local compartilhado | Validar ci, audit, lint, types, unit, build, Docker e gitleaks antes do merge |
| Staging | Serviço EasyPanel independente | Projeto Supabase exclusivo de homologação | Validar imagem, autenticação, Storage, restauração e E2E |
| Produção | Serviço EasyPanel Construlink | Projeto Supabase exclusivo de produção | Dados reais do proprietário |

O CI no GitHub Actions (`.github/workflows/ci.yml`) está desativado (`# DISABLED`). O gate real de integridade e merge é o script local `scripts/merge-sem-actions.sh`, executado pelo mantenedor em worktree descartável isolado.

Não usar banco, bucket, chave, domínio, serviço, rede privilegiada ou configuração do Nallon. Compartilhar fisicamente o VPS só será possível se houver capacidade e autorização para o novo serviço; nenhum serviço existente deve ser reiniciado como parte desse deploy.

Custos de Supabase, VPS, SMTP, domínio e backup não foram cotados. Escolha de plano de infraestrutura deve seguir capacidade, retenção e orçamento informados, sem pressupor contratação. “Sem billing SaaS” refere-se ao produto, não à inexistência de custos de hospedagem.

## 2. Registro de destinos antes de publicar

Preencher `docs/operations/environment-record.md` na execução, sem segredos:

- URL do repositório remoto próprio e branch de publicação.
- Identificador e região dos projetos Supabase staging/produção.
- Host EasyPanel, nomes dos serviços e domínio HTTPS de cada ambiente.
- E-mail do primeiro proprietário e provedor SMTP.
- Local de backup externo, retenção, responsável e processo de recuperação de chave.
- Versões de runtime, Supabase CLI, schema e digest Docker aprovado.
- Registro de execução do portão local (`scripts/merge-sem-actions.sh`), com commit match e digest da imagem.

Esses são pré-requisitos de publicação. Credenciais devem ser fornecidas por configuração segura, nunca anexadas ao relatório. Sem destinos definidos, concluir ambiente local e registrar publicação como bloqueada.

## 3. Configuração

O ambiente usa estas variáveis, sem incluir credenciais nos args de build:

| Variável | Onde | Uso |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Build da imagem e configuração servidor | URL pública do projeto correto |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Build da imagem e cliente | Chave publicável, protegida por RLS |
| `NEXT_PUBLIC_APP_URL` | Build e runtime servidor | Origem canônica e validação de redirects |
| `CONSTRULINK_SUPABASE_INTERNAL_URL` | Runtime servidor, opcional | URL alcançável pelo container para sondar PostgREST; vazia, usa a URL pública |
| `CONSTRULINK_DOCUMENT_VERIFIER_SECRET` | Runtime servidor, obrigatória | Segredo de 64 caracteres hex (32 bytes) para importações seguras e comprovantes privados; falha fechada se ausente ou inválido |
| `SUPABASE_SECRET_KEY` | Runtime servidor, opcional | Usada exclusivamente pelo assistente de IA opcional (`src/modules/assistant/admin-client.ts`), nunca pela aplicação principal |
| `OPENAI_API_KEY` | Runtime servidor, opcional | Chave de API OpenAI do assistente de IA (quando habilitado) |
| `CONSTRULINK_AI_PROVIDER` | Runtime servidor, opcional | Provedor do assistente ("disabled" por padrão, "openai", etc.) |
| `CONSTRULINK_AI_DAILY_BUDGET_CENTS` | Runtime servidor, opcional | Teto diário de custo em centavos para a assistente |
| `CONSTRULINK_AI_MONTHLY_BUDGET_CENTS` | Runtime servidor, opcional | Teto mensal de custo em centavos para a assistente |
| `APP_RELEASE_SHA` | Imagem/runtime | Conferir versão publicada |
| `PORT` | Runtime servidor | 3000 no container |
| `BACKUP_DATABASE_URL` | Somente job de backup | Acesso restrito ao dump |
| `BACKUP_DESTINATION` | Somente job de backup | Destino externo independente |

A aplicação principal do Construlink opera estritamente com a sessão autenticada do usuário e a chave publicável/anon sujeita a RLS, nunca recebendo a `service_role` key. A `service_role` key (`SUPABASE_SECRET_KEY`) é de uso exclusivo do assistente de IA opcional em `src/modules/assistant/admin-client.ts` para operações administrativas isoladas, quando explicitamente habilitado. Chave administrativa usada excepcionalmente para bootstrap/backup fica em job específico, fora da imagem e do frontend. O processo normal de login não precisa conhecer senha do banco.

Configurações obrigatórias de Auth no projeto remoto (Dashboard Supabase -> Authentication):
- **Email / Password Security**: ativar "Secure password change" / "Require reauthentication to update password" (`secure_password_change = true`), exigindo reautenticação ou login recente para alteração de senha.
- **Sessions**: configurar o "Inactivity timeout" para 168 horas (7 dias) (`[auth.sessions] inactivity_timeout = "168h"`).

Cabeçalhos de segurança (configurados em `next.config.ts` e aplicados a todas as rotas):
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `X-Frame-Options: DENY`
- `Permissions-Policy: camera=(self), microphone=(), geolocation=()` (habilita câmera na mesma origem para captura pelo receipt scanner)
- `Strict-Transport-Security: max-age=31536000; includeSubDomains` (em produção com HTTPS)
- `Content-Security-Policy`: ativa em produção com `default-src 'self'`, `frame-ancestors 'none'`, `connect-src 'self' <supabase>`, `img-src 'self' data: blob: <supabase>`, `script-src 'self' 'unsafe-inline'`, `style-src 'self' 'unsafe-inline'`, `font-src 'self' data:`, `object-src 'none'`, `base-uri 'self'`; mantida em modo `Content-Security-Policy-Report-Only` em desenvolvimento
- Cookies de sessão do Supabase: configurados com flag `Secure` em conexões HTTPS (`getSupabaseCookieOptions()`).

Variáveis `NEXT_PUBLIC_*` são embutidas no build: staging e produção podem exigir imagens distintas quando as URLs diferem. Portanto, gerar artefato de produção pelo mesmo pipeline/commit validado, com parâmetros públicos do destino; validar essa imagem contra o destino antes da liberação. Não afirmar que alterar env do container troca URL já embutida no JavaScript. Alternativa de configuração pública em runtime somente mediante decisão arquitetural documentada e testes.

## 4. Instalação local

1. Clonar exclusivamente o repositório Construlink.
2. Instalar runtime fixado e Docker funcional.
3. Executar `npm ci`.
4. Consultar `supabase start --help`; iniciar o Supabase com configuração local do projeto.
5. Preencher `.env.local` com chaves do projeto local.
6. Aplicar/recriar migrations exclusivamente no banco local descartável. Antes de qualquer reset, verificar URL loopback, project_id e ausência de vínculo remoto de produção.
7. Criar usuário de teste local e executar suites.
8. Executar `npm run dev` e acessar o endereço retornado pelo servidor.

Instalação não deve depender de comandos, arquivos ou segredos existentes em outros projetos. Fixture monetária é explícita e local; produção inicia vazia.

## 5. Container

- Multi-stage: dependências, build e runtime.
- `output: 'standalone'`, cópia de `.next/standalone`, `.next/static` e `public` se existir.
- Base oficial compatível fixada por versão/digest; npm ci com lockfile; usuário sem root.
- Bind `0.0.0.0:3000`, logs em stdout/stderr, encerramento gracioso.
- Sonda nativa `HEALTHCHECK` configurada no Dockerfile (estágio `runner`) chamando `/api/health/ready` com `--interval=30s --timeout=5s --start-period=20s --retries=3`.
- `.dockerignore` exclui `.git`, `.env*` exceto exemplo se necessário, node_modules, dumps, relatórios com dados privados e artefatos de teste.
- Container sem volume de dados financeiros. Banco e anexos persistem no Supabase; sistema de arquivos do app é descartável.
- `compose.yaml` para validar a aplicação local, com env externo. Não distribuir senha embutida.
- Checar que a imagem não contém chaves secretas, dumps ou fixtures. Usar build secrets quando indispensáveis; não passar segredo em ARG que fica no histórico.

## 6. Pipeline e publicação

1. Portão local (`scripts/merge-sem-actions.sh`) valida em worktree efêmero isolado: `npm ci`, `npm audit`, `npm run lint`, `npm run typecheck`, `npm run test:unit`, `npm run build`, build da imagem Docker (`docker compose --env-file .env.example build app` quando arquivos de container/build são alterados) e `gitleaks` sobre o range de commits da PR. Testes de banco (`test:db`), integração (`test:integration`) e E2E (`test:e2e`) são comprovados com o Supabase local antes da flag `--banco-conferido`.
2. Construir imagem de staging com configuração pública correta; registrar digest e publicar em registro próprio.
3. Aplicar migrations de staging após revisar diff e permissões, verificando project ref e histórico. Gerar tipos a partir do schema efetivo e conferir divergências.
4. EasyPanel executa a imagem por digest, TLS, env adequado e health checks. Validar domínio, redirects de Auth e SMTP.
5. Executar E2E completo em staging, privacidade de Storage e exercício de restauração.
6. Preparar backup de produção se já houver dados, antes de migrar. Para primeira instalação, preservar configurações e confirmar ausência de dados inesperados.
7. Gerar imagem de produção do mesmo commit, com parâmetros públicos de produção. Fazer inspeção do artefato e smoke compatível com banco real sem fixtures monetárias.
8. Aplicar migrations aditivas no projeto de produção explicitamente identificado. Não editar migration já aplicada nem aplicar schema em outro projeto por vínculo herdado.
9. Atualizar serviço Construlink por digest. Não afetar outros serviços EasyPanel.
10. Verificar readiness, SHA, HTTPS, sessão e acesso mobile; acompanhar logs de falhas, sem dados sensíveis.
11. Validar persistência com os primeiros dados reais fornecidos pelo usuário, comparando saldos e comprovantes.
12. Registrar release, migrations aplicadas, resultados, falhas e limitações.

Comandos de aplicação remota só devem ser determinados depois de consultar ajuda da CLI/MCP efetivamente disponível e conferir destino. Não oferecer comando genérico que possa operar no banco errado. Não aplicar migration a cada inicialização do container.

## 7. Health checks e observabilidade

- `/api/health/live`: processo vivo, sem credenciais ou consulta a dados privados.
- `/api/health/ready`: configuração válida e endpoint OpenAPI do PostgREST acessível; não confirma versão nem compatibilidade do schema. Migration status deve ser validado separadamente antes da release; timeout curto, HTTP 503 quando indisponível.
- Sonda nativa `HEALTHCHECK` no container: o `Dockerfile` define verificação periódica no estágio `runner` consultando `http://127.0.0.1:3000/api/health/ready` (`--interval=30s --timeout=5s --start-period=20s --retries=3`), permitindo que o Docker daemon e o EasyPanel monitorem a prontidão do container nativamente.
- Release SHA consultável sem expor tokens, hosts privados ou configuração completa.
- Logs com requestId/eventId/operationType/duração/código de erro; sem comprovantes, senhas, signed URLs, payload financeiro integral ou documentos pessoais.
- Alertas operacionais: readiness falhando, erro recorrente em comandos e backup atrasado. Alertas financeiros na UI são separados de monitoramento de infraestrutura.
- Metas de UI/query só se tornam resultados após medição; registrar ambiente, volume e percentis.

## 8. Rollback e compatibilidade

- Guardar digest anterior, versão do schema e env por referência segura.
- Migration de release deve ser compatível com imagem anterior sempre que possível: adicionar antes de remover; não renomear coluna consumida pela versão anterior na mesma publicação.
- Se aplicação falhar e schema continuar compatível, retornar ao digest anterior e verificar readiness e fluxos de leitura.
- Não tentar “desfazer” migration apagando tabela/coluna ou dados financeiros.
- Se houver incompatibilidade, suspender novas escritas e aplicar correção revisada. Restauração de banco é último recurso de recuperação com ponto de corte explícito, pois pode perder lançamentos posteriores.
- Documentar qualquer transação ocorrida entre backup e incidente e reconciliar com registros/comprovantes do proprietário. Não prometer zero perda com backup diário.

## 9. Backup

Meta inicial proposta: RPO de até 24 h; RTO de até 4 h. São metas, não garantias verificadas. Retenção proposta: 7 cópias diárias, 4 semanais e 12 mensais; avaliar custo antes de ativar.

Backup completo precisa conter:

1. Schema, migrations, dados de negócio, auditoria, funções, políticas e roles necessárias.
2. Usuários/identidades de Auth necessários para preservar ownership, por método suportado e testado; não assumir que dump padrão contém Auth e tudo do schema gerenciado.
3. Objetos reais de Storage, com bucket privado, caminhos, tamanhos e hash SHA-256.
4. Configuração não secreta de Auth, redirects, SMTP, políticas de bucket e referência às credenciais recuperáveis.
5. Manifest com instante UTC, versão do app/schema, hashes, contagens e totais financeiros de controle.

Guardar cópia criptografada fora do Supabase e fora do VPS do app, com credencial distinta. Chave de descriptografia não fica junto do backup. Restringir leitura/remoção e registrar falhas do job.

Consistência banco/objetos: durante janela curta de backup completo, bloquear mutações financeiras e uploads no banco/API, concluir ou rejeitar uploads pendentes, obter dump consistente e copiar objetos finalizados. Confirmar contagens/hash antes de liberar escritas; garantir liberação em falha. Não depender de flag visual no navegador. Como documentos financeiros confirmados não são apagados nem sobrescritos, cópias incrementais podem reutilizar objetos por hash; o manifest define o conjunto exato do ponto recuperável.

Consultar procedimento suportado de backup/restore da versão e do plano contratado do Supabase; backups gerenciados de banco não incluem conteúdo Storage. Se Auth/roles não forem recuperados pelo método escolhido, o backup não passa no gate de restauração.

## 10. Ensaio de restauração

Executar antes do uso real, mensalmente e após mudança relevante do schema/Storage:

1. Selecionar backup e registrar ponto de corte; nunca escolher produção existente como destino de ensaio.
2. Criar destino isolado autorizado, sem sobrescrever projeto ativo.
3. Validar hashes, descriptografar em área protegida e restaurar roles/schema/dados/Auth por procedimento suportado.
4. Restaurar objetos e configuração dos buckets pelo método suportado de Storage; não presumir que inserir metadados substitui upload de arquivos.
5. Reaplicar/verificar permissões e configurações necessárias ao destino, sem expor segredo no relatório.
6. Comparar todos os objetos do manifest e contagens dos registros; dados faltantes tornam o ensaio reprovado.
7. Autenticar usuário restaurado e executar leitura de obra, documento e exportação. Usar usuário adversário do ambiente de ensaio para verificar isolamento.
8. Recalcular custo, pago, a pagar, saldo de caixa, créditos, principal devedor e estimativa final; comparar aos valores do manifest.
9. Testar nova operação e estorno com fixture apenas no destino de ensaio; confirmar que sequências/IDs e funções continuam funcionais.
10. Medir tempo total e idade do backup; registrar RTO/RPO observados, falhas e providências.
11. Eliminar cópias temporárias descriptografadas pelo procedimento seguro documentado. Desativar ambiente de ensaio quando dispensável, preservando evidências sem dados sensíveis.

Se a restauração falhar, impedir declaração de “backup validado”; corrigir e repetir antes de operar dados reais sem proteção demonstrada.

## 11. Checklist de liberação

- [ ] Repo, domínio, EasyPanel e Supabase exclusivos identificados.
- [ ] Fases 0 e 1 aprovadas em banco local e staging.
- [ ] RLS/RPC/Storage testados com usuários distintos e sem bypass administrativo.
- [ ] Sem fixtures financeiras no build/seed de produção.
- [ ] Docker e configuração reproduzíveis, release identificado e sonda nativa HEALTHCHECK configurada.
- [ ] Cabeçalhos de segurança (HSTS, CSP ativa em produção / CSP-Report-Only em dev, X-Frame-Options, X-Content-Type-Options, Permissions-Policy com camera=(self)) e cookie Secure ativos e verificados.
- [ ] Configurações de Auth remotas ativas no Dashboard: "Secure password change" (reautenticação) e limite de inatividade de sessão de 168h.
- [ ] Segredo `CONSTRULINK_DOCUMENT_VERIFIER_SECRET` configurado no servidor e hash correspondente provisionado no banco.
- [ ] SMTP/recuperação testados no destino.
- [ ] Backup e restauração completos demonstrados.
- [ ] Rollback de imagem praticado e compatibilidade de schema registrada.
- [ ] Primeiro fluxo financeiro real validado ou explicitamente marcado NÃO TESTADO.
- [ ] Limitações e backlog entregues.


## 12. Estado local e evidências

O código, as migrations e os módulos das fases 0–5 foram exercitados no Supabase local isolado. A matriz [acceptance.md](../validation/acceptance.md) registra resultados atuais de unit, database, integration, Playwright, build e Docker; o backlog [backlog.md](../validation/backlog.md) separa validações externas ainda abertas. O container Next.js também foi iniciado em um projeto Compose isolado: liveness/readiness responderam 200 e o próprio Docker marcou o healthcheck `healthy`, mantendo a URL pública do cliente separada da URL interna usada pela sonda.

Não foram provisionados staging, produção, domínio ou serviço EasyPanel. Nenhuma migration foi aplicada fora do banco local e nenhuma imagem foi publicada. Restore integrado de Auth/Storage, login após restore, ponto de corte e RPO/RTO continuam sem prova remota.
