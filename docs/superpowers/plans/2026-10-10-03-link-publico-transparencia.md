# Link público de transparência Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O dono gera um link `/transparencia/<token>` que mostra a família ou aos sócios um resumo da obra (andamento financeiro, categorias, previsão de término) sem exigir conta, e pode desligar o link a qualquer momento.

**Architecture:** Tabela `work_public_links` (token UUID, o que mostrar, validade) com RLS só do dono. A leitura pública passa por uma única função `public.get_public_summary(p_token uuid) returns jsonb`, `SECURITY DEFINER`, concedida a `anon`: ela agrega os dados no banco e devolve apenas os números e nomes liberados pelos interruptores do link. Token inexistente, apagado ou vencido devolve `null`, e a página responde 404 igual nos três casos. A aplicação não usa `service_role` e `anon` não ganha acesso a nenhuma tabela.

**Tech Stack:** Postgres (migration `20261010020000`), Next.js Server Component fora do grupo `(private)`, Zod 4, Vitest, pgTAP.

**Spec:** pedido do dono (2026-10-10): "Link público de transparência: página resumida para a família ou os sócios". Decisão de desenho: `definer_rpc_anon` (consulta ao Jev).

## Global Constraints

Valem as de [2026-10-10-roadmap-funcionalidades.md](2026-10-10-roadmap-funcionalidades.md). Específicas:

- O resumo público **nunca** inclui: descrição de despesa, fornecedor, observação, fotos de nota, combinados com profissionais, e-mails ou ids de usuário.
- Interruptores do link: `show_totals` (padrão ligado), `show_categories` (ligado), `show_budget` (desligado). Sem `show_budget`, nenhum valor previsto aparece, nem por categoria.
- Quem cria, lista e revoga o link é só o dono. Acompanhante e lançador não veem os links.
- Revogar apaga a linha: um link revogado e um link que nunca existiu são indistinguíveis.
- A página não pode ser indexada nem vazar o link por referer: `robots: noindex, nofollow` e `referrer: no-referrer`.
- `<title>` e metadados da página não contêm o nome da obra.

## Review Focus

1. Token malformado, inexistente, apagado e vencido: mesma resposta 404, mesmo corpo. Teste: pgTAP (função devolve `null`) e integração (Tarefa 4).
2. Link sem `show_budget` em obra que tem orçamento: o JSON não contém a chave `budget` nem `plannedCents` nas categorias. Teste: pgTAP, Tarefa 1.
3. `anon` tenta `select` direto em `work_public_links`, `expenses`, `works`: negado. Teste: pgTAP, Tarefa 1.
4. Dono apaga a obra: os links somem junto (`on delete cascade`) e passam a responder 404. Teste: integração, Tarefa 3.
5. Descrição de despesa com HTML ou texto longo: não aparece na página (a função nem a lê). Teste: pgTAP confere o conjunto exato de chaves.

---

### Task 1: Migration e testes pgTAP

**Files:**
- Create: `supabase/migrations/20261010020000_link_publico.sql`
- Create: `supabase/tests/link_publico.test.sql`
- Modify: `src/types/database.generated.ts` (gerado)

**Interfaces:**
- Produces (SQL): `public.work_public_links(token, work_id, owner_id, title, show_totals, show_categories, show_budget, expires_at, created_at)`; `public.get_public_summary(p_token uuid) returns jsonb`.
- Forma do JSON (chaves opcionais conforme os interruptores): `{ title, workName, status, expectedEndOn, totals?: { spentCents, paidCents, pendingCents }, budget?: { plannedCents }, categories?: [{ name, spentCents, plannedCents? }] }`.

- [ ] **Step 1: Migration**

