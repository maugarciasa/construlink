# Operação e implantação

## Imagem

O Dockerfile usa Node `24.24.0` fixado pelo digest OCI, `npm ci` e o artefato standalone do Next.js. A imagem final contém apenas o runtime, não usa root e não leva migrations, testes, relatórios, dumps ou arquivos `.env`. Ela não guarda dados em volume local.

`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e `NEXT_PUBLIC_APP_URL` são configurações públicas de build do Next.js. O Compose exige as três e as injeta também no runtime das rotas do servidor. Gere a imagem com os valores do ambiente de destino; mudar essas variáveis depois não altera o código público já compilado. Nunca forneça `service_role`, `secret key`, senha de banco ou token de gestão ao build. A aplicação principal opera exclusivamente com chave publicável e RLS. Nenhuma chave `service_role` é usada pela aplicação.

`CONSTRULINK_SUPABASE_INTERNAL_URL` é opcional e só é lida pelo healthcheck do servidor. Use-a quando a URL pública não for alcançável dentro do container, por exemplo `http://host.docker.internal:56321` no Docker Desktop local. Para Supabase remoto acessível por HTTPS, deixe-a vazia ou configure uma URL interna alcançável pelo container. Não use `127.0.0.1` como endpoint de outro serviço dentro do container.

A leitura de nota por IA ("Ler nota") é opcional e fica desligada sem `OPENAI_API_KEY` e `CONSTRULINK_AI_MODEL` no ambiente servidor (opcional: `CONSTRULINK_AI_MAX_OUTPUT_TOKENS`, 1 a 4096, padrão 1024). Fotos de nota ficam no bucket privado `receipts`, com política por prefixo do dono.

O Compose publica a porta somente em `127.0.0.1` e não contém credenciais. Para configurar um ambiente local no Docker Desktop, exporte os valores publicáveis do Supabase local e ajuste somente a URL interna do healthcheck para alcançar o host. A URL pública permanece no loopback da máquina para o navegador:

```powershell
$env:CONSTRULINK_SUPABASE_INTERNAL_URL = "http://host.docker.internal:56321"
docker compose config --quiet
docker compose up --build --detach
docker compose ps
```

Para `npm run dev` diretamente no host, deixe `CONSTRULINK_SUPABASE_INTERNAL_URL` vazia; o endpoint usa `NEXT_PUBLIC_SUPABASE_URL`.

Defina `APP_PORT` para escolher outra porta local. Defina `APP_RELEASE_SHA` com o commit de release; o endpoint `/api/health/release` aceita somente um SHA hexadecimal de 7 a 64 caracteres e retorna `unknown` se ausente ou inválido. O padrão `local` do Compose é apenas para desenvolvimento.

## Versão e releases

A versão segue SemVer (`vMAJOR.MINOR.PATCH`) e tem o campo `version` de `package.json` como fonte única da verdade; ninguém o edita à mão. O incremento é derivado do subject do commit seguindo Conventional Commits, via `scripts/versao.mjs` (ou `npm run versao:bump -- "<subject>"`):
- `feat:` ou `feat(escopo):` incrementa a minor e zera o patch;
- qualquer outro tipo (`fix`, `chore`, `docs`, etc.) incrementa o patch;
- `!` depois do tipo (`feat!:`) ou `BREAKING CHANGE:` no início de uma linha do corpo incrementa a major e zera minor e patch (reservado à decisão do dono).

No build do Next.js, `next.config.ts` injeta `NEXT_PUBLIC_VERSAO` e define `deploymentId` (versão com pontos substituídos por hífens) para proteção de version skew (recarga de abas com build antigo para evitar falha de Server Actions). As rotas `/api/health/*` emitem o cabeçalho `x-versao` para conferência do que está no ar, e o SHA publicado é conferido em `/api/health/release`. Tag Git e Release no GitHub são criadas a partir da versão aprovada e implantada.

