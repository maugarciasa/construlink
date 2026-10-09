# Alerta de vencimento por Web Push Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O dono recebe no celular (PWA instalado) um aviso por obra quando há contas a pagar vencendo em N dias, vencendo hoje ou vencidas há até 3 dias, uma vez por dia.

**Architecture:** Um cron do host chama `POST /api/cron/vencimentos` às 08:00 (São Paulo) com `Authorization: Bearer $CRON_SECRET`. A rota não tem sessão de usuário: ela chama a função `public.claim_due_alerts(p_secret)` com a chave publicável (`anon`). A função (`SECURITY DEFINER`) confere o SHA-256 do segredo contra `app_private.job_secrets`, escolhe as despesas, grava em `app_private.notification_log` quais já foram avisadas (chave `expense_id, kind, sent_on`) e devolve os grupos por usuário e obra com as inscrições push. A rota monta a mensagem (`buildPayload`) e envia com `web-push`; inscrições mortas (404/410) são apagadas por `drop_dead_subscriptions`.

**Tech Stack:** Postgres (migration `20261010010000`), `web-push` 3.x, Next.js Route Handler, Service Worker, Zod 4, Vitest, pgTAP.

**Spec:** [detalhamento do alerta de vencimento na conversa de 2026-10-10] e decisão de desenho `host_cron_http` (consulta ao Jev).

## Global Constraints

Valem as de [2026-10-10-roadmap-funcionalidades.md](2026-10-10-roadmap-funcionalidades.md). Específicas:

- Só o **dono** da obra recebe aviso; obra arquivada não gera aviso; despesa paga não gera aviso.
- Padrões: 3 dias antes, no dia, e vencida (até 3 dias de atraso, um aviso por dia).
- "Hoje" é sempre `(now() at time zone 'America/Sao_Paulo')::date` calculado no banco.
- A aplicação nunca recebe `service_role`. `VAPID_PRIVATE_KEY` e `CRON_SECRET` ficam só em variáveis de runtime do servidor.
- A chave pública VAPID chega ao navegador por prop de Server Component (lida de `process.env.VAPID_PUBLIC_KEY` em runtime), não por `NEXT_PUBLIC_*`, para não exigir build arg.
- A mensagem não leva descrição nem fornecedor de despesa, só quantidade, total e nome da obra (a notificação aparece na tela bloqueada).

## Review Focus

1. Cron chamado duas vezes no mesmo dia: a segunda resposta vem vazia e nada é enviado de novo. Teste: pgTAP e integração, Tarefa 2 e 5.
2. Chamada sem segredo, com segredo errado ou sem linha em `job_secrets`: erro 42501 no banco e 401 na rota, sem diferenciar os casos. Teste: Tarefa 2 e 5.
3. Despesa paga no meio da manhã, depois que o cron já rodou: nenhum aviso novo no dia seguinte (a consulta exclui `paid`). Teste: Tarefa 2.
4. Dois aparelhos do mesmo dono: ambos recebem; um aparelho com inscrição expirada é removido sem afetar o outro. Teste: Tarefa 5.
5. Falha do serviço de push (timeout, 500): a rota responde 200 com contagem de falhas e não reenvia no mesmo dia (o log já registrou). Limite aceito: aviso perdido não é retentado. Teste: Tarefa 5.

---

### Task 1: Dependência e chaves de teste

**Files:**
- Modify: `package.json`, `package-lock.json`

**Interfaces:**
- Produces: pacote `web-push` e `@types/web-push` instalados.

- [ ] **Step 1: Instalar**

Run: `npm install web-push@3.6.7 && npm install -D @types/web-push@3.6.4`
Expected: `package.json` com as duas linhas; `npm audit --omit=dev` sem vulnerabilidade alta (o gate de merge roda `npm audit`).

- [ ] **Step 2: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore: adiciona web-push"
```

---

### Task 2: Migration (tabelas, segredo de job e funções)

**Files:**
- Create: `supabase/migrations/20261010010000_alerta_vencimento.sql`
- Create: `supabase/tests/alerta_vencimento.test.sql`
- Modify: `src/types/database.generated.ts` (gerado)

**Interfaces:**
- Produces (SQL): tabelas `public.push_subscriptions`, `public.notification_prefs`; `app_private.notification_log`, `app_private.job_secrets`; funções `app_private.assert_job_secret(text, text)`, `public.claim_due_alerts(p_secret text)` retornando `(o_user_id uuid, o_work_id uuid, o_work_name text, o_kind text, o_count integer, o_total_cents bigint, o_endpoints jsonb, o_days_before smallint)`, `public.drop_dead_subscriptions(p_secret text, p_endpoints text[]) returns integer`.

- [ ] **Step 1: Escrever a migration**

```sql
-- Alerta de vencimento (Web Push). O disparo diário vem de fora (cron do host) sem sessão de usuário:
-- as duas funções públicas só respondem a quem prova conhecer o segredo do job.

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  endpoint text not null check (endpoint like 'https://%' and length(endpoint) <= 2000),
  p256dh text not null check (length(p256dh) between 20 and 200),
  auth text not null check (length(auth) between 8 and 100),
  created_at timestamptz not null default now(),
  unique (user_id, endpoint)
);
alter table public.push_subscriptions enable row level security;
create policy push_subscriptions_owner on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, delete on public.push_subscriptions to authenticated;

create table public.notification_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade default auth.uid(),
  enabled boolean not null default true,
  days_before smallint not null default 3 check (days_before between 0 and 14),
  updated_at timestamptz not null default now()
);
alter table public.notification_prefs enable row level security;
create policy notification_prefs_owner on public.notification_prefs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update on public.notification_prefs to authenticated;
create trigger notification_prefs_updated_at before update on public.notification_prefs
  for each row execute function public.set_updated_at();

