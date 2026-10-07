# Simplificação — Fase 1 (Base) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir o esquema SQL contábil por uma baseline simples (obras, categorias, despesas, orçamento, comprovantes) e entregar a camada de serviço + server actions de `works` e `expenses`, tudo coberto por testes.

**Architecture:** Uma migração baseline com RLS por `owner_id`, FKs compostas para impedir referência cruzada entre donos/obras (sem triggers nem `SECURITY DEFINER`). Regras de negócio ficam em `service.ts` por módulo, funções puras sobre um `SupabaseClient` (testáveis em integração com clientes reais); `actions.ts` só valida FormData com Zod, chama o serviço e revalida cache.

**Tech Stack:** Supabase Postgres 17 + pgTAP, Next.js 16 Server Actions, Zod 4.6.5, Vitest 5, `@supabase/supabase-js` 2.117.2.

**Spec:** `docs/superpowers/specs/2026-10-07-simplificacao-uso-pessoal-design.md` (seções 3, 4, 7, 8, 9 e fase 1 da seção 10).

**Escopo deste plano:** só a Fase 1. Fases 2 (telas), 3 (scanner/comprovantes), 4 (limpeza) e 5 (produção) ganham plano próprio depois que a Fase 1 estiver verde, porque dependem das assinaturas reais produzidas aqui. Decisão da seção 10 do spec: **Fases 1 e 2 vão no mesmo PR** (o build fica quebrado entre elas). Esta fase é commitada na branch atual; o PR só abre depois da Fase 2.

## Global Constraints

- Valores monetários em centavos, `bigint` no banco.
- Identificadores `uuid`; timestamps `timestamptz` com `created_at` e `updated_at` (trigger genérico `set_updated_at`).
- Todas as tabelas em `public`, RLS habilitada, política única por tabela: `owner_id = auth.uid()`.
- Sem funções `SECURITY DEFINER`, sem schema `app_private`, sem triggers de regra de negócio.
- Views de totais com `security_invoker = true`.
- Bucket `receipts` privado; política de Storage limita ao prefixo `owner_id` do usuário.
- Toda action valida entrada com Zod antes de qualquer query ou mutação.
- `deleteCategory` falha com "Categoria tem despesas"; criar categoria duplicada falha com "Categoria já existe".
- `deleteWork` exige obra sem despesas; caso contrário arquivar.
- Categorias padrão: Materiais (material), Mão de obra (labor), Serviços (other), Documentação (other), Outros (other).
- Migração baseline: `supabase/migrations/20261007000000_baseline_simples.sql` (as 60 antigas são apagadas).
- `supabase/config.toml` tem `auto_expose_new_tables = false`: toda tabela/view precisa de `grant` explícito a `authenticated`.
- Stack travada: Node 24.x, TypeScript strict, mensagens ao usuário em português.

## Review Focus

- Valor `0`, negativo, fracionário ou acima do teto em `amountCents`: rejeitar com mensagem no campo (T4).
- Data inexistente (`2026-02-30`) ou formato errado em `occurredOn`: rejeitar (T4).
- Descrição só com espaços: rejeitar, após `trim` (T4).
- Despesa com `categoryId` de outra obra ou de outro usuário: o banco rejeita pela FK composta (T1, T7).
- Usuário B enxergando, editando ou apagando obra/despesa do usuário A: RLS nega (T1, T6, T7).
- Mês sem despesa no gráfico de 12 meses: aparece com zero, na ordem cronológica (T5).
- Excluir obra com despesas: erro claro, obra intacta (T6).
- Falha ao criar categorias padrão: obra não fica órfã (T6).

---

## File Structure

| Arquivo | Responsabilidade |
| --- | --- |
| `supabase/migrations/20261007000000_baseline_simples.sql` | Esquema inteiro: tabelas, índices, RLS, grants, views, bucket e políticas de Storage. |
| `supabase/seed.sql` | Usuário de teste e obra de exemplo (dev local/E2E). |
| `supabase/tests/baseline.test.sql` | pgTAP: RLS, FKs compostas, bucket, views. |
| `src/types/database.generated.ts` | Regenerado por `npm run db:types`. |
| `tests/helpers/scenario.ts` | Reescrito: dois usuários + duas obras, cleanup por cascade. |
| `src/modules/shared/result.ts` | Tipo `ServiceResult` e tradutor de erro Postgres. |
| `src/modules/expenses/schema.ts` | Schemas Zod de despesa, categoria e orçamento. |
| `src/modules/expenses/totals.ts` | `monthSeries`: 12 meses com zeros. |
| `src/modules/expenses/service.ts` | `saveExpense`, `deleteExpense`, `saveCategory`, `deleteCategory`, `saveBudgetItem`. |
| `src/modules/expenses/actions.ts` | Server actions finas sobre o serviço. |
| `src/modules/works/service.ts` | `createWork`, `updateWork`, `archiveWork`, `unarchiveWork`, `deleteWork`. |
| `src/modules/works/work-schema.ts` | `workInputSchema` (arquivo novo; o `schema.ts` antigo fica até a Fase 4). |
| `tests/unit/expenses-schema.test.ts`, `tests/unit/expenses-totals.test.ts` | Unitários. |
| `tests/integration/works-service.test.ts`, `tests/integration/expenses-service.test.ts` | Integração. |

O `src/modules/works/actions.ts` antigo e os módulos antigos **não são tocados** nesta fase; as actions novas de `works` entram na Fase 2 junto com as telas.

---

### Task 1: Baseline SQL e testes pgTAP

**Files:**
- Delete: `supabase/migrations/*.sql` (60 arquivos), `supabase/tests/*.test.sql` (todos os antigos)
- Create: `supabase/migrations/20261007000000_baseline_simples.sql`
- Test: `supabase/tests/baseline.test.sql`

**Interfaces:**
- Produces: tabelas `works`, `categories`, `expenses`, `budget_items`, `receipts`; views `work_category_totals(work_id, category_id, name, kind, position, spent_cents, planned_cents)` e `work_month_totals(work_id, month, spent_cents, expense_count)`; bucket `receipts`.

- [ ] **Step 1: Remover migrações e testes pgTAP antigos**

```bash
git rm supabase/migrations/*.sql supabase/tests/*.test.sql
```

- [ ] **Step 2: Escrever o teste pgTAP (falha: tabelas não existem)**

Criar `supabase/tests/baseline.test.sql`:

