# Papel "lançador" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O dono convida o mestre de obras como "lançador": ele lança e edita as próprias despesas (com foto da nota) e não vê orçamento, combinados com profissionais, relatórios nem despesas dos outros.

**Architecture:** `work_members.role` e `work_invites.role` passam a aceitar `viewer` e `launcher`. As despesas continuam com `owner_id` = dono da obra (as FKs compostas exigem isso); a autoria vai para uma coluna nova `expenses.created_by`. Policies novas liberam ao lançador `INSERT`/`SELECT`/`UPDATE` só das linhas com `created_by = auth.uid()`. As policies de leitura de `budget_items`, `professional_agreements`, despesas e fotos passam de "qualquer membro" para "membro `viewer`". O app lê o papel em um único helper, `getWorkAccess`.

**Tech Stack:** Postgres/RLS (migration `20261010000000`), Supabase Storage, Next.js Server Actions, Zod 4, Vitest, pgTAP.

**Spec:** pedido do dono (2026-10-10): "Permissões por papel: hoje o convite é só-leitura. Dá para criar o papel 'lançador', em que o mestre de obras lança despesa mas não vê o orçamento." Decisão de desenho: `policy_created_by` (consulta ao Jev).

## Global Constraints

Valem as de [2026-10-10-roadmap-funcionalidades.md](2026-10-10-roadmap-funcionalidades.md). Específicas deste plano:

- O lançador nunca recebe `DELETE` em despesa, nota, categoria, orçamento ou combinado.
- O lançador não altera `owner_id`, `work_id` nem `created_by` de uma despesa já criada (a policy de `UPDATE` repete a condição em `with check`).
- Despesas anteriores a esta migration têm `created_by = NULL`; ficam invisíveis ao lançador e visíveis ao dono.
- O mesmo login pode ser lançador em uma obra e dono de outra.
- Convite e `accept_work_invite` já copiam `role`; a função não muda.

## Review Focus

1. Lançador consulta `budget_items`, `professional_agreements`, `work_category_totals.planned_cents` e `work_month_totals`: orçamento zerado, totais só das próprias despesas, nunca erro 403 que revele dado. Teste: pgTAP e integração, Tarefa 2 e 4.
2. Lançador tenta inserir despesa em obra onde é `viewer`, ou com `owner_id` que não é o dono, ou com `created_by` de outra pessoa: recusado. Teste: pgTAP, Tarefa 2.
3. Lançador reenvia a mesma despesa pela fila offline (mesma `creationKey`): uma só despesa, sem erro de FK. Teste: integração, Tarefa 3.
4. Lançador abre por URL as telas de orçamento, profissionais, relatórios, notas e categorias: 404, não tela vazia. Teste: Tarefa 6.
5. Dono remove o lançador: a próxima requisição dele não vê mais a obra. Teste: integração, Tarefa 4.

---

### Task 1: Migration do papel e das policies

**Files:**
- Create: `supabase/migrations/20261010000000_papel_lancador.sql`
- Modify: `src/types/database.generated.ts` (gerado)

**Interfaces:**
- Produces (SQL): `app_private.is_work_viewer(uuid) returns boolean`, `app_private.is_work_launcher(uuid) returns boolean`, coluna `public.expenses.created_by uuid`, `create_expense_once(uuid, jsonb)` sem mudança de assinatura.

- [ ] **Step 1: Escrever a migration**