-- Quem já foi avisado de quê, por dia. Ninguém lê nem escreve pela API.
create table app_private.notification_log (
  expense_id uuid not null references public.expenses (id) on delete cascade,
  kind text not null check (kind in ('antes', 'hoje', 'vencida')),
  sent_on date not null,
  primary key (expense_id, kind, sent_on)
);
alter table app_private.notification_log enable row level security;
revoke all on app_private.notification_log from public, anon, authenticated;

-- SHA-256 (hex) do segredo de cada job. O dono grava a linha depois do deploy (docs/operations/deploy.md).
create table app_private.job_secrets (
  name text primary key,
  secret_sha256 text not null check (secret_sha256 ~ '^[0-9a-f]{64}$')
);
alter table app_private.job_secrets enable row level security;
revoke all on app_private.job_secrets from public, anon, authenticated;

create function app_private.assert_job_secret(p_name text, p_secret text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_secret is null or length(p_secret) < 16 or not exists (
    select 1 from app_private.job_secrets j
    where j.name = p_name and j.secret_sha256 = encode(sha256(convert_to(p_secret, 'UTF8')), 'hex')
  ) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
end $$;
revoke all on function app_private.assert_job_secret(text, text) from public, anon, authenticated;

-- Escolhe, marca como avisado e devolve o que enviar. "Marcar" e "devolver" acontecem na mesma
-- transação: uma segunda chamada no mesmo dia não encontra nada novo.
create function public.claim_due_alerts(p_secret text)
returns table (o_user_id uuid, o_work_id uuid, o_work_name text, o_kind text, o_count integer, o_total_cents bigint, o_endpoints jsonb, o_days_before smallint)
language plpgsql security definer set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  perform app_private.assert_job_secret('vencimentos', p_secret);
  return query
  with candidates as (
    select e.id, e.owner_id, e.work_id, e.amount_cents, coalesce(p.days_before, 3::smallint) as days_before,
      case
        when e.due_on = v_today then 'hoje'
        when coalesce(p.days_before, 3) > 0 and e.due_on = v_today + coalesce(p.days_before, 3)::integer then 'antes'
        when e.due_on < v_today and v_today - e.due_on <= 3 then 'vencida'
      end as kind
    from public.expenses e
    join public.works w on w.id = e.work_id and w.status = 'active'
    left join public.notification_prefs p on p.user_id = e.owner_id
    where not e.paid and e.due_on is not null and coalesce(p.enabled, true)
      and e.due_on between v_today - 3 and v_today + 14
      and exists (select 1 from public.push_subscriptions s where s.user_id = e.owner_id)
  ), fresh as (
    insert into app_private.notification_log (expense_id, kind, sent_on)
    select c.id, c.kind, v_today from candidates c where c.kind is not null
    on conflict do nothing
    returning app_private.notification_log.expense_id, app_private.notification_log.kind
  )
  select c.owner_id, c.work_id, w.name, c.kind, count(*)::integer, sum(c.amount_cents)::bigint,
    (select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
       from public.push_subscriptions s where s.user_id = c.owner_id),
    c.days_before
  from candidates c
  join fresh f on f.expense_id = c.id and f.kind = c.kind
  join public.works w on w.id = c.work_id
  group by c.owner_id, c.work_id, w.name, c.kind, c.days_before;
end $$;
revoke all on function public.claim_due_alerts(text) from public;
grant execute on function public.claim_due_alerts(text) to anon, authenticated;

create function public.drop_dead_subscriptions(p_secret text, p_endpoints text[]) returns integer
language plpgsql security definer set search_path = ''
as $$
declare v_count integer;
begin
  perform app_private.assert_job_secret('vencimentos', p_secret);
  delete from public.push_subscriptions where endpoint = any (p_endpoints);
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke all on function public.drop_dead_subscriptions(text, text[]) from public;
grant execute on function public.drop_dead_subscriptions(text, text[]) to anon, authenticated;
```

- [ ] **Step 2: Escrever o teste pgTAP**

```sql
-- supabase/tests/alerta_vencimento.test.sql
BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('14000000-0000-4000-8000-000000000001', 'dono@alerta.test'),
  ('14000000-0000-4000-8000-000000000002', 'outro@alerta.test');
INSERT INTO public.works (id, owner_id, name) VALUES
  ('24000000-0000-4000-8000-000000000001', '14000000-0000-4000-8000-000000000001', 'Casa'),
  ('24000000-0000-4000-8000-000000000002', '14000000-0000-4000-8000-000000000002', 'Sem aparelho');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('34000000-0000-4000-8000-000000000001', '14000000-0000-4000-8000-000000000001', '24000000-0000-4000-8000-000000000001', 'M', 'material', 0),
  ('34000000-0000-4000-8000-000000000002', '14000000-0000-4000-8000-000000000002', '24000000-0000-4000-8000-000000000002', 'M', 'material', 0);
INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth) VALUES
  ('14000000-0000-4000-8000-000000000001', 'https://push.example/aparelho-1', repeat('a', 30), repeat('b', 12)),
  ('14000000-0000-4000-8000-000000000001', 'https://push.example/aparelho-2', repeat('c', 30), repeat('d', 12));