```sql
BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('11000000-0000-4000-8000-000000000001', 'a@construlink.test'),
  ('11000000-0000-4000-8000-000000000002', 'b@construlink.test');

INSERT INTO public.works (id, owner_id, name) VALUES
  ('21000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000001', 'Obra A'),
  ('21000000-0000-4000-8000-000000000002', '11000000-0000-4000-8000-000000000002', 'Obra B');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('31000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000001', 'Materiais', 'material', 0),
  ('31000000-0000-4000-8000-000000000002', '11000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000001', 'Outros', 'other', 1),
  ('31000000-0000-4000-8000-000000000003', '11000000-0000-4000-8000-000000000002', '21000000-0000-4000-8000-000000000002', 'Materiais', 'material', 0);
INSERT INTO public.expenses (id, owner_id, work_id, category_id, occurred_on, amount_cents, description) VALUES
  ('41000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000001', '2026-09-10', 10000, 'Cimento'),
  ('41000000-0000-4000-8000-000000000002', '11000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000001', '2026-09-20', 5000, 'Areia'),
  ('41000000-0000-4000-8000-000000000003', '11000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000002', '2026-10-01', 2500, 'Taxa');
INSERT INTO public.budget_items (owner_id, work_id, category_id, planned_cents) VALUES
  ('11000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000001', 40000);

-- RLS habilitada em todas as tabelas
SELECT is((SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity), 0, 'every public table has RLS enabled');

-- views de totais, como dono A
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '11000000-0000-4000-8000-000000000001';

SELECT is((SELECT spent_cents FROM public.work_category_totals WHERE category_id = '31000000-0000-4000-8000-000000000001'), 15000::bigint, 'category spent sums expenses');
SELECT is((SELECT planned_cents FROM public.work_category_totals WHERE category_id = '31000000-0000-4000-8000-000000000001'), 40000::bigint, 'category planned comes from budget item');
SELECT is((SELECT planned_cents FROM public.work_category_totals WHERE category_id = '31000000-0000-4000-8000-000000000002'), 0::bigint, 'category without budget item has planned 0');
SELECT is((SELECT spent_cents FROM public.work_month_totals WHERE month = '2026-09-01'), 15000::bigint, 'month total for September');
SELECT is((SELECT count(*)::int FROM public.work_month_totals), 2, 'one row per month with expenses');

-- isolamento: A não vê B
SELECT is((SELECT count(*)::int FROM public.works), 1, 'owner sees only own works');
SELECT is((SELECT count(*)::int FROM public.work_category_totals WHERE work_id = '21000000-0000-4000-8000-000000000002'), 0, 'owner does not see other totals');

-- A não pode gravar em obra de B (with check)
SELECT throws_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, occurred_on, amount_cents, description)
  VALUES ('11000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000002', '31000000-0000-4000-8000-000000000003', '2026-10-01', 100, 'x')$$,
  '23503', NULL, 'cannot insert expense into another owner work');

-- FK composta: categoria de outra obra
INSERT INTO public.works (id, owner_id, name) VALUES ('21000000-0000-4000-8000-000000000009', '11000000-0000-4000-8000-000000000001', 'Obra A2');
SELECT throws_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, occurred_on, amount_cents, description)
  VALUES ('11000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000009', '31000000-0000-4000-8000-000000000001', '2026-10-01', 100, 'x')$$,
  '23503', NULL, 'expense category must belong to the same work');

-- checks
SELECT throws_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, occurred_on, amount_cents, description)
  VALUES ('11000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000001', '2026-10-01', 0, 'x')$$,
  '23514', NULL, 'amount must be positive');
SELECT throws_ok($$INSERT INTO public.categories (owner_id, work_id, name, kind, position)
  VALUES ('11000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000001', 'Materiais', 'material', 9)$$,
  '23505', NULL, 'category name unique per work');
SELECT throws_ok($$DELETE FROM public.categories WHERE id = '31000000-0000-4000-8000-000000000001'$$,
  '23503', NULL, 'category with expenses cannot be deleted');

-- A não consegue apagar nem alterar linha de B (RLS filtra, 0 linhas)
SELECT is((WITH d AS (DELETE FROM public.works WHERE id = '21000000-0000-4000-8000-000000000002' RETURNING 1) SELECT count(*)::int FROM d), 0, 'cannot delete other owner work');

RESET ROLE;

-- Storage
SELECT is((SELECT public FROM storage.buckets WHERE id = 'receipts'), false, 'receipts bucket is private');
SELECT is((SELECT count(*)::int FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname LIKE 'receipts_%'), 4, 'receipts has select/insert/update/delete policies');

-- cascade: apagar obra remove filhos
DELETE FROM public.expenses WHERE work_id = '21000000-0000-4000-8000-000000000001';
DELETE FROM public.works WHERE id = '21000000-0000-4000-8000-000000000001';
SELECT is((SELECT count(*)::int FROM public.categories WHERE work_id = '21000000-0000-4000-8000-000000000001'), 0, 'work delete cascades to categories');

SELECT * FROM finish();
ROLLBACK;
```

- [ ] **Step 3: Criar a baseline**

Criar `supabase/migrations/20261007000000_baseline_simples.sql`:

```sql
-- Construlink simples: controle pessoal de gastos de obra.

create function public.set_updated_at() returns trigger
language plpgsql set search_path = ''
as $$ begin new.updated_at = now(); return new; end $$;

create table public.works (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 80),
  kind text not null check (kind in ('material', 'labor', 'other')),
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  unique (work_id, name),
  unique (id, work_id),
  unique (id, owner_id)
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  category_id uuid not null,
  occurred_on date not null default current_date,
  amount_cents bigint not null check (amount_cents > 0),
  description text not null check (length(btrim(description)) between 1 and 200),
  counterparty text check (counterparty is null or length(counterparty) <= 150),
  notes text check (notes is null or length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  foreign key (category_id, work_id) references public.categories (id, work_id) on delete restrict,
  unique (id, owner_id)
);
create index expenses_work_date_idx on public.expenses (work_id, occurred_on desc);
create index expenses_work_category_idx on public.expenses (work_id, category_id);

create table public.budget_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  category_id uuid not null,
  planned_cents bigint not null check (planned_cents >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  foreign key (category_id, work_id) references public.categories (id, work_id) on delete cascade,
  unique (work_id, category_id)
);

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  expense_id uuid not null,
  storage_path text not null,
  mime_type text not null,
  size_bytes int not null check (size_bytes > 0),
  created_at timestamptz not null default now(),
  foreign key (expense_id, owner_id) references public.expenses (id, owner_id) on delete cascade
);
create index receipts_expense_idx on public.receipts (expense_id);

do $$
declare t text;
begin
  foreach t in array array['works', 'categories', 'expenses', 'budget_items', 'receipts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', t || '_owner', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
  foreach t in array array['works', 'categories', 'expenses', 'budget_items'] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated_at', t);
  end loop;
end $$;

create view public.work_category_totals with (security_invoker = true) as
select c.work_id, c.id as category_id, c.name, c.kind, c.position,
  coalesce((select sum(e.amount_cents) from public.expenses e where e.category_id = c.id), 0)::bigint as spent_cents,
  coalesce((select b.planned_cents from public.budget_items b where b.category_id = c.id), 0)::bigint as planned_cents
from public.categories c;

create view public.work_month_totals with (security_invoker = true) as
select work_id, date_trunc('month', occurred_on)::date as month,
  sum(amount_cents)::bigint as spent_cents, count(*)::int as expense_count
from public.expenses
group by work_id, date_trunc('month', occurred_on);

grant select on public.work_category_totals, public.work_month_totals to authenticated;

insert into storage.buckets (id, name, public) values ('receipts', 'receipts', false);

create policy receipts_select on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy receipts_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy receipts_update on storage.objects for update to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy receipts_delete on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
```

Nota: `owner_id` de `works` tem `default auth.uid()`; nas demais tabelas o serviço envia `owner_id` explicitamente.

- [ ] **Step 4: Recriar o banco local e rodar pgTAP**