Commit publicado sem versão nova (correção urgente) recebe a tag `deploy-AAAA-MM-DD` no próprio commit, com sufixo `-2`, `-3` quando houver mais de um no dia (`deploy-2026-10-08` em `3673c72`, `deploy-2026-10-08-2` em `c0c98de`). Na VPS, o roteiro é `scripts/deploy/release.py <sha-completo>` (copie ele e `smoke.mjs` para `/opt/construlink` junto da imagem carregada como `construlink:<sha7>`; a imagem antiga sai do container em produção): ele guarda `compose.yaml` e `.env`, espera o container ficar saudável, roda o smoke test e restaura a versão anterior se algo falhar. Todo deploy ganha uma linha no registro de [environment-record.md](environment-record.md): sem ela não há para onde voltar num rollback.

### Migrations em produção

Quem aplica: o dono ou o agente, que tem autorização permanente desde 2026-10-09, pela sessão da CLI logada na conta do dono (`--project-ref rghklwmvjolbgjpsqaiv`, sem senha). Ordem fixa, sempre antes de trocar a imagem: o `/ready` não confere o schema, e imagem nova sobre banco velho quebra a criação de despesa sem alerta. Use a CLI do projeto (`node_modules/.bin/supabase`).

1. Faça a cópia da produção: `systemctl --user start construlink-backup` ([backup.md](backup.md), passo 3).
2. `supabase link --project-ref <ref-de-produção>`, conferindo o ref no painel. Nunca use o vínculo de outro projeto.
3. `supabase migration list --linked`. As versões da coluna Remote devem ser um prefixo das da coluna Local. Se o remoto listar versões que não estão no repositório (anteriores à baseline da 1.0.0), pare e investigue; não use `--include-all` às cegas.
4. `supabase db push --linked --dry-run` deve mostrar só as migrations novas.
5. `supabase db push --linked`. Nunca com `--include-seed`: o seed cria um usuário com senha conhecida.
6. Gere a imagem do commit da `main` localmente, envie com `docker save | ssh <host-de-producao> docker load` e suba com `docker compose up -d` em `/opt/construlink` (container `construlink-app`), definindo `APP_RELEASE_SHA`. Mantenha a imagem anterior com tag própria para o rollback.
7. Rode `node scripts/verify-release.mjs https://construlink.nallon.com.br <SHA>` e acrescente a linha do deploy em [environment-record.md](environment-record.md).

**Compatibilidade para rollback.** A migration roda antes da imagem e o rollback troca só a imagem, então toda migration precisa funcionar com a imagem anterior (expand/contract): primeiro só acrescente (coluna nula ou com default, tabela, função, índice), depois da imagem nova estável remova o que ficou sem uso em outra migration. Não renomeie nem apague coluna, tabela ou função que a imagem anterior ainda lê. Se a migration quebrar mesmo assim, o caminho de volta do banco é a restauração do dump do passo 1 ([backup.md](backup.md)); não existe migration de reversão. A migration `20261031190000_foto_repetida.sql` adiciona a coluna `content_sha256` e o índice parcial `receipts_sha_idx` em `receipts` (sem reescrita de dados); fotos antigas permanecem com hash nulo e não entram na detecção de foto repetida.

## Alerta de vencimento

Aviso por Web Push de despesa a vencer, disparado pela rota `POST /api/cron/vencimentos`, chamada por um cron do host. A rota responde 503 sem as quatro variáveis, 401 com segredo errado e 200 com `{groups, sent, gone, failed}`.

Variáveis (só runtime servidor, nenhuma `NEXT_PUBLIC_`; tabela em [construlink-deployment.md](construlink-deployment.md)): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (`npx web-push generate-vapid-keys`), `VAPID_SUBJECT` (`mailto:` do dono) e `CRON_SECRET`.

`CRON_SECRET` deve ter pelo menos 32 bytes aleatórios: `openssl rand -hex 32`. A função do banco que lista os avisos é chamável por `anon` apenas com a chave pública e não tem limite de tentativas; a entropia do segredo é a proteção. A função só rejeita segredos com menos de 16 caracteres, então não confie nisso. Nunca digite o segredo em chat, ticket ou commit.