```sql
-- Papel "lançador": o mestre de obras lança e edita as PRÓPRIAS despesas e fotos de nota; não vê
-- orçamento, combinados, relatórios nem despesas de outras pessoas.

alter table public.work_members drop constraint work_members_role_check;
alter table public.work_members add constraint work_members_role_check check (role in ('viewer', 'launcher'));
alter table public.work_invites drop constraint work_invites_role_check;
alter table public.work_invites add constraint work_invites_role_check check (role in ('viewer', 'launcher'));

-- Quem lançou. Linhas antigas ficam NULL (lançadas pelo dono, que vê tudo).
alter table public.expenses
  add column created_by uuid references auth.users (id) on delete set null default auth.uid();
create index expenses_created_by_idx on public.expenses (work_id, created_by);

-- Mesmo cuidado de is_work_member: definer para não recursar na policy de work_members.
create function app_private.is_work_viewer(p_work_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.work_members m
    where m.work_id = p_work_id and m.user_id = (select auth.uid()) and m.role = 'viewer'
  )
$$;
create function app_private.is_work_launcher(p_work_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.work_members m
    where m.work_id = p_work_id and m.user_id = (select auth.uid()) and m.role = 'launcher'
  )
$$;
revoke all on function app_private.is_work_viewer(uuid), app_private.is_work_launcher(uuid) from public, anon;
grant execute on function app_private.is_work_viewer(uuid), app_private.is_work_launcher(uuid) to authenticated;

-- Leitura "de membro" passa a "de acompanhante" onde há dinheiro. works e categories seguem para qualquer membro.
drop policy budget_items_member_select on public.budget_items;
create policy budget_items_viewer_select on public.budget_items for select to authenticated
  using (app_private.is_work_viewer(work_id));
drop policy professional_agreements_member_select on public.professional_agreements;
create policy professional_agreements_viewer_select on public.professional_agreements for select to authenticated
  using (app_private.is_work_viewer(work_id));
drop policy expenses_member_select on public.expenses;
create policy expenses_viewer_select on public.expenses for select to authenticated
  using (app_private.is_work_viewer(work_id));

create policy expenses_launcher_select on public.expenses for select to authenticated
  using (app_private.is_work_launcher(work_id) and created_by = (select auth.uid()));
create policy expenses_launcher_insert on public.expenses for insert to authenticated
  with check (
    app_private.is_work_launcher(work_id)
    and created_by = (select auth.uid())
    and owner_id = (select w.owner_id from public.works w where w.id = work_id)
  );
create policy expenses_launcher_update on public.expenses for update to authenticated
  using (app_private.is_work_launcher(work_id) and created_by = (select auth.uid()))
  with check (
    app_private.is_work_launcher(work_id)
    and created_by = (select auth.uid())
    and owner_id = (select w.owner_id from public.works w where w.id = work_id)
  );

-- Fotos de nota (tabela).
drop policy receipts_member_select on public.receipts;
create policy receipts_viewer_select on public.receipts for select to authenticated
  using (exists (
    select 1 from public.expenses e
    where e.id = receipts.expense_id and app_private.is_work_viewer(e.work_id)
  ));
create policy receipts_launcher_select on public.receipts for select to authenticated
  using (exists (
    select 1 from public.expenses e
    where e.id = receipts.expense_id and e.created_by = (select auth.uid()) and app_private.is_work_launcher(e.work_id)
  ));
create policy receipts_launcher_insert on public.receipts for insert to authenticated
  with check (exists (
    select 1 from public.expenses e
    where e.id = receipts.expense_id and e.owner_id = receipts.owner_id
      and e.created_by = (select auth.uid()) and app_private.is_work_launcher(e.work_id)
  ));

-- Fotos de nota (Storage). Pasta: <donoDaObra>/<despesa>/<arquivo>. O nome não começa com "receipts_" de propósito.
drop policy member_receipts_select on storage.objects;
create policy viewer_receipts_select on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and exists (
    select 1 from public.expenses e
    where e.id = case
        when (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then ((storage.foldername(name))[2])::uuid
      end
      and e.owner_id::text = (storage.foldername(name))[1]
      and app_private.is_work_viewer(e.work_id)
  ));
create policy launcher_receipts_select on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and exists (
    select 1 from public.expenses e
    where e.id = case
        when (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then ((storage.foldername(name))[2])::uuid
      end
      and e.owner_id::text = (storage.foldername(name))[1]
      and e.created_by = (select auth.uid()) and app_private.is_work_launcher(e.work_id)
  ));
create policy launcher_receipts_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and exists (
    select 1 from public.expenses e
    where e.id = case
        when (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then ((storage.foldername(name))[2])::uuid
      end
      and e.owner_id::text = (storage.foldername(name))[1]
      and e.created_by = (select auth.uid()) and app_private.is_work_launcher(e.work_id)
  ));
-- upsert:true do upload recai em UPDATE quando o objeto já existe (reenvio).
create policy launcher_receipts_update on storage.objects for update to authenticated
  using (bucket_id = 'receipts' and exists (
    select 1 from public.expenses e
    where e.id = case
        when (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then ((storage.foldername(name))[2])::uuid
      end
      and e.owner_id::text = (storage.foldername(name))[1]
      and e.created_by = (select auth.uid()) and app_private.is_work_launcher(e.work_id)
  ));

-- Chave de criação idempotente: quem cria pode ser o lançador, então a chave é de QUEM CHAMA e a
-- obra só precisa existir. A despesa continua com owner_id = dono da obra.
do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.expense_creation_requests'::regclass and contype = 'f'
      and confrelid in ('public.works'::regclass, 'public.expenses'::regclass)
  loop
    execute format('alter table public.expense_creation_requests drop constraint %I', c);
  end loop;
end $$;
alter table public.expense_creation_requests
  add constraint expense_creation_requests_work_fkey foreign key (work_id) references public.works (id) on delete cascade,
  add constraint expense_creation_requests_expense_fkey foreign key (expense_id) references public.expenses (id) on delete set null;

create or replace function public.create_expense_once(p_creation_key uuid, p_rows jsonb) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_owner uuid;
  v_previous public.expense_creation_requests%rowtype;
  v_row jsonb;
  v_count integer;
  v_position integer := 0;
  v_group uuid;
  v_id uuid;
  v_first_id uuid;
  v_work uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_creation_key is null or p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Invalid creation command' using errcode = '22023';
  end if;
  v_count := jsonb_array_length(p_rows);
  if v_count < 1 or v_count > 24 then raise exception 'Invalid installment count' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_actor::text || ':' || p_creation_key::text, 0));
  -- ponytail: purge runs per user on every creation; move it to pg_cron if it ever shows in a profile.
  perform app_private.purge_expense_creation_requests();
  select * into v_previous from public.expense_creation_requests
    where owner_id = v_actor and creation_key = p_creation_key;
  if found then
    if v_previous.payload is distinct from p_rows or v_previous.expense_id is null then
      raise exception 'Creation command already used' using errcode = '22023';
    end if;
    return v_previous.expense_id;
  end if;
  v_work := (p_rows->0->>'work_id')::uuid;
  select w.owner_id into v_owner from public.works w where w.id = v_work;
  if v_owner is null then raise exception 'Work not found' using errcode = '23503'; end if;
  if v_count > 1 then v_group := gen_random_uuid(); end if;
  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_position := v_position + 1;
    if (v_row->>'work_id')::uuid is distinct from v_work then
      raise exception 'Mixed works in creation command' using errcode = '22023';
    end if;
    insert into public.expenses (
      owner_id, work_id, category_id, occurred_on, amount_cents, description,
      counterparty, notes, paid, due_on, installment_group, installment_number, installment_count
    ) values (
      v_owner, v_work, (v_row->>'category_id')::uuid, (v_row->>'occurred_on')::date,
      (v_row->>'amount_cents')::bigint, v_row->>'description', v_row->>'counterparty', v_row->>'notes',
      (v_row->>'paid')::boolean, (v_row->>'due_on')::date, v_group,
      case when v_count > 1 then v_position end, case when v_count > 1 then v_count end
    ) returning id into v_id;
    if v_position = 1 then v_first_id := v_id; end if;
  end loop;
  insert into public.expense_creation_requests(owner_id, creation_key, work_id, payload, expense_id)
    values (v_actor, p_creation_key, v_work, p_rows, v_first_id);
  return v_first_id;
end;
$$;
```