Pré-requisito: Docker + `npx supabase start --workdir .` já rodando (portas 563xx).

Run: `npm run db:reset:local && npm run test:db`
Expected: PASS (todos os `ok` de `baseline.test.sql`). Se `throws_ok` com `23503` falhar no insert em obra de B, o erro real pode ser `42501` (RLS `with check`); ajustar o código esperado para o que o Postgres devolver e manter a asserção.

- [ ] **Step 5: Commit**

```bash
git add supabase
git commit -m "feat(db): baseline simples com RLS por dono, FKs compostas e views de totais"
```

---

### Task 2: Seed e tipos gerados

**Files:**
- Create: `supabase/seed.sql`
- Modify: `supabase/config.toml` (`[db.seed] enabled = true`)
- Modify: `src/types/database.generated.ts` (gerado)

**Interfaces:**
- Produces: `Database` type em `src/types/database.generated.ts` com as 5 tabelas e 2 views; usuário `dev@construlink.test` (senha só no seed, nunca no chat) e obra "Obra de exemplo" com 5 categorias e 2 despesas.

- [ ] **Step 1: Escrever `supabase/seed.sql`**

```sql
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'dev@construlink.test', crypt('dev-local-only-123', gen_salt('bf')), now(), now(), now(),
  '{"provider":"email","providers":["email"]}', '{}');

insert into public.works (id, owner_id, name) values
  ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000d1', 'Obra de exemplo');

insert into public.categories (id, owner_id, work_id, name, kind, position) values
  ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000e1', 'Materiais', 'material', 0),
  ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000e1', 'Mão de obra', 'labor', 1),
  ('00000000-0000-4000-8000-0000000000c3', '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000e1', 'Serviços', 'other', 2),
  ('00000000-0000-4000-8000-0000000000c4', '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000e1', 'Documentação', 'other', 3),
  ('00000000-0000-4000-8000-0000000000c5', '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000e1', 'Outros', 'other', 4);

insert into public.expenses (owner_id, work_id, category_id, occurred_on, amount_cents, description, counterparty) values
  ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000c1', current_date - 10, 125000, 'Cimento e areia', 'Depósito Central'),
  ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000c2', current_date - 3, 80000, 'Diária de pedreiro', 'João');
```

- [ ] **Step 2: Habilitar o seed em `supabase/config.toml`**

Trocar `[db.seed] enabled = false` por `enabled = true`.

- [ ] **Step 3: Recriar banco e regenerar tipos**

Run: `npm run db:reset:local && npm run db:types`
Expected: reset sem erro; `src/types/database.generated.ts` contém `work_category_totals` e `receipts`.

- [ ] **Step 4: Conferir que pgTAP continua verde com o seed carregado**

Run: `npm run test:db`
Expected: PASS (o teste usa UUIDs próprios e faz ROLLBACK).

- [ ] **Step 5: Commit**

```bash
git add supabase/seed.sql supabase/config.toml src/types/database.generated.ts
git commit -m "feat(db): seed de desenvolvimento e tipos gerados da baseline"
```

---

### Task 3: Helper de cenário de integração

**Files:**
- Modify (reescrever): `tests/helpers/scenario.ts`
- Delete: `tests/helpers/local-cleanup.ts`, `tests/helpers/local-document-verifier.ts`, `tests/helpers/professional-cleanup.ts`, `tests/integration/*.test.ts` (todos os antigos; miram tabelas que não existem mais)

**Interfaces:**
- Produces: `createScenario(): Promise<Scenario>` com `Scenario = { userA, userB, workA, workB, categoryA, categoryB, cleanup }`, onde `userX = { id: string; client: SupabaseClient<Database> }`, `workX`/`categoryX` são `string` (uuid; `categoryX` é a categoria "Materiais" da obra X).

- [ ] **Step 1: Apagar helpers e testes de integração antigos**

```bash
git rm tests/helpers/local-cleanup.ts tests/helpers/local-document-verifier.ts tests/helpers/professional-cleanup.ts tests/integration/*.test.ts
```

- [ ] **Step 2: Reescrever `tests/helpers/scenario.ts`**

Manter as funções `parseStatusEnvironment`, `getLocalCredentials` e `createAuthenticatedUser` do arquivo atual (linhas 1–38 e 51–119, só trocando o tipo de `client` para `SupabaseClient<Database>` com `import type { Database } from "@/types/database.generated"`). Remover `deleteLocalDocumentMetadata`, `registerDocument`, `registerStorageObject`, `confirmDocumentFixture`. Substituir `Scenario` e `createScenario` por:

```ts
export interface Scenario {
  userA: TestUser;
  userB: TestUser;
  workA: string;
  workB: string;
  categoryA: string;
  categoryB: string;
  cleanup: () => Promise<void>;
}

export async function createScenario(): Promise<Scenario> {
  const credentials = getLocalCredentials();
  const admin = createClient(credentials.url, credentials.secretKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  const userIds: string[] = [];

  async function seed(user: TestUser, label: string) {
    const work = await user.client.from("works").insert({ owner_id: user.id, name: `Obra ${label} ${randomUUID()}` }).select("id").single();
    if (work.error) throw work.error;
    const category = await user.client
      .from("categories")
      .insert({ owner_id: user.id, work_id: work.data.id, name: "Materiais", kind: "material", position: 0 })
      .select("id")
      .single();
    if (category.error) throw category.error;
    return { workId: work.data.id, categoryId: category.data.id };
  }

  try {
    const userA = await createAuthenticatedUser(admin, credentials.url, credentials.publishableKey);
    userIds.push(userA.id);
    const userB = await createAuthenticatedUser(admin, credentials.url, credentials.publishableKey);
    userIds.push(userB.id);
    const a = await seed(userA, "A");
    const b = await seed(userB, "B");
    return {
      userA,
      userB,
      workA: a.workId,
      workB: b.workId,
      categoryA: a.categoryId,
      categoryB: b.categoryId,
      cleanup: async () => {
        for (const id of userIds) await admin.auth.admin.deleteUser(id); // cascade apaga obras e filhos
      },
    };
  } catch (error) {
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
    throw error;
  }
}
```

Apagar também o bloco `cleanup` antigo que removia `work-documents` e `works` por admin (substituído acima). `createAuthenticatedUser` passa a devolver `client` tipado com `Database`.

- [ ] **Step 3: Typecheck só do helper**

Run: `npx tsc --noEmit -p . 2>&1 | grep tests/helpers`
Expected: nenhuma linha (erros em `src/` antigo são esperados nesta fase e ignorados).

- [ ] **Step 4: Commit**

```bash
git add tests
git commit -m "test: scenario de integração para a baseline simples"
```

---

### Task 4: Schemas Zod de despesas, categorias e orçamento

**Files:**
- Create: `src/modules/expenses/schema.ts`
- Create: `src/modules/works/work-schema.ts`
- Test: `tests/unit/expenses-schema.test.ts`