```sql
-- Link público de transparência. A leitura anônima passa SÓ por get_public_summary: anon não ganha
-- nenhum privilégio em tabela.

create table public.work_public_links (
  token uuid primary key default gen_random_uuid(),
  work_id uuid not null,
  owner_id uuid not null default auth.uid(),
  title text check (title is null or length(btrim(title)) between 1 and 80),
  show_totals boolean not null default true,
  show_categories boolean not null default true,
  show_budget boolean not null default false,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade
);
create index work_public_links_work_idx on public.work_public_links (work_id);
alter table public.work_public_links enable row level security;
create policy work_public_links_owner on public.work_public_links for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
grant select, insert, delete on public.work_public_links to authenticated;

create function public.get_public_summary(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_link public.work_public_links%rowtype;
  v_work public.works%rowtype;
  v_result jsonb;
begin
  select * into v_link from public.work_public_links l
    where l.token = p_token and (l.expires_at is null or l.expires_at > now());
  if not found then return null; end if;
  select * into v_work from public.works w where w.id = v_link.work_id;
  v_result := jsonb_build_object(
    'title', v_link.title, 'workName', v_work.name, 'status', v_work.status, 'expectedEndOn', v_work.expected_end_on);
  if v_link.show_totals then
    v_result := v_result || jsonb_build_object('totals', (
      select jsonb_build_object(
        'spentCents', coalesce(sum(e.amount_cents), 0),
        'paidCents', coalesce(sum(e.amount_cents) filter (where e.paid), 0),
        'pendingCents', coalesce(sum(e.amount_cents) filter (where not e.paid), 0))
      from public.expenses e where e.work_id = v_link.work_id));
  end if;
  if v_link.show_budget then
    v_result := v_result || jsonb_build_object('budget', jsonb_build_object(
      'plannedCents', (select coalesce(sum(b.planned_cents), 0) from public.budget_items b where b.work_id = v_link.work_id)));
  end if;
  if v_link.show_categories then
    v_result := v_result || jsonb_build_object('categories', coalesce((
      select jsonb_agg(
        case when v_link.show_budget
          then jsonb_build_object('name', c.name, 'spentCents', c.spent, 'plannedCents', c.planned)
          else jsonb_build_object('name', c.name, 'spentCents', c.spent) end
        order by c.position)
      from (
        select cat.name, cat.position,
          coalesce((select sum(e.amount_cents) from public.expenses e where e.work_id = cat.work_id and e.category_id = cat.id), 0) as spent,
          coalesce((select b.planned_cents from public.budget_items b where b.work_id = cat.work_id and b.category_id = cat.id), 0) as planned
        from public.categories cat where cat.work_id = v_link.work_id
      ) c
    ), '[]'::jsonb));
  end if;
  return v_result;
end $$;
revoke all on function public.get_public_summary(uuid) from public;
grant execute on function public.get_public_summary(uuid) to anon, authenticated;
```

- [ ] **Step 2: Teste pgTAP**

