# Conta, privacidade e monitoramento de erro: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** registrar erros de servidor em log JSON pesquisável, publicar a política de privacidade e dar ao usuário as opções de exportar os dados e excluir a conta.

**Architecture:** `onRequestError` (Next 16 `instrumentation.ts`) usa um formatador puro em `src/lib/log.ts`. O banco ganha duas funções: `export_my_data()` (invoker, RLS vale) e `delete_my_account()` (definer, apaga `auth.users` e o cascade leva o resto). Um domínio novo `src/modules/account/` concentra a regra da exclusão (senha, fotos do Storage, RPC). A página `/conta` junta exportação e exclusão; `/privacidade` é estática e pública.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript strict, Supabase (Postgres 17, Auth, Storage, `@supabase/ssr`), Zod 4, Vitest, pgTAP, Playwright.

**Spec:** `docs/superpowers/specs/2026-10-09-conta-privacidade-monitoramento-design.md`

## Global Constraints

- Toda entrada de Server Action validada com Zod antes de qualquer query.
- Função `SECURITY DEFINER` com `set search_path = ''`; `execute` revogado de `public` e `anon`, concedido a `authenticated`.
- Sem chave `service_role` no app.
- Log de erro nunca registra query string, headers, cookies ou corpo.
- Contato da política: `mauriliogarciasa@gmail.com`, sem nome.
- Exportação: um JSON, sem fotos, sem a coluna `token` de `work_invites`.
- Exclusão exige a senha atual; limite de 5 tentativas a cada 15 minutos por usuário; senha de 1 a 72 caracteres.
- Fotos saem do Storage antes da RPC de exclusão.
- Textos da interface em português do Brasil; comentários de código seguem o estilo do arquivo.
- Commits na branch `feat/conta-privacidade-monitoramento`; nunca na `main`.
- Node 24 e Supabase CLI do projeto (`node_modules/.bin/supabase`), conforme a memória do ambiente local.

## Review Focus

1. Usuário com mais de 1.000 fotos: a exclusão precisa paginar a leitura de `receipts` e apagar todas. Teste na Task 3 (duas páginas).
2. Usuário que é só convidado (sem obras próprias) exclui a conta: a obra do dono continua intacta, só a linha em `work_members` some. Teste pgTAP na Task 2.
3. Senha certa mas Storage falha: o banco não pode ser apagado. Teste na Task 3.
4. Erro em `/auth/callback?code=...` ou `/convite/<token>?x=1`: o log não pode conter o `code`. O token no caminho de `/convite/` é parte do path e aparece no log; aceitável porque o log é só do servidor e o convite expira em 7 dias, mas o teste da Task 1 confirma que a query some.
5. Exportação chamada sem sessão (link aberto em outro navegador): resposta 401 em JSON, nunca um arquivo vazio. Teste na Task 4 (E2E com contexto sem sessão).

---

### Task 1: log de erro de servidor, rotação de log e documentação

**Files:**
- Modify: `src/lib/log.ts` (acrescentar `requestErrorLine` no fim)
- Create: `src/instrumentation.ts`
- Create: `tests/unit/request-error-log.test.ts`
- Modify: `compose.yaml` (serviço `app`, depois de `restart: unless-stopped`)
- Modify: `docs/operations/deploy.md` (seção nova "Monitoramento", depois de "Health checks")

**Interfaces:**
- Produces: `requestErrorLine(error: unknown, request: { path: string; method: string }, context: { routePath: string; routeType: string }): string` em `@/lib/log`.

- [ ] **Step 1: escrever o teste que falha**

`tests/unit/request-error-log.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { requestErrorLine } from "@/lib/log";

const context = { routePath: "/auth/callback", routeType: "route" };

describe("linha de log de erro de requisição", () => {
  it("tira a query string do caminho", () => {
    const line = JSON.parse(requestErrorLine(new Error("falhou"), { path: "/auth/callback?code=segredo&next=/obras", method: "GET" }, context));
    expect(line).toEqual({
      event: "request_error",
      method: "GET",
      path: "/auth/callback",
      routePath: "/auth/callback",
      routeType: "route",
      name: "Error",
      message: "falhou",
    });
  });

  it("inclui o digest quando o React o acrescenta", () => {
    const error = Object.assign(new Error("render"), { digest: "123456" });
    const line = JSON.parse(requestErrorLine(error, { path: "/obras", method: "GET" }, { routePath: "/obras", routeType: "render" }));
    expect(line.digest).toBe("123456");
  });

  it("aceita erro que não é Error e não leva campos extras da requisição", () => {
    const request = { path: "/obras", method: "POST", headers: { cookie: "sb-access-token=x" } };
    const text = requestErrorLine("texto", request, { routePath: "/obras", routeType: "action" });
    expect(JSON.parse(text)).toMatchObject({ name: "Error", message: "texto" });
    expect(text).not.toContain("cookie");
  });
});
```

- [ ] **Step 2: rodar e ver falhar**

Run: `npx vitest run tests/unit/request-error-log.test.ts`
Expected: FAIL com `requestErrorLine is not a function` (ou erro de export inexistente).

- [ ] **Step 3: implementar**

No fim de `src/lib/log.ts`:

```ts
/** One JSON line per server error caught by Next; the query string is dropped (it can carry auth codes). */
export function requestErrorLine(
  error: unknown,
  request: { path: string; method: string },
  context: { routePath: string; routeType: string },
): string {
  const digest = typeof error === "object" && error !== null && "digest" in error ? String(error.digest) : undefined;
  return JSON.stringify({
    event: "request_error",
    method: request.method,
    path: request.path.split("?")[0],
    routePath: context.routePath,
    routeType: context.routeType,
    ...(digest !== undefined ? { digest } : {}),
    name: error instanceof Error ? error.name : "Error",
    message: error instanceof Error ? error.message : String(error),
  });
}
```

`src/instrumentation.ts`:

```ts
import type { Instrumentation } from "next";
import { requestErrorLine } from "@/lib/log";

// Next still prints the stack trace; this line gives one pattern to grep in `docker logs`.
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  console.error(requestErrorLine(error, request, context));
};
```

- [ ] **Step 4: rodar e ver passar**

Run: `npx vitest run tests/unit/request-error-log.test.ts`
Expected: PASS (3 testes).

- [ ] **Step 5: rotação de log no Compose**

Em `compose.yaml`, logo depois de `    restart: unless-stopped`:

```yaml
    # Sem limite, o log do Docker cresce até encher o disco da VPS.
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "5"
```

Run: `docker compose --env-file .env.example config --quiet`
Expected: sem saída, código 0.

- [ ] **Step 6: documentar**

Em `docs/operations/deploy.md`, nova seção depois de `## Health checks` (antes de `## Verificações locais e gate de qualidade`):

```markdown
## Monitoramento

Cada erro de servidor vira uma linha JSON no log do container, com `"event":"request_error"`, método, caminho sem query string, rota, `digest` (o mesmo que o React associa ao erro) e mensagem. O Next imprime o stack trace logo antes. Para ver os erros recentes na VPS:

    docker logs --since 24h construlink-app 2>&1 | grep request_error

O log roda em até 5 arquivos de 10 MB (`logging` no `compose.yaml`).

Queda do site: um monitor HTTP externo (UptimeRobot ou similar, conta do dono) consulta `https://construlink.nallon.com.br/api/health/ready` a cada 5 minutos e avisa por e-mail. Essa rota responde 503 quando o Supabase não responde, então o alerta cobre app e banco.
```

- [ ] **Step 7: lint, typecheck e commit**

Run: `npm run lint && npm run typecheck`
Expected: sem erros.

```bash
git add src/lib/log.ts src/instrumentation.ts tests/unit/request-error-log.test.ts compose.yaml docs/operations/deploy.md
git commit -m "feat: log JSON de erro de servidor e rotação de log do container"
```

---

### Task 2: funções de banco para exportar dados e excluir conta

**Files:**
- Create: `supabase/migrations/20261009030000_conta_lgpd.sql`
- Create: `supabase/tests/conta.test.sql`
- Modify: `src/types/database.generated.ts` (gerado por `npm run db:types`)

**Interfaces:**
- Produces: RPC `export_my_data()` retornando `Json` com chaves `exported_at`, `works`, `categories`, `expenses`, `budget_items`, `receipts`, `professional_agreements`, `work_members`, `work_invites`.
- Produces: RPC `delete_my_account()` retornando `void` (`undefined` no client).

- [ ] **Step 1: escrever o teste pgTAP que falha**

`supabase/tests/conta.test.sql`:

```sql
BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('12000000-0000-4000-8000-0000000000a1', 'conta-a@construlink.test'),
  ('12000000-0000-4000-8000-0000000000b1', 'conta-b@construlink.test');

-- A tem obra com categoria e despesa; B tem obra própria e é convidado na obra de A.
INSERT INTO public.works (id, owner_id, name) VALUES
  ('12000000-0000-4000-8000-00000000a0a1', '12000000-0000-4000-8000-0000000000a1', 'Obra A'),
  ('12000000-0000-4000-8000-00000000b0b1', '12000000-0000-4000-8000-0000000000b1', 'Obra B');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('12000000-0000-4000-8000-0000000c0a01', '12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-00000000a0a1', 'Materiais', 'material', 0);
INSERT INTO public.expenses (owner_id, work_id, category_id, description, amount_cents)
  VALUES ('12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-00000000a0a1', '12000000-0000-4000-8000-0000000c0a01', 'Cimento', 1000);
INSERT INTO public.work_members (work_id, user_id) VALUES
  ('12000000-0000-4000-8000-00000000a0a1', '12000000-0000-4000-8000-0000000000b1');
INSERT INTO public.work_invites (work_id, owner_id) VALUES
  ('12000000-0000-4000-8000-00000000a0a1', '12000000-0000-4000-8000-0000000000a1');
INSERT INTO app_private.ai_call_counters (scope, usage_day, calls) VALUES
  ('user:12000000-0000-4000-8000-0000000000b1', current_date, 3),
  ('global', current_date, 3);

SET LOCAL ROLE authenticated;

