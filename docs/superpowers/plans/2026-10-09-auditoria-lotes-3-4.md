# Auditoria: lotes 3 e 4 — plano de implantação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** fechar os achados restantes da auditoria de 2026-10-08. O lote 3 cobre banco e segurança e traz migrations. O lote 4 cobre dívida de código. Depois do merge pelo gate, a produção recebe as migrations (aplicadas pelo dono) e a imagem nova.

**Architecture:** o lote 3 tem duas migrations aditivas, cada uma com o seu teste pgTAP, e dois ajustes no servidor: o rate limit e o CSP. O lote 4 só move e une código existente, sem mudar comportamento visível. A exceção é a fila offline, que passa a parar por um código estruturado em vez do texto da mensagem. Cada tarefa é um commit verificável.

**Tech Stack:** Next.js 16 (App Router, Server Actions), React 19, TypeScript strict, Supabase (Postgres 17, RLS, Storage), Zod 4, Vitest 5, Playwright 1.63, pgTAP.

**Spec:** relatório `auditoria-construlink-2026-10-08.md` (scratchpad da sessão de auditoria). Os itens que este plano implementa estão citados abaixo, com as decisões tomadas:
- **Lote 3, banco:**
  - `expense_creation_requests` ganha FK composta `(expense_id, owner_id)`, índice em `expense_id`, `created_at` e retenção. Retenção decidida: apagar dentro de `create_expense_once` as chaves do próprio dono com mais de 90 dias.
  - A view `work_category_totals` passa a filtrar também por `work_id`, para usar o índice existente.
  - A policy `member_receipts_select` compara uuid com uuid, sem cast na coluna.
  - pgTAP de catálogo cobre funções `SECURITY DEFINER` e privilégios.
  - Privilégios decididos: revogar ALL de `anon` em `public`, inclusive nos default privileges futuros, e revogar `TRUNCATE`/`TRIGGER`/`REFERENCES` de `authenticated`. No banco local, `anon` e `authenticated` hoje têm esses três em todas as tabelas.
- **Lote 3, servidor:**
  - O rate limit da recuperação de senha passa a usar o último valor do `X-Forwarded-For` e a ter teto de memória.
  - CSP: o nonce fica adiado (decisão do Jev). Entra só o `form-action 'self'`.
- **Lote 4:**
  - Unir a duplicação: `session()` repetido em 4 actions, o cálculo de fim de mês (3 cópias), o regex de mês (3), `SITUATIONS` (2), os limites de foto (3 constantes) e a paginação manual em `dashboard/service.ts`.
  - Tirar `formText`/`brlToCents` de `expenses` e levar para `src/lib/form.ts`.
  - `SIGNED_OUT_MESSAGE` passa a ter uma fonte só, e a fila offline para por `code: "signed_out"`.
  - Extrair a escolha de fotos de `expense-form.tsx` para o hook `useReceiptPhotos`.

## Global Constraints

- Node 24; os comandos rodam no worktree, com `node_modules` instalado.
- Toda entrada de Server Action é validada com Zod antes de query (CLAUDE.md). Nada aqui pode relaxar isso.
- Toda função `SECURITY DEFINER` fixa o `search_path` (CLAUDE.md).
- Migration nova nunca edita migration já aplicada. Arquivos novos: `20261009000000_*.sql` e `20261009010000_*.sql`.
- Mudança de schema exige `npm run db:types` e o diff de `src/types/database.generated.ts` commitado.
- Textos de interface em pt-BR; comentários no estilo do arquivo (inglês ou português, conforme o vizinho).
- Merge só por `bash scripts/merge-sem-actions.sh <pr> --banco-conferido`, porque o PR toca `supabase/`.
- Migration em produção só pelo dono, na sequência de `docs/operations/deploy.md#migrations-em-produção`. O agente não tem credencial.

## Review Focus

1. **Convidado (membro) abrindo foto de nota:** a policy de storage reescrita continua liberando a leitura. Um objeto com pasta que não é uuid não pode gerar erro de cast. Teste na Task 1.
2. **Usuário sem sessão:** com `anon` sem privilégio, as páginas públicas e o `/api/health/ready` continuam respondendo. Coberto pelo E2E `foundation`, pelo `navigation-security` e pelo smoke test do deploy.
3. **Reenvio de rascunho offline sem sessão:** a fila precisa parar inteira (`code: "signed_out"`), e não marcar o rascunho como falho. Teste na Task 6.
4. **Foto grande escolhida enquanto a pessoa digita o valor:** a leitura por IA que começa depois da redução não pode sobrescrever o que foi digitado durante a redução. Por isso o hook chama a versão mais recente do callback. Coberto pela Task 10, com a revisão final conferindo o trecho.
5. **Retentativa idempotente recente** (menos de 90 dias) continua devolvendo a mesma despesa depois da purga. Teste na Task 1.

---

### Task 1: migration de integridade e desempenho

**Files:**
- Create: `supabase/migrations/20261009000000_integridade_e_desempenho.sql`
- Create: `supabase/tests/integridade.test.sql`
- Modify: `src/types/database.generated.ts` (gerado)