**Interfaces:**
- Produces:
  - `expenseInputSchema`: `{ id?: string; workId: string; categoryId: string; occurredOn: string; amountCents: number; description: string; counterparty?: string; notes?: string }`
  - `categoryInputSchema`: `{ id?: string; workId: string; name: string; kind: "material" | "labor" | "other" }`
  - `budgetItemInputSchema`: `{ workId: string; categoryId: string; plannedCents: number }`
  - `workInputSchema`: `{ name: string }`
  - `export const MAX_AMOUNT_CENTS = 100_000_000_000` (R$ 1 bilhão)
  - tipos `ExpenseInput`, `CategoryInput`, `BudgetItemInput`, `WorkInput`.

- [ ] **Step 1: Escrever o teste**

```ts
import { describe, expect, it } from "vitest";
import { budgetItemInputSchema, categoryInputSchema, expenseInputSchema, MAX_AMOUNT_CENTS } from "@/modules/expenses/schema";
import { workInputSchema } from "@/modules/works/work-schema";

const uuid = "11111111-1111-4111-8111-111111111111";
const valid = { workId: uuid, categoryId: uuid, occurredOn: "2026-10-07", amountCents: 1500, description: "Cimento" };

describe("expenseInputSchema", () => {
  it("accepts a minimal valid expense", () => {
    expect(expenseInputSchema.safeParse(valid).success).toBe(true);
  });
  it.each([0, -1, 1.5, MAX_AMOUNT_CENTS + 1])("rejects amount %s", (amountCents) => {
    expect(expenseInputSchema.safeParse({ ...valid, amountCents }).success).toBe(false);
  });
  it.each(["2026-02-30", "07/10/2026", "", "2026-13-01"])("rejects date %s", (occurredOn) => {
    expect(expenseInputSchema.safeParse({ ...valid, occurredOn }).success).toBe(false);
  });
  it("rejects whitespace-only description and trims valid ones", () => {
    expect(expenseInputSchema.safeParse({ ...valid, description: "   " }).success).toBe(false);
    expect(expenseInputSchema.parse({ ...valid, description: "  Areia  " }).description).toBe("Areia");
  });
  it("rejects over-long fields", () => {
    expect(expenseInputSchema.safeParse({ ...valid, description: "a".repeat(201) }).success).toBe(false);
    expect(expenseInputSchema.safeParse({ ...valid, counterparty: "a".repeat(151) }).success).toBe(false);
    expect(expenseInputSchema.safeParse({ ...valid, notes: "a".repeat(501) }).success).toBe(false);
  });
  it("turns empty optional text into undefined", () => {
    const parsed = expenseInputSchema.parse({ ...valid, counterparty: "  ", notes: "" });
    expect(parsed.counterparty).toBeUndefined();
    expect(parsed.notes).toBeUndefined();
  });
  it("rejects non-uuid ids", () => {
    expect(expenseInputSchema.safeParse({ ...valid, workId: "x" }).success).toBe(false);
  });
});

describe("categoryInputSchema / budgetItemInputSchema / workInputSchema", () => {
  it("validates category kind and name", () => {
    expect(categoryInputSchema.safeParse({ workId: uuid, name: "Pintura", kind: "other" }).success).toBe(true);
    expect(categoryInputSchema.safeParse({ workId: uuid, name: "Pintura", kind: "x" }).success).toBe(false);
    expect(categoryInputSchema.safeParse({ workId: uuid, name: " ", kind: "other" }).success).toBe(false);
  });
  it("allows planned 0 but not negative", () => {
    expect(budgetItemInputSchema.safeParse({ workId: uuid, categoryId: uuid, plannedCents: 0 }).success).toBe(true);
    expect(budgetItemInputSchema.safeParse({ workId: uuid, categoryId: uuid, plannedCents: -1 }).success).toBe(false);
  });
  it("requires a work name", () => {
    expect(workInputSchema.safeParse({ name: " " }).success).toBe(false);
    expect(workInputSchema.parse({ name: " Casa " }).name).toBe("Casa");
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/expenses-schema.test.ts`
Expected: FAIL (módulos não existem).

- [ ] **Step 3: Implementar**

`src/modules/expenses/schema.ts`:

```ts
import { z } from "zod";

export const MAX_AMOUNT_CENTS = 100_000_000_000;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));

export const expenseInputSchema = z.object({
  id: z.uuid().optional(),
  workId: z.uuid(),
  categoryId: z.uuid(),
  occurredOn: z.iso.date("Data inválida"),
  amountCents: z.number().int("Valor inválido").positive("Informe um valor maior que zero").max(MAX_AMOUNT_CENTS, "Valor alto demais"),
  description: z.string().trim().min(1, "Informe a descrição").max(200),
  counterparty: optionalText(150),
  notes: optionalText(500),
});

export const categoryInputSchema = z.object({
  id: z.uuid().optional(),
  workId: z.uuid(),
  name: z.string().trim().min(1, "Informe o nome").max(80),
  kind: z.enum(["material", "labor", "other"]),
});

export const budgetItemInputSchema = z.object({
  workId: z.uuid(),
  categoryId: z.uuid(),
  plannedCents: z.number().int().min(0).max(MAX_AMOUNT_CENTS),
});

export type ExpenseInput = z.infer<typeof expenseInputSchema>;
export type CategoryInput = z.infer<typeof categoryInputSchema>;
export type BudgetItemInput = z.infer<typeof budgetItemInputSchema>;
```

`src/modules/works/work-schema.ts`:

```ts
import { z } from "zod";

export const workInputSchema = z.object({ name: z.string().trim().min(1, "Informe o nome da obra").max(120) });
export type WorkInput = z.infer<typeof workInputSchema>;
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run tests/unit/expenses-schema.test.ts`
Expected: PASS. Se `z.iso.date` aceitar `2026-02-30` na versão instalada, trocar por `.refine((d) => new Date(d + "T00:00:00Z").toISOString().startsWith(d))` e manter o teste.

- [ ] **Step 5: Commit**

```bash
git add src/modules/expenses/schema.ts src/modules/works/work-schema.ts tests/unit/expenses-schema.test.ts
git commit -m "feat(expenses): schemas Zod de despesa, categoria, orçamento e obra"
```

---

### Task 5: Série de 12 meses

**Files:**
- Create: `src/modules/expenses/totals.ts`
- Test: `tests/unit/expenses-totals.test.ts`

**Interfaces:**
- Produces: `monthSeries(rows: { month: string; spent_cents: number }[], now: Date, count = 12): { month: string; spentCents: number }[]` — `month` no formato `YYYY-MM-01`, ordem cronológica, termina no mês de `now` (UTC), meses sem linha com `0`.

- [ ] **Step 1: Escrever o teste**