```sql
-- supabase/tests/link_publico.test.sql
BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('15000000-0000-4000-8000-000000000001', 'dono@link.test'),
  ('15000000-0000-4000-8000-000000000002', 'estranho@link.test');
INSERT INTO public.works (id, owner_id, name, expected_end_on) VALUES
  ('25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000001', 'Casa do lago', '2027-03-01');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('35000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', 'Fundação', 'material', 0);
INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description, counterparty, notes, paid, due_on) VALUES
  ('15000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000001', 10000, 'SEGREDO-DESCRICAO', 'SEGREDO-FORNECEDOR', 'SEGREDO-NOTA', true, NULL),
  ('15000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000001', 3000, 'a prazo', NULL, NULL, false, '2026-12-01');
INSERT INTO public.budget_items (owner_id, work_id, category_id, planned_cents) VALUES
  ('15000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000001', 50000);
INSERT INTO public.work_public_links (token, work_id, owner_id, title, show_budget, expires_at) VALUES
  ('a5000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000001', 'Família', false, NULL),
  ('a5000000-0000-4000-8000-000000000002', '25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000001', 'Sócios', true, NULL),
  ('a5000000-0000-4000-8000-000000000003', '25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000001', 'Vencido', true, now() - interval '1 minute');

SELECT ok(has_function_privilege('anon', 'public.get_public_summary(uuid)', 'execute'), 'anon can execute get_public_summary');
SELECT ok((SELECT p.prosecdef AND p.proconfig @> ARRAY['search_path=""'] FROM pg_proc p WHERE p.oid = 'public.get_public_summary(uuid)'::regprocedure), 'definer with empty search_path');
SELECT ok(NOT has_table_privilege('anon', 'public.work_public_links', 'select'), 'anon cannot select the links table');
SELECT ok(NOT has_table_privilege('anon', 'public.expenses', 'select'), 'anon cannot select expenses');

SET LOCAL ROLE anon;
SELECT is(public.get_public_summary('a5000000-0000-4000-8000-000000000099'), NULL::jsonb, 'unknown token returns null');
SELECT is(public.get_public_summary('a5000000-0000-4000-8000-000000000003'), NULL::jsonb, 'expired token returns null');
SELECT is(
  (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(public.get_public_summary('a5000000-0000-4000-8000-000000000001')) k),
  ARRAY['categories','expectedEndOn','status','title','totals','workName'],
  'family link: exactly these keys, no budget');
SELECT is(public.get_public_summary('a5000000-0000-4000-8000-000000000001') -> 'totals',
  '{"spentCents":13000,"paidCents":10000,"pendingCents":3000}'::jsonb, 'totals');
SELECT is(public.get_public_summary('a5000000-0000-4000-8000-000000000001') -> 'categories',
  '[{"name":"Fundação","spentCents":13000}]'::jsonb, 'categories without planned when budget is off');
SELECT is(public.get_public_summary('a5000000-0000-4000-8000-000000000002') -> 'budget', '{"plannedCents":50000}'::jsonb, 'partners link shows the budget');
SELECT is(public.get_public_summary('a5000000-0000-4000-8000-000000000002') -> 'categories',
  '[{"name":"Fundação","spentCents":13000,"plannedCents":50000}]'::jsonb, 'categories with planned when budget is on');
SELECT ok(public.get_public_summary('a5000000-0000-4000-8000-000000000002')::text NOT LIKE '%SEGREDO%', 'no description, counterparty or notes leak');
SELECT throws_ok($$SELECT * FROM public.work_public_links$$, '42501', NULL, 'anon cannot read links directly');
RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"15000000-0000-4000-8000-000000000002","role":"authenticated"}';
SELECT is((SELECT count(*)::int FROM public.work_public_links), 0, 'a stranger does not see the owner links');
SET LOCAL request.jwt.claims = '{"sub":"15000000-0000-4000-8000-000000000001","role":"authenticated"}';
SELECT is((SELECT count(*)::int FROM public.work_public_links), 3, 'the owner sees his links');

SELECT * FROM finish();
ROLLBACK;
```

- [ ] **Step 3: Rodar**

Run: `npm run db:reset:local && npm run test:db`
Expected: PASS. Se `throws_ok(... '42501' ...)` do `anon` falhar por o erro ser "permission denied" com outro SQLSTATE no ambiente, usar `'42501'` (é o código de privilégio insuficiente; se vier `42P01`, anon não enxerga a tabela — manter a asserção, ajustando o código).

- [ ] **Step 4: Tipos e commit**

Run: `npm run db:types`

```bash
git add supabase src/types/database.generated.ts
git commit -m "feat(banco): link público de transparência (tabela e função de resumo)"
```

---

### Task 2: Forma do resumo e visão

**Files:**
- Create: `src/modules/transparency/summary.ts`, `src/modules/transparency/public-summary-view.tsx`
- Test: `tests/unit/public-summary.test.ts`

**Interfaces:**
- Produces:
  - `publicSummarySchema` (Zod) e `type PublicSummary`
  - `parsePublicSummary(raw: unknown): PublicSummary | null`
  - `percentSpent(spentCents: number, plannedCents: number): number | null` (inteiro 0..∞, `null` sem previsão)
  - componente `PublicSummaryView({ summary }: { summary: PublicSummary })`

- [ ] **Step 1: Teste (falha)**