**Interfaces:**
- Produces: a coluna `expense_creation_requests.created_at timestamptz not null default now()`; a constraint `expense_creation_requests_expense_owner_fkey`; o índice `expense_creation_requests_expense_idx`; o grant `delete` em `expense_creation_requests` para `authenticated`; `create_expense_once` com a mesma assinatura, agora com purga.

- [ ] **Step 1: escrever o pgTAP que falha**

`supabase/tests/integridade.test.sql`:

```sql
BEGIN;
SELECT no_plan();

INSERT INTO auth.users (id, email) VALUES
  ('15000000-0000-4000-8000-0000000000a1', 'integridade-a@construlink.test'),
  ('15000000-0000-4000-8000-0000000000b1', 'integridade-b@construlink.test'),
  ('15000000-0000-4000-8000-0000000000c1', 'integridade-membro@construlink.test');
INSERT INTO public.works (id, owner_id, name) VALUES
  ('25000000-0000-4000-8000-0000000000a1', '15000000-0000-4000-8000-0000000000a1', 'A'),
  ('25000000-0000-4000-8000-0000000000b1', '15000000-0000-4000-8000-0000000000b1', 'B');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('35000000-0000-4000-8000-0000000000a1', '15000000-0000-4000-8000-0000000000a1', '25000000-0000-4000-8000-0000000000a1', 'Materiais', 'material', 0),
  ('35000000-0000-4000-8000-0000000000b1', '15000000-0000-4000-8000-0000000000b1', '25000000-0000-4000-8000-0000000000b1', 'Materiais', 'material', 0);
INSERT INTO public.expenses (id, owner_id, work_id, category_id, amount_cents, description) VALUES
  ('45000000-0000-4000-8000-0000000000b1', '15000000-0000-4000-8000-0000000000b1', '25000000-0000-4000-8000-0000000000b1', '35000000-0000-4000-8000-0000000000b1', 100, 'de B');
INSERT INTO public.work_members (work_id, user_id) VALUES ('25000000-0000-4000-8000-0000000000a1', '15000000-0000-4000-8000-0000000000c1');
-- chave antiga do dono A, gravada há 91 dias
INSERT INTO public.expense_creation_requests (owner_id, creation_key, work_id, payload, created_at) VALUES
  ('15000000-0000-4000-8000-0000000000a1', '55000000-0000-4000-8000-0000000000a1', '25000000-0000-4000-8000-0000000000a1', '[]', now() - interval '91 days');
-- objeto cuja segunda pasta não é uuid: uma policy com cast direto quebraria a leitura do membro
INSERT INTO storage.objects (bucket_id, name) VALUES ('receipts', '15000000-0000-4000-8000-0000000000a1/nao-e-uuid/x.png');

SELECT has_column('public', 'expense_creation_requests', 'created_at', 'chave de idempotência tem data');
SELECT has_index('public', 'expense_creation_requests', 'expense_creation_requests_expense_idx', 'apagar despesa não varre a tabela de chaves');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"15000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);

SELECT throws_ok($$INSERT INTO public.expense_creation_requests (owner_id, creation_key, work_id, payload, expense_id) VALUES ('15000000-0000-4000-8000-0000000000a1', gen_random_uuid(), '25000000-0000-4000-8000-0000000000a1', '[]', '45000000-0000-4000-8000-0000000000b1')$$,
  '23503', NULL, 'chave não aponta para despesa de outro dono');

SELECT lives_ok($$SELECT public.create_expense_once('55000000-0000-4000-8000-0000000000a2', '[{"work_id":"25000000-0000-4000-8000-0000000000a1","category_id":"35000000-0000-4000-8000-0000000000a1","occurred_on":"2026-10-09","amount_cents":100,"description":"nova","paid":true}]')$$,
  'criação idempotente segue funcionando');
SELECT is((SELECT count(*)::int FROM public.expense_creation_requests WHERE creation_key = '55000000-0000-4000-8000-0000000000a1'), 0, 'chave com mais de 90 dias é apagada na criação seguinte');
SELECT is(public.create_expense_once('55000000-0000-4000-8000-0000000000a2', '[{"work_id":"25000000-0000-4000-8000-0000000000a1","category_id":"35000000-0000-4000-8000-0000000000a1","occurred_on":"2026-10-09","amount_cents":100,"description":"nova","paid":true}]'),
  (SELECT expense_id FROM public.expense_creation_requests WHERE creation_key = '55000000-0000-4000-8000-0000000000a2'),
  'retentativa recente devolve a mesma despesa');

DELETE FROM public.expenses WHERE description = 'nova';
SELECT is((SELECT expense_id FROM public.expense_creation_requests WHERE creation_key = '55000000-0000-4000-8000-0000000000a2'), NULL, 'apagar a despesa só desliga a chave');

SELECT is((SELECT spent_cents FROM public.work_category_totals WHERE category_id = '35000000-0000-4000-8000-0000000000a1'), 0::bigint, 'totais por categoria seguem corretos');

SELECT set_config('request.jwt.claims', '{"sub":"15000000-0000-4000-8000-0000000000c1","role":"authenticated"}', true);
SELECT lives_ok($$SELECT count(*) FROM storage.objects WHERE bucket_id = 'receipts'$$,
  'pasta que não é uuid não quebra a policy do membro');
SELECT is((SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'receipts' AND name LIKE '%/nao-e-uuid/%'), 0, 'e o objeto fica invisível para o membro');

SELECT * FROM finish();
ROLLBACK;
```