- [ ] **Step 2: Aplicar do zero e conferir que não quebrou nada**

Run: `npm run db:reset:local && npm run test:db`
Expected: todos os arquivos pgTAP existentes passam (`melhorias.test.sql` mantém "every public table has RLS enabled"). Se `test:db` reclamar de policy `*_member_select` que sumiu, ajustar o teste antigo para `*_viewer_select` na Tarefa 2.

- [ ] **Step 3: Regenerar os tipos**

Run: `npm run db:types`
Expected: `database.generated.ts` ganha `created_by` em `expenses`. `git diff --stat` mostra só esse arquivo e a migration.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/20261010000000_papel_lancador.sql src/types/database.generated.ts
git commit -m "feat(banco): papel lançador (created_by, policies e idempotência por usuário)"
```

---

### Task 2: Testes pgTAP do papel

**Files:**
- Create: `supabase/tests/lancador.test.sql`
- Modify: `supabase/tests/melhorias.test.sql` (se citar `*_member_select` de `budget_items`, `professional_agreements` ou `expenses`)

**Interfaces:**
- Consumes: Tarefa 1.

- [ ] **Step 1: Escrever o teste**

```sql
BEGIN;
SELECT no_plan();

-- 13..01 dono, 13..02 lançador, 13..03 acompanhante, 13..04 estranho
INSERT INTO auth.users (id, email) VALUES
  ('13000000-0000-4000-8000-000000000001', 'dono@lancador.test'),
  ('13000000-0000-4000-8000-000000000002', 'lancador@lancador.test'),
  ('13000000-0000-4000-8000-000000000003', 'acomp@lancador.test'),
  ('13000000-0000-4000-8000-000000000004', 'estranho@lancador.test');