-- hoje = data de São Paulo, igual à função
CREATE TEMP TABLE hoje AS SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date AS d;
INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description, paid, due_on)
SELECT '14000000-0000-4000-8000-000000000001', '24000000-0000-4000-8000-000000000001', '34000000-0000-4000-8000-000000000001', v.cents, v.descr, false, (SELECT d FROM hoje) + v.offs
FROM (VALUES (1000, 'em 3 dias', 3), (2000, 'hoje', 0), (4000, 'atrasada 2', -2), (8000, 'atrasada 9', -9), (16000, 'em 10 dias', 10)) AS v(cents, descr, offs);
INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description, paid, due_on)
VALUES ('14000000-0000-4000-8000-000000000001', '24000000-0000-4000-8000-000000000001', '34000000-0000-4000-8000-000000000001', 500, 'paga', true, (SELECT d FROM hoje));
-- usuário sem inscrição: não entra
INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description, paid, due_on)
VALUES ('14000000-0000-4000-8000-000000000002', '24000000-0000-4000-8000-000000000002', '34000000-0000-4000-8000-000000000002', 700, 'sem aparelho', false, (SELECT d FROM hoje));

SELECT ok(has_function_privilege('anon', 'public.claim_due_alerts(text)', 'execute'), 'anon can call claim_due_alerts');
SELECT ok(NOT has_function_privilege('anon', 'app_private.assert_job_secret(text, text)', 'execute'), 'anon cannot call the private assert');
SELECT is((SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname IN ('public', 'app_private') AND c.relname IN ('push_subscriptions','notification_prefs','notification_log','job_secrets') AND c.relrowsecurity), 4, 'all four new tables have RLS');

SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT * FROM public.claim_due_alerts('segredo-qualquer-123456')$$, '42501', 'Forbidden', 'no secret row: forbidden');
RESET ROLE;

INSERT INTO app_private.job_secrets (name, secret_sha256) VALUES ('vencimentos', encode(sha256(convert_to('segredo-de-teste-123456', 'UTF8')), 'hex'));

SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT * FROM public.claim_due_alerts('segredo-errado-1234567')$$, '42501', 'Forbidden', 'wrong secret: forbidden');
SELECT throws_ok($$SELECT * FROM public.claim_due_alerts('curto')$$, '42501', 'Forbidden', 'short secret: forbidden');
CREATE TEMP TABLE primeira AS SELECT * FROM public.claim_due_alerts('segredo-de-teste-123456');
RESET ROLE;

SELECT is((SELECT count(*)::int FROM primeira), 3, 'three groups: antes, hoje, vencida');
SELECT is((SELECT o_total_cents FROM primeira WHERE o_kind = 'antes'), 1000::bigint, 'antes: only the expense due in 3 days');
SELECT is((SELECT o_total_cents FROM primeira WHERE o_kind = 'hoje'), 2000::bigint, 'hoje: unpaid only (paid one excluded)');
SELECT is((SELECT o_total_cents FROM primeira WHERE o_kind = 'vencida'), 4000::bigint, 'vencida: 2 days late yes, 9 days late no');
SELECT is((SELECT jsonb_array_length(o_endpoints) FROM primeira WHERE o_kind = 'hoje'), 2, 'both devices returned');
SELECT is((SELECT count(*)::int FROM primeira WHERE o_user_id = '14000000-0000-4000-8000-000000000002'), 0, 'user without subscription gets nothing');

SET LOCAL ROLE anon;
SELECT is((SELECT count(*)::int FROM public.claim_due_alerts('segredo-de-teste-123456')), 0, 'second call the same day returns nothing');
SELECT is(public.drop_dead_subscriptions('segredo-de-teste-123456', ARRAY['https://push.example/aparelho-2']), 1, 'dead endpoint removed');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.push_subscriptions WHERE user_id = '14000000-0000-4000-8000-000000000001'), 1, 'other device kept');

-- RLS das inscrições
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"14000000-0000-4000-8000-000000000002","role":"authenticated"}';
SELECT is((SELECT count(*)::int FROM public.push_subscriptions), 0, 'another user does not see subscriptions');
SELECT throws_ok($$SELECT * FROM app_private.notification_log$$, '42501', NULL, 'log is not readable through the API');

SELECT * FROM finish();
ROLLBACK;
```

- [ ] **Step 3: Rodar**

Run: `npm run db:reset:local && npm run test:db`
Expected: PASS em `alerta_vencimento.test.sql` e nos demais. `request.jwt.claims` segue o padrão que o Plano 01 confirmou; se o padrão for outro, copiar de `melhorias.test.sql`.

- [ ] **Step 4: Tipos e commit**

Run: `npm run db:types` (as funções `claim_due_alerts` e `drop_dead_subscriptions` aparecem em `Functions`).

```bash
git add supabase src/types/database.generated.ts
git commit -m "feat(banco): alerta de vencimento (inscrições, preferências, log e funções do job)"
```

---

### Task 3: Mensagem do aviso (função pura)

**Files:**
- Create: `src/modules/notifications/message.ts`
- Test: `tests/unit/notification-message.test.ts`

**Interfaces:**
- Produces:
  - `type AlertKind = "antes" | "hoje" | "vencida"`
  - `interface DueAlertGroup { userId: string; workId: string; workName: string; kind: AlertKind; count: number; totalCents: number; daysBefore: number; endpoints: PushEndpoint[] }`
  - `interface PushEndpoint { endpoint: string; p256dh: string; auth: string }`
  - `interface PushPayload { title: string; body: string; url: string; tag: string }`
  - `buildPayload(group: DueAlertGroup): PushPayload`

- [ ] **Step 1: Teste (falha)**

```ts
import { describe, expect, it } from "vitest";
import { buildPayload, type DueAlertGroup } from "@/modules/notifications/message";

const base: DueAlertGroup = { userId: "u", workId: "11111111-1111-4111-8111-111111111111", workName: "Casa da praia", kind: "hoje", count: 2, totalCents: 123456, daysBefore: 3, endpoints: [] };