- [ ] **Step 2: rodar e ver falhar**

```bash
node node_modules/supabase/dist/supabase.js test db --local --workdir .
```

Esperado: `integridade.test.sql` falha em `has_column` e em `has_index`.

- [ ] **Step 3: escrever a migration**

`supabase/migrations/20261009000000_integridade_e_desempenho.sql`:

```sql
-- Chaves de criação idempotente: o vínculo com a despesa exige o mesmo dono, ganha índice e data,
-- e as chaves com mais de 90 dias são apagadas na criação seguinte do próprio dono.
alter table public.expense_creation_requests
  drop constraint expense_creation_requests_expense_id_fkey,
  add column created_at timestamptz not null default now(),
  add constraint expense_creation_requests_expense_owner_fkey
    foreign key (expense_id, owner_id) references public.expenses (id, owner_id) on delete set null (expense_id);
create index expense_creation_requests_expense_idx on public.expense_creation_requests (expense_id);
grant delete on public.expense_creation_requests to authenticated;

create or replace function public.create_expense_once(p_creation_key uuid, p_rows jsonb) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_previous public.expense_creation_requests%rowtype;
  v_row jsonb;
  v_count integer;
  v_position integer := 0;
  v_group uuid;
  v_id uuid;
  v_first_id uuid;
  v_work uuid;
begin
  if v_owner is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_creation_key is null or p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Invalid creation command' using errcode = '22023';
  end if;
  v_count := jsonb_array_length(p_rows);
  if v_count < 1 or v_count > 24 then raise exception 'Invalid installment count' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_owner::text || ':' || p_creation_key::text, 0));
  -- ponytail: purge runs per owner on every creation; move it to pg_cron if it ever shows in a profile.
  delete from public.expense_creation_requests
    where owner_id = v_owner and created_at < now() - interval '90 days';
  select * into v_previous from public.expense_creation_requests
    where owner_id = v_owner and creation_key = p_creation_key;
  if found then
    if v_previous.payload is distinct from p_rows or v_previous.expense_id is null then
      raise exception 'Creation command already used' using errcode = '22023';
    end if;
    return v_previous.expense_id;
  end if;
  v_work := (p_rows->0->>'work_id')::uuid;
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
    values (v_owner, p_creation_key, v_work, p_rows, v_first_id);
  return v_first_id;
end;
$$;

-- Subconsultas filtram também por work_id: usam o índice (work_id, category_id) em vez de varrer expenses.
create or replace view public.work_category_totals with (security_invoker = true) as
select c.work_id, c.id as category_id, c.name, c.kind, c.position,
  coalesce((select sum(e.amount_cents) from public.expenses e where e.work_id = c.work_id and e.category_id = c.id), 0)::bigint as spent_cents,
  coalesce((select b.planned_cents from public.budget_items b where b.work_id = c.work_id and b.category_id = c.id), 0)::bigint as planned_cents,
  coalesce((select sum(e.amount_cents) from public.expenses e where e.work_id = c.work_id and e.category_id = c.id and e.paid), 0)::bigint as paid_cents,
  coalesce((select sum(e.amount_cents) from public.expenses e where e.work_id = c.work_id and e.category_id = c.id and not e.paid), 0)::bigint as pending_cents
from public.categories c;

-- Membro lendo foto: compara uuid com uuid (usa a PK). O CASE garante que pasta que não é uuid
-- vira NULL antes do cast, em vez de erro.
drop policy member_receipts_select on storage.objects;
create policy member_receipts_select on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and exists (
    select 1 from public.expenses e
    where e.id = case
        when (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then ((storage.foldername(name))[2])::uuid
      end
      and e.owner_id::text = (storage.foldername(name))[1]
      and app_private.is_work_member(e.work_id)
  ));
```

- [ ] **Step 4: aplicar no banco local e rodar pgTAP e integração**

```bash
node node_modules/supabase/dist/supabase.js migration up --local --workdir .
node node_modules/supabase/dist/supabase.js test db --local --workdir .
npm run test:integration
```

Esperado: todos os arquivos `ok`, inclusive `melhorias.test.sql` (leitura de nota por membro), e a integração verde (`expenses-idempotency`).

- [ ] **Step 5: tipos e commit**

```bash
npm run db:types
git add supabase/migrations/20261009000000_integridade_e_desempenho.sql supabase/tests/integridade.test.sql src/types/database.generated.ts
git commit -m "feat(db): integridade e desempenho das chaves, totais e fotos de membro"
```

### Task 2: migration de privilégios e pgTAP de catálogo