INSERT INTO public.works (id, owner_id, name) VALUES
  ('23000000-0000-4000-8000-000000000001', '13000000-0000-4000-8000-000000000001', 'Obra');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('33000000-0000-4000-8000-000000000001', '13000000-0000-4000-8000-000000000001', '23000000-0000-4000-8000-000000000001', 'Materiais', 'material', 0);
INSERT INTO public.work_members (work_id, user_id, role) VALUES
  ('23000000-0000-4000-8000-000000000001', '13000000-0000-4000-8000-000000000002', 'launcher'),
  ('23000000-0000-4000-8000-000000000001', '13000000-0000-4000-8000-000000000003', 'viewer');
INSERT INTO public.expenses (id, owner_id, work_id, category_id, amount_cents, description, created_by) VALUES
  ('43000000-0000-4000-8000-000000000001', '13000000-0000-4000-8000-000000000001', '23000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000001', 10000, 'Do dono', '13000000-0000-4000-8000-000000000001');
INSERT INTO public.budget_items (owner_id, work_id, category_id, planned_cents) VALUES
  ('13000000-0000-4000-8000-000000000001', '23000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000001', 50000);
INSERT INTO public.professional_agreements (owner_id, work_id, name, agreed_cents, kind) VALUES
  ('13000000-0000-4000-8000-000000000001', '23000000-0000-4000-8000-000000000001', 'Pedreiro', 900000, 'empreitada');

-- Lançador
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"13000000-0000-4000-8000-000000000002","role":"authenticated"}';

SELECT is((SELECT count(*)::int FROM public.works), 1, 'launcher sees the work');
SELECT is((SELECT count(*)::int FROM public.categories), 1, 'launcher sees categories');
SELECT is((SELECT count(*)::int FROM public.budget_items), 0, 'launcher does not see the budget');
SELECT is((SELECT count(*)::int FROM public.professional_agreements), 0, 'launcher does not see agreements');
SELECT is((SELECT count(*)::int FROM public.expenses), 0, 'launcher does not see the owner expenses');
SELECT lives_ok($$INSERT INTO public.expenses (id, owner_id, work_id, category_id, amount_cents, description)
  VALUES ('43000000-0000-4000-8000-000000000002', '13000000-0000-4000-8000-000000000001', '23000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000001', 2500, 'Do lançador')$$,
  'launcher inserts with the owner as owner_id (created_by defaults to him)');
SELECT is((SELECT count(*)::int FROM public.expenses), 1, 'launcher sees only his own expense');
SELECT is((SELECT created_by FROM public.expenses), '13000000-0000-4000-8000-000000000002'::uuid, 'created_by is the launcher');
SELECT throws_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description)
  VALUES ('13000000-0000-4000-8000-000000000002', '23000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000001', 100, 'dono errado')$$,
  '23503', NULL, 'launcher cannot insert with himself as owner_id (the composite FK to works refuses it)');
SELECT throws_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description, created_by)
  VALUES ('13000000-0000-4000-8000-000000000001', '23000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000001', 100, 'autor falso', '13000000-0000-4000-8000-000000000001')$$,
  '42501', NULL, 'launcher cannot sign as someone else');
SELECT is((WITH u AS (UPDATE public.expenses SET description = 'Editada' WHERE id = '43000000-0000-4000-8000-000000000002' RETURNING 1) SELECT count(*)::int FROM u), 1, 'launcher edits his expense');
SELECT is((WITH u AS (UPDATE public.expenses SET description = 'hack' WHERE id = '43000000-0000-4000-8000-000000000001' RETURNING 1) SELECT count(*)::int FROM u), 0, 'launcher cannot edit the owner expense');
SELECT is((WITH d AS (DELETE FROM public.expenses WHERE id = '43000000-0000-4000-8000-000000000002' RETURNING 1) SELECT count(*)::int FROM d), 0, 'launcher cannot delete');
SELECT throws_ok($$INSERT INTO public.budget_items (owner_id, work_id, category_id, planned_cents)
  VALUES ('13000000-0000-4000-8000-000000000002', '23000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000001', 1)$$,
  '23503', NULL, 'launcher cannot write budget (no policy lets him; the composite FK refuses owner_id = himself)');

-- Acompanhante: vê tudo, não escreve
SET LOCAL request.jwt.claims = '{"sub":"13000000-0000-4000-8000-000000000003","role":"authenticated"}';
SELECT is((SELECT count(*)::int FROM public.expenses), 2, 'viewer sees all expenses');
SELECT is((SELECT count(*)::int FROM public.budget_items), 1, 'viewer sees the budget');
SELECT throws_ok($$INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description)
  VALUES ('13000000-0000-4000-8000-000000000001', '23000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000001', 100, 'x')$$,
  '42501', NULL, 'viewer cannot insert');