```ts
// tests/unit/public-summary.test.ts
import { describe, expect, it } from "vitest";
import { parsePublicSummary, percentSpent } from "@/modules/transparency/summary";

describe("parsePublicSummary", () => {
  it("aceita o JSON mínimo e o completo", () => {
    expect(parsePublicSummary({ title: null, workName: "Casa", status: "active", expectedEndOn: null })).not.toBeNull();
    const full = parsePublicSummary({
      title: "Família", workName: "Casa", status: "archived", expectedEndOn: "2027-03-01",
      totals: { spentCents: 13000, paidCents: 10000, pendingCents: 3000 },
      budget: { plannedCents: 50000 },
      categories: [{ name: "Fundação", spentCents: 13000, plannedCents: 50000 }],
    });
    expect(full?.categories?.[0].name).toBe("Fundação");
  });
  it("recusa lixo e null", () => {
    expect(parsePublicSummary(null)).toBeNull();
    expect(parsePublicSummary({ workName: 1 })).toBeNull();
    expect(parsePublicSummary("texto")).toBeNull();
  });
});

describe("percentSpent", () => {
  it("arredonda e não divide por zero", () => {
    expect(percentSpent(13000, 50000)).toBe(26);
    expect(percentSpent(60000, 50000)).toBe(120);
    expect(percentSpent(100, 0)).toBeNull();
  });
});
```

Run: `npx vitest run tests/unit/public-summary.test.ts` — Expected: FAIL.

- [ ] **Step 2: Implementar `summary.ts`**

```ts
import { z } from "zod";

const cents = z.number().int().nonnegative();

export const publicSummarySchema = z.object({
  title: z.string().nullable(),
  workName: z.string().max(200),
  status: z.enum(["active", "archived"]),
  expectedEndOn: z.string().nullable(),
  totals: z.object({ spentCents: cents, paidCents: cents, pendingCents: cents }).optional(),
  budget: z.object({ plannedCents: cents }).optional(),
  categories: z.array(z.object({ name: z.string(), spentCents: cents, plannedCents: cents.optional() })).max(200).optional(),
});
export type PublicSummary = z.infer<typeof publicSummarySchema>;

export function parsePublicSummary(raw: unknown): PublicSummary | null {
  const parsed = publicSummarySchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export const percentSpent = (spentCents: number, plannedCents: number) =>
  plannedCents > 0 ? Math.round((spentCents / plannedCents) * 100) : null;
```

Run o teste. Expected: PASS.

- [ ] **Step 3: `PublicSummaryView`** (Server Component, sem estado). Estrutura, reaproveitando `Badge`, `NumericText`, `Table*` de `@/components/ui` e `formatBRL`/`formatDate` de `@/lib/format` (usar o formatador de data que já existe ali; conferir o nome exportado):
- Cabeçalho: `summary.title ?? "Acompanhamento da obra"` em `h1`, `workName` em `p`, selo "Obra arquivada" quando `status === "archived"`, "Previsão de término: dd/mm/aaaa" quando houver.
- Se `totals`: três números "Gasto total", "Pago", "A pagar". Se `budget`: "Previsto" e `<progress>` com `percentSpent(totals.spentCents, budget.plannedCents)` (só se `totals` e o percentual não for `null`).
- Se `categories`: tabela "Gasto por categoria" (coluna "Previsto" só quando `plannedCents` existir).
- Rodapé: "Resumo somente leitura, atualizado em tempo real. Para sua segurança, descrições, fornecedores e notas fiscais não aparecem aqui."

- [ ] **Step 4: Commit**

```bash
git add src/modules/transparency tests/unit/public-summary.test.ts
git commit -m "feat: forma e visão do resumo público"
```

---

### Task 3: Serviço e Server Actions do dono

**Files:**
- Create: `src/modules/transparency/schemas.ts`, `service.ts`, `actions.ts`
- Test: `tests/integration/public-links.test.ts`

**Interfaces:**
- Produces:
  - `publicLinkInputSchema`: `{ workId: uuid, title: string(1..80) | "" , showTotals: boolean, showCategories: boolean, showBudget: boolean, expiresInDays: 0 | 7 | 30 | 90 }` (`0` = sem validade)
  - `interface PublicLink { token: string; title: string | null; showTotals: boolean; showCategories: boolean; showBudget: boolean; expiresAt: string | null }`
  - `createPublicLink(db, input): Promise<ServiceResult<{ token: string }>>`, `listPublicLinks(db, workId): Promise<ServiceResult<PublicLink[]>>`, `revokePublicLink(db, token): Promise<ServiceResult>`, `loadPublicSummary(db, token): Promise<PublicSummary | null>`
  - `publicLinkPath(token): string` → `/transparencia/<token>`
  - Server Actions `createPublicLinkAction`, `revokePublicLinkAction`