**Files:**
- Create: `supabase/migrations/20261009010000_privilegios.sql`
- Create: `supabase/tests/catalogo.test.sql`

**Interfaces:**
- Produces: `anon` sem privilégio em nenhuma tabela ou view de `public`; `authenticated` sem `TRUNCATE`/`TRIGGER`/`REFERENCES`.

- [ ] **Step 1: escrever o pgTAP que falha**

`supabase/tests/catalogo.test.sql`:

```sql
BEGIN;
SELECT plan(4);

SELECT is_empty($$
  SELECT c.relname || ':' || p.priv FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  CROSS JOIN unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) AS p(priv)
  WHERE n.nspname = 'public' AND c.relkind IN ('r', 'v', 'm', 'p') AND has_table_privilege('anon', c.oid, p.priv)
$$, 'anon não tem privilégio em tabela ou view de public');

SELECT is_empty($$
  SELECT c.relname || ':' || p.priv FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  CROSS JOIN unnest(array['TRUNCATE', 'REFERENCES', 'TRIGGER']) AS p(priv)
  WHERE n.nspname = 'public' AND c.relkind IN ('r', 'v', 'm', 'p') AND has_table_privilege('authenticated', c.oid, p.priv)
$$, 'authenticated não tem TRUNCATE, TRIGGER nem REFERENCES');

SELECT is_empty($$
  SELECT p.oid::regprocedure::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname IN ('public', 'app_private') AND p.prosecdef
    AND NOT EXISTS (SELECT 1 FROM unnest(coalesce(p.proconfig, '{}')) AS c WHERE c LIKE 'search_path=%')
$$, 'toda função SECURITY DEFINER fixa o search_path');

SELECT is_empty($$
  SELECT p.oid::regprocedure::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname IN ('public', 'app_private') AND p.prosecdef AND has_function_privilege('anon', p.oid, 'execute')
$$, 'nenhuma função SECURITY DEFINER é executável por anon');

SELECT * FROM finish();
ROLLBACK;
```

- [ ] **Step 2: rodar e ver falhar**

```bash
node node_modules/supabase/dist/supabase.js test db --local --workdir .
```

Esperado: as duas primeiras asserções de `catalogo.test.sql` falham, porque `anon` e `authenticated` têm `TRUNCATE`.

- [ ] **Step 3: escrever a migration**

`supabase/migrations/20261009010000_privilegios.sql`:

```sql
-- O app nunca usa tabela como anon e nunca precisa de TRUNCATE/TRIGGER/REFERENCES.
-- RLS continua sendo a barreira; isto fecha a segunda porta, inclusive para tabelas futuras.
revoke all on all tables in schema public from anon;
revoke truncate, trigger, references on all tables in schema public from authenticated;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke truncate, trigger, references on tables from authenticated;
```

- [ ] **Step 4: aplicar e rodar tudo que toca o banco**

```bash
node node_modules/supabase/dist/supabase.js migration up --local --workdir .
node node_modules/supabase/dist/supabase.js test db --local --workdir .
npm run test:integration
```

Esperado: tudo verde. Se algum teste de integração usar cliente sem sessão esperando lista vazia, ele passa a receber erro 42501. Nesse caso o teste muda para conferir o erro, porque negar acesso é o comportamento desejado.

- [ ] **Step 5: commit**

```bash
git add supabase/migrations/20261009010000_privilegios.sql supabase/tests/catalogo.test.sql
git commit -m "feat(db): anon sem privilégio em public e pgTAP de catálogo"
```

### Task 3: rate limit da recuperação de senha

**Files:**
- Modify: `src/lib/rate-limit.ts`
- Modify: `src/modules/auth/actions.ts:44`
- Test: `tests/unit/rate-limit.test.ts`, `tests/unit/auth-recovery-limit.test.ts`

- [ ] **Step 1: testes que falham**

Em `tests/unit/rate-limit.test.ts`, dentro do `describe` existente:

```ts
  it("keeps memory bounded when keys rotate inside the window", () => {
    const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 1 });
    expect(limiter.check("first", 0).success).toBe(true);
    expect(limiter.check("first", 0).success).toBe(false);
    for (let i = 0; i < 2000; i++) limiter.check(`spoof-${i}`, 0);
    // the oldest live key was evicted to keep the map at its cap
    expect(limiter.check("first", 0).success).toBe(true);
  });
```

Em `tests/unit/auth-recovery-limit.test.ts`, dentro do `describe` existente:

```ts
  it("trocar o primeiro valor do X-Forwarded-For não fura o limite: vale o endereço que o proxy viu", async () => {
    for (let i = 0; i < 6; i++) {
      forwardedFor = `203.0.113.${i}, 10.7.7.7`;
      await requestPasswordRecoveryAction({}, form(`outro${i}@exemplo.com`));
    }
    expect(resetPasswordForEmail).toHaveBeenCalledTimes(5);
  });
```

- [ ] **Step 2: rodar e ver falhar**

```bash
npx vitest run tests/unit/rate-limit.test.ts tests/unit/auth-recovery-limit.test.ts
```