-- Estranho: nada
SET LOCAL request.jwt.claims = '{"sub":"13000000-0000-4000-8000-000000000004","role":"authenticated"}';
SELECT is((SELECT count(*)::int FROM public.expenses), 0, 'stranger sees nothing');

-- Dono
SET LOCAL request.jwt.claims = '{"sub":"13000000-0000-4000-8000-000000000001","role":"authenticated"}';
SELECT is((SELECT count(*)::int FROM public.expenses), 2, 'owner sees both expenses');

-- Idempotência do lançador
SET LOCAL request.jwt.claims = '{"sub":"13000000-0000-4000-8000-000000000002","role":"authenticated"}';
SELECT lives_ok($$SELECT public.create_expense_once('73000000-0000-4000-8000-000000000001',
  '[{"work_id":"23000000-0000-4000-8000-000000000001","category_id":"33000000-0000-4000-8000-000000000001","occurred_on":"2026-10-10","amount_cents":1000,"description":"Offline","paid":true}]'::jsonb)$$,
  'launcher creates through create_expense_once');
SELECT is(
  (SELECT public.create_expense_once('73000000-0000-4000-8000-000000000001',
  '[{"work_id":"23000000-0000-4000-8000-000000000001","category_id":"33000000-0000-4000-8000-000000000001","occurred_on":"2026-10-10","amount_cents":1000,"description":"Offline","paid":true}]'::jsonb)),
  (SELECT id FROM public.expenses WHERE description = 'Offline'),
  'replaying the same key returns the same expense');
SELECT is((SELECT count(*)::int FROM public.expenses WHERE description = 'Offline'), 1, 'replay did not duplicate');

SELECT * FROM finish();
ROLLBACK;
```

- [ ] **Step 2: Rodar**

Run: `npm run test:db`
Expected: PASS em `lancador.test.sql`. Falha em `SET LOCAL request.jwt.claims` indica que os testes existentes usam outro padrão para simular o usuário: copiar o padrão de `supabase/tests/melhorias.test.sql` (procurar `request.jwt`) e ajustar.

- [ ] **Step 3: Commit**

```bash
git add supabase/tests/lancador.test.sql supabase/tests/melhorias.test.sql
git commit -m "test(banco): papel lançador (leitura, escrita, idempotência)"
```

---

### Task 3: Helper de acesso e escrita de despesa pelo lançador

**Files:**
- Create: `src/modules/sharing/access.ts`
- Modify: `src/modules/expenses/actions.ts` (função `saveExpenseAction`)
- Modify: `src/modules/works/queries.ts` (tipo `WorkRole`, `loadWork`)
- Test: `tests/unit/work-access.test.ts`, `tests/integration/launcher.test.ts`

**Interfaces:**
- Produces:
  - `type WorkRole = "owner" | "viewer" | "launcher"` (exportado de `@/modules/sharing/access`; `works/queries.ts` reexporta)
  - `interface WorkAccess { role: WorkRole; ownerId: string }`
  - `getWorkAccess(db: Db, userId: string, workId: string): Promise<WorkAccess | null>`
  - `canLaunchExpense(role: WorkRole): boolean` (owner e launcher), `canSeeMoney(role: WorkRole): boolean` (owner e viewer)

- [ ] **Step 1: Teste unitário das regras puras (falha)**

```ts
// tests/unit/work-access.test.ts
import { describe, expect, it } from "vitest";
import { canLaunchExpense, canSeeMoney } from "@/modules/sharing/access";

describe("papéis da obra", () => {
  it("dono e lançador lançam; acompanhante não", () => {
    expect(canLaunchExpense("owner")).toBe(true);
    expect(canLaunchExpense("launcher")).toBe(true);
    expect(canLaunchExpense("viewer")).toBe(false);
  });
  it("lançador não vê dinheiro agregado", () => {
    expect(canSeeMoney("owner")).toBe(true);
    expect(canSeeMoney("viewer")).toBe(true);
    expect(canSeeMoney("launcher")).toBe(false);
  });
});
```

Run: `npx vitest run tests/unit/work-access.test.ts` — Expected: FAIL, módulo não existe.

- [ ] **Step 2: Implementar `access.ts`**

```ts
import { z } from "zod";
import type { Db } from "@/modules/shared/result";