```ts
import { describe, expect, it } from "vitest";
import { monthSeries } from "@/modules/expenses/totals";

describe("monthSeries", () => {
  const now = new Date("2026-10-15T12:00:00Z");
  it("returns 12 months ending at the current month, oldest first", () => {
    const series = monthSeries([], now);
    expect(series).toHaveLength(12);
    expect(series[0].month).toBe("2025-11-01");
    expect(series[11].month).toBe("2026-10-01");
  });
  it("fills missing months with zero and places known months", () => {
    const series = monthSeries([{ month: "2026-09-01", spent_cents: 15000 }], now);
    expect(series.find((s) => s.month === "2026-09-01")?.spentCents).toBe(15000);
    expect(series.find((s) => s.month === "2026-08-01")?.spentCents).toBe(0);
  });
  it("ignores rows outside the window and crosses the year boundary", () => {
    const series = monthSeries([{ month: "2024-01-01", spent_cents: 1 }], new Date("2026-01-31T23:00:00Z"));
    expect(series[0].month).toBe("2025-02-01");
    expect(series.reduce((sum, s) => sum + s.spentCents, 0)).toBe(0);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/expenses-totals.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar**

```ts
export function monthSeries(rows: { month: string; spent_cents: number }[], now: Date, count = 12) {
  const byMonth = new Map(rows.map((row) => [row.month, row.spent_cents]));
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (count - 1 - i), 1));
    const month = date.toISOString().slice(0, 10);
    return { month, spentCents: byMonth.get(month) ?? 0 };
  });
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run tests/unit/expenses-totals.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/modules/expenses/totals.ts tests/unit/expenses-totals.test.ts
git commit -m "feat(expenses): série de 12 meses com zeros"
```

---

### Task 6: Serviço de obras

**Files:**
- Create: `src/modules/shared/result.ts`
- Create: `src/modules/works/service.ts`
- Test: `tests/integration/works-service.test.ts`

**Interfaces:**
- Consumes: `workInputSchema` (T4), `Database` (T2), `createScenario` (T3).
- Produces:
  - `type ServiceResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string }`
  - `fail(error: string): { ok: false; error: string }`
  - `dbError(error: { code?: string; message: string }): { ok: false; error: string }` — `23505` → "Categoria já existe", `23503` → "Categoria tem despesas", demais → "Não foi possível salvar. Tente de novo."
  - `type Db = SupabaseClient<Database>` (em `result.ts`)
  - `defaultCategories` e funções `createWork(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ id: string }>>`, `updateWork(db, workId: string, input: unknown): Promise<ServiceResult>`, `archiveWork(db, workId): Promise<ServiceResult>`, `unarchiveWork(db, workId): Promise<ServiceResult>`, `deleteWork(db, workId): Promise<ServiceResult>`.

- [ ] **Step 1: Escrever `src/modules/shared/result.ts`**

```ts
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.generated";

export type Db = SupabaseClient<Database>;
export type ServiceResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

export const fail = (error: string) => ({ ok: false as const, error });

export function dbError(error: { code?: string; message: string }) {
  if (error.code === "23505") return fail("Categoria já existe");
  if (error.code === "23503") return fail("Categoria tem despesas");
  return fail("Não foi possível salvar. Tente de novo.");
}
```

- [ ] **Step 2: Escrever o teste de integração (falha)**

```ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { archiveWork, createWork, deleteWork, unarchiveWork, updateWork } from "@/modules/works/service";

