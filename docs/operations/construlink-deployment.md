# Construlink — runbook de implantação e recuperação

Atualizado em 08/10/2026. A produção está no ar em `https://construlink.nallon.com.br` (VPS de produção (`<host-de-producao>`) com `docker compose` em `/opt/construlink` e projeto Supabase próprio); o commit publicado e o histórico de deploys estão em [environment-record.md](environment-record.md). Staging, restore integral comprovado e rollback praticado continuam pendentes.

> **Parcialmente histórico.** As partes sobre staging independente, EasyPanel e registro de imagens descrevem um plano que não foi adotado. O roteiro seguido de verdade (imagem construída localmente, `docker save | ssh`, script de release com rollback) está em [deploy.md](deploy.md) e [environment-record.md](environment-record.md). Em conflito, vale o `deploy.md`.

## 1. Ambientes independentes

| Ambiente | Aplicação | Dados | Finalidade |
|---|---|---|---|
| Desenvolvimento | Next.js local | Supabase local com project_id e portas próprios | Implementação e testes com dados fictícios |
| Gate local opcional (`merge-sem-actions.sh`) | Worktree efêmero isolado | Supabase efêmero / local compartilhado | Validar ci, audit, lint, types, unit, build, Docker e gitleaks antes do merge |
| Staging | Serviço EasyPanel independente | Projeto Supabase exclusivo de homologação | Validar imagem, autenticação, Storage, restauração e E2E |
| Produção | VPS de produção (`<host-de-producao>`), compose em `/opt/construlink` (container `construlink-app`) | Projeto Supabase exclusivo de produção | Dados reais do proprietário |

O GitHub Actions está desligado no repositório; `.github/workflows/ci.yml` só serviria por disparo manual. O gate de merge é opcional: o script local `scripts/merge-sem-actions.sh`, executado pelo mantenedor em worktree descartável isolado.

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
- Registro de execução do portão local (`scripts/merge-sem-actions.sh`), quando usado, com commit match e digest da imagem.

Esses são pré-requisitos de publicação. Credenciais devem ser fornecidas por configuração segura, nunca anexadas ao relatório. Sem destinos definidos, concluir ambiente local e registrar publicação como bloqueada.

## 3. Configuração

O ambiente usa estas variáveis, sem incluir credenciais nos args de build:

| Variável | Onde | Uso |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Build da imagem e configuração servidor | URL pública do projeto correto |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Build da imagem e cliente | Chave publicável, protegida por RLS |
| `NEXT_PUBLIC_APP_URL` | Build e runtime servidor | Origem canônica e validação de redirects |
| `CONSTRULINK_SUPABASE_INTERNAL_URL` | Runtime servidor, opcional | URL alcançável pelo container para sondar PostgREST; vazia, usa a URL pública |
| `OPENAI_API_KEY`, `CONSTRULINK_AI_MODEL` | Runtime servidor, opcional | Provedor principal de "Ler nota", "Gravar áudio" e assistente de perguntas (duas chamadas da cota diária por pergunta); sem elas o formulário funciona à mão e o assistente fica indisponível |
| `OPENROUTER_API_KEY`, `CONSTRULINK_OPENROUTER_MODEL` | Runtime servidor, opcional | Provedor reserva da leitura e do assistente de perguntas |
| `CONSTRULINK_TRANSCRIBE_MODEL` | Runtime servidor, opcional | Modelo de transcrição do áudio (padrão `gpt-4o-mini-transcribe`) |
| `CONSTRULINK_AI_MAX_OUTPUT_TOKENS` | Runtime servidor, opcional | Limite de saída, 1 a 4096 (padrão 1024) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Runtime servidor, apenas servidor | Chaves VAPID do Web Push do alerta de vencimento (nenhuma é `NEXT_PUBLIC_`) |
| `VAPID_SUBJECT` | Runtime servidor, apenas servidor | `mailto:` do dono, exigido pelo Web Push |
| `CRON_SECRET` | Runtime servidor, apenas servidor | Segredo do job `/api/cron/vencimentos`; o hash SHA-256 fica em `app_private.job_secrets` |
| `APP_RELEASE_SHA` | Imagem/runtime | Conferir versão publicada |
| `PORT` | Runtime servidor | 3000 no container |
| `BACKUP_DATABASE_URL` | Somente job de backup | Acesso restrito ao dump |
| `BACKUP_DESTINATION` | Somente job de backup | Destino externo independente |

A aplicação principal do Construlink opera estritamente com a sessão autenticada do usuário e a chave publicável/anon sujeita a RLS, nunca recebendo a `service_role` key. Chave administrativa usada excepcionalmente para bootstrap/backup fica em job específico, fora da imagem e do frontend. O processo normal de login não precisa conhecer senha do banco.

Configurações obrigatórias de Auth no projeto remoto (Dashboard Supabase -> Authentication):
- **Email / Password Security**: ativar "Secure password change" / "Require reauthentication to update password" (`secure_password_change = true`), exigindo reautenticação ou login recente para alteração de senha.
- **Sessions**: configurar o "Inactivity timeout" para 168 horas (7 dias) (`[auth.sessions] inactivity_timeout = "168h"`).