-- Exportação de A: só as linhas de A, convite sem token.
SELECT set_config('request.jwt.claims', '{"sub":"12000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
SELECT is(jsonb_array_length(public.export_my_data() -> 'works'), 1, 'A exporta só a própria obra');
SELECT is(public.export_my_data() -> 'works' -> 0 ->> 'name', 'Obra A', 'a obra exportada é a de A');
SELECT is(jsonb_array_length(public.export_my_data() -> 'expenses'), 1, 'A exporta a própria despesa');
SELECT is(jsonb_array_length(public.export_my_data() -> 'work_members'), 1, 'A vê o convidado da própria obra');
SELECT is(jsonb_array_length(public.export_my_data() -> 'work_invites'), 1, 'A exporta o próprio convite');
SELECT ok(NOT (public.export_my_data() -> 'work_invites' -> 0 ? 'token'), 'convite exportado sem token');
SELECT is(public.export_my_data() -> 'receipts', '[]'::jsonb, 'tabela sem linhas vira lista vazia');

-- Exportação de B: a obra própria e a participação na obra de A, nada de A.
SELECT set_config('request.jwt.claims', '{"sub":"12000000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
SELECT is(public.export_my_data() -> 'works' -> 0 ->> 'name', 'Obra B', 'B exporta só a própria obra');
SELECT is(jsonb_array_length(public.export_my_data() -> 'expenses'), 0, 'B não exporta despesa de A');
SELECT is(jsonb_array_length(public.export_my_data() -> 'work_members'), 1, 'B exporta a própria participação');

-- B (convidado) exclui a conta: some B, a obra de A fica.
SELECT lives_ok($$SELECT public.delete_my_account()$$, 'B exclui a própria conta');
RESET ROLE;
SELECT is((SELECT count(*) FROM auth.users WHERE id = '12000000-0000-4000-8000-0000000000b1'), 0::bigint, 'usuário B apagado');
SELECT is((SELECT count(*) FROM public.works WHERE owner_id = '12000000-0000-4000-8000-0000000000b1'), 0::bigint, 'obra de B apagada em cascata');
SELECT is((SELECT count(*) FROM public.work_members WHERE user_id = '12000000-0000-4000-8000-0000000000b1'), 0::bigint, 'participação de B apagada');
SELECT is((SELECT count(*) FROM app_private.ai_call_counters WHERE scope = 'user:12000000-0000-4000-8000-0000000000b1'), 0::bigint, 'contador de IA de B apagado');
SELECT is((SELECT count(*) FROM app_private.ai_call_counters WHERE scope = 'global'), 1::bigint, 'contador global intacto');
SELECT is((SELECT count(*) FROM auth.users WHERE id = '12000000-0000-4000-8000-0000000000a1'), 1::bigint, 'usuário A intacto');
SELECT is((SELECT count(*) FROM public.expenses WHERE owner_id = '12000000-0000-4000-8000-0000000000a1'), 1::bigint, 'despesa de A intacta');

-- Sem sessão não apaga nada.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{}', true);
SELECT throws_ok($$SELECT public.delete_my_account()$$, '42501', NULL, 'sem sessão não exclui');
RESET ROLE;

SELECT ok(NOT has_function_privilege('anon', 'public.delete_my_account()', 'EXECUTE'), 'anon não exclui conta');
SELECT ok(NOT has_function_privilege('anon', 'public.export_my_data()', 'EXECUTE'), 'anon não exporta');
SELECT ok(has_function_privilege('authenticated', 'public.delete_my_account()', 'EXECUTE'), 'authenticated exclui a própria conta');
SELECT ok(has_function_privilege('authenticated', 'public.export_my_data()', 'EXECUTE'), 'authenticated exporta');

SELECT * FROM finish();
ROLLBACK;
```

- [ ] **Step 2: rodar e ver falhar**

Run: `npm run test:db`
Expected: FAIL em `conta.test.sql` com `function public.export_my_data() does not exist`.

- [ ] **Step 3: escrever a migration**

`supabase/migrations/20261009030000_conta_lgpd.sql`:

```sql
-- LGPD: o próprio usuário exporta os dados e exclui a conta.

-- Invoker: a RLS de cada tabela decide o que entra. Uma chamada só, fora do max_rows do PostgREST.
create function public.export_my_data() returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'exported_at', now(),
    'works', coalesce((select jsonb_agg(to_jsonb(t)) from public.works t where t.owner_id = auth.uid()), '[]'),
    'categories', coalesce((select jsonb_agg(to_jsonb(t)) from public.categories t where t.owner_id = auth.uid()), '[]'),
    'expenses', coalesce((select jsonb_agg(to_jsonb(t)) from public.expenses t where t.owner_id = auth.uid()), '[]'),
    'budget_items', coalesce((select jsonb_agg(to_jsonb(t)) from public.budget_items t where t.owner_id = auth.uid()), '[]'),
    'receipts', coalesce((select jsonb_agg(to_jsonb(t)) from public.receipts t where t.owner_id = auth.uid()), '[]'),
    'professional_agreements', coalesce((select jsonb_agg(to_jsonb(t)) from public.professional_agreements t where t.owner_id = auth.uid()), '[]'),
    'work_members', coalesce((select jsonb_agg(to_jsonb(m)) from public.work_members m
      where m.user_id = auth.uid() or exists (select 1 from public.works w where w.id = m.work_id and w.owner_id = auth.uid())), '[]'),
    -- o token é a chave do link de convite: não sai do banco
    'work_invites', coalesce((select jsonb_agg(to_jsonb(t) - 'token') from public.work_invites t where t.owner_id = auth.uid()), '[]')
  );
$$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;

-- Apaga o usuário da sessão; as FKs com on delete cascade levam obras, despesas, notas e participações.
-- As fotos do Storage saem antes, pelo app: depois daqui a RLS do Storage não deixa mais removê-las.
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  delete from app_private.ai_call_counters where scope = 'user:' || v_user::text;
  delete from auth.users where id = v_user;
end;
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
```

- [ ] **Step 4: aplicar e rodar os testes de banco**

Run: `npm run db:reset:local && npm run test:db`
Expected: PASS em todos os arquivos, inclusive `catalogo.test.sql` (as duas funções fixam `search_path` e `anon` não executa).

- [ ] **Step 5: gerar os tipos**

Run: `npm run db:types && git diff --stat src/types/database.generated.ts`
Expected: diff só com `export_my_data` e `delete_my_account` em `Functions`.

- [ ] **Step 6: commit**

```bash
git add supabase/migrations/20261009030000_conta_lgpd.sql supabase/tests/conta.test.sql src/types/database.generated.ts
git commit -m "feat(db): funções para exportar dados e excluir a própria conta"
```

---

### Task 3: serviço e Server Action de exclusão de conta

**Files:**
- Create: `src/modules/account/service.ts`
- Create: `src/modules/account/actions.ts`
- Create: `tests/unit/account-delete.test.ts`

**Interfaces:**
- Consumes: RPC `delete_my_account` (Task 2); `Db`, `ServiceResult`, `fail`, `ActionState`, `NOT_SIGNED_IN` de `@/modules/shared/result`; `createRateLimiter` de `@/lib/rate-limit`; `createSupabaseServerClient` de `@/lib/supabase/server`; `logActionError` de `@/lib/log`.
- Produces: `deleteAccount(db: Db, userId: string, email: string, password: string): Promise<ServiceResult>`; constantes `WRONG_PASSWORD = "Senha incorreta."` e `DELETE_ERROR = "Não foi possível excluir a conta. Tente de novo."`; tipo `DeleteAccountState = ActionState & { deleted?: boolean }`; `deleteAccountAction(_prev: DeleteAccountState, formData: FormData): Promise<DeleteAccountState>`.

- [ ] **Step 1: escrever os testes que falham**

`tests/unit/account-delete.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE_ERROR, deleteAccount, WRONG_PASSWORD } from "@/modules/account/service";
import type { Db } from "@/modules/shared/result";