Esperado: os dois testes novos falham.

- [ ] **Step 3: implementar**

`src/lib/rate-limit.ts`: troque o bloco `if (store.size > 1000) { ... }` por:

```ts
      if (store.size > MAX_KEYS) {
        for (const [k, v] of store) if (v.resetAt <= now) store.delete(k);
        // Still full of live keys (someone rotating keys): drop the oldest, so memory stays bounded.
        for (const k of store.keys()) {
          if (store.size <= MAX_KEYS) break;
          store.delete(k);
        }
      }
```

E declare no topo do arquivo: `const MAX_KEYS = 1000;`

`src/modules/auth/actions.ts`: troque a leitura do cabeçalho por:

```ts
    // The proxy (Traefik) appends the address it saw; earlier values come from the client and can be forged.
    const forwarded = (await headers()).get("x-forwarded-for")?.split(",").at(-1)?.trim();
```

- [ ] **Step 4: rodar e ver passar**

```bash
npx vitest run tests/unit/rate-limit.test.ts tests/unit/auth-recovery-limit.test.ts
```

- [ ] **Step 5: commit**

```bash
git add src/lib/rate-limit.ts src/modules/auth/actions.ts tests/unit/rate-limit.test.ts tests/unit/auth-recovery-limit.test.ts
git commit -m "fix(auth): rate limit pelo último hop do X-Forwarded-For e memória limitada"
```

### Task 4: CSP com `form-action 'self'`

**Files:**
- Modify: `next.config.ts` (função `buildContentSecurityPolicy`)
- Test: `tests/unit/security-headers.test.ts`

- [ ] **Step 1: teste que falha.** Em `tests/unit/security-headers.test.ts`, ao lado de cada `toContain("frame-ancestors 'none'")`, acrescente a mesma asserção com `"form-action 'self'"`.
- [ ] **Step 2:** `npx vitest run tests/unit/security-headers.test.ts`. Esperado: FAIL.
- [ ] **Step 3: implementar.** Na lista de `buildContentSecurityPolicy`, logo depois de `"base-uri 'self'",`, inclua `"form-action 'self'",`.
- [ ] **Step 4:** `npx vitest run tests/unit/security-headers.test.ts`. Esperado: PASS.
- [ ] **Step 5: commit**

```bash
git add next.config.ts tests/unit/security-headers.test.ts
git commit -m "fix(security): CSP com form-action 'self'"
```

### Task 5: utilitários de formulário e sessão fora de `expenses`

**Files:**
- Create: `src/lib/form.ts`
- Modify: `src/modules/expenses/form-input.ts`, `src/lib/supabase/server.ts`
- Modify: `src/modules/{expenses,professionals,sharing,works}/actions.ts`, `src/modules/expenses/form-helpers.ts`
- Modify: `tests/unit/expenses-delete-action.test.ts`, `tests/unit/expenses-save-action.test.ts` (mocks)

**Interfaces:**
- Produces: `formText(formData: FormData, key: string): string` e `brlToCents(value: string): number` em `@/lib/form`; `getSession(): Promise<{ db: Db; userId: string } | undefined>` em `@/lib/supabase/server`.

- [ ] **Step 1:** criar `src/lib/form.ts`, movendo `formText` e `brlToCents` de `src/modules/expenses/form-input.ts` com o mesmo corpo. `form-input.ts` passa a importá-los de `@/lib/form` e mantém só `expenseFormToInput`.
- [ ] **Step 2:** em `src/lib/supabase/server.ts`, depois de `createSupabaseServerClient`:

```ts
/** Server Action entry: the request's client and the signed-in user id, or undefined without a valid session. */
export async function getSession() {
  const db = await createSupabaseServerClient();
  const { data } = await db.auth.getUser();
  return data.user ? { db, userId: data.user.id } : undefined;
}
```

- [ ] **Step 3:** nas 4 actions:
  - apague a função local `session()` e troque `await session()` por `await getSession()`;
  - troque `createSupabaseServerClient` por `getSession` no import, quando ele não for mais usado;
  - aponte os imports de `formText`/`brlToCents` para `@/lib/form`.

  Faça o mesmo import em `form-helpers.ts`.
- [ ] **Step 4:** nos dois testes unitários que fazem mock de `@/lib/supabase/server`, acrescente ao objeto do mock:

```ts
getSession: async () => ({ db: { auth: { getUser: async () => ({ data: { user: { id: "owner" } } }) } }, userId: "owner" }),
```

  Mantenha os demais campos que cada teste já usa no `db`.
- [ ] **Step 5:** rodar `grep -rn "async function session()" src` (deve sair vazio), `npm run typecheck` e `npm run test:unit`.
- [ ] **Step 6: commit**

```bash
git add -A src/lib/form.ts src/lib/supabase/server.ts src/modules tests/unit
git commit -m "refactor: formText, brlToCents e getSession em src/lib"
```

### Task 6: fila offline para por código, não por texto