describe("buildPayload", () => {
  it("no singular e no plural", () => {
    expect(buildPayload({ ...base, kind: "hoje", count: 1 }).title).toBe("1 conta vence hoje");
    expect(buildPayload({ ...base, kind: "hoje", count: 2 }).title).toBe("2 contas vencem hoje");
    expect(buildPayload({ ...base, kind: "vencida", count: 1 }).title).toBe("1 conta vencida");
    expect(buildPayload({ ...base, kind: "vencida", count: 3 }).title).toBe("3 contas vencidas");
    expect(buildPayload({ ...base, kind: "antes", count: 2, daysBefore: 3 }).title).toBe("2 contas vencem em 3 dias");
    expect(buildPayload({ ...base, kind: "antes", count: 1, daysBefore: 1 }).title).toBe("1 conta vence amanhã");
  });
  it("corpo com obra e total; sem descrição de despesa", () => {
    const p = buildPayload(base);
    expect(p.body).toBe("Casa da praia · R$ 1.234,56");
    expect(p.url).toBe("/obras/11111111-1111-4111-8111-111111111111/despesas?situacao=a-pagar");
    expect(p.tag).toBe("vencimento-11111111-1111-4111-8111-111111111111-hoje");
  });
});
```

Run: `npx vitest run tests/unit/notification-message.test.ts` — Expected: FAIL (módulo inexistente).

- [ ] **Step 2: Implementar**

```ts
import { formatBRL } from "@/lib/format";

export type AlertKind = "antes" | "hoje" | "vencida";
export interface PushEndpoint { endpoint: string; p256dh: string; auth: string }
export interface DueAlertGroup {
  userId: string;
  workId: string;
  workName: string;
  kind: AlertKind;
  count: number;
  totalCents: number;
  daysBefore: number;
  endpoints: PushEndpoint[];
}
export interface PushPayload { title: string; body: string; url: string; tag: string }

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function title({ kind, count, daysBefore }: Pick<DueAlertGroup, "kind" | "count" | "daysBefore">) {
  if (kind === "hoje") return `${plural(count, "conta vence", "contas vencem")} hoje`;
  if (kind === "vencida") return plural(count, "conta vencida", "contas vencidas");
  return daysBefore === 1
    ? `${plural(count, "conta vence", "contas vencem")} amanhã`
    : `${plural(count, "conta vence", "contas vencem")} em ${daysBefore} dias`;
}

/** Texto curto e sem dado sensível: a notificação aparece na tela bloqueada. */
export function buildPayload(group: DueAlertGroup): PushPayload {
  return {
    title: title(group),
    body: `${group.workName} · ${formatBRL(group.totalCents)}`,
    url: `/obras/${group.workId}/despesas?situacao=a-pagar`,
    tag: `vencimento-${group.workId}-${group.kind}`,
  };
}
```

Run o teste. Expected: PASS. A antecedência vem de `o_days_before` (Tarefa 2), então o título acompanha a preferência de cada usuário.

- [ ] **Step 3: Commit**

```bash
git add src/modules/notifications/message.ts tests/unit/notification-message.test.ts
git commit -m "feat: mensagem do aviso de vencimento"
```

---

### Task 4: Preferências e inscrição (Server Actions e tela)

**Files:**
- Create: `src/modules/notifications/schemas.ts`, `service.ts`, `actions.ts`, `alerts-form.tsx`
- Create: `src/app/(private)/avisos/page.tsx`
- Modify: `src/components/layout/navigation-links.tsx` (link "Avisos" no menu geral, ícone `Bell`)
- Modify: `public/sw.js` (handlers `push` e `notificationclick`)
- Test: `tests/unit/notification-schemas.test.ts`, `tests/integration/notifications.test.ts`

**Interfaces:**
- Produces:
  - `subscriptionSchema` (Zod): `{ endpoint: https url ≤ 2000, keys: { p256dh: string, auth: string } }`
  - `prefsSchema`: `{ enabled: boolean, daysBefore: 0..14 inteiro }`
  - `saveSubscription(db, userId, input): Promise<ServiceResult>`, `removeSubscription(db, endpoint): Promise<ServiceResult>`, `loadPrefs(db): Promise<{ enabled: boolean; daysBefore: number; devices: number }>`, `savePrefs(db, userId, input): Promise<ServiceResult>`
  - Server Actions `subscribeAction`, `unsubscribeAction`, `savePrefsAction` (assinatura `(prev: ActionState, formData: FormData) => Promise<ActionState>`)

- [ ] **Step 1: Schemas e teste**

```ts
// src/modules/notifications/schemas.ts
import { z } from "zod";