function fakeDb({ signInError = null as unknown, pages = [[] as string[]], removeError = null as unknown, rpcError = null as unknown } = {}) {
  const range = vi.fn(async (from: number) => ({ data: (pages[from / 1000] ?? []).map((storage_path) => ({ storage_path })), error: null }));
  const remove = vi.fn(async () => ({ data: [], error: removeError }));
  const rpc = vi.fn(async () => ({ data: null, error: rpcError }));
  const signOut = vi.fn(async () => ({ error: null }));
  const db = {
    auth: { signInWithPassword: vi.fn(async () => ({ data: {}, error: signInError })), signOut },
    from: () => ({ select: () => ({ eq: () => ({ order: () => ({ range }) }) }) }),
    storage: { from: () => ({ remove }) },
    rpc,
  };
  return { db: db as unknown as Db, range, remove, rpc, signOut };
}

describe("exclusão de conta", () => {
  beforeEach(() => vi.clearAllMocks());

  it("senha errada não toca Storage nem banco", async () => {
    const f = fakeDb({ signInError: new Error("Invalid login credentials") });
    expect(await deleteAccount(f.db, "u1", "a@b.test", "errada")).toEqual({ ok: false, error: WRONG_PASSWORD });
    expect(f.remove).not.toHaveBeenCalled();
    expect(f.rpc).not.toHaveBeenCalled();
  });

  it("falha no Storage não apaga a conta", async () => {
    const f = fakeDb({ pages: [["u1/e1/r1.jpg"]], removeError: new Error("storage down") });
    expect(await deleteAccount(f.db, "u1", "a@b.test", "certa")).toEqual({ ok: false, error: DELETE_ERROR });
    expect(f.rpc).not.toHaveBeenCalled();
  });

  it("apaga as fotos de todas as páginas, depois a conta, depois a sessão local", async () => {
    const full = Array.from({ length: 1000 }, (_, i) => `u1/e/${i}.jpg`);
    const f = fakeDb({ pages: [full, ["u1/e/ultima.jpg"]] });
    expect(await deleteAccount(f.db, "u1", "a@b.test", "certa")).toEqual({ ok: true, data: undefined });
    expect(f.remove).toHaveBeenCalledTimes(2);
    expect(f.remove).toHaveBeenLastCalledWith(["u1/e/ultima.jpg"]);
    expect(f.rpc).toHaveBeenCalledWith("delete_my_account");
    expect(f.signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("sem fotos não chama o Storage", async () => {
    const f = fakeDb();
    expect((await deleteAccount(f.db, "u1", "a@b.test", "certa")).ok).toBe(true);
    expect(f.remove).not.toHaveBeenCalled();
  });

  it("falha na RPC devolve erro genérico", async () => {
    const f = fakeDb({ rpcError: { message: "boom" } });
    expect(await deleteAccount(f.db, "u1", "a@b.test", "certa")).toEqual({ ok: false, error: DELETE_ERROR });
    expect(f.signOut).not.toHaveBeenCalled();
  });
});
```

A action fica em arquivo próprio, porque o `vi.mock` do serviço afetaria os testes acima. `tests/unit/account-delete-action.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUser, deleteAccount } = vi.hoisted(() => ({ getUser: vi.fn(), deleteAccount: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => ({ auth: { getUser } }) }));
vi.mock("@/modules/account/service", () => ({ deleteAccount }));

import { deleteAccountAction } from "@/modules/account/actions";

const form = (password: string | null) => {
  const data = new FormData();
  if (password !== null) data.set("password", password);
  return data;
};

describe("deleteAccountAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUser.mockResolvedValue({ data: { user: { id: crypto.randomUUID(), email: "a@b.test" } } });
    deleteAccount.mockResolvedValue({ ok: true, data: undefined });
  });

  it("rejeita senha vazia ou longa demais antes de tocar o banco", async () => {
    expect(await deleteAccountAction({}, form(""))).toEqual({ error: "Informe sua senha." });
    expect(await deleteAccountAction({}, form("x".repeat(73)))).toEqual({ error: "Informe sua senha." });
    expect(await deleteAccountAction({}, form(null))).toEqual({ error: "Informe sua senha." });
    expect(getUser).not.toHaveBeenCalled();
  });

  it("sem sessão devolve NOT_SIGNED_IN", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    expect((await deleteAccountAction({}, form("certa"))).code).toBe("signed_out");
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it("devolve deleted quando o serviço conclui", async () => {
    expect(await deleteAccountAction({}, form("certa"))).toEqual({ deleted: true });
    expect(deleteAccount).toHaveBeenCalledWith(expect.anything(), expect.any(String), "a@b.test", "certa");
  });

  it("repassa o erro do serviço", async () => {
    deleteAccount.mockResolvedValue({ ok: false, error: "Senha incorreta." });
    expect(await deleteAccountAction({}, form("errada"))).toEqual({ error: "Senha incorreta." });
  });

  it("bloqueia a sexta tentativa em 15 minutos do mesmo usuário", async () => {
    const id = crypto.randomUUID();
    getUser.mockResolvedValue({ data: { user: { id, email: "a@b.test" } } });
    deleteAccount.mockResolvedValue({ ok: false, error: "Senha incorreta." });
    for (let i = 0; i < 5; i++) await deleteAccountAction({}, form("errada"));
    expect(await deleteAccountAction({}, form("errada"))).toEqual({ error: "Muitas tentativas. Espere 15 minutos." });
    expect(deleteAccount).toHaveBeenCalledTimes(5);
  });
});
```

- [ ] **Step 2: rodar e ver falhar**

Run: `npx vitest run tests/unit/account-delete.test.ts tests/unit/account-delete-action.test.ts`
Expected: FAIL com módulo `@/modules/account/service` inexistente.

- [ ] **Step 3: implementar o serviço**

`src/modules/account/service.ts`:

```ts
import { logActionError } from "@/lib/log";
import { fail, type Db, type ServiceResult } from "@/modules/shared/result";