**Files:**
- Modify: `src/modules/shared/result.ts`, `src/modules/expenses/offline-draft.ts`, `src/modules/expenses/draft-sync.tsx`
- Modify: `src/modules/{expenses,professionals,sharing,works}/actions.ts`
- Test: `tests/unit/expenses-offline-draft.test.ts`

**Interfaces:**
- Consumes: `getSession` (Task 5).
- Produces: `ActionState.code?: "signed_out"`; `SIGNED_OUT_MESSAGE` e `NOT_SIGNED_IN: ActionState` em `@/modules/shared/result`; `isBlockingError(state: Pick<ActionState, "code">): boolean`.

- [ ] **Step 1: teste que falha.** Em `tests/unit/expenses-offline-draft.test.ts`, troque as duas asserções de `isBlockingError` por:

```ts
    expect(isBlockingError({ code: "signed_out" })).toBe(true);
    expect(isBlockingError({})).toBe(false);
```

  Importe `SIGNED_OUT_MESSAGE` de `@/modules/shared/result`, se o arquivo ainda o usar.
- [ ] **Step 2:** `npx vitest run tests/unit/expenses-offline-draft.test.ts`. Esperado: FAIL (erro de tipo e de valor).
- [ ] **Step 3: implementar.**
  - Em `shared/result.ts`, acrescente `code?: "signed_out";` a `ActionState` e:

    ```ts
    export const SIGNED_OUT_MESSAGE = "Entre novamente para continuar.";
    /** What every Server Action returns without a session; the offline queue stops on `code`, never on the text. */
    export const NOT_SIGNED_IN: ActionState = { error: SIGNED_OUT_MESSAGE, code: "signed_out" };
    ```

  - Em `offline-draft.ts`, remova a constante local `SIGNED_OUT_MESSAGE` e defina:

    ```ts
    /** O erro vale para a fila toda (parar) ou só para aquele rascunho (marcar e seguir)? */
    export function isBlockingError(state: Pick<ActionState, "code">): boolean {
      return state.code === "signed_out";
    }
    ```

  - Em `draft-sync.tsx`, troque `isBlockingError(result.error)` por `isBlockingError(result)`.
  - Nas 4 actions, apague as constantes `NOT_SIGNED_IN` locais e o `{ error: SIGNED_OUT_MESSAGE }` de professionals, e importe `NOT_SIGNED_IN` de `@/modules/shared/result`.
- [ ] **Step 4:** rodar `grep -rn "Entre novamente para continuar" src` (deve sobrar só `shared/result.ts`), `npm run typecheck` e `npm run test:unit`.
- [ ] **Step 5: commit**

```bash
git add -A src/modules tests/unit
git commit -m "refactor: fila offline para pelo código signed_out"
```

### Task 7: mês e situações com uma fonte só

**Files:**
- Modify: `src/lib/dates.ts`, `src/modules/expenses/service.ts`, `src/modules/expenses/receipt-gallery.ts`, `src/modules/reports/build-report.ts`, `src/modules/reports/params.ts`
- Modify: `src/app/(private)/obras/[workId]/despesas/page.tsx`, `src/app/(private)/obras/[workId]/notas/page.tsx`
- Test: `tests/unit/dates.test.ts`

**Interfaces:**
- Produces: `MONTH_PATTERN: RegExp` e `monthRange(month: string): { from: string; to: string }` em `@/lib/dates`.

- [ ] **Step 1: teste que falha** (`tests/unit/dates.test.ts`):

```ts
import { MONTH_PATTERN, monthRange } from "@/lib/dates";

describe("monthRange", () => {
  it("returns the half-open range of the month, crossing the year in December", () => {
    expect(monthRange("2026-10")).toEqual({ from: "2026-10-01", to: "2026-11-01" });
    expect(monthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2027-01-01" });
  });
  it("accepts only months 01 to 12", () => {
    expect(MONTH_PATTERN.test("2026-12")).toBe(true);
    expect(MONTH_PATTERN.test("2026-13")).toBe(false);
  });
});
```

- [ ] **Step 2:** `npx vitest run tests/unit/dates.test.ts`. Esperado: FAIL (não exportado).
- [ ] **Step 3: implementar** em `src/lib/dates.ts`:

```ts
/** YYYY-MM with month 01 to 12. */
export const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** First day of the month and of the next one (YYYY-MM-DD): the half-open range [from, to). */
export function monthRange(month: string) {
  const [year, m] = month.split("-").map(Number);
  const to = m === 12 ? `${year + 1}-01-01` : `${year}-${String(m + 1).padStart(2, "0")}-01`;
  return { from: `${month}-01`, to };
}
```

- [ ] **Step 4: usar a fonte única.**
  - `expenses/service.ts`, em `listExpenses`: `const { from, to } = monthRange(filters.month); query = query.gte("occurred_on", from).lt("occurred_on", to);`
  - `receipt-gallery.ts`: apague a função local `monthRange` e importe a de `@/lib/dates`.
  - `build-report.ts`, em `dateRange`: `const to = filters.ate ? monthRange(filters.ate).to : undefined;`
  - `reports/params.ts`: `z.string().regex(MONTH_PATTERN, "Mês inválido.")`.
  - As páginas de despesas e de notas: troque a constante local `MONTH` por `MONTH_PATTERN`.
  - Na página de despesas, troque a constante local `SITUATIONS` por `import { SITUATIONS } from "@/modules/reports/build-report";`.
