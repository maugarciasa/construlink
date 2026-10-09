# Conta, privacidade e monitoramento de erro

Data: 2026-10-09. Origem: itens 2 e 4 da lista de melhorias essenciais (os demais foram descartados pelo dono).

## Objetivo

1. Saber quando a produção dá erro ou cai, sem serviço externo recebendo dados.
2. Atender ao mínimo da LGPD para um app pessoal com dados reais: política de privacidade pública, exportação dos dados e exclusão da conta pelo próprio usuário.

## Decisões do dono

- Monitoramento: log JSON no Docker mais monitor de uptime externo (UptimeRobot ou similar) cadastrado pelo dono. Sem Sentry.
- Contato da política: `mauriliogarciasa@gmail.com`, sem nome.
- Exportação: um arquivo JSON, sem fotos.
- Exclusão: exige a senha atual.
- Termos de uso: fora do escopo.

Jev escolheu a exportação por função SQL única em vez de consultas paginadas no TypeScript (o PostgREST corta em `max_rows = 1000`).

## Parte A: monitoramento de erro

- `src/instrumentation.ts` exporta `onRequestError`. Para cada erro capturado pelo servidor Next, escreve uma linha JSON no stderr:
  `{"event":"request_error","method":"GET","path":"/obras/123","routePath":"/obras/[workId]","routeType":"render","digest":"...","name":"Error","message":"..."}`
  - `path` sai sem query string: `/auth/callback?code=...` e links de convite não podem ir para o log.
  - Nunca registra headers, cookies nem corpo da requisição.
  - A formatação fica numa função pura testável; `onRequestError` só a chama e faz `console.error`.
- `compose.yaml`: o serviço `app` ganha `logging` com driver `json-file`, `max-size: "10m"` e `max-file: "5"`. Hoje o log não tem limite.
- `docs/operations/deploy.md` ganha a seção "Monitoramento":
  - achar erros: `docker logs construlink-app 2>&1 | grep request_error`;
  - cadastrar monitor HTTP externo em `https://construlink.nallon.com.br/api/health/ready` (já confere o Supabase), intervalo de 5 minutos, alerta por e-mail.

O Next já imprime o stack trace sozinho; a linha nova existe para dar um padrão único de busca com rota e `digest`.

## Parte B: política de privacidade

Página pública e estática `src/app/privacidade/page.tsx`, em texto simples, com:

- Dados guardados: e-mail e senha (gerida pelo Supabase Auth), obras, categorias, despesas, orçamento, profissionais, convites, fotos de notas. Áudio gravado é transcrito e não é guardado.
- Finalidade: controle pessoal de gastos da obra e compartilhamento só-leitura com quem o dono convidar.
- Quem processa: Supabase (banco, login, fotos); OpenAI ou OpenRouter, só quando a pessoa usa "Ler nota" ou "Gravar áudio" (a foto ou o áudio vai para o provedor); servidor VPS que hospeda o site.
- Cookies: só os de sessão do login. Sem analytics, sem anúncios.
- Retenção: enquanto a conta existir. Excluir a conta apaga tudo na hora; cópias de backup somem na rotação seguinte.
- Direitos (LGPD): exportar os dados e excluir a conta em "Minha conta"; demais pedidos por e-mail.
- Contato: `mauriliogarciasa@gmail.com`.

Links para `/privacidade`: rodapé da landing (substitui o texto "Privacidade preservada · Dados protegidos sob RLS"), formulário de cadastro e página `/conta`.

## Parte C: página "Minha conta"

### Navegação

- `src/app/(private)/conta/page.tsx` (Server Component) mostra o e-mail, o botão de exportação e o formulário de exclusão.
- O e-mail no menu lateral (`app-sidebar-user`) e no cabeçalho (`app-user-email`) vira link para `/conta`. O menu móvel (`mobile-navigation.tsx`) ganha o link "Minha conta" ao lado do botão Sair.
- `src/proxy.ts`: `conta` entra em `SESSION_PATHS`, para a sessão ser renovada nessa rota.

### Exportação