export const subscriptionSchema = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(2000),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
});
export const prefsSchema = z.object({
  enabled: z.boolean(),
  daysBefore: z.number().int().min(0).max(14),
});
export type SubscriptionInput = z.infer<typeof subscriptionSchema>;
export type PrefsInput = z.infer<typeof prefsSchema>;
```

```ts
// tests/unit/notification-schemas.test.ts
import { expect, it } from "vitest";
import { prefsSchema, subscriptionSchema } from "@/modules/notifications/schemas";
it("recusa endpoint http e chaves curtas", () => {
  const keys = { p256dh: "a".repeat(30), auth: "b".repeat(12) };
  expect(subscriptionSchema.safeParse({ endpoint: "https://push.example/x", keys }).success).toBe(true);
  expect(subscriptionSchema.safeParse({ endpoint: "http://push.example/x", keys }).success).toBe(false);
  expect(subscriptionSchema.safeParse({ endpoint: "https://push.example/x", keys: { p256dh: "x", auth: "y" } }).success).toBe(false);
});
it("antecedência de 0 a 14 dias inteiros", () => {
  expect(prefsSchema.safeParse({ enabled: true, daysBefore: 3 }).success).toBe(true);
  expect(prefsSchema.safeParse({ enabled: true, daysBefore: 15 }).success).toBe(false);
  expect(prefsSchema.safeParse({ enabled: true, daysBefore: 1.5 }).success).toBe(false);
});
```

Run: `npx vitest run tests/unit/notification-schemas.test.ts` (FAIL, depois PASS com o schema acima).

- [ ] **Step 2: Serviço**

```ts
// src/modules/notifications/service.ts
import { fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";
import { prefsSchema, subscriptionSchema } from "./schemas";

export async function saveSubscription(db: Db, userId: string, input: unknown): Promise<ServiceResult> {
  const parsed = subscriptionSchema.safeParse(input);
  if (!parsed.success) return fail("Aparelho não suportado para avisos.");
  const { endpoint, keys } = parsed.data;
  // upsert por (user_id, endpoint): reativar no mesmo aparelho só atualiza as chaves.
  const res = await db.from("push_subscriptions").upsert(
    { user_id: userId, endpoint, p256dh: keys.p256dh, auth: keys.auth },
    { onConflict: "user_id,endpoint" },
  );
  return res.error ? fail(GENERIC_ERROR) : { ok: true, data: undefined };
}

export async function removeSubscription(db: Db, endpoint: unknown): Promise<ServiceResult> {
  const parsed = subscriptionSchema.shape.endpoint.safeParse(endpoint);
  if (!parsed.success) return fail("Aparelho inválido.");
  const res = await db.from("push_subscriptions").delete().eq("endpoint", parsed.data);
  return res.error ? fail(GENERIC_ERROR) : { ok: true, data: undefined };
}

export async function loadPrefs(db: Db): Promise<{ enabled: boolean; daysBefore: number; devices: number }> {
  const [prefs, devices] = await Promise.all([
    db.from("notification_prefs").select("enabled, days_before").maybeSingle(),
    db.from("push_subscriptions").select("id", { count: "exact", head: true }),
  ]);
  return { enabled: prefs.data?.enabled ?? true, daysBefore: prefs.data?.days_before ?? 3, devices: devices.count ?? 0 };
}

export async function savePrefs(db: Db, userId: string, input: unknown): Promise<ServiceResult> {
  const parsed = prefsSchema.safeParse(input);
  if (!parsed.success) return fail("Antecedência inválida. Escolha de 0 a 14 dias.");
  const res = await db.from("notification_prefs").upsert(
    { user_id: userId, enabled: parsed.data.enabled, days_before: parsed.data.daysBefore },
    { onConflict: "user_id" },
  );
  return res.error ? fail(GENERIC_ERROR) : { ok: true, data: undefined };
}
```

- [ ] **Step 3: Actions**

```ts
// src/modules/notifications/actions.ts
"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/supabase/server";
import { formText } from "@/lib/form";
import { type ActionState, NOT_SIGNED_IN } from "@/modules/shared/result";
import { removeSubscription, savePrefs, saveSubscription } from "./service";

/** `subscription` chega como JSON do PushSubscription.toJSON() do navegador. */
export async function subscribeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  let input: unknown;
  try { input = JSON.parse(formText(formData, "subscription")); } catch { return { error: "Aparelho não suportado para avisos." }; }
  const result = await saveSubscription(s.db, s.userId, input);
  if (!result.ok) return { error: result.error };
  revalidatePath("/avisos");
  return { success: "Avisos ativados neste aparelho" };
}

export async function unsubscribeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const result = await removeSubscription(s.db, formText(formData, "endpoint"));
  if (!result.ok) return { error: result.error };
  revalidatePath("/avisos");
  return { success: "Avisos desativados neste aparelho" };
}

export async function savePrefsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const result = await savePrefs(s.db, s.userId, {
    enabled: formText(formData, "enabled") === "on",
    daysBefore: Number(formText(formData, "daysBefore")),
  });
  if (!result.ok) return { error: result.error };
  revalidatePath("/avisos");
  return { success: "Preferências salvas" };
}
```

- [ ] **Step 4: Teste de integração do serviço**

```ts
// tests/integration/notifications.test.ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { loadPrefs, removeSubscription, savePrefs, saveSubscription } from "@/modules/notifications/service";