describe("works service", () => {
  let s: Scenario;
  beforeAll(async () => { s = await createScenario(); });
  afterAll(async () => { await s?.cleanup(); });

  it("createWork creates the work and the 5 default categories", async () => {
    const res = await createWork(s.userA.client, s.userA.id, { name: "  Casa nova " });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const work = await s.userA.client.from("works").select("name,status").eq("id", res.data.id).single();
    expect(work.data).toEqual({ name: "Casa nova", status: "active" });
    const cats = await s.userA.client.from("categories").select("name,kind").eq("work_id", res.data.id).order("position");
    expect(cats.data?.map((c) => c.name)).toEqual(["Materiais", "Mão de obra", "Serviços", "Documentação", "Outros"]);
    expect(cats.data?.[1].kind).toBe("labor");
  });

  it("createWork rejects an empty name without touching the DB", async () => {
    const before = await s.userA.client.from("works").select("id", { count: "exact", head: true });
    const res = await createWork(s.userA.client, s.userA.id, { name: " " });
    expect(res.ok).toBe(false);
    const after = await s.userA.client.from("works").select("id", { count: "exact", head: true });
    expect(after.count).toBe(before.count);
  });

  it("createWork leaves no orphan work when categories fail", async () => {
    // owner_id de outro usuário faz a obra falhar no with check; nada fica gravado
    const res = await createWork(s.userA.client, s.userB.id, { name: "Fantasma" });
    expect(res.ok).toBe(false);
    const found = await s.userA.client.from("works").select("id").eq("name", "Fantasma");
    expect(found.data).toEqual([]);
  });

  it("updateWork renames; another user cannot", async () => {
    expect((await updateWork(s.userA.client, s.workA, { name: "Renomeada" })).ok).toBe(true);
    expect((await s.userA.client.from("works").select("name").eq("id", s.workA).single()).data?.name).toBe("Renomeada");
    expect((await updateWork(s.userB.client, s.workA, { name: "Invadida" })).ok).toBe(false);
    expect((await s.userA.client.from("works").select("name").eq("id", s.workA).single()).data?.name).toBe("Renomeada");
  });

  it("archives and unarchives", async () => {
    expect((await archiveWork(s.userA.client, s.workA)).ok).toBe(true);
    expect((await s.userA.client.from("works").select("status").eq("id", s.workA).single()).data?.status).toBe("archived");
    expect((await unarchiveWork(s.userA.client, s.workA)).ok).toBe(true);
    expect((await s.userA.client.from("works").select("status").eq("id", s.workA).single()).data?.status).toBe("active");
  });

  it("deleteWork refuses a work with expenses and keeps it intact", async () => {
    const ins = await s.userA.client.from("expenses").insert({ owner_id: s.userA.id, work_id: s.workA, category_id: s.categoryA, amount_cents: 100, description: "x" });
    expect(ins.error).toBeNull();
    const res = await deleteWork(s.userA.client, s.workA);
    expect(res).toEqual({ ok: false, error: "A obra tem despesas. Arquive em vez de excluir." });
    expect((await s.userA.client.from("works").select("id").eq("id", s.workA)).data).toHaveLength(1);
  });

  it("deleteWork removes an empty work with its categories; other user cannot", async () => {
    const created = await createWork(s.userA.client, s.userA.id, { name: "Vazia" });
    if (!created.ok) throw new Error("setup");
    expect((await deleteWork(s.userB.client, created.data.id)).ok).toBe(false);
    expect((await deleteWork(s.userA.client, created.data.id)).ok).toBe(true);
    expect((await s.userA.client.from("works").select("id").eq("id", created.data.id)).data).toEqual([]);
    expect((await s.userA.client.from("categories").select("id").eq("work_id", created.data.id)).data).toEqual([]);
  });
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `npm run test:integration -- tests/integration/works-service.test.ts`
Expected: FAIL (`works/service` não existe).

- [ ] **Step 4: Implementar `src/modules/works/service.ts`**

```ts
import { dbError, fail, type Db, type ServiceResult } from "@/modules/shared/result";
import { workInputSchema } from "./work-schema";

export const defaultCategories = [
  { name: "Materiais", kind: "material" },
  { name: "Mão de obra", kind: "labor" },
  { name: "Serviços", kind: "other" },
  { name: "Documentação", kind: "other" },
  { name: "Outros", kind: "other" },
] as const;

const GENERIC = "Não foi possível salvar. Tente de novo.";

function parseName(input: unknown) {
  const parsed = workInputSchema.safeParse(input);
  return parsed.success ? parsed.data : undefined;
}

export async function createWork(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ id: string }>> {
  const data = parseName(input);
  if (!data) return fail("Informe o nome da obra");
  const work = await db.from("works").insert({ owner_id: ownerId, name: data.name }).select("id").single();
  if (work.error) return fail(GENERIC);
  const categories = await db.from("categories").insert(
    defaultCategories.map((c, position) => ({ owner_id: ownerId, work_id: work.data.id, name: c.name, kind: c.kind, position })),
  );
  if (categories.error) {
    await db.from("works").delete().eq("id", work.data.id);
    return fail(GENERIC);
  }
  return { ok: true, data: { id: work.data.id } };
}

export async function updateWork(db: Db, workId: string, input: unknown): Promise<ServiceResult> {
  const data = parseName(input);
  if (!data) return fail("Informe o nome da obra");
  const res = await db.from("works").update({ name: data.name }).eq("id", workId).select("id");
  if (res.error || res.data.length === 0) return fail(GENERIC);
  return { ok: true, data: undefined };
}

async function setStatus(db: Db, workId: string, status: "active" | "archived"): Promise<ServiceResult> {
  const res = await db.from("works").update({ status }).eq("id", workId).select("id");
  if (res.error || res.data.length === 0) return fail(GENERIC);
  return { ok: true, data: undefined };
}

export const archiveWork = (db: Db, workId: string) => setStatus(db, workId, "archived");
export const unarchiveWork = (db: Db, workId: string) => setStatus(db, workId, "active");

export async function deleteWork(db: Db, workId: string): Promise<ServiceResult> {
  const expenses = await db.from("expenses").select("id", { count: "exact", head: true }).eq("work_id", workId);
  if (expenses.error) return dbError(expenses.error);
  if ((expenses.count ?? 0) > 0) return fail("A obra tem despesas. Arquive em vez de excluir.");
  const res = await db.from("works").delete().eq("id", workId).select("id");
  if (res.error || res.data.length === 0) return fail(GENERIC);
  return { ok: true, data: undefined };
}
```

- [ ] **Step 5: Rodar e ver passar**

Run: `npm run test:integration -- tests/integration/works-service.test.ts`
Expected: PASS (7 testes). No caso "sem órfão", `createWork` com `owner_id` alheio falha já no insert da obra (RLS `with check`) — o teste prova que nada ficou gravado.

- [ ] **Step 6: Commit**

```bash
git add src/modules/shared src/modules/works/service.ts tests/integration/works-service.test.ts
git commit -m "feat(works): serviço de obras com categorias padrão"
```

---

### Task 7: Serviço de despesas, categorias e orçamento

**Files:**
- Create: `src/modules/expenses/service.ts`
- Test: `tests/integration/expenses-service.test.ts`

**Interfaces:**
- Consumes: schemas (T4), `Db`, `ServiceResult`, `fail`, `dbError` (T6), `createScenario` (T3).
- Produces:
  - `saveExpense(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ id: string }>>` (cria sem `id`, edita com `id`)
  - `deleteExpense(db: Db, expenseId: string): Promise<ServiceResult>`
  - `saveCategory(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ id: string }>>`
  - `deleteCategory(db: Db, categoryId: string): Promise<ServiceResult>`
  - `saveBudgetItem(db: Db, ownerId: string, input: unknown): Promise<ServiceResult>` (upsert por `(work_id, category_id)`)
  - `listCounterparties(db: Db, workId: string): Promise<string[]>` (distintos, ordenados)

- [ ] **Step 1: Escrever o teste (falha)**

```ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { deleteCategory, deleteExpense, listCounterparties, saveBudgetItem, saveCategory, saveExpense } from "@/modules/expenses/service";

describe("expenses service", () => {
  let s: Scenario;
  beforeAll(async () => { s = await createScenario(); });
  afterAll(async () => { await s?.cleanup(); });

  const base = () => ({ workId: s.workA, categoryId: s.categoryA, occurredOn: "2026-10-07", amountCents: 2500, description: "Cimento", counterparty: "Depósito" });

  it("saveExpense creates, then edits by id", async () => {
    const created = await saveExpense(s.userA.client, s.userA.id, base());
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const edited = await saveExpense(s.userA.client, s.userA.id, { ...base(), id: created.data.id, amountCents: 9900, description: "Cimento CP-II" });
    expect(edited).toEqual({ ok: true, data: { id: created.data.id } });
    const row = await s.userA.client.from("expenses").select("amount_cents,description").eq("id", created.data.id).single();
    expect(row.data).toEqual({ amount_cents: 9900, description: "Cimento CP-II" });
  });

  it("saveExpense rejects invalid input before the DB", async () => {
    for (const bad of [{ ...base(), amountCents: 0 }, { ...base(), occurredOn: "2026-02-30" }, { ...base(), description: "  " }]) {
      expect((await saveExpense(s.userA.client, s.userA.id, bad)).ok).toBe(false);
    }
  });

  it("saveExpense rejects a category from another work/user", async () => {
    const res = await saveExpense(s.userA.client, s.userA.id, { ...base(), categoryId: s.categoryB });
    expect(res.ok).toBe(false);
  });

  it("saveExpense cannot touch another user's work or edit another user's expense", async () => {
    expect((await saveExpense(s.userB.client, s.userB.id, base())).ok).toBe(false);
    const mine = await saveExpense(s.userA.client, s.userA.id, base());
    if (!mine.ok) throw new Error("setup");
    const hijack = await saveExpense(s.userB.client, s.userB.id, { ...base(), workId: s.workB, categoryId: s.categoryB, id: mine.data.id });
    expect(hijack.ok).toBe(false);
    expect((await deleteExpense(s.userB.client, mine.data.id)).ok).toBe(false);
    expect((await s.userA.client.from("expenses").select("id").eq("id", mine.data.id)).data).toHaveLength(1);
  });

  it("deleteExpense removes it", async () => {
    const e = await saveExpense(s.userA.client, s.userA.id, base());
    if (!e.ok) throw new Error("setup");
    expect((await deleteExpense(s.userA.client, e.data.id)).ok).toBe(true);
    expect((await s.userA.client.from("expenses").select("id").eq("id", e.data.id)).data).toEqual([]);
  });

  it("saveCategory blocks duplicates; deleteCategory blocks with expenses", async () => {
    expect(await saveCategory(s.userA.client, s.userA.id, { workId: s.workA, name: "Materiais", kind: "material" })).toEqual({ ok: false, error: "Categoria já existe" });
    const cat = await saveCategory(s.userA.client, s.userA.id, { workId: s.workA, name: "Pintura", kind: "other" });
    expect(cat.ok).toBe(true);
    if (!cat.ok) return;
    expect((await saveCategory(s.userA.client, s.userA.id, { id: cat.data.id, workId: s.workA, name: "Pintura fina", kind: "other" })).ok).toBe(true);
    await saveExpense(s.userA.client, s.userA.id, { ...base(), categoryId: cat.data.id });
    expect(await deleteCategory(s.userA.client, cat.data.id)).toEqual({ ok: false, error: "Categoria tem despesas" });
    expect((await deleteCategory(s.userA.client, s.categoryA)).ok).toBe(false);
  });

  it("deleteCategory removes an unused category", async () => {
    const cat = await saveCategory(s.userA.client, s.userA.id, { workId: s.workA, name: "Vazia", kind: "other" });
    if (!cat.ok) throw new Error("setup");
    expect((await deleteCategory(s.userA.client, cat.data.id)).ok).toBe(true);
  });

  it("saveBudgetItem upserts one row per category", async () => {
    expect((await saveBudgetItem(s.userA.client, s.userA.id, { workId: s.workA, categoryId: s.categoryA, plannedCents: 50000 })).ok).toBe(true);
    expect((await saveBudgetItem(s.userA.client, s.userA.id, { workId: s.workA, categoryId: s.categoryA, plannedCents: 70000 })).ok).toBe(true);
    const rows = await s.userA.client.from("budget_items").select("planned_cents").eq("category_id", s.categoryA);
    expect(rows.data).toEqual([{ planned_cents: 70000 }]);
    expect((await saveBudgetItem(s.userA.client, s.userA.id, { workId: s.workA, categoryId: s.categoryA, plannedCents: -1 })).ok).toBe(false);
  });

  it("totals view reflects spent and planned", async () => {
    const row = await s.userA.client.from("work_category_totals").select("spent_cents,planned_cents").eq("category_id", s.categoryA).single();
    expect(row.data?.planned_cents).toBe(70000);
    expect(row.data?.spent_cents).toBeGreaterThan(0);
  });

  it("listCounterparties returns distinct sorted names, scoped to the work", async () => {
    await saveExpense(s.userA.client, s.userA.id, { ...base(), counterparty: "Zé" });
    await saveExpense(s.userA.client, s.userA.id, { ...base(), counterparty: "Ana" });
    const list = await listCounterparties(s.userA.client, s.workA);
    expect(list).toEqual([...new Set(list)].sort((a, b) => a.localeCompare(b, "pt-BR")));
    expect(list).toContain("Ana");
    expect(await listCounterparties(s.userA.client, s.workB)).toEqual([]);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm run test:integration -- tests/integration/expenses-service.test.ts`
Expected: FAIL (módulo não existe).

- [ ] **Step 3: Implementar `src/modules/expenses/service.ts`**

```ts
import { dbError, fail, type Db, type ServiceResult } from "@/modules/shared/result";
import { budgetItemInputSchema, categoryInputSchema, expenseInputSchema } from "./schema";

const GENERIC = "Não foi possível salvar. Tente de novo.";
const firstIssue = (error: { issues: { message: string }[] }) => error.issues[0]?.message ?? "Dados inválidos";

export async function saveExpense(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ id: string }>> {
  const parsed = expenseInputSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { id, workId, categoryId, occurredOn, amountCents, description, counterparty, notes } = parsed.data;
  const row = {
    work_id: workId,
    category_id: categoryId,
    occurred_on: occurredOn,
    amount_cents: amountCents,
    description,
    counterparty: counterparty ?? null,
    notes: notes ?? null,
  };
  if (!id) {
    const res = await db.from("expenses").insert({ ...row, owner_id: ownerId }).select("id").single();
    return res.error ? dbError(res.error) : { ok: true, data: { id: res.data.id } };
  }
  const res = await db.from("expenses").update(row).eq("id", id).select("id");
  if (res.error) return dbError(res.error);
  if (res.data.length === 0) return fail(GENERIC);
  return { ok: true, data: { id } };
}

export async function deleteExpense(db: Db, expenseId: string): Promise<ServiceResult> {
  const res = await db.from("expenses").delete().eq("id", expenseId).select("id");
  if (res.error || res.data.length === 0) return fail(GENERIC);
  return { ok: true, data: undefined };
}

export async function saveCategory(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ id: string }>> {
  const parsed = categoryInputSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { id, workId, name, kind } = parsed.data;
  if (!id) {
    const last = await db.from("categories").select("position").eq("work_id", workId).order("position", { ascending: false }).limit(1);
    const position = (last.data?.[0]?.position ?? -1) + 1;
    const res = await db.from("categories").insert({ owner_id: ownerId, work_id: workId, name, kind, position }).select("id").single();
    return res.error ? dbError(res.error) : { ok: true, data: { id: res.data.id } };
  }
  const res = await db.from("categories").update({ name, kind }).eq("id", id).select("id");
  if (res.error) return dbError(res.error);
  if (res.data.length === 0) return fail(GENERIC);
  return { ok: true, data: { id } };
}

export async function deleteCategory(db: Db, categoryId: string): Promise<ServiceResult> {
  const res = await db.from("categories").delete().eq("id", categoryId).select("id");
  if (res.error) return dbError(res.error);
  if (res.data.length === 0) return fail(GENERIC);
  return { ok: true, data: undefined };
}

export async function saveBudgetItem(db: Db, ownerId: string, input: unknown): Promise<ServiceResult> {
  const parsed = budgetItemInputSchema.safeParse(input);
  if (!parsed.success) return fail("Valor previsto inválido");
  const { workId, categoryId, plannedCents } = parsed.data;
  const res = await db
    .from("budget_items")
    .upsert({ owner_id: ownerId, work_id: workId, category_id: categoryId, planned_cents: plannedCents }, { onConflict: "work_id,category_id" });
  return res.error ? fail(GENERIC) : { ok: true, data: undefined };
}

export async function listCounterparties(db: Db, workId: string): Promise<string[]> {
  const res = await db.from("expenses").select("counterparty").eq("work_id", workId).not("counterparty", "is", null);
  const names = new Set((res.data ?? []).map((r) => r.counterparty as string));
  return [...names].sort((a, b) => a.localeCompare(b, "pt-BR"));
}
```

`deleteCategory` de categoria com despesa: o Postgres devolve `23503` → `dbError` mapeia para "Categoria tem despesas". Em `deleteCategory(s.categoryA)` do teste a categoria tem despesas (criadas antes), então falha como esperado.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm run test:integration -- tests/integration/expenses-service.test.ts`
Expected: PASS. O teste de edição cruzada (`hijack`) passa porque o `update` filtrado por RLS devolve 0 linhas → `fail(GENERIC)`.

- [ ] **Step 5: Commit**

```bash
git add src/modules/expenses/service.ts tests/integration/expenses-service.test.ts
git commit -m "feat(expenses): serviço de despesas, categorias e orçamento"
```

---

### Task 8: Server actions de despesas

**Files:**
- Create: `src/modules/expenses/actions.ts`
- Test: `tests/unit/expenses-actions.test.ts`

**Interfaces:**
- Consumes: serviços (T7), `parseBRL` de `@/lib/money`, `createSupabaseServerClient` de `@/lib/supabase/server`.
- Produces (todas `"use server"`, retornam `ActionState = { error?: string; success?: string; id?: string }`):
  - `saveExpenseAction(prev: ActionState, formData: FormData)`
  - `deleteExpenseAction(prev: ActionState, formData: FormData)` (campos `workId`, `expenseId`)
  - `saveCategoryAction(prev, formData)`, `deleteCategoryAction(prev, formData)` (campos `workId`, `categoryId`)
  - `saveBudgetItemAction(prev, formData)`
  - `export function expenseFormToInput(formData: FormData): Record<string, unknown>` — pura, convertida para teste (`amount` em texto BRL → `amountCents` número; BRL inválido → `NaN`, que o Zod rejeita).
- `uploadReceipt` e `scanReceipt` entram na Fase 3.

- [ ] **Step 1: Escrever o teste da função pura (falha)**

```ts
import { describe, expect, it } from "vitest";
import { expenseFormToInput } from "@/modules/expenses/form-input";

function form(values: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
}

describe("expenseFormToInput", () => {
  it("converts BRL text to cents", () => {
    expect(expenseFormToInput(form({ workId: "w", categoryId: "c", occurredOn: "2026-10-07", amount: "1.234,56", description: "x" })).amountCents).toBe(123456);
  });
  it("yields NaN for unparsable amounts so Zod rejects them", () => {
    expect(expenseFormToInput(form({ amount: "abc" })).amountCents).toBeNaN();
    expect(expenseFormToInput(form({})).amountCents).toBeNaN();
  });
  it("omits id when blank", () => {
    expect(expenseFormToInput(form({ id: "" })).id).toBeUndefined();
  });
});
```

(`"use server"` arquivos só podem exportar funções async; por isso a função pura fica em `form-input.ts`.)

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/expenses-actions.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar `src/modules/expenses/form-input.ts`**

```ts
import { parseBRL } from "@/lib/money";

const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
};

export function brlToCents(value: string): number {
  try {
    return Number(parseBRL(value));
  } catch {
    return Number.NaN;
  }
}

export function expenseFormToInput(formData: FormData): Record<string, unknown> {
  return {
    id: text(formData, "id") || undefined,
    workId: text(formData, "workId"),
    categoryId: text(formData, "categoryId"),
    occurredOn: text(formData, "occurredOn"),
    amountCents: brlToCents(text(formData, "amount")),
    description: text(formData, "description"),
    counterparty: text(formData, "counterparty"),
    notes: text(formData, "notes"),
  };
}
```

- [ ] **Step 4: Implementar `src/modules/expenses/actions.ts`**

```ts
"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ServiceResult } from "@/modules/shared/result";
import { brlToCents, expenseFormToInput } from "./form-input";
import { deleteCategory, deleteExpense, saveBudgetItem, saveCategory, saveExpense } from "./service";

export interface ActionState {
  error?: string;
  success?: string;
  id?: string;
}

const field = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
};