export const WRONG_PASSWORD = "Senha incorreta.";
export const DELETE_ERROR = "Não foi possível excluir a conta. Tente de novo.";
const PAGE = 1000;

/**
 * Checks the password, removes every stored photo, then deletes the user (rows cascade).
 * Photos go first: once the user is gone, Storage RLS no longer lets anyone remove them.
 * If the RPC fails after the photos, a retry finishes the job.
 */
export async function deleteAccount(db: Db, userId: string, email: string, password: string): Promise<ServiceResult> {
  const checked = await db.auth.signInWithPassword({ email, password });
  if (checked.error) return fail(WRONG_PASSWORD);

  for (let from = 0; ; from += PAGE) {
    const rows = await db.from("receipts").select("storage_path").eq("owner_id", userId).order("id").range(from, from + PAGE - 1);
    if (rows.error) return fail(DELETE_ERROR);
    if (rows.data.length) {
      const removed = await db.storage.from("receipts").remove(rows.data.map((row) => row.storage_path));
      if (removed.error) {
        logActionError("deleteAccount storage", removed.error);
        return fail(DELETE_ERROR);
      }
    }
    if (rows.data.length < PAGE) break;
  }

  const deleted = await db.rpc("delete_my_account");
  if (deleted.error) return fail(DELETE_ERROR);
  await db.auth.signOut({ scope: "local" });
  return { ok: true, data: undefined };
}
```

- [ ] **Step 4: implementar a action**

`src/modules/account/actions.ts`:

```ts
"use server";

import { z } from "zod";
import { createRateLimiter } from "@/lib/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { type ActionState, NOT_SIGNED_IN } from "@/modules/shared/result";
import { deleteAccount } from "./service";

export type DeleteAccountState = ActionState & { deleted?: boolean };

// bcrypt only reads 72 bytes
const passwordSchema = z.string().min(1).max(72);
const deleteLimiter = createRateLimiter({ windowMs: 15 * 60_000, maxRequests: 5 });

export async function deleteAccountAction(_prev: DeleteAccountState, formData: FormData): Promise<DeleteAccountState> {
  const password = passwordSchema.safeParse(formData.get("password"));
  if (!password.success) return { error: "Informe sua senha." };
  const db = await createSupabaseServerClient();
  const { data } = await db.auth.getUser();
  if (!data.user?.email) return NOT_SIGNED_IN;
  if (!deleteLimiter.check(data.user.id).success) return { error: "Muitas tentativas. Espere 15 minutos." };
  const result = await deleteAccount(db, data.user.id, data.user.email, password.data);
  return result.ok ? { deleted: true } : { error: result.error };
}
```

- [ ] **Step 5: rodar e ver passar**

Run: `npx vitest run tests/unit/account-delete.test.ts tests/unit/account-delete-action.test.ts && npm run typecheck`
Expected: PASS (5 + 5 testes), typecheck sem erros.

- [ ] **Step 6: commit**

```bash
git add src/modules/account tests/unit/account-delete.test.ts tests/unit/account-delete-action.test.ts
git commit -m "feat(conta): excluir a própria conta com senha, fotos e dados"
```

---

### Task 4: página Minha conta, rota de exportação e navegação

**Files:**
- Create: `src/app/api/conta/exportar/route.ts`
- Create: `src/app/(private)/conta/page.tsx`
- Create: `src/modules/account/delete-account-form.tsx`
- Modify: `src/proxy.ts` (`SESSION_PATHS` e `config.matcher`)
- Modify: `src/app/(private)/layout.tsx` (e-mail vira link nas duas ocorrências)
- Modify: `src/components/layout/mobile-navigation.tsx` (link no rodapé da gaveta)
- Modify: `src/app/entrar/page.tsx` (aviso `conta=excluida`)
- Create: `e2e/conta.spec.ts`

**Interfaces:**
- Consumes: `deleteAccountAction`, `DeleteAccountState` (Task 3); RPC `export_my_data` (Task 2); `todayISO` de `@/lib/format`; `clearDrafts` de `@/modules/expenses/offline-queue`; `clearPwaShellCache` de `@/modules/pwa/runtime`; `useDraftUser` de `@/modules/expenses/draft-user`; `Button`, `Card`, `ConfirmDialog`, `FieldError`, `FieldLabel`, `Input` de `@/components/ui`.
- Produces: rota `GET /api/conta/exportar`; página `/conta` com o link "Baixar meus dados", o campo "Senha atual" e o botão "Excluir minha conta"; o diálogo confirma com "Excluir conta".

- [ ] **Step 1: escrever o E2E que falha**

`e2e/conta.spec.ts`:

```ts
import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn } from "./helpers";

