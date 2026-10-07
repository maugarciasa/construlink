# Operação e implantação

## Imagem

O Dockerfile usa Node `24.21.0` fixado pelo digest OCI, `npm ci` e o artefato standalone do Next.js. A imagem final contém apenas o runtime, não usa root e não leva migrations, testes, relatórios, dumps ou arquivos `.env`. Ela não guarda dados em volume local.

`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e `NEXT_PUBLIC_APP_URL` são configurações públicas de build do Next.js. O Compose exige as três e as injeta também no runtime das rotas do servidor. Gere a imagem com os valores do ambiente de destino; mudar essas variáveis depois não altera o código público já compilado. Nunca forneça `service_role`, `secret key`, senha de banco ou token de gestão ao build. A aplicação principal opera exclusivamente com chave publicável e RLS; a chave `SUPABASE_SECRET_KEY` (`service_role`) é restrita e de uso exclusivo do assistente de IA opcional (`src/modules/assistant/admin-client.ts`), nunca recebida pela aplicação principal.

`CONSTRULINK_SUPABASE_INTERNAL_URL` é opcional e só é lida pelo healthcheck do servidor. Use-a quando a URL pública não for alcançável dentro do container, por exemplo `http://host.docker.internal:56321` no Docker Desktop local. Para Supabase remoto acessível por HTTPS, deixe-a vazia ou configure uma URL interna alcançável pelo container. Não use `127.0.0.1` como endpoint de outro serviço dentro do container.

O recurso de comprovantes e importações de referência exige `CONSTRULINK_DOCUMENT_VERIFIER_SECRET` no ambiente servidor, gerado com 32 bytes criptograficamente aleatórios e 64 caracteres hexadecimais. Provisione com cliente SQL seguro apenas o SHA-256 UTF-8 do segredo em `app_private.document_verifier_config`; não grave o segredo em migrations, build args ou logs. Sem segredo correspondente, uploads, confirmações e links de documentos falham fechados. Rotacione segredo e hash juntos. Variáveis opcionais do assistente de IA (`OPENAI_API_KEY`, `CONSTRULINK_AI_PROVIDER`, `CONSTRULINK_AI_DAILY_BUDGET_CENTS`, `CONSTRULINK_AI_MONTHLY_BUDGET_CENTS`) permanecem desativadas sem configuração explícita e orçamento aprovado.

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

A versão fica em `package.json` (semver). Para publicar: atualize a versão (`npm version <x.y.z> --no-git-tag-version`) e o `CHANGELOG.md` na PR, faça o merge, depois crie a tag e a release no commit da `main` (`git tag vX.Y.Z && git push origin vX.Y.Z && gh release create vX.Y.Z --notes-from-tag` ou `--generate-notes`). O SHA em produção é conferido em `/api/health/release`.

## Cabeçalhos de segurança e autenticação

O servidor Next.js emite cabeçalhos de segurança estritos em todas as rotas (`next.config.ts`):
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `X-Frame-Options: DENY`
- `Permissions-Policy: camera=(self), microphone=(), geolocation=()` (habilita câmera na mesma origem para captura pelo receipt scanner)
- `Strict-Transport-Security: max-age=31536000; includeSubDomains` (em produção com HTTPS)
- `Content-Security-Policy`: ativa em produção com `default-src 'self'`, `frame-ancestors 'none'`, restrição a fontes e conexões oficiais (`supabaseOrigin`); mantida em modo `Content-Security-Policy-Report-Only` em desenvolvimento
- Cookies de sessão do Supabase: configurados com atributo `Secure` em conexões HTTPS (`getSupabaseCookieOptions()`).

No Supabase remoto (Dashboard -> Authentication), configure obrigatoriamente:
- "Secure password change" / "Require reauthentication to update password" (`secure_password_change = true`).
- "Inactivity timeout" de 168 horas (7 dias) em `[auth.sessions]`.

## Health checks

- `GET /api/health/live` confirma que o processo Next.js responde; não acessa rede nem configuração.
- `GET /api/health/ready` exige URL e chave publicável válidas e consulta a raiz OpenAPI do PostgREST com timeout de 2 segundos. O corpo da OpenAPI não é repassado. A sonda evita depender de `SELECT` anônimo em uma tabela de negócio.
- Readiness confirma que o endpoint PostgREST está acessível. Não comprova a versão das migrations, Auth, Storage, SMTP ou uma operação financeira.
- Os três endpoints usam `Cache-Control: no-store` e não retornam URLs, chaves ou detalhes internos.
- **Sonda nativa no container**: O `Dockerfile` define instrução nativa `HEALTHCHECK` no estágio `runner` executando `fetch('http://127.0.0.1:3000/api/health/ready')` com `--interval=30s --timeout=5s --start-period=20s --retries=3`, permitindo que orchestrators (Docker, EasyPanel) monitorem o estado de readiness do container nativamente.

O EasyPanel deve executar a imagem aprovada por digest, fornecer as duas variáveis públicas no build e runtime, configurar `APP_RELEASE_SHA` no runtime e consultar `/api/health/ready`. Use HTTPS no proxy, mantenha segredos fora da imagem e mantenha a rede do banco privada. Não aplique migrations na inicialização do container.

## Verificações locais e gate de qualidade

`docker compose config --quiet` valida a configuração interpolada sem imprimir valores. `docker compose build app` exercita o Dockerfile e o build standalone. O CI no GitHub Actions está desativado (`.github/workflows/ci.yml` contém `# DISABLED`); o portão oficial de qualidade antes de qualquer merge é o script local `scripts/merge-sem-actions.sh`. Ele executa em worktree isolado: `npm ci`, `npm audit`, lint, typecheck, testes unitários, build de produção, build da imagem Docker (quando arquivos de build/container mudam) e `gitleaks` sobre o range de commits da PR. Testes de banco (`test:db`), integração (`test:integration`) e E2E (`test:e2e`) devem ser comprovados antes de informar a flag `--banco-conferido`.

Antes de publicar, valide a imagem em staging isolado: cabeçalhos de segurança (CSP ativa e Permissions-Policy com `camera=(self)`), teste de readiness (`/api/health/ready`), login, redirects, migrations, RLS, documentos privados, fluxo financeiro e restauração. Registre o digest, o SHA e os resultados no registro de ambiente. Esta configuração não autoriza publicação em VPS/EasyPanel existente.