async function session() {
  const db = await createSupabaseServerClient();
  const { data } = await db.auth.getUser();
  return data.user ? { db, userId: data.user.id } : undefined;
}

function done(result: ServiceResult<{ id: string } | undefined>, workId: string, success: string): ActionState {
  if (!result.ok) return { error: result.error };
  revalidatePath(`/obras/${workId}`, "layout");
  return { success, id: result.data?.id };
}

const NOT_SIGNED_IN: ActionState = { error: "Entre novamente para continuar." };

export async function saveExpenseAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await session();
  if (!s) return NOT_SIGNED_IN;
  const input = expenseFormToInput(formData);
  return done(await saveExpense(s.db, s.userId, input), String(input.workId), "Despesa salva");
}

export async function deleteExpenseAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await session();
  if (!s) return NOT_SIGNED_IN;
  return done(await deleteExpense(s.db, field(formData, "expenseId")), field(formData, "workId"), "Despesa excluída");
}

export async function saveCategoryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await session();
  if (!s) return NOT_SIGNED_IN;
  const input = { id: field(formData, "id") || undefined, workId: field(formData, "workId"), name: field(formData, "name"), kind: field(formData, "kind") };
  return done(await saveCategory(s.db, s.userId, input), input.workId, "Categoria salva");
}

export async function deleteCategoryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await session();
  if (!s) return NOT_SIGNED_IN;
  return done(await deleteCategory(s.db, field(formData, "categoryId")), field(formData, "workId"), "Categoria excluída");
}