describe("preferências e inscrições de aviso", () => {
  let s: Scenario;
  beforeAll(async () => { s = await createScenario(); });
  afterAll(async () => { await s?.cleanup(); });
  const keys = { p256dh: "a".repeat(30), auth: "b".repeat(12) };

  it("assina, reassina sem duplicar e remove", async () => {
    const sub = { endpoint: "https://push.example/dev-1", keys };
    expect((await saveSubscription(s.userA.client, s.userA.id, sub)).ok).toBe(true);
    expect((await saveSubscription(s.userA.client, s.userA.id, sub)).ok).toBe(true);
    expect((await loadPrefs(s.userA.client)).devices).toBe(1);
    expect((await loadPrefs(s.userB.client)).devices).toBe(0);
    expect((await removeSubscription(s.userA.client, sub.endpoint)).ok).toBe(true);
    expect((await loadPrefs(s.userA.client)).devices).toBe(0);
  });

  it("padrão 3 dias; salva e lê de volta; recusa 15", async () => {
    expect(await loadPrefs(s.userA.client)).toMatchObject({ enabled: true, daysBefore: 3 });
    expect((await savePrefs(s.userA.client, s.userA.id, { enabled: false, daysBefore: 1 })).ok).toBe(true);
    expect(await loadPrefs(s.userA.client)).toMatchObject({ enabled: false, daysBefore: 1 });
    expect((await savePrefs(s.userA.client, s.userA.id, { enabled: true, daysBefore: 15 })).ok).toBe(false);
  });
});
```

Run: `npm run test:integration -- notifications` — Expected: PASS.

- [ ] **Step 5: Tela e Service Worker**

`alerts-form.tsx` (`"use client"`): recebe props `vapidPublicKey: string | null`, `enabled`, `daysBefore`, `devices`. Botão "Ativar neste aparelho":
1. `if (!("serviceWorker" in navigator) || !("PushManager" in window))` mostra "Este aparelho não recebe avisos. No iPhone, instale o app na tela inicial (Compartilhar → Adicionar à Tela de Início) e abra por lá."
2. `const permission = await Notification.requestPermission()`; se negado, mostra como liberar.
3. `const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) })`.
4. Envia `JSON.stringify(sub.toJSON())` por `subscribeAction` (campo oculto `subscription`).
"Desativar neste aparelho" chama `sub.unsubscribe()` e `unsubscribeAction` com `sub.endpoint`. Formulário de preferências: checkbox `enabled`, `<select name="daysBefore">` com 0 (só no dia), 1, 2, 3, 5, 7. `urlBase64ToUint8Array` fica no mesmo arquivo (6 linhas, padrão da spec Web Push).

`avisos/page.tsx` (Server Component): `const prefs = await loadPrefs(await createSupabaseServerClient())`; `vapidPublicKey = process.env.VAPID_PUBLIC_KEY ?? null`; se for `null`, mostra "Avisos indisponíveis no momento." Metadata `title: "Avisos"`. Link "Avisos" (ícone `Bell` de `lucide-react`) no ramo "sem obra ativa" de `NavigationLinks` (ler o arquivo para o ponto exato do segundo `return`).

`public/sw.js` (acrescentar ao final, sem tocar na lógica de cache):

```js
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { /* payload inválido: mostra o aviso genérico */ }
  event.waitUntil(self.registration.showNotification(data.title || "Construlink", {
    body: data.body || "Você tem contas a pagar.",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: data.tag || "vencimento",
    data: { url: typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/obras" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/obras", self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if ("focus" in client) { await client.focus(); if ("navigate" in client) await client.navigate(target); return; }
    }
    await self.clients.openWindow(target);
  })());
});
```

Nota de segurança: o `url` do payload só é aceito se começar com `/` (evita redirecionamento para fora do site por payload forjado).

- [ ] **Step 6: Verificar e commit**

Run: `npm run lint && npm run typecheck && npm run test:unit`
Expected: verde.

```bash
git add src public tests
git commit -m "feat: tela de avisos, inscrição push e service worker"
```

---

### Task 5: Rota do cron e envio

**Files:**
- Create: `src/lib/supabase/anon.ts`
- Create: `src/modules/notifications/push-sender.ts`, `run.ts`
- Create: `src/app/api/cron/vencimentos/route.ts`
- Modify: `src/lib/environment.ts` (leitura das variáveis de aviso) — ler o arquivo e seguir o padrão existente
- Test: `tests/unit/run-due-alerts.test.ts`, `tests/integration/cron-vencimentos.test.ts`

**Interfaces:**
- Consumes: `buildPayload`, `DueAlertGroup` (Tarefa 3); funções SQL (Tarefa 2).
- Produces:
  - `createAnonClient(): SupabaseClient<Database>` (chave publicável, sem cookies)
  - `type PushSender = (endpoint: PushEndpoint, payload: PushPayload) => Promise<"sent" | "gone" | "failed">`
  - `runDueAlerts(db: Db, secret: string, send: PushSender): Promise<{ groups: number; sent: number; gone: number; failed: number }>`
  - `createWebPushSender(config: { publicKey: string; privateKey: string; subject: string }): PushSender`

- [ ] **Step 1: Teste unitário de `runDueAlerts` com cliente falso (falha)**

```ts
// tests/unit/run-due-alerts.test.ts
import { describe, expect, it, vi } from "vitest";
import { runDueAlerts } from "@/modules/notifications/run";

const row = (kind: string, endpoints: { endpoint: string; p256dh: string; auth: string }[]) => ({
  o_user_id: "u1", o_work_id: "11111111-1111-4111-8111-111111111111", o_work_name: "Casa", o_kind: kind,
  o_count: 2, o_total_cents: 5000, o_endpoints: endpoints, o_days_before: 3,
});
const ep = (n: number) => ({ endpoint: `https://push.example/${n}`, p256dh: "a".repeat(30), auth: "b".repeat(12) });

function fakeDb(rows: unknown[]) {
  const rpc = vi.fn(async (name: string) => (name === "claim_due_alerts" ? { data: rows, error: null } : { data: 1, error: null }));
  return { db: { rpc } as never, rpc };
}