export type WorkRole = "owner" | "viewer" | "launcher";
export interface WorkAccess { role: WorkRole; ownerId: string }

export const canLaunchExpense = (role: WorkRole) => role === "owner" || role === "launcher";
export const canSeeMoney = (role: WorkRole) => role !== "launcher";

/** Papel do usuário na obra, ou null se ela não é visível (RLS). Obra de convidado traz o papel de work_members. */
export async function getWorkAccess(db: Db, userId: string, workId: string): Promise<WorkAccess | null> {
  if (!z.uuid().safeParse(workId).success) return null;
  const work = await db.from("works").select("owner_id").eq("id", workId).maybeSingle();
  if (!work.data) return null;
  if (work.data.owner_id === userId) return { role: "owner", ownerId: work.data.owner_id };
  // work_members: o convidado só enxerga a própria linha (policy work_members_select).
  const member = await db.from("work_members").select("role").eq("work_id", workId).eq("user_id", userId).maybeSingle();
  const role = member.data?.role === "launcher" ? "launcher" : member.data ? "viewer" : null;
  return role ? { role, ownerId: work.data.owner_id } : null;
}
```

Run o teste do Step 1. Expected: PASS.

- [ ] **Step 3: `loadWork` devolve o papel de 3 valores**

Em `src/modules/works/queries.ts`, trocar `export type WorkRole = "owner" | "viewer";` por `export type { WorkRole } from "@/modules/sharing/access";` e importar o tipo para uso local. Dentro de `loadWork`, substituir o cálculo do papel:

```ts
const sub = claims?.claims.sub;
let role: WorkRole = "owner";
if (work.owner_id !== sub) {
  const member = await db.from("work_members").select("role").eq("work_id", work.id).eq("user_id", sub ?? "").maybeSingle();
  role = member.data?.role === "launcher" ? "launcher" : "viewer";
}
```

Run: `npm run typecheck`. Expected: sem erro (os usos de `role === "owner"` nas páginas continuam válidos).

- [ ] **Step 4: `saveExpenseAction` aceita o lançador**

Em `src/modules/expenses/actions.ts`, trocar:

```ts
if (await isReadOnlyWork(s.db, s.userId, String(input.workId))) return { error: READ_ONLY_ERROR };
```
por:
```ts
const access = await getWorkAccess(s.db, s.userId, String(input.workId));
if (!access || !canLaunchExpense(access.role)) return { error: READ_ONLY_ERROR };
```
e passar `access.ownerId` no lugar de `s.userId` em `saveExpense(s.db, access.ownerId, input)` e em `attachReceipts(s.db, access.ownerId, ...)` (a pasta do Storage e o `owner_id` da nota são do dono da obra). Importar `getWorkAccess` e `canLaunchExpense` de `@/modules/sharing/access`. `markExpensePaidAction`, `deleteExpenseAction` e demais mantêm `isReadOnlyWork` (lançador cai nele: não é dono).

- [ ] **Step 5: Teste de integração**

```ts
// tests/integration/launcher.test.ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { createInvite, acceptInvite } from "@/modules/sharing/service";
import { getWorkAccess } from "@/modules/sharing/access";
import { saveExpense } from "@/modules/expenses/service";