- [ ] **Step 5:** rodar `grep -rn "month === 12\|m === 12" src` (só `src/lib/dates.ts`), `npm run typecheck`, `npm run test:unit` e `npm run test:integration` (filtros por mês da lista e da galeria).
- [ ] **Step 6: commit**

```bash
git add -A src tests/unit/dates.test.ts
git commit -m "refactor: monthRange, MONTH_PATTERN e SITUATIONS com uma fonte só"
```

### Task 8: limites de foto num módulo compartilhado

**Files:**
- Create: `src/modules/expenses/receipt-limits.ts`
- Modify: `src/modules/expenses/receipts.ts`, `src/modules/assistant/receipt-workflow.ts`, `src/modules/expenses/expense-form.tsx`, mais os demais importadores dessas constantes (achados por grep)

**Interfaces:**
- Produces: `MAX_RECEIPT_BYTES` e `MAX_RECEIPT_FILES` em `@/modules/expenses/receipt-limits`, sem import de Node, para uso no cliente e no servidor.

- [ ] **Step 1:** criar o módulo:

```ts
/** Receipt upload limits shared by the form (browser) and the server. No Node imports: the client bundles this file. */
export const MAX_RECEIPT_BYTES = 15 * 1024 * 1024;
export const MAX_RECEIPT_FILES = 5;
```

- [ ] **Step 2:**
  - Em `receipts.ts`, apague as duas constantes e importe-as do módulo novo.
  - Em `receipt-workflow.ts`, `MAX_SCAN_RECEIPT_BYTES` passa a ser `MAX_RECEIPT_BYTES` importado.
  - Em `expense-form.tsx`, `MAX_PHOTOS` passa a ser `MAX_RECEIPT_FILES` importado.
  - Rode `grep -rn "MAX_SCAN_RECEIPT_BYTES\|MAX_RECEIPT_BYTES\|MAX_RECEIPT_FILES\|MAX_PHOTOS" src tests` e ajuste todo importador.
  - `MAX_REQUEST_PHOTO_BYTES` (limite do corpo da requisição, outro conceito) fica onde está.
- [ ] **Step 3:** rodar `grep -rn "15 \* 1024 \* 1024" src` (só `receipt-limits.ts` e `form-helpers.ts`), `npm run typecheck` e `npm run test:unit`.
- [ ] **Step 4: commit**

```bash
git add -A src tests
git commit -m "refactor: limites de foto num módulo compartilhado por cliente e servidor"
```

### Task 9: `loadPayables` usa `readAllPages`

**Files:**
- Modify: `src/modules/dashboard/service.ts`
- Test: `tests/unit/dashboard-service.test.ts` (já cobre falha e sucesso)

- [ ] **Step 1:** `npx vitest run tests/unit/dashboard-service.test.ts` passa antes da mudança (rede de segurança).
- [ ] **Step 2: implementar.**

```ts
import { readAllPages } from "@/modules/shared/pagination";
import type { Db } from "@/modules/shared/result";
import { summarizePayables, type PayablesSummary } from "./payables";

/** Despesas com paid=false da obra (RLS limita ao dono). null se a consulta falhar: nunca afirmar "nada a pagar" sem saber. */
export async function loadPayables(db: Db, workId: string, today: string): Promise<PayablesSummary | null> {
  const rows = await readAllPages((from, to) =>
    db.from("expenses").select("id, description, amount_cents, due_on").eq("work_id", workId).eq("paid", false).order("id").range(from, to),
  );
  return rows ? summarizePayables(rows, today) : null;
}
```

  Mantenha o resto do arquivo.
- [ ] **Step 3:** `npx vitest run tests/unit/dashboard-service.test.ts` e `npm run typecheck`. Esperado: PASS.
- [ ] **Step 4: commit**

```bash
git add src/modules/dashboard/service.ts
git commit -m "refactor: loadPayables com readAllPages"
```

### Task 10: hook `useReceiptPhotos` fora de `expense-form.tsx`

**Files:**
- Create: `src/modules/expenses/use-receipt-photos.ts`
- Modify: `src/modules/expenses/expense-form.tsx`

**Interfaces:**
- Consumes: `shrinkPhoto` (`./shrink-photo`), `MAX_RECEIPT_FILES` (Task 8), `MAX_REQUEST_PHOTO_BYTES` (`./form-helpers`).
- Produces: `useReceiptPhotos(onReady: () => void): { fileNames: string[]; photoError: string; preparingPhotos: boolean; onPick: (event: ChangeEvent<HTMLInputElement>) => Promise<void>; clear: () => void }`.

- [ ] **Step 1: criar o hook** (mesmo comportamento de hoje, com uma correção: o callback chamado depois da redução é o da renderização mais recente, e não o capturado no clique):