- Migration nova com `public.export_my_data() returns jsonb`, `language sql`, `security invoker`, `stable`. A RLS continua valendo.
  - Retorna um objeto com `exported_at` e uma chave por tabela: `works`, `categories`, `expenses`, `budget_items`, `receipts`, `professional_agreements`, `work_members`, `work_invites`. Cada chave é um `jsonb_agg` das linhas com `owner_id = auth.uid()` (lista vazia quando não há linha), exceto `work_members`, que não tem `owner_id`.
  - `work_members`: linhas das obras com `works.owner_id = auth.uid()` (meus convidados) e linhas com `user_id = auth.uid()` (minhas participações em obras de terceiros).
  - `work_invites` sem a coluna `token`.
  - `receipts` só metadados (caminho, tipo, tamanho, data).
  - `execute` revogado de `public` e `anon`, concedido a `authenticated`.
- Rota `src/app/api/conta/exportar/route.ts` (`GET`): cria o client do servidor, exige usuário (`401` sem sessão), chama a RPC e responde o JSON com `Content-Disposition: attachment; filename="construlink-dados-AAAA-MM-DD.json"` (data em `America/Sao_Paulo`) e `Cache-Control: no-store`. Erro do banco vira `500` com log por `logActionError`.
- A página usa um link simples com `download` para a rota.

### Exclusão

- Migration nova com `public.delete_my_account() returns void`, `language plpgsql`, `security definer`, `set search_path = ''`:
  - sem `auth.uid()`, erro `42501`;
  - apaga `app_private.ai_call_counters` com `scope = 'user:' || auth.uid()`;
  - apaga `auth.users` com `id = auth.uid()`; o `on delete cascade` leva obras, despesas, notas, orçamento, profissionais, convites, membros e pedidos de criação.
  - `execute` revogado de `public` e `anon`, concedido a `authenticated`.
- `src/modules/account/` (domínio novo): `service.ts` com a regra e `actions.ts` com a Server Action `deleteAccountAction`.
  1. Zod: `password` string de 1 a 72 caracteres.
  2. Limite com `createRateLimiter` (5 tentativas a cada 15 minutos, chave = id do usuário).
  3. Confere a senha com `signInWithPassword({ email, password })` do próprio usuário. Falha: "Senha incorreta." e nada é apagado.
  4. Lê `storage_path` de `receipts` do usuário (paginado de 1.000 em 1.000) e remove do bucket `receipts` em lotes de 1.000. Falha: mensagem genérica, banco intacto.
  5. Chama `delete_my_account()`. Falha: mensagem genérica; nova tentativa apaga o que restou.
  6. `signOut({ scope: "local" })` para limpar os cookies e devolve `{ deleted: true }`.
- As fotos saem antes do banco: depois que o usuário some, a RLS do Storage não deixa mais remover, e as fotos ficariam órfãs.
- Formulário cliente `delete-account-form.tsx`: campo de senha, botão "Excluir minha conta" com `ConfirmDialog` de tom `danger`. Com `{ deleted: true }`, limpa os rascunhos offline (`clearDrafts`) e o cache do PWA (`clearPwaShellCache`), igual ao Sair, e faz `window.location.assign("/entrar?conta=excluida")`.
- A página `/entrar` mostra o aviso "Sua conta foi excluída." quando recebe `conta=excluida`, como já faz com `senha=atualizada`. A landing continua estática.

## Fora do escopo

Termos de uso, fotos na exportação, alerta de erro por e-mail ou serviço externo, staging, backup.

## Testes

- pgTAP:
  - `delete_my_account` apaga só o usuário da sessão e suas linhas, não toca outro usuário, e `anon` não tem `execute`;
  - `export_my_data` devolve só linhas do usuário da sessão e não traz `token` de convite;
  - catálogo: as duas funções existem com `search_path` fixo (a `security definer`) e os privilégios certos.
- Unit (Vitest):
  - formatação do log de erro tira a query string e não inclui headers;
  - `deleteAccount` com senha errada não chama Storage nem RPC;
  - falha no Storage não chama a RPC.
- E2E (Playwright): baixar a exportação na página `/conta`; excluir a conta e não conseguir entrar de novo com a mesma senha.
- Tipos gerados atualizados (`npm run db:types`) com as duas funções.

## Implantação

Migration aplicada em produção pelo dono antes da imagem, conforme `docs/operations/deploy.md#migrations-em-produção`. Depois do deploy, o dono cadastra o monitor de uptime.