### Primeiro deploy, em ordem

1. Aplique a migration `20261010011000` conforme [Migrations em produção](#migrations-em-produção).
2. Grave `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` e `CRON_SECRET` no `.env` da VPS (`/opt/construlink`).
3. Faça o deploy da imagem.
4. Grave o hash do segredo no banco, depois da migration e antes do primeiro disparo (troque `<CRON_SECRET>` pelo valor, sem deixá-lo em histórico compartilhado):

```sql
insert into app_private.job_secrets (name, secret_sha256)
values ('vencimentos', encode(sha256(convert_to('<CRON_SECRET>', 'UTF8')), 'hex'))
on conflict (name) do update set secret_sha256 = excluded.secret_sha256;
```

5. O crontab não carrega o `.env` e um segredo colado na linha vaza pelo `ps`. Crie, em terminal protegido (nunca em chat), o arquivo `/opt/construlink/cron-vencimentos.header` com `chmod 600`, dono root, contendo uma linha `Authorization: Bearer <CRON_SECRET>`. Agende no host (troque a URL se o domínio mudar):

```bash
0 8 * * * curl -fsS -m 60 -X POST -H @/opt/construlink/cron-vencimentos.header https://construlink.nallon.com.br/api/cron/vencimentos >> /var/log/construlink-cron.log 2>&1
```

Exige curl >= 7.55. Os envios são sequenciais com 10 s de limite cada: aumente o `-m` se houver muitas inscrições mortas ou lentas.

O cron do host usa o fuso do servidor. As regras de "hoje" não dependem dele (o banco calcula em São Paulo), mas 08:00 do servidor deve cair de manhã no Brasil.

6. Teste com `curl -fsS -m 60 -X POST -H @/opt/construlink/cron-vencimentos.header https://construlink.nallon.com.br/api/cron/vencimentos`. A resposta esperada é `{"groups":N,"sent":N,"gone":N,"failed":N}`: `groups` são os pares destino/aviso, `gone` são inscrições expiradas e `failed` são falhas de envio.

### Comportamento a conhecer

- Dia de cron perdido perde o aviso "antes" daquele dia, que só dispara com `due_on = hoje + antecedência`. Os avisos "hoje" e "vencida" (até 3 dias de atraso) continuam saindo.
- Aviso cujo envio push falha não é reenviado no mesmo dia: a linha do log é gravada antes do envio.
- No iOS o push só funciona com o PWA instalado na tela de início (iOS 16.4 ou superior).

## Cabeçalhos de segurança e autenticação

O servidor Next.js emite cabeçalhos de segurança estritos em todas as rotas (`next.config.ts`):
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `X-Frame-Options: DENY`
- `Permissions-Policy: camera=(self), microphone=(self), geolocation=()` (habilita câmera na mesma origem para captura pelo receipt scanner)
- `Strict-Transport-Security: max-age=31536000; includeSubDomains` (em produção com HTTPS)
- `Content-Security-Policy`: montada por requisição em `src/proxy.ts` (`src/lib/csp.ts`), ativa em produção e `Report-Only` em desenvolvimento. `script-src 'self' 'nonce-<novo a cada resposta>' 'strict-dynamic'`, `worker-src 'self'`, `default-src 'self'`, `frame-ancestors 'none'`, `connect-src 'self' <supabase>`, `img-src 'self' data: blob: <supabase>`, `style-src 'self' 'unsafe-inline'`, `font-src 'self' data:`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`. O nonce só existe em página renderizada na hora, por isso o layout raiz usa `dynamic = "force-dynamic"`.
- Cookies de sessão do Supabase: configurados com atributo `Secure` em conexões HTTPS (`getSupabaseCookieOptions()`).

No Supabase remoto (Dashboard -> Authentication), configure obrigatoriamente:
- "Secure password change" / "Require reauthentication to update password" (`secure_password_change = true`).
- "Inactivity timeout" de 168 horas (7 dias) em `[auth.sessions]`.
- Conferir `minimum_password_length`. O app exige `MIN_PASSWORD_LENGTH` (12, em `src/modules/auth/password-policy.ts`), igual ao `supabase/config.toml` local; um teste unitário impede que os dois se separem. O painel deve ficar em 12. Se ele exigir mais que o app, o cadastro e a troca de senha são recusados pelo Auth e a pessoa vê o mínimo real na mensagem (`weakPasswordMessage`). A configuração de produção não está no repositório: conferir no painel e registrar o valor em `environment-record.md`.
- Conferir `enable_confirmations` (confirmação de e-mail). Desligada, qualquer pessoa cria conta com e-mail alheio. Dependem dela para proteger de verdade: o convite amarrado a e-mail e a cota de IA para contas novas. Avaliar também CAPTCHA em Authentication > Attack Protection.

## Health checks

- `GET /api/health/live` confirma que o processo Next.js responde; não acessa rede nem configuração.
- `GET /api/health/ready` exige URL e chave publicável válidas e consulta a raiz OpenAPI do PostgREST com timeout de 2 segundos; se o PostgREST recusar a chave com 401, consulta `/auth/v1/health`. O corpo da OpenAPI não é repassado. A sonda evita depender de `SELECT` anônimo em uma tabela de negócio.
- Readiness confirma que o endpoint PostgREST está acessível. Não comprova a versão das migrations, Auth, Storage, SMTP ou uma operação financeira.
- Os três endpoints usam `Cache-Control: no-store` e não retornam URLs, chaves ou detalhes internos.
- **Sonda nativa no container**: o `Dockerfile` e o `compose.yaml` executam `fetch('http://127.0.0.1:3000/api/health/live')` com `--interval=30s --timeout=5s --start-period=20s --retries=3`. É liveness de propósito: com readiness, uma queda do Supabase virava um loop de reinícios do app.

A produção roda na VPS de produção (`<host-de-producao>`) por `docker compose` em `/opt/construlink`; o host deve executar a imagem aprovada, fornecer as duas variáveis públicas no build e runtime, configurar `APP_RELEASE_SHA` no runtime e usar `/api/health/live` como healthcheck (o `/ready` serve para conferir a release). Use HTTPS no proxy, mantenha segredos fora da imagem e mantenha a rede do banco privada. Não aplique migrations na inicialização do container.

## Monitoramento

Cada erro de servidor vira uma linha JSON no log do container, com `"event":"request_error"`, método, caminho sem query string, rota, `digest` (o mesmo que o React associa ao erro) e mensagem. O Next imprime o stack trace logo antes. Para ver os erros recentes na VPS:

    docker logs --since 24h construlink-app 2>&1 | grep request_error

O log roda em até 5 arquivos de 10 MB (`logging` no `compose.yaml`). Ele some quando o container é trocado, então o `release.py` guarda uma cópia em `/opt/construlink/logs/app-ate-<sha7>-<data>.log` antes de cada troca; apague as antigas à mão.

Queda do site: um monitor HTTP externo (UptimeRobot ou similar, conta do dono) consulta `https://construlink.nallon.com.br/api/health/ready` a cada 5 minutos e avisa por e-mail. Essa rota faz uma consulta que chega ao Postgres e responde 503 se ele não responder, então o alerta cobre app e banco.

## Verificações locais e gate de qualidade

`docker compose config --quiet` valida a configuração interpolada sem imprimir valores. `docker compose build app` exercita o Dockerfile e o build standalone. O CI no GitHub Actions é exclusivamente manual (`workflow_dispatch`); o portão oficial de qualidade antes de qualquer merge é o script local `scripts/merge-sem-actions.sh`. Ele executa em worktree isolado: `npm ci`, `npm audit`, lint, typecheck, testes unitários, build de produção, build da imagem Docker (quando arquivos de build/container mudam), gate de navegação (que também roda pgTAP e integração no banco descartável) e `gitleaks` sobre o range de commits da PR. PR que toca `supabase/` ainda exige conferir os tipos gerados e o E2E completo antes da flag `--banco-conferido`.

Antes de publicar, valide a imagem em staging isolado: cabeçalhos de segurança (CSP ativa e Permissions-Policy com `camera=(self)`), teste de readiness (`/api/health/ready`), login, redirects, migrations, RLS, documentos privados, fluxo financeiro e restauração. Registre o digest, o SHA e os resultados no registro de ambiente. Esta configuração não autoriza publicação em VPS/EasyPanel existente.

## Proteção contra regressões de navegação

`scripts/merge-sem-actions.sh` exige `npm run test:navigation` antes de qualquer merge. O comando inicia e reinicializa somente o projeto Docker exclusivo `construlink-navigation-gate` (API 57421, aplicação 3107), instala Chromium se necessário e compila a aplicação com a configuração local. Docker deve estar disponível. Nunca usa o domínio publicado para criar fixtures e não reinicializa o projeto local compartilhado. Um lock no diretório temporário impede gates simultâneos na mesma máquina; se o gate dono dele foi morto no meio, o próximo assume o lock e desliga o banco que sobrou. PR que só muda `docs/operations/`, `docs/ui-ux/`, `*.md` da raiz ou `scripts/backup-*` dispensa essa etapa (as demais continuam), porque nada disso chega ao app nem ao banco.

O gate executa cinco testes no build de produção: loading nas cinco rotas, interrupção/mobile/filtros, logout/isolamento entre contas e benchmark. Depois do benchmark, no mesmo banco descartável, roda `supabase test db` (pgTAP) e `tests/integration` junto com os unitários, com os pisos de cobertura de `vitest.coverage.config.ts` (total e, por arquivo, cada `service.ts`); queda de cobertura reprova o merge. Qualquer teste ausente, skip, falha, retry ou resultado incompleto bloqueia o merge. O benchmark usa 220 ms de latência mínima por fetch local, cinco aquecimentos e 30 amostras por rota. Antes de cada amostra ele espera a CPU da máquina ficar abaixo de 15% de uso, por até 20 minutos no total; se não ficar, falha com "Machine too busy", que não é regressão. Mediana e p95 do conteúdo não podem superar 135% da referência `docs/validation/navigation-benchmark.json` (`after`); feedback exige 30/30 amostras por rota e p95 de até 100 ms. A margem de 35% é um orçamento inicial para este ambiente, não um SLA de produção. Alterar a referência exige evidência comparável e revisão; não aumente limites automaticamente para passar.

O relatório JSON, medições e traces ficam em `.superpowers/navigation-gate/`, ignorados pelo Git. O stack é parado ao terminar, preservando backup. Em interrupção forçada, confira os processos antes de remover o lock `construlink-navigation-gate.lock` no diretório temporário; pare apenas esse projeto. Não execute dois benchmarks concorrentes.

Novas páginas devem manter loading acessível, consultas independentes paralelas e validação de acesso antes de renderizar conteúdo. Amplie os casos do gate ao adicionar destinos; o validador exige o conjunto atual e deve ser ajustado explicitamente junto aos testes.

O workflow de Actions é exclusivamente manual (`workflow_dispatch`); PRs e merges não o disparam. O gate não despacha workflows. Para conferir uma publicação manual:

```powershell
node scripts/verify-release.mjs https://construlink.nallon.com.br <SHA-completo-da-main-publicada>
```

Antes da troca, registre digest anterior e novo, preserve imagem e configuração anteriores e homologue o mesmo digest em container sem proxy público. Compare a árvore do commit testado com a do merge. Depois da troca, confira digest efetivo, execute o comando acima e navegue autenticado por Abrir, Despesas, Orçamento, Categorias e Nova despesa, sem alterar dados. Se a saúde ou a versão estiver incorreta, restaure a imagem e configuração anteriores e repita a verificação. O comando público não comprova sessão autenticada nem desempenho real; essa conferência continua obrigatória.