```ts
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { MAX_REQUEST_PHOTO_BYTES } from "./form-helpers";
import { MAX_RECEIPT_FILES } from "./receipt-limits";
import { shrinkPhoto } from "./shrink-photo";

export function photosError(files: File[]) {
  if (files.length > MAX_RECEIPT_FILES) return `Escolha no máximo ${MAX_RECEIPT_FILES} fotos.`;
  if (files.reduce((sum, file) => sum + file.size, 0) > MAX_REQUEST_PHOTO_BYTES) return "As fotos juntas passam de 15 MiB. Escolha menos fotos.";
  return "";
}

/** Photo picker: names for the label, the count/size error and the shrinking in between. */
export function useReceiptPhotos(onReady: () => void) {
  const [fileNames, setFileNames] = useState<string[]>([]);
  const [photoError, setPhotoError] = useState("");
  const [preparingPhotos, setPreparingPhotos] = useState(false);
  const pick = useRef(0);
  // Shrinking is async: call the latest onReady, so the reading sees fields typed meanwhile.
  const ready = useRef(onReady);
  useEffect(() => {
    ready.current = onReady;
  });

  async function onPick(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const picked = Array.from(input.files ?? []);
    const current = ++pick.current;
    setFileNames(picked.map((file) => file.name));
    setPhotoError("");
    setPreparingPhotos(true);
    // Shrink once here: the reading and the save both send what the input holds.
    const photos = await Promise.all(picked.map(shrinkPhoto));
    if (current !== pick.current) return;
    if (photos.some((photo, index) => photo !== picked[index])) {
      const transfer = new DataTransfer();
      for (const photo of photos) transfer.items.add(photo);
      input.files = transfer.files;
    }
    setPreparingPhotos(false);
    setPhotoError(photosError(photos));
    if (photos.length) ready.current();
  }

  function clear() {
    setFileNames([]);
    setPhotoError("");
  }

  return { fileNames, photoError, preparingPhotos, onPick, clear };
}
```

- [ ] **Step 2: usar no formulário.** Em `expense-form.tsx`:
  - apague `photosError`, os estados `fileNames`, `photoError` e `preparingPhotos`, e o ref `photoPick`;
  - declare `const photos = useReceiptPhotos(readReceipt);` depois da função `readReceipt` (é uma declaração de função, então já está içada);
  - troque os usos: `fileNames` por `photos.fileNames`, `photoError` por `photos.photoError`, `preparingPhotos` por `photos.preparingPhotos`;
  - no input, `onChange={(event) => { setScanError(""); void photos.onPick(event); }}`;
  - no bloco de "Salvar e lançar outra", troque `setFileNames([]); setPhotoError("");` por `photos.clear();`.

  O `MAX_PHOTOS` do texto de ajuda vira `MAX_RECEIPT_FILES`, já feito na Task 8.
- [ ] **Step 3:** rodar `npm run lint`, `npm run typecheck`, `npm run test:unit` e o E2E do formulário:

```bash
CONSTRULINK_E2E_CONFIG=valid npx playwright test e2e/receipt-scanner.spec.ts e2e/expenses.spec.ts e2e/expense-regressions.spec.ts
```

  Esperado: tudo verde, inclusive "foto grande é reduzida no aparelho antes de subir" e "a delayed scan preserves fields edited while it was pending".
- [ ] **Step 4:** conferir com `wc -l src/modules/expenses/expense-form.tsx` que o arquivo encolheu.
- [ ] **Step 5: commit**

```bash
git add src/modules/expenses/use-receipt-photos.ts src/modules/expenses/expense-form.tsx
git commit -m "refactor: hook useReceiptPhotos sai do formulário de despesa"
```

### Task 11: documentação, verificação completa, merge e deploy

**Files:**
- Modify: `CHANGELOG.md` (`[Não lançado]`)
- Modify: `README.md` (seção Banco: privilégios de `anon`)

- [ ] **Step 1:** registrar no CHANGELOG:
  - Corrigido: rate limit e retenção das chaves.
  - Mudado: privilégios, view de totais, policy de foto de membro e CSP com `form-action`.
  - Refatoração interna: os itens do lote 4.
- [ ] **Step 2:** verificação local completa:

```bash
npm run lint
npm run typecheck
npm run test:unit
node node_modules/supabase/dist/supabase.js test db --local --workdir .
npm run test:integration
CONSTRULINK_E2E_CONFIG=valid npm run test:e2e
```

- [ ] **Step 3:** revisão final da branch inteira, com um revisor novo, contra este plano e o Review Focus.
- [ ] **Step 4:** push, PR e `bash scripts/merge-sem-actions.sh <pr> --banco-conferido`.
- [ ] **Step 5 (dono):** aplicar as migrations `20261009000000` e `20261009010000` em produção, na ordem de `deploy.md`: backup, `migration list`, `db push --dry-run`, `db push`.
- [ ] **Step 6:** deploy na `<host-de-producao>` pelo roteiro `release-<sha>-deploy.py`, `verify-release.mjs`, tag `deploy-AAAA-MM-DD` e uma linha em `environment-record.md` (PR de docs com merge pelo gate).