describe("runDueAlerts", () => {
  it("envia a cada aparelho e apaga os mortos", async () => {
    const { db, rpc } = fakeDb([row("hoje", [ep(1), ep(2)])]);
    const send = vi.fn(async (e: { endpoint: string }) => (e.endpoint.endsWith("/2") ? "gone" : "sent") as "sent" | "gone");
    const result = await runDueAlerts(db, "segredo-de-teste-123456", send);
    expect(result).toEqual({ groups: 1, sent: 1, gone: 1, failed: 0 });
    expect(rpc).toHaveBeenCalledWith("drop_dead_subscriptions", { p_secret: "segredo-de-teste-123456", p_endpoints: ["https://push.example/2"] });
  });
  it("falha de envio não derruba o lote", async () => {
    const { db } = fakeDb([row("vencida", [ep(1)]), row("hoje", [ep(2)])]);
    const send = vi.fn(async (e: { endpoint: string }) => (e.endpoint.endsWith("/1") ? "failed" : "sent") as "failed" | "sent");
    expect(await runDueAlerts(db, "segredo-de-teste-123456", send)).toEqual({ groups: 2, sent: 1, gone: 0, failed: 1 });
  });
  it("sem nada a avisar, não chama drop_dead_subscriptions", async () => {
    const { db, rpc } = fakeDb([]);
    expect(await runDueAlerts(db, "segredo-de-teste-123456", vi.fn())).toEqual({ groups: 0, sent: 0, gone: 0, failed: 0 });
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
```

Run: `npx vitest run tests/unit/run-due-alerts.test.ts` — Expected: FAIL.

- [ ] **Step 2: Implementar `run.ts`**

```ts
import type { Db } from "@/modules/shared/result";
import { buildPayload, type AlertKind, type DueAlertGroup, type PushEndpoint, type PushPayload } from "./message";

export type PushSender = (endpoint: PushEndpoint, payload: PushPayload) => Promise<"sent" | "gone" | "failed">;

interface ClaimRow {
  o_user_id: string; o_work_id: string; o_work_name: string; o_kind: string;
  o_count: number; o_total_cents: number; o_endpoints: PushEndpoint[] | null; o_days_before: number;
}

export async function runDueAlerts(db: Db, secret: string, send: PushSender) {
  const claimed = await db.rpc("claim_due_alerts", { p_secret: secret });
  if (claimed.error) throw new Error(`claim_due_alerts: ${claimed.error.code}`);
  const rows = (claimed.data ?? []) as ClaimRow[];
  const stats = { groups: rows.length, sent: 0, gone: 0, failed: 0 };
  const dead = new Set<string>();
  for (const row of rows) {
    const group: DueAlertGroup = {
      userId: row.o_user_id, workId: row.o_work_id, workName: row.o_work_name,
      kind: row.o_kind as AlertKind, count: row.o_count, totalCents: Number(row.o_total_cents),
      daysBefore: row.o_days_before, endpoints: row.o_endpoints ?? [],
    };
    const payload = buildPayload(group);
    for (const endpoint of group.endpoints) {
      const outcome = await send(endpoint, payload);
      if (outcome === "gone") dead.add(endpoint.endpoint);
      stats[outcome === "sent" ? "sent" : outcome === "gone" ? "gone" : "failed"] += 1;
    }
  }
  if (dead.size) await db.rpc("drop_dead_subscriptions", { p_secret: secret, p_endpoints: [...dead] });
  return stats;
}
```

Run o teste. Expected: PASS.

- [ ] **Step 3: Cliente anônimo, remetente e rota**

`src/lib/supabase/anon.ts` (`import "server-only"`): `createClient<Database>(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: loggingFetch } })` usando `readPublicEnvironment` como `createSupabaseServerClient`.

`push-sender.ts` (`import "server-only"`):

```ts
import webpush from "web-push";
import type { PushSender } from "./run";

export function createWebPushSender(config: { publicKey: string; privateKey: string; subject: string }): PushSender {
  webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);
  return async (endpoint, payload) => {
    try {
      await webpush.sendNotification(
        { endpoint: endpoint.endpoint, keys: { p256dh: endpoint.p256dh, auth: endpoint.auth } },
        JSON.stringify(payload),
        { TTL: 60 * 60 * 12, urgency: "normal", timeout: 10_000 },
      );
      return "sent";
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      return status === 404 || status === 410 ? "gone" : "failed";
    }
  };
}
```

`route.ts`:

```ts
import { timingSafeEqual } from "node:crypto";
import { createAnonClient } from "@/lib/supabase/anon";
import { logActionError } from "@/lib/log";
import { createWebPushSender } from "@/modules/notifications/push-sender";
import { runDueAlerts } from "@/modules/notifications/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const bearer = (header: string | null) => (header?.startsWith("Bearer ") ? header.slice(7) : "");

function matches(given: string, expected: string) {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET ?? "";
  const publicKey = process.env.VAPID_PUBLIC_KEY ?? "";
  const privateKey = process.env.VAPID_PRIVATE_KEY ?? "";
  const subject = process.env.VAPID_SUBJECT ?? "";
  if (!secret || !publicKey || !privateKey || !subject) return Response.json({ error: "not configured" }, { status: 503 });
  const given = bearer(request.headers.get("authorization"));
  if (!matches(given, secret)) return Response.json({ error: "unauthorized" }, { status: 401 });
  try {
    const stats = await runDueAlerts(createAnonClient(), secret, createWebPushSender({ publicKey, privateKey, subject }));
    return Response.json(stats, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    logActionError("cron/vencimentos", error);
    return Response.json({ error: "failed" }, { status: 500 });
  }
}
```

A rota fica fora do `proxy` (o matcher exclui `api/` exceto `api/obras`), então não passa por sessão nem CSP de página.

- [ ] **Step 4: Teste de integração da rota (banco real, remetente falso)**

```ts
// tests/integration/cron-vencimentos.test.ts
import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, getLocalCredentials, type Scenario } from "../helpers/scenario";
import { createClient } from "@supabase/supabase-js";
import { runDueAlerts } from "@/modules/notifications/run";
import { saveSubscription } from "@/modules/notifications/service";
import { saveExpense } from "@/modules/expenses/service";
import { todayISO } from "@/lib/format";

describe("cron de vencimentos (banco real)", () => {
  let s: Scenario;
  const SECRET = "segredo-do-cron-integracao-1234";
  const sent: string[] = [];
  const send = async (e: { endpoint: string }) => { sent.push(e.endpoint); return "sent" as const; };

  beforeAll(async () => {
    s = await createScenario();
    const creds = getLocalCredentials();
    const admin = createClient(creds.url, creds.secretKey);
    // app_private não é exposto pela API: o segredo do job entra por SQL via função de teste ou pelo CLI (ver helper).
    await s.sql(`insert into app_private.job_secrets (name, secret_sha256) values ('vencimentos', '${createHash("sha256").update(SECRET).digest("hex")}') on conflict (name) do update set secret_sha256 = excluded.secret_sha256`);
    void admin;
    await saveSubscription(s.userA.client, s.userA.id, { endpoint: "https://push.example/integ-1", keys: { p256dh: "a".repeat(30), auth: "b".repeat(12) } });
    await saveExpense(s.userA.client, s.userA.id, { workId: s.workA, categoryId: s.categoryA, occurredOn: todayISO(), amountCents: 3000, description: "Vence hoje", paid: false, dueOn: todayISO() });
  });
  afterAll(async () => { await s?.cleanup(); });

  const anon = () => { const c = getLocalCredentials(); return createClient(c.url, c.publishableKey, { auth: { persistSession: false } }); };

  it("avisa uma vez e não repete no mesmo dia", async () => {
    const first = await runDueAlerts(anon() as never, SECRET, send);
    expect(first.sent).toBeGreaterThanOrEqual(1);
    expect(sent).toContain("https://push.example/integ-1");
    const second = await runDueAlerts(anon() as never, SECRET, send);
    expect(second).toEqual({ groups: 0, sent: 0, gone: 0, failed: 0 });
  });

  it("segredo errado é recusado pelo banco", async () => {
    await expect(runDueAlerts(anon() as never, "segredo-errado-1234567890", send)).rejects.toThrow(/claim_due_alerts/);
  });
});
```

O helper `Scenario` talvez não exponha `sql`. Se não expuser, acrescentar em `tests/helpers/scenario.ts` um método `sql(statement: string)` que executa via `supabase db query --local` (ou `psql` na porta do stack efêmero, seguindo o padrão `execFileSync` já usado ali) — é a única forma de gravar em `app_private`, que a API não expõe. Ler o arquivo antes e seguir o estilo.

Run: `npm run test:integration -- cron-vencimentos` — Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src tests
git commit -m "feat: rota do cron de vencimentos com envio Web Push"
```

---

### Task 6: Documentação de operação

**Files:**
- Modify: `docs/operations/deploy.md` (variáveis, cron, SQL do segredo)
- Modify: `docs/operations/environment-record.md` (linha do cron)
- Modify: `.env.example` (se existir; senão a tabela de variáveis em `docs/operations/construlink-deployment.md`)

- [ ] **Step 1:** Acrescentar à tabela de variáveis de `construlink-deployment.md`: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:` do dono), `CRON_SECRET` (runtime servidor).

- [ ] **Step 2:** Em `deploy.md`, nova seção "Alerta de vencimento": gerar chaves (`npx web-push generate-vapid-keys`), gerar o segredo (`openssl rand -hex 32`), gravar o hash no banco **depois da migration** e antes do primeiro disparo:

```sql
insert into app_private.job_secrets (name, secret_sha256)
values ('vencimentos', encode(sha256(convert_to('<CRON_SECRET>', 'UTF8')), 'hex'))
on conflict (name) do update set secret_sha256 = excluded.secret_sha256;
```

e o agendamento no host (trocar a URL se o domínio mudar):

```bash
0 8 * * * curl -fsS -m 60 -X POST -H "Authorization: Bearer $CRON_SECRET" https://construlink.nallon.com.br/api/cron/vencimentos >> /var/log/construlink-cron.log 2>&1
```

O cron do host usa o fuso do servidor; as regras de "hoje" não dependem dele (o banco calcula em São Paulo), mas 08:00 do servidor deve cair de manhã no Brasil.

- [ ] **Step 3: Commit**

```bash
git add docs
git commit -m "docs: operação do alerta de vencimento (variáveis, segredo do job e cron)"
```

---

### Task 7: Gates do PR

- [ ] Run: `npm run lint && npm run typecheck && npm run test:unit && npm run test:db && npm run test:integration && npm run build`
- [ ] Run: `npm run db:types` (sem diferença) e `CONSTRULINK_E2E_CONFIG=valid npm run test:e2e`.
- [ ] Teste manual (aparelho real, só possível em HTTPS): ativar em `/avisos`, rodar o `curl` do cron uma vez com uma despesa vencendo hoje, conferir a notificação e o toque abrindo `/obras/<id>/despesas?situacao=a-pagar`.
- [ ] Abrir o PR; merge por `bash scripts/merge-sem-actions.sh <pr> --banco-conferido`.

---

### Self-Review

- Cobertura: inscrição e preferências (T4), regra de seleção por dia/antecedência/atraso (T2), idempotência diária (T2, T5), limpeza de inscrição morta (T2, T5), operação (T6), 5 itens de Review Focus testados em T2/T5.
- Tipos: `PushEndpoint`, `DueAlertGroup`, `PushPayload`, `PushSender`, `AlertKind` definidos em T3/T5 e usados com os mesmos nomes; colunas `o_*` batem entre SQL (T2) e `ClaimRow` (T5).
- Fora do escopo: e-mail, WhatsApp, horário escolhido pelo usuário, retentativa de aviso perdido, aviso para convidados.