- [ ] **Step 1: Schemas**

```ts
import { z } from "zod";

export const publicLinkInputSchema = z.object({
  workId: z.uuid(),
  title: z.string().trim().max(80).transform((t) => t || null),
  showTotals: z.boolean(),
  showCategories: z.boolean(),
  showBudget: z.boolean(),
  expiresInDays: z.union([z.literal(0), z.literal(7), z.literal(30), z.literal(90)]),
}).refine((v) => v.showTotals || v.showCategories || v.showBudget, { message: "Escolha pelo menos uma informação para mostrar." });
export type PublicLinkInput = z.infer<typeof publicLinkInputSchema>;
```

(`showBudget` sozinho é aceito: mostra o previsto; a visão trata `budget` sem `totals`.)

- [ ] **Step 2: Serviço**

```ts
import { z } from "zod";
import { fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";
import { READ_ONLY_ERROR } from "@/modules/sharing/invite";
import { publicLinkInputSchema } from "./schemas";
import { parsePublicSummary, type PublicSummary } from "./summary";

export interface PublicLink {
  token: string; title: string | null;
  showTotals: boolean; showCategories: boolean; showBudget: boolean; expiresAt: string | null;
}

export const publicLinkPath = (token: string) => `/transparencia/${token}`;

export async function createPublicLink(db: Db, input: unknown): Promise<ServiceResult<{ token: string }>> {
  const parsed = publicLinkInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Dados inválidos");
  const v = parsed.data;
  const expiresAt = v.expiresInDays ? new Date(Date.now() + v.expiresInDays * 86_400_000).toISOString() : null;
  // owner_id vem de auth.uid(); a FK (work_id, owner_id) recusa obra que não é do usuário.
  const res = await db.from("work_public_links")
    .insert({ work_id: v.workId, title: v.title, show_totals: v.showTotals, show_categories: v.showCategories, show_budget: v.showBudget, expires_at: expiresAt })
    .select("token").single();
  if (res.error) return fail(res.error.code === "23503" || res.error.code === "42501" ? READ_ONLY_ERROR : GENERIC_ERROR);
  return { ok: true, data: { token: res.data.token } };
}

export async function listPublicLinks(db: Db, workId: unknown): Promise<ServiceResult<PublicLink[]>> {
  const id = z.uuid().safeParse(workId);
  if (!id.success) return fail("Obra inválida.");
  const res = await db.from("work_public_links")
    .select("token, title, show_totals, show_categories, show_budget, expires_at")
    .eq("work_id", id.data).order("created_at", { ascending: false });
  if (res.error) return fail("Não foi possível carregar os links.");
  const now = Date.now();
  return {
    ok: true,
    data: res.data
      .filter((r) => !r.expires_at || Date.parse(r.expires_at) > now)
      .map((r) => ({ token: r.token, title: r.title, showTotals: r.show_totals, showCategories: r.show_categories, showBudget: r.show_budget, expiresAt: r.expires_at })),
  };
}

export async function revokePublicLink(db: Db, token: unknown): Promise<ServiceResult> {
  const id = z.uuid().safeParse(token);
  if (!id.success) return fail("Link inválido.");
  const res = await db.from("work_public_links").delete().eq("token", id.data).select("token");
  if (res.error || res.data.length === 0) return fail("Não foi possível desligar o link. Tente de novo.");
  return { ok: true, data: undefined };
}

/** null para qualquer caso sem resumo (token malformado, inexistente, apagado, vencido ou erro): a página responde 404 igual. */
export async function loadPublicSummary(db: Db, token: unknown): Promise<PublicSummary | null> {
  const id = z.uuid().safeParse(token);
  if (!id.success) return null;
  const res = await db.rpc("get_public_summary", { p_token: id.data });
  return res.error ? null : parsePublicSummary(res.data);
}
```