test.describe("minha conta", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");

  test("exporta os dados em JSON", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const name = `Obra Exportada ${randomUUID()}`;
      await createWork(page, name);
      await page.goto("/conta");
      const download = page.waitForEvent("download");
      await page.getByRole("link", { name: "Baixar meus dados" }).click();
      const file = await download;
      expect(file.suggestedFilename()).toMatch(/^construlink-dados-\d{4}-\d{2}-\d{2}\.json$/);
      const data = JSON.parse(await readFile((await file.path())!, "utf8"));
      expect(data.works.map((w: { name: string }) => w.name)).toEqual([name]);
      expect(data.categories).toHaveLength(5);
    } finally {
      await owner.dispose();
    }
  });

  test("exportação sem sessão responde 401", async ({ request }) => {
    const response = await request.get("/api/conta/exportar");
    expect(response.status()).toBe(401);
    expect(await response.json()).toEqual({ error: "Entre na sua conta para baixar seus dados." });
  });

  test("senha errada não exclui; senha certa exclui e impede novo login", async ({ page }) => {
    const owner = await createLocalE2EUser();
    let deleted = false;
    try {
      await signIn(page, owner.email, owner.password);
      await createWork(page, `Obra Excluída ${randomUUID()}`);
      await page.goto("/conta");

      await page.getByLabel("Senha atual").fill("senha-errada");
      await page.getByRole("button", { name: "Excluir minha conta" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Excluir conta" }).click();
      await expect(page.locator("#delete-account-error")).toHaveText("Senha incorreta.");

      await page.getByLabel("Senha atual").fill(owner.password);
      await page.getByRole("button", { name: "Excluir minha conta" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Excluir conta" }).click();
      await expect(page).toHaveURL(/\/entrar\?conta=excluida$/);
      await expect(page.getByText("Sua conta foi excluída.")).toBeVisible();
      deleted = true;

      await signIn(page, owner.email, owner.password);
      await expect(page.getByText("E-mail ou senha inválidos.")).toBeVisible();
    } finally {
      // the account is already gone: dispose would fail on deleteUser
      if (!deleted) await owner.dispose();
    }
  });
});
```

- [ ] **Step 2: rodar e ver falhar**

Run: `CONSTRULINK_E2E_CONFIG=valid npx playwright test e2e/conta.spec.ts`
Expected: FAIL (`/conta` 404 e `/api/conta/exportar` 404).

- [ ] **Step 3: rota de exportação**

`src/app/api/conta/exportar/route.ts`:

```ts
import { todayISO } from "@/lib/format";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const json = (error: string, status: number) => Response.json({ error }, { status, headers: NO_STORE });

export async function GET(): Promise<Response> {
  const db = await createSupabaseServerClient();
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) return json("Entre na sua conta para baixar seus dados.", 401);

  // the server client already logs the failed RPC
  const { data, error } = await db.rpc("export_my_data");
  if (error) return json("Não foi possível gerar o arquivo. Tente de novo.", 500);

  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      ...NO_STORE,
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="construlink-dados-${todayISO()}.json"`,
    },
  });
}
```

- [ ] **Step 4: proxy renova a sessão em `/conta` e na rota**

Em `src/proxy.ts`:

```ts
const SESSION_PATHS = /^\/(?:entrar|cadastrar|atualizar-senha)?$|^\/(?:obras|api\/obras|api\/conta|conta|convite)(?:\/|$)/;
```

e no `config.matcher`:

```ts
  matcher: ["/((?!api/|_next/static|_next/image|icons/|favicon.ico|robots.txt).*)", "/api/obras/:path*", "/api/conta/:path*"],
```

- [ ] **Step 5: formulário de exclusão**

`src/modules/account/delete-account-form.tsx`:

```tsx
"use client";

import { useActionState, useEffect, useRef } from "react";
import { Trash2 } from "lucide-react";
import { Button, ConfirmDialog, FieldError, FieldLabel, Input } from "@/components/ui";
import { useDraftUser } from "@/modules/expenses/draft-user";
import { clearDrafts } from "@/modules/expenses/offline-queue";
import { clearPwaShellCache } from "@/modules/pwa/runtime";
import { deleteAccountAction, type DeleteAccountState } from "./actions";

export function DeleteAccountForm() {
  const [state, submit, pending] = useActionState<DeleteAccountState, FormData>(deleteAccountAction, {});
  const formRef = useRef<HTMLFormElement>(null);
  const userId = useDraftUser();

  useEffect(() => {
    if (!state.deleted) return;
    void (async () => {
      // same cleanup as Sair: drafts and cached private shell do not outlive the account
      if (userId) await clearDrafts(userId).catch(() => undefined);
      await clearPwaShellCache();
      // Full navigation clears cached private RSC data at an authentication boundary.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/entrar?conta=excluida");
    })();
  }, [state.deleted, userId]);

  return (
    <form action={submit} className="grid gap-3" ref={formRef}>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="delete-account-password">Senha atual</FieldLabel>
        <Input
          aria-describedby={state.error ? "delete-account-error" : undefined}
          autoComplete="current-password"
          id="delete-account-password"
          maxLength={72}
          name="password"
          required
          type="password"
        />
      </div>
      {state.error ? <FieldError id="delete-account-error">{state.error}</FieldError> : null}
      <ConfirmDialog
        confirmLabel="Excluir conta"
        description="Obras, despesas, fotos de notas e acessos de convidados serão apagados. Não dá para desfazer."
        onConfirm={() => formRef.current?.requestSubmit()}
        title="Excluir sua conta?"
        tone="danger"
        trigger={(open) => (
          <Button
            disabled={pending || state.deleted}
            onClick={() => (formRef.current?.reportValidity() ? open() : undefined)}
            type="button"
            variant="danger"
          >
            <Trash2 aria-hidden="true" size={15} />
            <span>{pending ? "Excluindo..." : "Excluir minha conta"}</span>
          </Button>
        )}
      />
    </form>
  );
}
```

- [ ] **Step 6: página `/conta`**

`src/app/(private)/conta/page.tsx`:

```tsx
import Link from "next/link";
import { Download } from "lucide-react";
import { Card } from "@/components/ui";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DeleteAccountForm } from "@/modules/account/delete-account-form";

export const metadata = { title: "Minha conta" };

export default async function AccountPage() {
  const db = await createSupabaseServerClient();
  const { data } = await db.auth.getUser();

  return (
    <div className="grid gap-8">
      <div className="ui-page-header">
        <div>
          <p className="ui-page-eyebrow">Conta</p>
          <h1 className="ui-page-title">Minha conta</h1>
          <p className="ui-page-description">{data.user?.email}</p>
        </div>
      </div>

      <Card className="grid gap-3">
        <h2 className="text-base font-bold">Exportar meus dados</h2>
        <p className="text-sm text-[var(--muted)]">
          Baixe um arquivo JSON com suas obras, categorias, despesas, orçamento, profissionais e convites. As fotos das notas não entram; baixe cada uma na despesa.
        </p>
        {/* plain <a>: a route handler download, not a page navigation */}
        <a className="ui-button ui-button-secondary w-fit" download href="/api/conta/exportar">
          <Download aria-hidden="true" size={15} />
          <span>Baixar meus dados</span>
        </a>
      </Card>

      <Card className="grid gap-3">
        <h2 className="text-base font-bold">Excluir minha conta</h2>
        <p className="text-sm text-[var(--muted)]">
          Apaga na hora sua conta e tudo o que ela guarda. Quem você convidou perde o acesso. Confirme com a sua senha.
        </p>
        <DeleteAccountForm />
      </Card>

      <p className="text-sm text-[var(--muted)]">
        Como seus dados são tratados: <Link className="font-semibold text-[var(--accent)] hover:underline" href="/privacidade">política de privacidade</Link>.
      </p>
    </div>
  );
}
```

- [ ] **Step 7: navegação**

Em `src/app/(private)/layout.tsx`, troque as duas ocorrências do e-mail:

```tsx
          <Link className="app-sidebar-user" href="/conta" title={user.email ?? undefined}>{user.email ?? "Minha conta"}</Link>
```

```tsx
            <Link className="app-user-email" href="/conta" title={user.email ?? undefined}>{user.email ?? "Minha conta"}</Link>
```

Em `src/components/layout/mobile-navigation.tsx`, acrescente `import Link from "next/link";` (se ainda não existir) e troque o rodapé da gaveta:

```tsx
        <div className="mobile-drawer-footer">
          <Link className="ui-button ui-button-secondary" href="/conta" onClick={() => dialogRef.current?.close()}>Minha conta</Link>
          <LogoutButton />
        </div>
```

Confira no navegador (desktop e 375 px) que o link herda a cor `--muted` das classes atuais e que o rodapé da gaveta não quebra; se `.mobile-drawer-footer` não tiver `display: flex` com `gap`, acrescente em `src/app/globals.css`:

```css
.mobile-drawer-footer {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
```

- [ ] **Step 8: aviso em `/entrar`**

Em `src/app/entrar/page.tsx`, no tipo de `searchParams` acrescente `conta?: string;`; depois de `isPasswordUpdated`:

```tsx
  const isAccountDeleted = params?.conta === "excluida";
```

e logo depois do bloco `{isPasswordUpdated ? (...) : null}`:

```tsx
            {isAccountDeleted ? (
              <div
                className="mb-4 rounded-xl border border-[color-mix(in_srgb,var(--success)_30%,transparent)] bg-[color-mix(in_srgb,var(--success)_10%,var(--surface))] p-3.5 text-sm font-medium text-[var(--success)]"
                role="status"
              >
                Sua conta foi excluída.
              </div>
            ) : null}
```

- [ ] **Step 9: rodar o E2E e ver passar**

Run: `CONSTRULINK_E2E_CONFIG=valid npx playwright test e2e/conta.spec.ts e2e/mobile-navigation.spec.ts e2e/navigation-csp.spec.ts`
Expected: PASS em todos (a navegação móvel e a CSP continuam verdes com o link novo).

- [ ] **Step 10: lint, typecheck e commit**

Run: `npm run lint && npm run typecheck`

```bash
git add src/app/api/conta src/app/(private)/conta src/modules/account/delete-account-form.tsx src/proxy.ts "src/app/(private)/layout.tsx" src/components/layout/mobile-navigation.tsx src/app/entrar/page.tsx src/app/globals.css e2e/conta.spec.ts
git commit -m "feat(conta): página Minha conta com exportação e exclusão"
```

---

### Task 5: política de privacidade e links

**Files:**
- Create: `src/app/privacidade/page.tsx`
- Modify: `src/app/page.tsx:152-154` (rodapé da landing)
- Modify: `src/modules/auth/forms.tsx` (aviso abaixo do botão "Criar minha conta")
- Modify: `e2e/conta.spec.ts` (teste público da página)

**Interfaces:**
- Produces: página pública `/privacidade` com `<h1>Política de privacidade</h1>`.

- [ ] **Step 1: escrever o E2E que falha**

Em `e2e/conta.spec.ts`, fora do `describe` autenticado (não depende de Supabase):

```ts
test("política de privacidade é pública e linkada da landing e do cadastro", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Política de privacidade" }).click();
  await expect(page).toHaveURL(/\/privacidade$/);
  await expect(page.getByRole("heading", { level: 1, name: "Política de privacidade" })).toBeVisible();
  await expect(page.getByText("mauriliogarciasa@gmail.com")).toBeVisible();

  await page.goto("/cadastrar");
  await expect(page.getByRole("link", { name: "política de privacidade" })).toHaveAttribute("href", "/privacidade");
});
```

- [ ] **Step 2: rodar e ver falhar**

Run: `npx playwright test e2e/conta.spec.ts -g "política de privacidade"`
Expected: FAIL (link inexistente).

- [ ] **Step 3: página**

`src/app/privacidade/page.tsx`:

```tsx
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata = { title: "Política de privacidade" };

const CONTACT = "mauriliogarciasa@gmail.com";

export default function PrivacyPage() {
  return (
    <main className="mx-auto grid max-w-2xl gap-6 px-4 py-12 text-[var(--text)] sm:px-6">
      <Link className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-semibold text-[var(--muted)] hover:text-[var(--text)]" href="/">
        <ArrowLeft aria-hidden="true" size={14} />
        Voltar para a página inicial
      </Link>
      <h1 className="text-3xl font-extrabold tracking-tight">Política de privacidade</h1>
      <p className="text-sm text-[var(--muted)]">Atualizada em 9 de outubro de 2026.</p>

      <section className="grid gap-2">
        <h2 className="text-lg font-bold">Quais dados guardamos</h2>
        <p>Seu e-mail e sua senha (guardada pelo serviço de login, nunca em texto). As obras, categorias, despesas, orçamentos, profissionais e convites que você cadastra. As fotos de notas que você envia. O áudio gravado em &quot;Gravar áudio&quot; é transcrito e não fica guardado.</p>
      </section>

      <section className="grid gap-2">
        <h2 className="text-lg font-bold">Para que usamos</h2>
        <p>Só para você controlar os gastos da sua obra e, se quiser, mostrar uma obra em modo só leitura a quem você convidar. Não vendemos nem compartilhamos seus dados para publicidade.</p>
      </section>

      <section className="grid gap-2">
        <h2 className="text-lg font-bold">Quem processa os dados</h2>
        <ul className="list-disc grid gap-1 pl-5">
          <li>Supabase: banco de dados, login e armazenamento das fotos.</li>
          <li>OpenAI ou OpenRouter: só quando você usa &quot;Ler nota&quot; ou &quot;Gravar áudio&quot;. A foto ou o áudio vai para o provedor para ser lido.</li>
          <li>Servidor que hospeda o site.</li>
        </ul>
      </section>

      <section className="grid gap-2">
        <h2 className="text-lg font-bold">Cookies</h2>
        <p>Só os cookies de sessão do login. Sem analytics e sem anúncios.</p>
      </section>

      <section className="grid gap-2">
        <h2 className="text-lg font-bold">Por quanto tempo</h2>
        <p>Enquanto sua conta existir. Ao excluir a conta, tudo é apagado na hora. Cópias de segurança são substituídas na rotação seguinte.</p>
      </section>

      <section className="grid gap-2">
        <h2 className="text-lg font-bold">Seus direitos</h2>
        <p>Pela Lei Geral de Proteção de Dados (LGPD), você pode acessar, corrigir, exportar e excluir seus dados. Em &quot;Minha conta&quot; você baixa seus dados e exclui a conta. Para os demais pedidos, escreva para o contato abaixo.</p>
      </section>

      <section className="grid gap-2">
        <h2 className="text-lg font-bold">Contato</h2>
        <p><a className="font-semibold text-[var(--accent)] hover:underline" href={`mailto:${CONTACT}`}>{CONTACT}</a></p>
      </section>
    </main>
  );
}
```

- [ ] **Step 4: links**

Em `src/app/page.tsx`, troque

```tsx
          <div>
            Privacidade preservada · Dados protegidos sob RLS
          </div>
```

por

```tsx
          <Link className="inline-flex min-h-11 items-center hover:text-[var(--text)]" href="/privacidade">
            Política de privacidade
          </Link>
```

Em `src/modules/auth/forms.tsx`, no `SignUpForm`, logo antes de `<div className="text-center text-xs text-[var(--muted)] pt-1">` (o bloco "Já possui uma conta?"):

```tsx
      <p className="text-center text-xs text-[var(--muted)]">
        Ao criar a conta você concorda com a{" "}
        <Link className="font-bold text-[var(--accent)] hover:underline" href="/privacidade">
          política de privacidade
        </Link>
        .
      </p>
```

- [ ] **Step 5: rodar e ver passar**

Run: `npx playwright test e2e/conta.spec.ts -g "política de privacidade" && npx playwright test e2e/accessibility.spec.ts e2e/navigation-csp.spec.ts`
Expected: PASS. Se `accessibility.spec.ts` tiver lista de rotas públicas para o axe, acrescente `/privacidade` nela.

- [ ] **Step 6: commit**

```bash
git add src/app/privacidade src/app/page.tsx src/modules/auth/forms.tsx e2e/conta.spec.ts e2e/accessibility.spec.ts
git commit -m "feat: política de privacidade pública e links na landing e no cadastro"
```

---

### Task 6: verificação final, CHANGELOG e PR

**Files:**
- Modify: `CHANGELOG.md` (seção `## [Não lançado]`)

- [ ] **Step 1: CHANGELOG**

Em `CHANGELOG.md`, dentro de `## [Não lançado]`, antes de `### Corrigido`:

```markdown
### Adicionado
- Página "Minha conta": baixar todos os dados em JSON e excluir a conta com a senha atual (apaga fotos, obras, despesas e acessos de convidados).
- Política de privacidade pública em `/privacidade`, com link na landing, no cadastro e na conta.
- Cada erro de servidor gera uma linha JSON `request_error` no log do container, sem query string; o log do Docker passa a rodar em 5 arquivos de 10 MB.
```

- [ ] **Step 2: portões locais**

Run, nesta ordem:

```bash
npm run lint
npm run typecheck
npm run test:unit
npm run build
npm run test:navigation
CONSTRULINK_E2E_CONFIG=valid npm run test:e2e
npm run db:types && git diff --exit-code -- src/types/database.generated.ts
```

Expected: tudo verde; `git diff --exit-code` sem diferença.

- [ ] **Step 3: commit e PR**

```bash
git add CHANGELOG.md
git commit -m "docs: CHANGELOG de conta, privacidade e monitoramento"
git push -u origin feat/conta-privacidade-monitoramento
gh pr create --fill
```

A PR toca `supabase/`: só recebe `--banco-conferido` no `bash scripts/merge-sem-actions.sh <pr>` depois dos tipos sem diferença e do `test:e2e` verde (Step 2).

- [ ] **Step 4: implantação (dono)**

1. Backup e migration `20261009030000_conta_lgpd.sql` em produção antes da imagem, conforme `docs/operations/deploy.md#migrations-em-produção`.
2. Deploy da imagem e registro em `docs/operations/environment-record.md`.
3. Smoke em produção: criar conta descartável, baixar os dados, excluir com a senha e conferir o aviso em `/entrar`. Isso prova que `delete_my_account` consegue apagar `auth.users` no Supabase hospedado.
4. Cadastrar o monitor de uptime em `/api/health/ready`.
