# Task 4 — autenticação, primeira obra e classificações

Implementados Supabase SSR browser/server clients, `proxy.ts` com validação/renovação de claims para rotas privadas, login, logout e recuperação de senha com callback PKCE. O callback transfere explicitamente cookies de sessão para o redirect. A URL local do app, o `site_url` e a allowlist Auth usam `localhost:3000` de forma consistente; isso evita perder o cookie ao alternar entre `localhost` e `127.0.0.1`. O cadastro público continua fechado (`auth.enable_signup = false`).

O proprietário autenticado pode criar e editar obras, listar/selecionar obras próprias e acessar configurações protegidas. A primeira configuração sugere apenas as características informadas, terreno de 10 × 25 m, ambientes e recursos editáveis, sem custos, medidas de ambientes ou quantitativos presumidos. A criação de etapas, categorias e ambientes iniciais é idempotente e recuperável; estados de etapa são obrigatórios em atualizações e itens relacionados são arquivados, não excluídos.

## Validação executada

- `MINHA_OBRA_E2E_CONFIG=valid npx playwright test --reporter=line`: **4/4 passaram** contra o Supabase local dedicado, incluindo login e primeira obra, edição, troca/isolamento de usuários, expiração do cookie de sessão, recuperação via Mailpit e troca da senha.
- `npx playwright test --grep 'página inicial' --reporter=line` sem configuração de Auth: **1/1 passou**, preservando o smoke determinístico sem credenciais.
- `npm run test:integration`: **2 arquivos, 6/6 passaram**, incluindo isolamento RLS das classificações.
- `npm run typecheck`: passou.
- `npm run lint`: passou.
- `npm run build`: passou; páginas protegidas e callback compilados.
- O harness E2E lê as chaves do status do Supabase local em memória e exige o project ID e API loopback/porta dedicados. Fixtures usam contas fictícias `example.test` e limpeza SQL local com UUIDs validados; nenhum grant foi ampliado.

## Limites desta validação

O teste de expiração torna o cookie de sessão do browser expirado e confirma o redirect/proteção de dados. Ele não espera a expiração natural do JWT (TTL local de 3.600 segundos). A recuperação foi validada no Auth/Mailpit local; domínio, SMTP e HTTPS de produção dependem da configuração do ambiente de implantação.