Cabeçalhos de segurança (configurados em `next.config.ts` e aplicados a todas as rotas):
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `X-Frame-Options: DENY`
- `Permissions-Policy: camera=(self), microphone=(self), geolocation=()` (habilita câmera na mesma origem para captura pelo receipt scanner)
- `Strict-Transport-Security: max-age=31536000; includeSubDomains` (em produção com HTTPS)
- `Content-Security-Policy`: montada por requisição em `src/proxy.ts` (`src/lib/csp.ts`), ativa em produção e `Report-Only` em desenvolvimento. `script-src 'self' 'nonce-<novo a cada resposta>' 'strict-dynamic'`, `worker-src 'self'`, `default-src 'self'`, `frame-ancestors 'none'`, `connect-src 'self' <supabase>`, `img-src 'self' data: blob: <supabase>`, `style-src 'self' 'unsafe-inline'`, `font-src 'self' data:`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`. O nonce só existe em página renderizada na hora, por isso o layout raiz usa `dynamic = "force-dynamic"`.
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
- Sonda nativa `HEALTHCHECK` configurada no Dockerfile (estágio `runner`) chamando `/api/health/live` (liveness: queda do Supabase não reinicia o container) com `--interval=30s --timeout=5s --start-period=20s --retries=3`.
- `.dockerignore` exclui `.git`, `.env*` exceto exemplo se necessário, node_modules, dumps, relatórios com dados privados e artefatos de teste.
- Container sem volume de dados financeiros. Banco e anexos persistem no Supabase; sistema de arquivos do app é descartável.
- `compose.yaml` para validar a aplicação local, com env externo. Não distribuir senha embutida.
- Checar que a imagem não contém chaves secretas, dumps ou fixtures. Usar build secrets quando indispensáveis; não passar segredo em ARG que fica no histórico.

## 6. Pipeline e publicação

1. Portão local, opcional (`scripts/merge-sem-actions.sh`), valida em worktree efêmero isolado: `npm ci`, `npm audit`, `npm run lint`, `npm run typecheck`, `npm run test:unit`, `npm run build`, build da imagem Docker (`docker compose --env-file .env.example build app` quando arquivos de container/build são alterados) e `gitleaks` sobre o range de commits da PR. O gate de navegação recria um Supabase descartável a partir das migrations e roda nele o E2E de navegação, pgTAP (`test:db`) e integração (`test:integration`). PR que toca `supabase/` ainda exige conferir os tipos gerados antes da flag `--banco-conferido`.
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

Comandos de aplicação remota: sequência fixa em [deploy.md](deploy.md#migrations-em-produção), sempre conferindo o project ref. Não aplicar migration a cada inicialização do container.

## 7. Health checks e observabilidade

- `/api/health/live`: processo vivo, sem credenciais ou consulta a dados privados.
- `/api/health/ready`: configuração válida e endpoint OpenAPI do PostgREST acessível (com 401 do PostgREST, cai para `/auth/v1/health`); não confirma versão nem compatibilidade do schema. Migration status deve ser validado separadamente antes da release; timeout curto, HTTP 503 quando indisponível.
- Sonda nativa `HEALTHCHECK` no container: o `Dockerfile` e o `compose.yaml` consultam `http://127.0.0.1:3000/api/health/live` (`--interval=30s --timeout=5s --start-period=20s --retries=3`). Usam liveness de propósito: com readiness, uma queda do Supabase virava um loop de reinícios do app. O `/ready` fica para o `verify-release.mjs` e o monitoramento externo.
- Release SHA consultável sem expor tokens, hosts privados ou configuração completa.
- Logs com requestId/eventId/operationType/duração/código de erro; sem comprovantes, senhas, signed URLs, payload financeiro integral ou documentos pessoais.
- Alertas operacionais: readiness falhando, erro recorrente em comandos e backup atrasado. Alertas financeiros na UI são separados de monitoramento de infraestrutura.
- Metas de UI/query só se tornam resultados após medição; registrar ambiente, volume e percentis.

## 8. Rollback e compatibilidade

- Guardar digest anterior, versão do schema e env por referência segura: uma linha por deploy no registro de [environment-record.md](environment-record.md).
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
- [ ] SMTP/recuperação testados no destino.
- [ ] Backup e restauração completos demonstrados.
- [ ] Rollback de imagem praticado e compatibilidade de schema registrada.
- [ ] Primeiro fluxo financeiro real validado ou explicitamente marcado NÃO TESTADO.
- [ ] Limitações e backlog entregues.


## 12. Estado local e evidências

O código e as migrations são exercitados no Supabase local isolado e no banco descartável do gate de merge. O container Next.js também foi iniciado em um projeto Compose isolado: liveness/readiness responderam 200 e o próprio Docker marcou o healthcheck `healthy`, mantendo a URL pública do cliente separada da URL interna usada pela sonda.

A produção existe (VPS de produção (`<host-de-producao>`) com compose e projeto Supabase próprio) e roda o commit registrado em [environment-record.md](environment-record.md). Staging não foi provisionado. Restore integrado de Auth/Storage, login após restore, ponto de corte e RPO/RTO continuam sem prova: ver [backup.md](backup.md).