describe("lançador", () => {
  let s: Scenario;
  beforeAll(async () => { s = await createScenario(); });
  afterAll(async () => { await s?.cleanup(); });

  async function inviteB(role: "viewer" | "launcher") {
    const invite = await createInvite(s.userA.client, s.workA, role);
    if (!invite.ok) throw new Error(invite.error);
    const accepted = await acceptInvite(s.userB.client, invite.data.token);
    if (!accepted.ok) throw new Error(accepted.error);
  }

  it("lança com owner_id do dono, vê só o que lançou e não vê orçamento", async () => {
    await inviteB("launcher");
    expect(await getWorkAccess(s.userB.client, s.userB.id, s.workA)).toEqual({ role: "launcher", ownerId: s.userA.id });
    const saved = await saveExpense(s.userB.client, s.userA.id, {
      workId: s.workA, categoryId: s.categoryA, occurredOn: "2026-10-10", amountCents: 1500, description: "Cimento do mestre", paid: true,
    });
    expect(saved.ok).toBe(true);
    const rows = await s.userB.client.from("expenses").select("description, owner_id, created_by").eq("work_id", s.workA);
    expect(rows.data).toEqual([{ description: "Cimento do mestre", owner_id: s.userA.id, created_by: s.userB.id }]);
    const budget = await s.userB.client.from("budget_items").select("id").eq("work_id", s.workA);
    expect(budget.data).toEqual([]);
  });

  it("reenvio com a mesma creationKey não duplica", async () => {
    const input = { workId: s.workA, categoryId: s.categoryA, occurredOn: "2026-10-10", amountCents: 700, description: "Offline", paid: true, creationKey: crypto.randomUUID() };
    const a = await saveExpense(s.userB.client, s.userA.id, input);
    const b = await saveExpense(s.userB.client, s.userA.id, input);
    expect(a.ok && b.ok && a.data.id === b.data.id).toBe(true);
  });

  it("removido, o lançador deixa de ver a obra", async () => {
    await s.userA.client.from("work_members").delete().eq("work_id", s.workA).eq("user_id", s.userB.id);
    expect(await getWorkAccess(s.userB.client, s.userB.id, s.workA)).toBeNull();
  });
});
```

Se `createScenario` já criou um vínculo entre A e B, ajustar `inviteB` para tolerar `on conflict`. Run: `npm run test:integration -- launcher`. Expected: FAIL em `createInvite(..., role)` (3º argumento ainda não existe); passa depois da Tarefa 4.

- [ ] **Step 6: Commit** (junto da Tarefa 4, para o teste de integração fechar verde)

---

### Task 4: Convite com escolha de papel

**Files:**
- Modify: `src/modules/sharing/service.ts` (`createInvite`, `listMembers`)
- Modify: `src/modules/sharing/actions.ts` (`createInviteAction`)
- Modify: `src/modules/sharing/invite.ts` (rótulos e avisos)
- Modify: `src/modules/sharing/share-settings.tsx`
- Modify: `src/app/(private)/convite/[token]/page.tsx` (texto do papel)
- Test: `tests/integration/sharing.test.ts` (ajustar chamadas), `tests/unit` (rótulos)

**Interfaces:**
- Produces: `createInvite(db, workId, role)` com `role: "viewer" | "launcher"`; `WorkMember` ganha `role: "viewer" | "launcher"`; `ROLE_LABEL: Record<"viewer" | "launcher", string>`; `INVITE_ACCEPTED_NOTICE` vira `inviteAcceptedNotice(role)`.

- [ ] **Step 1:** Em `invite.ts` adicionar

```ts
export const ROLE_LABEL = { viewer: "Acompanhar (somente leitura)", launcher: "Lançar despesas" } as const;
export type InviteRole = keyof typeof ROLE_LABEL;
export const inviteAcceptedNotice = (role: InviteRole) =>
  role === "launcher"
    ? "Convite aceito. Você pode lançar despesas nesta obra; orçamento e relatórios ficam com o dono."
    : "Convite aceito. Você pode ver esta obra, mas não editar.";