- [ ] **Step 3: Actions** — mesmo padrão de `sharing/actions.ts`: `createPublicLinkAction` lê `workId`, `title`, `showTotals` (`formText(...) === "on"`), `showCategories`, `showBudget`, `expiresInDays` (`Number(...)`), chama o serviço, `revalidatePath(`/obras/${workId}`)` e devolve `{ success: "Link criado", id: token }`; `revokePublicLinkAction` lê `token` e `workId`. Ambas começam por `getSession()` e `NOT_SIGNED_IN`.

- [ ] **Step 4: Teste de integração**

```ts
// tests/integration/public-links.test.ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { createScenario, getLocalCredentials, type Scenario } from "../helpers/scenario";
import { createPublicLink, listPublicLinks, loadPublicSummary, revokePublicLink } from "@/modules/transparency/service";

describe("link público de transparência", () => {
  let s: Scenario;
  beforeAll(async () => { s = await createScenario(); });
  afterAll(async () => { await s?.cleanup(); });
  const anon = () => { const c = getLocalCredentials(); return createClient(c.url, c.publishableKey, { auth: { persistSession: false } }); };
  const input = (workId: string) => ({ workId, title: "Família", showTotals: true, showCategories: true, showBudget: false, expiresInDays: 30 as const });

  it("dono cria; anônimo lê o resumo; revogado vira null", async () => {
    const created = await createPublicLink(s.userA.client, input(s.workA));
    if (!created.ok) throw new Error(created.error);
    const summary = await loadPublicSummary(anon() as never, created.data.token);
    expect(summary).toMatchObject({ title: "Família", status: "active" });
    expect(summary?.budget).toBeUndefined();
    expect((await revokePublicLink(s.userA.client, created.data.token)).ok).toBe(true);
    expect(await loadPublicSummary(anon() as never, created.data.token)).toBeNull();
  });

  it("outro usuário não cria link para a obra alheia nem lista os links do dono", async () => {
    const denied = await createPublicLink(s.userB.client, input(s.workA));
    expect(denied.ok).toBe(false);
    const own = await createPublicLink(s.userA.client, input(s.workA));
    expect(own.ok).toBe(true);
    const listed = await listPublicLinks(s.userB.client, s.workA);
    expect(listed.ok && listed.data).toEqual([]);
  });

  it("token malformado e inexistente dão null", async () => {
    expect(await loadPublicSummary(anon() as never, "não-é-uuid")).toBeNull();
    expect(await loadPublicSummary(anon() as never, crypto.randomUUID())).toBeNull();
  });

  it("escolher nada para mostrar é recusado", async () => {
    const r = await createPublicLink(s.userA.client, { ...input(s.workA), showTotals: false, showCategories: false, showBudget: false });
    expect(r.ok).toBe(false);
  });
});
```