export async function saveBudgetItemAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await session();
  if (!s) return NOT_SIGNED_IN;
  const input = { workId: field(formData, "workId"), categoryId: field(formData, "categoryId"), plannedCents: brlToCents(field(formData, "planned")) };
  return done(await saveBudgetItem(s.db, s.userId, input), input.workId, "Orçamento salvo");
}
```

- [ ] **Step 5: Rodar unit e typecheck dos arquivos novos**

Run: `npx vitest run tests/unit/expenses-actions.test.ts && npx tsc --noEmit 2>&1 | grep -E "src/modules/(expenses|shared)|src/modules/works/(service|work-schema)|tests/(helpers|integration|unit/expenses)"`
Expected: testes PASS; grep sem saída (erros restantes são só do código antigo, removido na Fase 2/4).

- [ ] **Step 6: Commit**

```bash
git add src/modules/expenses tests/unit/expenses-actions.test.ts
git commit -m "feat(expenses): server actions de despesas, categorias e orçamento"
```

---

### Task 9: Verificação final da Fase 1

**Files:** nenhum novo.

- [ ] **Step 1: Rodar todos os testes novos**

Run: `npm run db:reset:local && npm run test:db && npm run test:integration && npx vitest run tests/unit/expenses-schema.test.ts tests/unit/expenses-totals.test.ts tests/unit/expenses-actions.test.ts`
Expected: tudo PASS.

- [ ] **Step 2: Registrar estado conhecido**

Rodar `npm run typecheck` e anotar que as falhas restantes só citam código antigo (`budget`, `finance`, `purchasing`, `professionals`, `progress`, `references`, `reports`, `exports`, `documents`, `dashboard`, páginas antigas e `works/actions.ts`). Esses arquivos são removidos/reescritos na Fase 2 (rotas) e Fase 4 (módulos). Não corrigir agora.

- [ ] **Step 3: Abrir o plano da Fase 2**

Pedir ao dono revisão desta fase; depois escrever `docs/superpowers/plans/2026-10-07-simplificacao-fase-2-telas.md` usando as assinaturas reais de T6–T8.

---

## Self-Review

- **Cobertura do spec (fase 1):** baseline + seed + pgTAP (T1–T2); módulo `expenses` com schemas, serviço, actions (T4, T7, T8); testes unit/integration (T4–T7); `createWork` com categorias padrão e regras de `deleteWork`/`deleteCategory` (T6–T7); views, bucket e política de Storage (T1). Fora desta fase por desenho do spec: actions de `works` (Fase 2), `uploadReceipt`/`scanReceipt` (Fase 3), remoção de módulos/dependências/README/CHANGELOG (Fase 4), produção (Fase 5). Teste de política de Storage cobre existência das 4 políticas e bucket privado; teste funcional de upload entra na Fase 3 com `uploadReceipt`.
- **Placeholders:** nenhum; os dois pontos condicionais (código de erro do RLS no pgTAP e `z.iso.date`) trazem instrução concreta.
- **Consistência de tipos:** `Db`, `ServiceResult`, `fail`, `dbError` (T6) usados em T7/T8; `saveExpense(db, ownerId, input)` igual no teste e na action; `ExpenseInput.amountCents: number` casa com `brlToCents`; `Scenario.categoryA/categoryB` (T3) usados em T6/T7.
- **Risco assumido:** `owner_id` enviado pelo cliente em cada insert (RLS `with check` garante que só vale o próprio `auth.uid()`); `works.owner_id` também tem `default auth.uid()`.