```
e remover `INVITE_ACCEPTED_NOTICE` (ajustar o único uso em `obras/[workId]/page.tsx`: o aviso usa o papel de `loadWorkData`).

- [ ] **Step 2:** `createInvite(db, workId, role)`: validar `role` com `z.enum(["viewer", "launcher"])`, `insert({ work_id, role })`. `listMembers` seleciona `user_id, role, created_at` e devolve `role`. `createInviteAction` lê `formText(formData, "role")`.

- [ ] **Step 3:** `share-settings.tsx`: no formulário de novo link, `<select name="role">` com as duas opções de `ROLE_LABEL`, padrão `viewer`; na lista de pessoas mostrar o rótulo do papel ao lado de "Pessoa N".

- [ ] **Step 4:** Rodar `npx vitest run tests/unit` e `npm run test:integration -- sharing launcher`. Expected: PASS. Ajustar chamadas antigas de `createInvite(db, workId)` em `tests/integration/sharing.test.ts` para `createInvite(db, workId, "viewer")`.

- [ ] **Step 5: Commit**

```bash
git add src tests
git commit -m "feat: convite com papel lançador e lançamento de despesa pelo mestre de obras"
```

---

### Task 5: Navegação e telas do lançador

**Files:**
- Modify: `src/app/(private)/layout.tsx`
- Modify: `src/components/layout/navigation-links.tsx`, `mobile-navigation.tsx`, `mobile-bottom-bar.tsx`
- Create: `src/modules/dashboard/launcher-home.tsx`
- Modify: `src/app/(private)/obras/[workId]/page.tsx`
- Modify: `orcamento/page.tsx`, `profissionais/page.tsx`, `relatorios/page.tsx`, `notas/page.tsx`, `categorias/page.tsx` (todas sob `src/app/(private)/obras/[workId]/`)
- Test: `tests/e2e` (um caso), `tests/unit/navigation-roles.test.ts`

**Interfaces:**
- Consumes: `WorkRole` da Tarefa 3.
- Produces: prop `launcherWorkIds?: string[]` em `NavigationLinks`, `MobileNavigation`, `MobileBottomBar`; `readOnlyWorkIds` passa a conter só obras de acompanhante (não as de lançador).

- [ ] **Step 1:** Em `layout.tsx` buscar o papel nas obras compartilhadas: `supabase.from("work_members").select("work_id, role")` no mesmo `Promise.all`. Calcular `launcherWorkIds` (papel `launcher`) e `readOnlyWorkIds` (não dono e não lançador).

- [ ] **Step 2:** `NavigationLinks`: para obras em `launcherWorkIds`, mostrar só Resumo e Despesas (filtrar os links `Orçamento`, `Profissionais`, `Notas`, `Relatórios`, `Categorias`). Extrair a regra em função pura `visibleWorkLinks(labels, role)` num arquivo `src/components/layout/work-links.ts` e testá-la:

```ts
// tests/unit/navigation-roles.test.ts
import { expect, it } from "vitest";
import { linkAllowed } from "@/components/layout/work-links";
it("lançador só vê Resumo e Despesas", () => {
  for (const label of ["Orçamento", "Profissionais", "Notas", "Relatórios", "Categorias"]) expect(linkAllowed(label, "launcher")).toBe(false);
  for (const label of ["Resumo", "Despesas"]) expect(linkAllowed(label, "launcher")).toBe(true);
});
```

- [ ] **Step 3:** `MobileBottomBar`: o botão "Nova despesa" aparece para dono e lançador (hoje: tudo que não está em `readOnlyWorkIds`, que já exclui o lançador pela Tarefa 5/Step 1).

- [ ] **Step 4:** `LauncherHome` (server component): título da obra, selo "Você lança despesas nesta obra", botão "Nova despesa" (se a obra está ativa) e tabela com as últimas 30 despesas dele (`db.from("expenses").select("id, occurred_on, description, amount_cents").eq("work_id", workId).order("occurred_on", { ascending: false }).limit(30)`; RLS já filtra). Em `obras/[workId]/page.tsx`, antes de montar o resumo: `if (role === "launcher") return <LauncherHome .../>;` — a consulta de totais/orçamento deve ficar depois desse retorno.

- [ ] **Step 5:** Nas páginas `orcamento`, `profissionais`, `relatorios`, `notas`, `categorias`: depois de `loadWorkData`, `if (role === "launcher") notFound();` (importar `notFound` de `next/navigation`). A rota `/api/obras/[workId]/export` (relatórios): conferir em `src/app/api/obras/**/route.ts` que a leitura passa por RLS (o lançador só obtém as próprias linhas); acrescentar o mesmo bloqueio por papel via `getWorkAccess`.

- [ ] **Step 6:** Páginas de despesa (`despesas`, `despesas/nova`, `despesas/[expenseId]`): confirmar que `canEdit` hoje é `role === "owner"`; trocar para `canLaunchExpense(role)` só nas telas de criar/editar, mantendo exclusão e "marcar como paga" apenas para `owner`.

- [ ] **Step 7: E2E** — um caso em `tests/e2e` (seguir o padrão do arquivo existente de compartilhamento): dono convida como lançador, outro usuário aceita, lança uma despesa e `getByRole("link", { name: "Orçamento" })` não existe; `page.goto(.../orcamento)` retorna a página 404.

Run: `CONSTRULINK_E2E_CONFIG=valid npm run test:e2e` — Expected: PASS.

- [ ] **Step 8: Gates e commit**

Run: `npm run lint && npm run typecheck && npm run test:unit && npm run test:db && npm run test:integration && npm run build`
Expected: tudo verde.

```bash
git add src tests
git commit -m "feat: telas e navegação do lançador"
```

---

### Self-Review

- Cobertura do pedido: convite com papel (T4), lança sem ver orçamento (T1, T2, T5), foto da nota do lançador (T1 Storage, T3 `ownerId`), fila offline (T1 função, T3 teste).
- Tipos: `WorkRole`, `WorkAccess`, `InviteRole`, `ROLE_LABEL` definidos em T3/T4 e usados com o mesmo nome em T5.
- Fora do escopo (YAGNI): lançador editar/excluir nota alheia; lançador ver relatórios próprios; mais papéis além de `viewer` e `launcher`.