Run: `npm run test:integration -- public-links` — Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/modules/transparency tests/integration/public-links.test.ts
git commit -m "feat: serviço e ações do link público"
```

---

### Task 4: Página pública

**Files:**
- Create: `src/lib/supabase/anon.ts` (se o plano 02 ainda não o criou; conteúdo na Tarefa 5 do plano 02)
- Create: `src/app/transparencia/[token]/page.tsx`
- Create: `src/app/transparencia/layout.tsx` (opcional: só se o layout raiz impuser elementos do app privado; ler `src/app/layout.tsx` antes)
- Test: `tests/e2e/transparency.spec.ts`

**Interfaces:**
- Consumes: `loadPublicSummary`, `PublicSummaryView`, `createAnonClient`.

- [ ] **Step 1: Página**

Ler `node_modules/next/dist/docs/` sobre `generateMetadata`/`metadata`, `notFound` e `dynamic` antes de escrever.

```tsx
import { notFound } from "next/navigation";
import { createAnonClient } from "@/lib/supabase/anon";
import { PublicSummaryView } from "@/modules/transparency/public-summary-view";
import { loadPublicSummary } from "@/modules/transparency/service";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Acompanhamento da obra",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export default async function PublicSummaryPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const summary = await loadPublicSummary(createAnonClient(), token);
  if (!summary) notFound();
  return (
    <main className="mx-auto grid max-w-3xl gap-6 px-4 py-8" id="main-content">
      <PublicSummaryView summary={summary} />
    </main>
  );
}
```

- [ ] **Step 2: E2E** — seguir o padrão de `tests/e2e/*.spec.ts` existente (autenticação e semeadura): o dono cria o link pela API/serviço, o teste abre `/transparencia/<token>` em um contexto **sem sessão** e confere o título, que "Gasto total" aparece, que o texto de uma descrição de despesa semeada **não** aparece, e que `/transparencia/00000000-0000-4000-8000-000000000000` mostra a página 404.

Run: `CONSTRULINK_E2E_CONFIG=valid npm run test:e2e -- transparency` — Expected: PASS.

- [ ] **Step 3: Headers** — conferir em `next.config.ts` que os cabeçalhos globais de segurança se aplicam à nova rota (CSP vem do `proxy`, que roda para esta rota porque o matcher cobre toda página). Adicionar `Cache-Control: no-store` à rota via `headers()` do `next.config.ts` só se o Next não o aplicar por `force-dynamic`; verificar com `curl -I` no `npm run start` local.

- [ ] **Step 4: Commit**

```bash
git add src tests
git commit -m "feat: página pública de transparência"
```

---

### Task 5: Gestão do link na tela da obra

**Files:**
- Create: `src/modules/transparency/public-link-settings.tsx` (`"use client"`)
- Modify: `src/modules/works/work-settings.tsx` (renderizar o bloco novo, só dono)
- Modify: `src/app/(private)/obras/[workId]/page.tsx` (carregar `listPublicLinks` junto dos convites, só se `isOwner`)

**Interfaces:**
- Consumes: `PublicLink`, actions da Tarefa 3, `publicLinkPath`.

- [ ] **Step 1:** Ler `src/modules/sharing/share-settings.tsx` e copiar o padrão (estado com `useActionState`, botão de copiar usando `navigator.clipboard` e a origem do navegador, confirmação antes de revogar com `ConfirmDialog`).

- [ ] **Step 2:** Formulário "Criar link para a família ou sócios": campo `title` (placeholder "Ex.: Família"), três checkboxes (`showTotals` marcado, `showCategories` marcado, `showBudget` desmarcado, com a legenda "Mostra o valor previsto de cada categoria"), `<select name="expiresInDays">` com Sem validade (0), 7, 30, 90 dias. Lista dos links ativos: título, o que mostra, validade, botões "Copiar link" e "Desligar".

- [ ] **Step 3:** Aviso fixo acima do formulário: "Quem tiver o link vê o resumo sem entrar na conta. Desligue o link quando não precisar mais."

- [ ] **Step 4:** `npm run lint && npm run typecheck`; abrir `/obras/<id>` como dono no navegador (`npm run dev`), criar um link, abri-lo em janela anônima, desligar e recarregar (deve dar 404).

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "feat: gestão do link público na tela da obra"
```

---

### Task 6: Gates do PR

- [ ] Run: `npm run lint && npm run typecheck && npm run test:unit && npm run test:db && npm run test:integration && npm run build`
- [ ] Run: `npm run db:types` (sem diferença) e `CONSTRULINK_E2E_CONFIG=valid npm run test:e2e`.
- [ ] PR e `bash scripts/merge-sem-actions.sh <pr> --banco-conferido`.

---

### Self-Review

- Cobertura do pedido: link público (T1, T4), "resumido para família ou sócios" (interruptores T1/T5), controle e revogação pelo dono (T3, T5).
- Tipos: chaves do JSON da função (T1) batem com `publicSummarySchema` (T2); `PublicLink` e `publicLinkPath` de T3 usados em T5.
- O plano 04 acrescenta `show_progress` e `progress` ao link (andamento do diário de obra) em sua última tarefa, com `create or replace function`.
- Fora do escopo: senha no link, contador de acessos, domínio próprio, fotos da obra no link público.
