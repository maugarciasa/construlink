# Obra e pessoas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Acrescentar à obra: diário de obra com fotos, cronograma por fases, medição por profissional com liberação de pagamento por etapa, documentos com validade, cotações de fornecedores e estoque com lista de compras. Também leva o andamento (% do diário) ao link público.

**Architecture:** Cinco módulos independentes em `src/modules/` (`diary`, `schedule`, `measurements`, `documents`, `quotes`, `stock`), cada um com `schema.ts` (Zod), `service.ts` (regra, sobre um `Db`), `actions.ts` (valida e chama o serviço) e componentes. Fotos do diário e documentos compartilham uma tabela `work_files` e um bucket privado `work-files` (caminho `<dono>/<obra>/<uuid>.<ext>`). Todas as tabelas seguem o padrão do projeto: `owner_id` com FK composta `(work_id, owner_id)` para `works`, RLS do dono, leitura do acompanhante por `app_private.is_work_viewer` (plano 01). O lançador só escreve no diário (e nas fotos dele). Liberar uma medição cria uma despesa "a pagar" com `create_expense_once`, usando o id da medição como chave de idempotência.

**Tech Stack:** Postgres/RLS (migrations `20261010031000` a `20261010065000`), Supabase Storage, Next.js Server Components e Actions, Zod 4, Vitest, pgTAP.

**Spec:** pedido do dono (2026-10-10): "Obra e pessoas completo": cronograma e diário de obra, medição por profissional (avanço do serviço e liberação do pagamento por etapa), contratos e documentos (alvará, ART, projetos), cotações (comparar orçamentos de fornecedores antes de comprar), lista de compras e estoque (material comprado e o que sobrou).

## Global Constraints

Valem as de [2026-10-10-roadmap-funcionalidades.md](2026-10-10-roadmap-funcionalidades.md). Específicas:

- Pré-requisito: plano 01 integrado (`getWorkAccess`, `app_private.is_work_viewer`, `app_private.is_work_launcher`).
- Arquivos: máximo 15 MiB (`MAX_RECEIPT_BYTES` de `@/modules/expenses/receipt-limits`), formatos JPEG, PNG, WebP e PDF; nome de arquivo no Storage sempre `uuid` novo (nunca `upsert`).
- Download só por URL assinada de 60 segundos gerada no servidor depois de a RLS aprovar a leitura da linha em `work_files`.
- Escrita: dono em tudo. Lançador só cria e vê as próprias entradas de diário e as fotos dessas entradas. Acompanhante só lê (e não vê medição se a obra não o autorizar: por padrão vê, pois já vê combinados e despesas).
- Estoque e cotações guardam quantidade como `numeric(12,3)`; no TS, `number` (sem aritmética monetária).
- Dinheiro em centavos; percentuais inteiros 0 a 100.
- Cada módulo tem um link na navegação da obra, visível conforme o papel (função `linkAllowed` do plano 01).

## Review Focus

1. Duas medições com o mesmo percentual, ou percentual menor que a anterior: recusado pelo banco (gatilho) e pela tela, mesmo por chamada direta. Teste: pgTAP e integração, Tarefa 5.
2. Soma dos valores liberados de um combinado chega exatamente ao valor combinado ao atingir 100% (arredondamento por diferença acumulada). Teste: unitário, Tarefa 5.
3. Clique duplo em "Liberar pagamento": uma só despesa. Teste: integração, Tarefa 5.
4. Lançador baixa documento, vê foto de diário de outra pessoa ou lê medição: recusado. Teste: pgTAP, Tarefas 1 e 5.
5. Arquivo de 16 MiB, tipo `.exe` renomeado para `.pdf`, ou nome com `../`: recusado sem gravar objeto no Storage. Teste: integração, Tarefa 2.
6. Estoque com saída maior que o saldo: o saldo mostra negativo em vermelho e a lista de compras inclui o item; nada quebra. Teste: unitário, Tarefa 8.

---

### Task 1: Migration de arquivos, diário e cronograma

**Files:**
- Create: `supabase/migrations/20261010031000_diario_cronograma_arquivos.sql`
- Create: `supabase/tests/diario_arquivos.test.sql`
- Modify: `src/types/database.generated.ts` (gerado)

**Interfaces:**
- Produces (SQL): `public.work_files`, `public.work_diary_entries`, `public.work_phases`; bucket `work-files`.

- [ ] **Step 1: Migration**

```sql
-- Arquivos da obra (fotos do diário e documentos), diário de obra e fases do cronograma.

create table public.work_diary_entries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  entry_on date not null default (now() at time zone 'America/Sao_Paulo')::date,
  weather text check (weather is null or weather in ('sol', 'nublado', 'chuva', 'outro')),
  workers smallint check (workers is null or workers between 0 and 500),
  note text not null check (length(btrim(note)) between 1 and 2000),
  progress_pct smallint check (progress_pct is null or progress_pct between 0 and 100),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  unique (id, work_id)
);
create index work_diary_entries_work_idx on public.work_diary_entries (work_id, entry_on desc);

create table public.work_files (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  kind text not null check (kind in ('diary', 'document')),
  ref_id uuid,
  doc_type text check (doc_type is null or doc_type in ('alvara', 'art', 'projeto', 'contrato', 'outro')),
  title text not null check (length(btrim(title)) between 1 and 150),
  storage_path text not null,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes int not null check (size_bytes > 0 and size_bytes <= 15728640),
  expires_on date,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  foreign key (ref_id, work_id) references public.work_diary_entries (id, work_id) on delete cascade,
  check (kind <> 'document' or doc_type is not null),
  check (kind <> 'diary' or ref_id is not null),
  check (kind <> 'document' or ref_id is null),
  check (storage_path like owner_id::text || '/' || work_id::text || '/%')
);
create index work_files_work_idx on public.work_files (work_id, kind, created_at desc);
create index work_files_ref_idx on public.work_files (ref_id);

create table public.work_phases (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 80),
  planned_start date not null,
  planned_end date not null,
  percent_done smallint not null default 0 check (percent_done between 0 and 100),
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  unique (work_id, name),
  check (planned_end >= planned_start)
);

do $$
declare t text;
begin
  foreach t in array array['work_diary_entries', 'work_files', 'work_phases'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', t || '_owner', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
  foreach t in array array['work_diary_entries', 'work_phases'] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated_at', t);
  end loop;
  foreach t in array array['work_diary_entries', 'work_files', 'work_phases'] loop
    execute format('create policy %I on public.%I for select to authenticated using (app_private.is_work_viewer(work_id))', t || '_viewer_select', t);
  end loop;
end $$;

-- Lançador (mestre de obras): escreve e vê só o PRÓPRIO diário e as fotos dele.
create policy work_diary_entries_launcher_select on public.work_diary_entries for select to authenticated
  using (app_private.is_work_launcher(work_id) and created_by = (select auth.uid()));
create policy work_diary_entries_launcher_insert on public.work_diary_entries for insert to authenticated
  with check (
    app_private.is_work_launcher(work_id) and created_by = (select auth.uid())
    and owner_id = (select w.owner_id from public.works w where w.id = work_id)
  );
create policy work_files_launcher_select on public.work_files for select to authenticated
  using (kind = 'diary' and app_private.is_work_launcher(work_id) and created_by = (select auth.uid()));
create policy work_files_launcher_insert on public.work_files for insert to authenticated
  with check (
    kind = 'diary' and app_private.is_work_launcher(work_id) and created_by = (select auth.uid())
    and owner_id = (select w.owner_id from public.works w where w.id = work_id)
  );

-- Storage: pasta <donoDaObra>/<obra>/<uuid>.<ext>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('work-files', 'work-files', false, 15728640, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

create policy work_files_owner_all on storage.objects for all to authenticated
  using (bucket_id = 'work-files' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'work-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy work_files_viewer_select on storage.objects for select to authenticated
  using (bucket_id = 'work-files' and exists (
    select 1 from public.work_files f where f.storage_path = name and app_private.is_work_viewer(f.work_id)));
create policy work_files_launcher_select_obj on storage.objects for select to authenticated
  using (bucket_id = 'work-files' and exists (
    select 1 from public.work_files f
    where f.storage_path = name and f.kind = 'diary' and f.created_by = (select auth.uid()) and app_private.is_work_launcher(f.work_id)));
create policy work_files_launcher_insert_obj on storage.objects for insert to authenticated
  with check (bucket_id = 'work-files' and exists (
    select 1 from public.works w
    where w.id = case
        when (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then ((storage.foldername(name))[2])::uuid
      end
      and w.owner_id::text = (storage.foldername(name))[1]
      and app_private.is_work_launcher(w.id)));
```

Atenção: os nomes `work_files_*` das policies de Storage não colidem com as policies da tabela porque ficam em outra tabela (`storage.objects`); manter o sufixo `_obj` só onde o nome repetiria.

- [ ] **Step 2: Teste pgTAP** (`supabase/tests/diario_arquivos.test.sql`), no padrão de `lancador.test.sql` (usuários `16...01` dono, `16...02` lançador, `16...03` acompanhante, `16...04` estranho; uma obra; um membro de cada papel). Asserções mínimas:
  - RLS ligado nas 3 tabelas novas.
  - Dono insere entrada de diário; lançador insere a própria (com `owner_id` do dono) e vê só a dele; lançador não atualiza nem apaga; acompanhante vê todas; estranho vê zero.
  - `work_files`: lançador insere `kind = 'diary'` com `ref_id` da própria entrada; insert `kind = 'document'` pelo lançador falha (`42501`); acompanhante lê documentos; check `storage_path like owner/work/%` rejeita caminho de outra obra (`23514`).
  - `work_phases`: lançador vê 0, acompanhante vê todas; `planned_end < planned_start` falha (`23514`).
  - Storage: linha de `storage.objects` com `bucket_id = 'work-files'` e nome `<dono>/<obra>/<uuid>.jpg` é legível pelo acompanhante quando existe a linha em `work_files`, e não pelo estranho.

- [ ] **Step 3: Rodar e commitar**

Run: `npm run db:reset:local && npm run test:db && npm run db:types`
Expected: PASS.

```bash
git add supabase src/types/database.generated.ts
git commit -m "feat(banco): arquivos da obra, diário e cronograma"
```

---

### Task 2: Serviço de arquivos da obra

**Files:**
- Create: `src/modules/shared/file-types.ts`
- Create: `src/modules/documents/work-files.ts`
- Test: `tests/integration/work-files.test.ts`, `tests/unit/file-types.test.ts`

**Interfaces:**
- Produces:
  - `FILE_EXTENSIONS: Record<string, string>` e `isAllowedFileType(mime: string): boolean`
  - `WORK_FILES_BUCKET = "work-files"`
  - `interface WorkFileMeta { kind: "diary" | "document"; refId?: string; docType?: DocType; title: string; expiresOn?: string }`
  - `type DocType = "alvara" | "art" | "projeto" | "contrato" | "outro"`
  - `attachWorkFile(db: Db, ownerId: string, workId: string, meta: WorkFileMeta, file: { bytes: Uint8Array; mimeType: string }): Promise<ServiceResult<{ id: string }>>`
  - `signedWorkFileUrls(db: Db, paths: string[], seconds?: number): Promise<Record<string, string>>`
  - `deleteWorkFile(db: Db, fileId: string): Promise<ServiceResult>`

- [ ] **Step 1: Teste unitário (falha) e implementação de `file-types.ts`**

```ts
// tests/unit/file-types.test.ts
import { expect, it } from "vitest";
import { FILE_EXTENSIONS, isAllowedFileType } from "@/modules/shared/file-types";
it("aceita só os 4 formatos", () => {
  for (const mime of ["image/jpeg", "image/png", "image/webp", "application/pdf"]) expect(isAllowedFileType(mime)).toBe(true);
  for (const mime of ["application/x-msdownload", "text/html", "image/svg+xml", ""]) expect(isAllowedFileType(mime)).toBe(false);
  expect(FILE_EXTENSIONS["application/pdf"]).toBe("pdf");
});
```

```ts
// src/modules/shared/file-types.ts
export const FILE_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};
export const isAllowedFileType = (mime: string) => Object.hasOwn(FILE_EXTENSIONS, mime);
```

- [ ] **Step 2: `work-files.ts`**

```ts
import { randomUUID } from "node:crypto";
import { fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";
import { MAX_RECEIPT_BYTES } from "@/modules/expenses/receipt-limits";
import { FILE_EXTENSIONS, isAllowedFileType } from "@/modules/shared/file-types";

export const WORK_FILES_BUCKET = "work-files";
export type DocType = "alvara" | "art" | "projeto" | "contrato" | "outro";
export interface WorkFileMeta { kind: "diary" | "document"; refId?: string; docType?: DocType; title: string; expiresOn?: string }

/** Sobe para `<dono>/<obra>/<uuid>.<ext>` e registra; se a linha falhar, remove o objeto (sem órfão). */
export async function attachWorkFile(
  db: Db, ownerId: string, workId: string, meta: WorkFileMeta, file: { bytes: Uint8Array; mimeType: string },
): Promise<ServiceResult<{ id: string }>> {
  if (!isAllowedFileType(file.mimeType)) return fail("Formato não suportado. Envie PDF, JPEG, PNG ou WebP.");
  if (file.bytes.byteLength < 1 || file.bytes.byteLength > MAX_RECEIPT_BYTES) return fail("O arquivo deve ter entre 1 byte e 15 MiB.");
  const title = meta.title.trim();
  if (!title || title.length > 150) return fail("Informe um título de até 150 letras.");
  const path = `${ownerId}/${workId}/${randomUUID()}.${FILE_EXTENSIONS[file.mimeType]}`;
  const up = await db.storage.from(WORK_FILES_BUCKET).upload(path, file.bytes, { contentType: file.mimeType, upsert: false });
  if (up.error) return fail(GENERIC_ERROR);
  const row = await db.from("work_files").insert({
    owner_id: ownerId, work_id: workId, kind: meta.kind, ref_id: meta.refId ?? null, doc_type: meta.docType ?? null,
    title, storage_path: path, mime_type: file.mimeType, size_bytes: file.bytes.byteLength, expires_on: meta.expiresOn ?? null,
  }).select("id").single();
  if (row.error) {
    await db.storage.from(WORK_FILES_BUCKET).remove([path]);
    return fail(GENERIC_ERROR);
  }
  return { ok: true, data: { id: row.data.id } };
}

/** URL assinada só para caminhos que a RLS deixou o usuário ler (a lista vem de uma consulta já filtrada). */
export async function signedWorkFileUrls(db: Db, paths: string[], seconds = 60): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const res = await db.storage.from(WORK_FILES_BUCKET).createSignedUrls(paths, seconds);
  const out: Record<string, string> = {};
  for (const item of res.data ?? []) if (item.path && item.signedUrl) out[item.path] = item.signedUrl;
  return out;
}

export async function deleteWorkFile(db: Db, fileId: string): Promise<ServiceResult> {
  const row = await db.from("work_files").delete().eq("id", fileId).select("storage_path");
  if (row.error || row.data.length === 0) return fail(GENERIC_ERROR);
  await db.storage.from(WORK_FILES_BUCKET).remove([row.data[0].storage_path]);
  return { ok: true, data: undefined };
}
```

- [ ] **Step 3: Teste de integração** (`tests/integration/work-files.test.ts`): com `createScenario` — dono sobe um PNG de 1×1 (bytes de 67 B) como documento; (a) a linha existe; (b) `signedWorkFileUrls` devolve URL que responde 200 por `fetch`; (c) acompanhante (convite `viewer`) lista a linha e obtém URL; (d) estranho não vê a linha; (e) arquivo de `MAX_RECEIPT_BYTES + 1` e mime `application/x-msdownload` voltam `ok: false` e `storage.list` não ganha objeto; (f) `deleteWorkFile` remove linha e objeto.

Run: `npx vitest run tests/unit/file-types.test.ts` e `npm run test:integration -- work-files`. Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add src tests
git commit -m "feat: serviço de arquivos da obra"
```

---

### Task 3: Diário de obra

**Files:**
- Create: `src/modules/diary/schema.ts`, `service.ts`, `actions.ts`, `diary-form.tsx`, `diary-list.tsx`
- Create: `src/app/(private)/obras/[workId]/diario/page.tsx`
- Test: `tests/unit/diary-schema.test.ts`, `tests/integration/diary.test.ts`

**Interfaces:**
- Produces:
  - `diaryEntryInputSchema` (Zod) → `DiaryEntryInput { workId; entryOn; weather: "sol"|"nublado"|"chuva"|"outro"|null; workers: number|null; note; progressPct: number|null }`
  - `saveDiaryEntry(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ id: string }>>`
  - `listDiary(db: Db, workId: string, limit?: number): Promise<ServiceResult<DiaryEntry[]>>` com `DiaryEntry { id; entryOn; weather; workers; note; progressPct; createdBy: string | null; photos: { id: string; path: string; title: string }[] }`
  - `deleteDiaryEntry(db: Db, id: string): Promise<ServiceResult>` (dono; remove as fotos)
  - `saveDiaryEntryAction`, `deleteDiaryEntryAction`

- [ ] **Step 1: Schema com teste**

```ts
// src/modules/diary/schema.ts
import { z } from "zod";
import { isISODate } from "@/lib/dates";
import { todayISO } from "@/lib/format";

const optionalInt = (max: number) =>
  z.union([z.number().int().min(0).max(max), z.null()]);

export const diaryEntryInputSchema = z.object({
  workId: z.uuid(),
  entryOn: z.string().refine(isISODate, "Data inválida").refine((d) => d <= todayISO(), "O diário não aceita data futura"),
  weather: z.enum(["sol", "nublado", "chuva", "outro"]).nullable(),
  workers: optionalInt(500),
  note: z.string().trim().min(1, "Escreva o que aconteceu hoje").max(2000, "Texto longo demais (máximo 2000 letras)"),
  progressPct: optionalInt(100),
});
export type DiaryEntryInput = z.infer<typeof diaryEntryInputSchema>;
```

```ts
// tests/unit/diary-schema.test.ts
import { describe, expect, it } from "vitest";
import { diaryEntryInputSchema } from "@/modules/diary/schema";
const ok = { workId: "11111111-1111-4111-8111-111111111111", entryOn: "2026-10-01", weather: null, workers: null, note: "Concretagem da laje", progressPct: null };
describe("diaryEntryInputSchema", () => {
  it("aceita o mínimo", () => expect(diaryEntryInputSchema.safeParse(ok).success).toBe(true));
  it("recusa futuro, texto vazio e percentual > 100", () => {
    expect(diaryEntryInputSchema.safeParse({ ...ok, entryOn: "2999-01-01" }).success).toBe(false);
    expect(diaryEntryInputSchema.safeParse({ ...ok, note: "   " }).success).toBe(false);
    expect(diaryEntryInputSchema.safeParse({ ...ok, progressPct: 101 }).success).toBe(false);
  });
});
```

Run (FAIL, depois PASS): `npx vitest run tests/unit/diary-schema.test.ts`.

- [ ] **Step 2: Serviço**

```ts
// src/modules/diary/service.ts
import { fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";
import { signedWorkFileUrls } from "@/modules/documents/work-files";
import { diaryEntryInputSchema } from "./schema";

export interface DiaryEntry {
  id: string; entryOn: string; weather: string | null; workers: number | null; note: string; progressPct: number | null;
  createdBy: string | null; photos: { id: string; path: string; title: string }[];
}

export async function saveDiaryEntry(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ id: string }>> {
  const parsed = diaryEntryInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Dados inválidos");
  const v = parsed.data;
  // owner_id é o dono da obra (também quando quem grava é o lançador); created_by vem de auth.uid().
  const res = await db.from("work_diary_entries").insert({
    owner_id: ownerId, work_id: v.workId, entry_on: v.entryOn, weather: v.weather, workers: v.workers, note: v.note, progress_pct: v.progressPct,
  }).select("id").single();
  return res.error ? fail(GENERIC_ERROR) : { ok: true, data: { id: res.data.id } };
}

export async function listDiary(db: Db, workId: string, limit = 60): Promise<ServiceResult<DiaryEntry[]>> {
  const entries = await db.from("work_diary_entries")
    .select("id, entry_on, weather, workers, note, progress_pct, created_by")
    .eq("work_id", workId).order("entry_on", { ascending: false }).order("created_at", { ascending: false }).limit(limit);
  if (entries.error) return fail(GENERIC_ERROR);
  const ids = entries.data.map((e) => e.id);
  const files = ids.length
    ? await db.from("work_files").select("id, ref_id, title, storage_path").eq("kind", "diary").in("ref_id", ids)
    : { data: [], error: null };
  if (files.error) return fail(GENERIC_ERROR);
  return {
    ok: true,
    data: entries.data.map((e) => ({
      id: e.id, entryOn: e.entry_on, weather: e.weather, workers: e.workers, note: e.note, progressPct: e.progress_pct, createdBy: e.created_by,
      photos: (files.data ?? []).filter((f) => f.ref_id === e.id).map((f) => ({ id: f.id, path: f.storage_path, title: f.title })),
    })),
  };
}

export async function deleteDiaryEntry(db: Db, id: string): Promise<ServiceResult> {
  // as linhas de work_files caem por ON DELETE CASCADE; os objetos do Storage saem aqui.
  const files = await db.from("work_files").select("storage_path").eq("ref_id", id);
  const res = await db.from("work_diary_entries").delete().eq("id", id).select("id");
  if (res.error || res.data.length === 0) return fail(GENERIC_ERROR);
  const paths = (files.data ?? []).map((f) => f.storage_path);
  if (paths.length) await db.storage.from("work-files").remove(paths);
  return { ok: true, data: undefined };
}

export { signedWorkFileUrls };
```

- [ ] **Step 3: Actions** — `saveDiaryEntryAction` segue `professionals/actions.ts`: `getSession` → `NOT_SIGNED_IN`; `getWorkAccess(s.db, s.userId, workId)`; permitido para `owner` e `launcher` (`canLaunchExpense`), recusado para `viewer` com `READ_ONLY_ERROR`; monta o input (`weather` vazio vira `null`, `workers` e `progressPct` vazios viram `null`, `Number(...)` nos demais); chama `saveDiaryEntry(s.db, access.ownerId, input)`; depois sobe cada `File` do campo `photo` (até 6, `attachWorkFile(s.db, access.ownerId, workId, { kind: "diary", refId: id, title: "Foto do diário" }, ...)`); se alguma foto falhar devolve `{ error: "Entrada salva, mas a foto não subiu: ..." , id }` como a despesa faz; `revalidatePath(`/obras/${workId}`, "layout")`. `deleteDiaryEntryAction` só dono (`isReadOnlyWork`).

- [ ] **Step 4: Teste de integração** (`tests/integration/diary.test.ts`): dono salva entrada; lançador (convite `launcher`) salva a dele e `listDiary` do lançador devolve só 1; acompanhante lista as 2; estranho `ok` com lista vazia; foto anexada aparece em `photos`; `deleteDiaryEntry` remove foto do Storage.

- [ ] **Step 5: Tela** `diario/page.tsx` (Server Component, padrão de `profissionais/page.tsx`): `loadWorkData(workId, (db) => listDiary(db, workId))`; `canWrite = role === "owner" || role === "launcher"`; `DiaryForm` (client; campos data com `max={today}`, clima `<select>`, pessoas, andamento %, texto, `<input type="file" name="photo" accept="image/*" capture="environment" multiple>`); `DiaryList` mostra cada entrada com fotos (`<img>` com URL de `signedWorkFileUrls(db, paths, 300)` pedida na página, `loading="lazy"`, `alt` = "Foto do diário de dd/mm") e botão de excluir só para dono. Texto do estado vazio: "Nenhum registro ainda. Anote o que foi feito hoje e anexe fotos."

- [ ] **Step 6: Commit**

```bash
git add src tests
git commit -m "feat: diário de obra com fotos"
```

---

### Task 4: Cronograma por fases

**Files:**
- Create: `src/modules/schedule/phase-status.ts`, `schema.ts`, `service.ts`, `actions.ts`, `phase-form.tsx`, `phase-list.tsx`
- Create: `src/app/(private)/obras/[workId]/cronograma/page.tsx`
- Test: `tests/unit/phase-status.test.ts`, `tests/integration/schedule.test.ts`

**Interfaces:**
- Produces:
  - `type PhaseStatus = "done" | "late" | "running" | "planned"`
  - `phaseStatus(phase: { plannedStart: string; plannedEnd: string; percentDone: number }, today: string): PhaseStatus`
  - `phaseInputSchema` → `{ workId, name (1..80), plannedStart, plannedEnd (>= plannedStart), percentDone (0..100) }`
  - `listPhases(db, workId)`, `savePhase(db, ownerId, input)` (cria ou atualiza pelo `name` normalizado, como `saveAgreement`), `deletePhase(db, id)`

- [ ] **Step 1: Teste da regra (falha) e implementação**

```ts
// tests/unit/phase-status.test.ts
import { describe, expect, it } from "vitest";
import { phaseStatus } from "@/modules/schedule/phase-status";
const p = (plannedStart: string, plannedEnd: string, percentDone: number) => ({ plannedStart, plannedEnd, percentDone });
describe("phaseStatus", () => {
  const today = "2026-10-10";
  it("concluída vence qualquer data", () => expect(phaseStatus(p("2026-01-01", "2026-02-01", 100), today)).toBe("done"));
  it("atrasada: fim passou e não chegou a 100%", () => expect(phaseStatus(p("2026-09-01", "2026-10-09", 80), today)).toBe("late"));
  it("em andamento: hoje dentro do período (inclusive o último dia)", () => {
    expect(phaseStatus(p("2026-10-01", "2026-10-10", 10), today)).toBe("running");
    expect(phaseStatus(p("2026-10-10", "2026-10-20", 0), today)).toBe("running");
  });
  it("planejada: começa depois de hoje", () => expect(phaseStatus(p("2026-10-11", "2026-11-01", 0), today)).toBe("planned"));
});
```

```ts
// src/modules/schedule/phase-status.ts
export type PhaseStatus = "done" | "late" | "running" | "planned";
export function phaseStatus(phase: { plannedStart: string; plannedEnd: string; percentDone: number }, today: string): PhaseStatus {
  if (phase.percentDone >= 100) return "done";
  if (phase.plannedEnd < today) return "late";
  if (phase.plannedStart <= today) return "running";
  return "planned";
}
```

- [ ] **Step 2: Schema, serviço e ações** no padrão de `professionals` (`schema.ts` com `z.object` + `.refine((v) => v.plannedEnd >= v.plannedStart, "A data final deve ser igual ou depois da inicial")`, datas validadas com `isISODate`; `savePhase` faz `select` das fases da obra, acha a de mesmo nome normalizado (`normalizeName` de `@/modules/professionals/group`) e faz `update` ou `insert`; `position` = quantidade atual; ações só dono; `revalidatePath`).

- [ ] **Step 3: Teste de integração** (`tests/integration/schedule.test.ts`): dono cria 2 fases e lista na ordem de `planned_start`; atualizar o `percent_done` de uma fase pelo mesmo nome não duplica; fim antes do início volta `ok: false`; acompanhante lê; lançador lê zero fases.

- [ ] **Step 4: Tela** `cronograma/page.tsx`: lista por fase com selo (`Badge`: Concluída, Atrasada em vermelho, Em andamento, Planejada), período `dd/mm – dd/mm`, `<progress value={percentDone}>`; formulário de nova fase e botão de excluir só para dono; cabeçalho mostra a previsão de término da obra (`work.expected_end_on`) quando existir. `today = todayISO()`.

- [ ] **Step 5: Commit**

```bash
git add src tests
git commit -m "feat: cronograma por fases"
```

---

### Task 5: Medição por profissional e liberação de pagamento

**Files:**
- Create: `supabase/migrations/20261010040000_medicao.sql`
- Create: `supabase/tests/medicao.test.sql`
- Create: `src/modules/measurements/amount.ts`, `schema.ts`, `service.ts`, `actions.ts`, `measurement-form.tsx`, `measurement-list.tsx`
- Create: `src/app/(private)/obras/[workId]/medicao/page.tsx`
- Test: `tests/unit/measurement-amount.test.ts`, `tests/integration/measurements.test.ts`

**Interfaces:**
- Produces:
  - SQL: `public.work_measurements`; gatilho `app_private.check_measurement_progress`.
  - `measurementAmount(agreedCents: number, previousPct: number, newPct: number): number` (diferença de acumulados, arredondamento meio-para-cima, em `bigint` internamente)
  - `createMeasurement(db, ownerId, input): Promise<ServiceResult<{ id: string; amountCents: number }>>` com input `{ workId, agreementId, measuredOn, percentCumulative, note }`
  - `releaseMeasurement(db, ownerId, input: { workId, measurementId, categoryId, dueOn }): Promise<ServiceResult<{ expenseId: string }>>`
  - `listMeasurements(db, workId): Promise<ServiceResult<MeasurementGroup[]>>` com `MeasurementGroup { agreementId; name; kind; agreedCents; releasedPct; rows: MeasurementRow[] }` e `MeasurementRow { id; measuredOn; percentCumulative; amountCents; note: string | null; expenseId: string | null; releasedAt: string | null }`

- [ ] **Step 1: Migration**

```sql
-- Medição: avanço acumulado do serviço de um combinado; liberar uma medição vira uma despesa "a pagar".
alter table public.professional_agreements add constraint professional_agreements_id_work_key unique (id, work_id);

create table public.work_measurements (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  agreement_id uuid not null,
  measured_on date not null default (now() at time zone 'America/Sao_Paulo')::date,
  percent_cumulative smallint not null check (percent_cumulative between 1 and 100),
  amount_cents bigint not null check (amount_cents >= 0),
  note text check (note is null or length(note) <= 500),
  expense_id uuid,
  released_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  foreign key (agreement_id, work_id) references public.professional_agreements (id, work_id) on delete cascade,
  foreign key (expense_id, owner_id) references public.expenses (id, owner_id) on delete set null (expense_id),
  unique (agreement_id, percent_cumulative)
);
create index work_measurements_work_idx on public.work_measurements (work_id, agreement_id, percent_cumulative);

-- O acumulado só cresce: a nova medição precisa passar de todas as anteriores do combinado.
create function app_private.check_measurement_progress() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if exists (
    select 1 from public.work_measurements m
    where m.agreement_id = new.agreement_id and m.percent_cumulative >= new.percent_cumulative
  ) then
    raise exception 'A medição precisa ter percentual maior que a anterior.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger work_measurements_progress before insert on public.work_measurements
  for each row execute function app_private.check_measurement_progress();

alter table public.work_measurements enable row level security;
create policy work_measurements_owner on public.work_measurements for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy work_measurements_viewer_select on public.work_measurements for select to authenticated
  using (app_private.is_work_viewer(work_id));
grant select, insert, update, delete on public.work_measurements to authenticated;
```

O gatilho não é `security definer` de propósito: ele roda com a RLS do chamador e o dono enxerga as próprias linhas. Medição só pode ser apagada se ainda não foi liberada: o app impede (`released_at is null` no `delete`); o banco permite ao dono, que é o único com `delete`.

- [ ] **Step 2: pgTAP** (`supabase/tests/medicao.test.sql`): RLS ligada; dono insere 30% e 60%; inserir 60% de novo e 50% falham com `P0001`; acompanhante vê, lançador vê 0, estranho 0; `expense_id` aponta só para despesa do mesmo `owner_id` (FK composta, `23503`).

- [ ] **Step 3: Regra do valor (falha, depois verde)**

```ts
// tests/unit/measurement-amount.test.ts
import { describe, expect, it } from "vitest";
import { measurementAmount } from "@/modules/measurements/amount";
describe("measurementAmount", () => {
  it("diferença entre acumulados arredondados: a soma fecha o combinado", () => {
    const agreed = 1_000_01; // R$ 1.000,01
    const steps = [33, 66, 100];
    let prev = 0;
    let total = 0;
    for (const pct of steps) { total += measurementAmount(agreed, prev, pct); prev = pct; }
    expect(total).toBe(agreed);
  });
  it("valores simples", () => {
    expect(measurementAmount(900_000, 0, 30)).toBe(270_000);
    expect(measurementAmount(900_000, 30, 100)).toBe(630_000);
  });
  it("meio centavo arredonda para cima", () => expect(measurementAmount(1, 0, 50)).toBe(1));
  it("recusa percentual que não avança ou passa de 100", () => {
    expect(() => measurementAmount(100, 50, 50)).toThrow();
    expect(() => measurementAmount(100, 0, 101)).toThrow();
  });
});
```

```ts
// src/modules/measurements/amount.ts
const cumulative = (agreed: bigint, pct: number) => (agreed * BigInt(pct) + 50n) / 100n;

/** Valor da etapa = acumulado arredondado no novo percentual menos o acumulado do percentual anterior. */
export function measurementAmount(agreedCents: number, previousPct: number, newPct: number): number {
  if (!Number.isInteger(previousPct) || !Number.isInteger(newPct) || newPct <= previousPct || newPct > 100 || previousPct < 0) {
    throw new RangeError("Percentual inválido");
  }
  const agreed = BigInt(agreedCents);
  return Number(cumulative(agreed, newPct) - cumulative(agreed, previousPct));
}
```

- [ ] **Step 4: Serviço**

`createMeasurement`: valida com Zod (`workId`, `agreementId` uuid; `measuredOn` ISO ≤ hoje; `percentCumulative` inteiro 1..100; `note` ≤ 500); busca o combinado (`professional_agreements.select("id, agreed_cents").eq("id").eq("work_id")`) e o maior `percent_cumulative` anterior; se `percentCumulative <= anterior` devolve `fail("Informe um percentual maior que o da medição anterior (X%).")`; calcula `measurementAmount`; `insert` com `owner_id: ownerId`; mapeia `P0001` do gatilho para a mesma mensagem (corrida entre duas abas).

`releaseMeasurement`:
1. Lê a medição (`released_at`, `expense_id`, `amount_cents`, `percent_cumulative`, `agreement_id`) e o nome do combinado; se `released_at` já existe, devolve `{ ok: true, data: { expenseId } }` (clique duplo não é erro).
2. `saveExpense(db, ownerId, { workId, categoryId, occurredOn: todayISO(), amountCents, description: `Medição ${pct}% · ${name}`, counterparty: name, paid: false, dueOn, creationKey: measurementId })` — a chave de criação é o id da medição, então qualquer repetição devolve a mesma despesa. Reutilizar a função do módulo `expenses`; **não** duplicar a regra.
3. `update work_measurements set expense_id, released_at = now() where id = ? and released_at is null`.
4. A categoria deve ser de mão de obra: conferir `categories.kind = 'labor'` antes e recusar com "Escolha uma categoria de mão de obra." caso contrário.

`listMeasurements`: uma consulta de combinados e uma de medições; agrupa por combinado; `releasedPct` = maior `percentCumulative` com `releasedAt`.

- [ ] **Step 5: Teste de integração** (`tests/integration/measurements.test.ts`): (a) cria combinado de R$ 9.000,00, mede 30% e 100%: valores 270000 e 630000; (b) medir 30% de novo e 20% voltam `ok: false`; (c) `releaseMeasurement` duas vezes (em paralelo, `Promise.all`) resulta em **uma** despesa (`select count` por `description`), a medição fica com `expense_id` preenchido e a despesa tem `paid = false`, `counterparty` = nome do combinado; (d) categoria que não é de mão de obra é recusada; (e) acompanhante lê as medições; lançador não.

Run: `npm run test:integration -- measurements` — Expected: PASS.

- [ ] **Step 6: Actions e tela** — ações só dono. Página `medicao/page.tsx` (dono e acompanhante; lançador → `notFound()`): para cada combinado, cabeçalho com nome, tipo (Diária/Empreitada), combinado e "Liberado: X%"; tabela das medições com valor e selo "Liberada · despesa" (link para `/obras/:id/despesas/:expenseId`) ou botão "Liberar pagamento" (formulário com categoria de mão de obra `<select>` e vencimento `<input type="date">`); formulário "Nova medição" (percentual acumulado com `min` = último + 1). Se não há combinado: `EmptyState` apontando para `/profissionais`.

- [ ] **Step 7: Commit**

```bash
git add supabase src tests
git commit -m "feat: medição por profissional com liberação de pagamento"
```

---

### Task 6: Documentos com validade

**Files:**
- Create: `src/modules/documents/schema.ts`, `service.ts`, `actions.ts`, `document-form.tsx`, `document-list.tsx`, `expiry.ts`
- Create: `src/app/(private)/obras/[workId]/documentos/page.tsx`
- Test: `tests/unit/document-expiry.test.ts`, `tests/integration/documents.test.ts`

**Interfaces:**
- Consumes: `attachWorkFile`, `signedWorkFileUrls`, `deleteWorkFile`, `DocType` (Tarefa 2).
- Produces:
  - `expiryStatus(expiresOn: string | null, today: string): "none" | "ok" | "soon" | "expired"` (`soon` = vence em até 30 dias, inclusive hoje)
  - `DOC_TYPE_LABEL: Record<DocType, string>` = Alvará, ART, Projeto, Contrato, Outro
  - `uploadDocument(db, ownerId, input, file)`, `listDocuments(db, workId)`

- [ ] **Step 1: Teste (falha) e regra**

```ts
// tests/unit/document-expiry.test.ts
import { expect, it } from "vitest";
import { expiryStatus } from "@/modules/documents/expiry";
it("classifica a validade", () => {
  const today = "2026-10-10";
  expect(expiryStatus(null, today)).toBe("none");
  expect(expiryStatus("2026-10-09", today)).toBe("expired");
  expect(expiryStatus("2026-10-10", today)).toBe("soon");
  expect(expiryStatus("2026-11-09", today)).toBe("soon");
  expect(expiryStatus("2026-11-10", today)).toBe("ok");
});
```

```ts
// src/modules/documents/expiry.ts
import { addDaysISO } from "@/modules/dashboard/payables";

export function expiryStatus(expiresOn: string | null, today: string): "none" | "ok" | "soon" | "expired" {
  if (!expiresOn) return "none";
  if (expiresOn < today) return "expired";
  return expiresOn <= addDaysISO(today, 30) ? "soon" : "ok";
}
```

- [ ] **Step 2: Schema, serviço, ações.** `documentInputSchema`: `{ workId, docType: enum, title 1..150, expiresOn: ISO | null }`. `uploadDocument` chama `attachWorkFile(..., { kind: "document", docType, title, expiresOn }, file)`. `listDocuments` lê `work_files` com `kind = 'document'` ordenado por `created_at desc` e devolve também `expiryStatus`. Ações só dono; o arquivo vem do campo `file` (obrigatório).

- [ ] **Step 3: Tela.** Tabela com tipo, título, validade com `Badge` (Vencido em vermelho, "Vence em breve" em amarelo), link "Abrir" para a URL assinada de 60 s gerada na própria página, botão de excluir só dono. Acompanhante vê e baixa; lançador → `notFound()`.

- [ ] **Step 4: Teste de integração** (`documents.test.ts`): dono sobe PDF mínimo (`%PDF-1.4\n%%EOF`) como `alvara` com validade; acompanhante lista e recebe URL; lançador não lista (zero linhas) e `uploadDocument` pelo lançador volta `ok: false`; estranho zero.

- [ ] **Step 5: Commit**

```bash
git add src tests
git commit -m "feat: documentos da obra com validade"
```

---

### Task 7: Cotações de fornecedores

**Files:**
- Create: `supabase/migrations/20261010050000_cotacoes.sql`
- Create: `supabase/tests/cotacoes.test.sql`
- Create: `src/modules/quotes/compare.ts`, `schema.ts`, `service.ts`, `actions.ts`, `quote-form.tsx`, `quote-card.tsx`
- Create: `src/app/(private)/obras/[workId]/cotacoes/page.tsx`
- Test: `tests/unit/quote-compare.test.ts`, `tests/integration/quotes.test.ts`

**Interfaces:**
- Produces:
  - SQL: `public.work_quotes`, `public.work_quote_offers`, função `public.choose_quote_offer(p_offer_id uuid) returns void`.
  - `rankOffers(offers: { id: string; totalCents: number; deliveryDays: number | null }[]): { id: string; rank: number; diffCents: number }[]` (menor total primeiro; empate no menor prazo; `diffCents` = total − menor total)
  - `createQuote`, `addOffer`, `chooseOffer(db, offerId)`, `launchChosenOffer(db, ownerId, input: { workId, quoteId, categoryId, dueOn })`, `listQuotes`, `deleteQuote`

- [ ] **Step 1: Migration**

```sql
create table public.work_quotes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  item text not null check (length(btrim(item)) between 1 and 150),
  quantity numeric(12,3) not null default 1 check (quantity > 0),
  unit text not null default 'un' check (length(btrim(unit)) between 1 and 20),
  status text not null default 'open' check (status in ('open', 'decided')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  unique (id, work_id)
);
create table public.work_quote_offers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  quote_id uuid not null,
  supplier text not null check (length(btrim(supplier)) between 1 and 150),
  total_cents bigint not null check (total_cents > 0),
  delivery_days smallint check (delivery_days is null or delivery_days between 0 and 365),
  note text check (note is null or length(note) <= 300),
  chosen boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  foreign key (quote_id, work_id) references public.work_quotes (id, work_id) on delete cascade,
  unique (quote_id, supplier)
);
create index work_quote_offers_quote_idx on public.work_quote_offers (quote_id);

do $$
declare t text;
begin
  foreach t in array array['work_quotes', 'work_quote_offers'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', t || '_owner', t);
    execute format('create policy %I on public.%I for select to authenticated using (app_private.is_work_viewer(work_id))', t || '_viewer_select', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
create trigger work_quotes_updated_at before update on public.work_quotes
  for each row execute function public.set_updated_at();

-- Uma só proposta escolhida por cotação, trocada de forma atômica (security invoker: vale a RLS do dono).
create function public.choose_quote_offer(p_offer_id uuid) returns void
language plpgsql security invoker set search_path = ''
as $$
declare v_quote uuid;
begin
  select o.quote_id into v_quote from public.work_quote_offers o where o.id = p_offer_id;
  if v_quote is null then raise exception 'Proposta não encontrada.' using errcode = 'P0002'; end if;
  update public.work_quote_offers set chosen = (id = p_offer_id) where quote_id = v_quote;
  update public.work_quotes set status = 'decided' where id = v_quote;
end $$;
revoke all on function public.choose_quote_offer(uuid) from public, anon;
grant execute on function public.choose_quote_offer(uuid) to authenticated;
```

- [ ] **Step 2: pgTAP** (`cotacoes.test.sql`): RLS ligada; dono cria cotação com 3 propostas; `choose_quote_offer` marca só uma `chosen` e `status = 'decided'`; escolher de novo outra troca; acompanhante lê, não escreve (`42501`); lançador lê zero; estranho chamando `choose_quote_offer` de proposta alheia recebe `P0002` (não enxerga a linha).

- [ ] **Step 3: Regra de comparação (falha, depois verde)**

```ts
// tests/unit/quote-compare.test.ts
import { expect, it } from "vitest";
import { rankOffers } from "@/modules/quotes/compare";
it("menor total primeiro; empate decide pelo menor prazo; diferença para a melhor", () => {
  const ranked = rankOffers([
    { id: "a", totalCents: 120_00, deliveryDays: 5 },
    { id: "b", totalCents: 100_00, deliveryDays: 10 },
    { id: "c", totalCents: 100_00, deliveryDays: 2 },
    { id: "d", totalCents: 100_00, deliveryDays: null },
  ]);
  expect(ranked.map((r) => r.id)).toEqual(["c", "b", "d", "a"]);
  expect(ranked.map((r) => r.diffCents)).toEqual([0, 0, 0, 20_00]);
  expect(ranked[0].rank).toBe(1);
});
it("lista vazia", () => expect(rankOffers([])).toEqual([]));
```

```ts
// src/modules/quotes/compare.ts
export interface OfferForRank { id: string; totalCents: number; deliveryDays: number | null }

const NO_DELIVERY = Number.MAX_SAFE_INTEGER;

/** Prazo ausente conta como o pior (vem depois de qualquer prazo informado no mesmo total). Ordenação estável. */
export function rankOffers(offers: OfferForRank[]): { id: string; rank: number; diffCents: number }[] {
  const sorted = [...offers].sort((a, b) =>
    a.totalCents - b.totalCents || (a.deliveryDays ?? NO_DELIVERY) - (b.deliveryDays ?? NO_DELIVERY));
  const best = sorted[0]?.totalCents ?? 0;
  return sorted.map((o, i) => ({ id: o.id, rank: i + 1, diffCents: o.totalCents - best }));
}
```

Acrescentar ao teste de `quote-compare.test.ts`, para dois prazos ausentes empatados (a ordem de entrada se mantém):

```ts
it("dois prazos ausentes e mesmo total: ordem de entrada", () => {
  const ranked = rankOffers([
    { id: "x", totalCents: 1, deliveryDays: null },
    { id: "y", totalCents: 1, deliveryDays: null },
  ]);
  expect(ranked.map((r) => r.id)).toEqual(["x", "y"]);
});
```

- [ ] **Step 4: Serviço**

`launchChosenOffer`: lê a proposta escolhida (`chosen = true`) da cotação; se não houver, `fail("Escolha uma proposta antes de lançar.")`; categoria do dono; chama `saveExpense` com `creationKey: offerId` (idempotente), `description: item (quantidade unidade)` cortado em 200, `counterparty: supplier`, `paid: false`, `dueOn` do formulário, `occurredOn: todayISO()`. `chooseOffer` usa `db.rpc("choose_quote_offer", { p_offer_id })` e mapeia `P0002` para "Proposta não encontrada." Ações só dono.

- [ ] **Step 5: Teste de integração** (`quotes.test.ts`): cria cotação "Cimento 50 sacos" com 3 propostas, escolhe a segunda, depois a primeira (só uma `chosen`); `launchChosenOffer` duas vezes cria uma despesa `paid = false` com o fornecedor da proposta escolhida; sem escolha devolve `ok: false`; acompanhante lista, lançador não.

- [ ] **Step 6: Tela.** `cotacoes/page.tsx`: um cartão por cotação (item, quantidade, unidade, selo Aberta/Decidida); propostas ordenadas por `rankOffers` com "Mais barata" na primeira e "+ R$ X" nas demais; botão "Escolher" por proposta (dono); na decidida, formulário curto "Lançar como despesa" (categoria + vencimento). Formulários "Nova cotação" e "Adicionar proposta". Lançador → `notFound()`.

- [ ] **Step 7: Commit**

```bash
git add supabase src tests
git commit -m "feat: cotações de fornecedores"
```

---

### Task 8: Estoque e lista de compras

**Files:**
- Create: `supabase/migrations/20261010060000_estoque.sql`
- Create: `supabase/tests/estoque.test.sql`
- Create: `src/modules/stock/balance.ts`, `schema.ts`, `service.ts`, `actions.ts`, `stock-forms.tsx`
- Create: `src/app/(private)/obras/[workId]/estoque/page.tsx`
- Test: `tests/unit/stock-balance.test.ts`, `tests/integration/stock.test.ts`

**Interfaces:**
- Produces:
  - SQL: `public.work_stock_items`, `public.work_stock_moves`, view `public.work_stock_balance` (`security_invoker`).
  - `stockLevel(balance: number, minQty: number): "negative" | "low" | "ok"` (`negative` se `< 0`; `low` se `<= minQty` e `minQty > 0`... ver teste)
  - `shoppingList(rows: { name: string; unit: string; balance: number; minQty: number }[]): { name: string; unit: string; toBuy: number }[]` (itens com saldo abaixo do mínimo; `toBuy = minQty - balance`, arredondado a 3 casas)
  - `saveItem`, `registerMove(db, ownerId, { workId, itemId, kind: "in" | "out", qty, movedOn, note, expenseId? })`, `listStock(db, workId)`, `deleteItem`

- [ ] **Step 1: Migration**

```sql
create table public.work_stock_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 100),
  unit text not null default 'un' check (length(btrim(unit)) between 1 and 20),
  min_qty numeric(12,3) not null default 0 check (min_qty >= 0),
  created_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  unique (work_id, name),
  unique (id, work_id)
);
create table public.work_stock_moves (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  item_id uuid not null,
  kind text not null check (kind in ('in', 'out')),
  qty numeric(12,3) not null check (qty > 0),
  moved_on date not null default (now() at time zone 'America/Sao_Paulo')::date,
  expense_id uuid,
  note text check (note is null or length(note) <= 200),
  created_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  foreign key (item_id, work_id) references public.work_stock_items (id, work_id) on delete cascade,
  foreign key (expense_id, owner_id) references public.expenses (id, owner_id) on delete set null (expense_id)
);
create index work_stock_moves_item_idx on public.work_stock_moves (item_id);

do $$
declare t text;
begin
  foreach t in array array['work_stock_items', 'work_stock_moves'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', t || '_owner', t);
    execute format('create policy %I on public.%I for select to authenticated using (app_private.is_work_viewer(work_id))', t || '_viewer_select', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

create view public.work_stock_balance with (security_invoker = true) as
select i.work_id, i.id as item_id, i.name, i.unit, i.min_qty,
  coalesce((select sum(case m.kind when 'in' then m.qty else -m.qty end)
            from public.work_stock_moves m where m.work_id = i.work_id and m.item_id = i.id), 0)::numeric(12,3) as balance
from public.work_stock_items i;
grant select on public.work_stock_balance to authenticated;
```

- [ ] **Step 2: pgTAP** (`estoque.test.sql`): RLS ligada nas duas tabelas; entradas 10 e saída 4 dão saldo 6 na view; saída maior que o saldo dá saldo negativo (permitido); `qty <= 0` falha (`23514`); acompanhante lê a view; lançador lê zero; estranho zero.

- [ ] **Step 3: Regras puras (falha, depois verde)**

```ts
// tests/unit/stock-balance.test.ts
import { describe, expect, it } from "vitest";
import { shoppingList, stockLevel } from "@/modules/stock/balance";
describe("stockLevel", () => {
  it("negativo, baixo e ok", () => {
    expect(stockLevel(-1, 5)).toBe("negative");
    expect(stockLevel(3, 5)).toBe("low");
    expect(stockLevel(5, 5)).toBe("ok");
    expect(stockLevel(0, 0)).toBe("ok");
  });
});
describe("shoppingList", () => {
  it("inclui só o que está abaixo do mínimo, com a quantidade que falta", () => {
    const rows = [
      { name: "Cimento", unit: "saco", balance: 3, minQty: 10 },
      { name: "Areia", unit: "m³", balance: 2.5, minQty: 2 },
      { name: "Prego", unit: "kg", balance: -1.25, minQty: 0 },
      { name: "Tinta", unit: "lata", balance: 0.1, minQty: 0.3 },
    ];
    expect(shoppingList(rows)).toEqual([
      { name: "Cimento", unit: "saco", toBuy: 7 },
      { name: "Prego", unit: "kg", toBuy: 1.25 },
      { name: "Tinta", unit: "lata", toBuy: 0.2 },
    ]);
  });
});
```

Nota: item com saldo negativo entra na lista mesmo com `minQty = 0` (precisa repor o que faltou).

```ts
// src/modules/stock/balance.ts
export type StockLevel = "negative" | "low" | "ok";
export const stockLevel = (balance: number, minQty: number): StockLevel =>
  balance < 0 ? "negative" : minQty > 0 && balance < minQty ? "low" : "ok";

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function shoppingList(rows: { name: string; unit: string; balance: number; minQty: number }[]) {
  return rows
    .filter((r) => r.balance < 0 || (r.minQty > 0 && r.balance < r.minQty))
    .map((r) => ({ name: r.name, unit: r.unit, toBuy: round3(Math.max(r.minQty, 0) - r.balance) }));
}
```

Conferir o caso `Prego`: `max(0, 0) − (−1.25) = 1.25` e `Tinta`: `0.3 − 0.1 = 0.2` (arredondado a 3 casas elimina `0.19999999999999998`).

- [ ] **Step 4: Schema, serviço, ações.** `itemInputSchema` `{ workId, name 1..100, unit 1..20, minQty >= 0 (3 casas) }`; `moveInputSchema` `{ workId, itemId, kind, qty > 0 (≤ 1_000_000), movedOn ≤ hoje, note ≤ 200 }`. `listStock` lê a view `work_stock_balance` (`Number(balance)`, `Number(min_qty)` — o PostgREST devolve `numeric` como número). Ações só dono.

- [ ] **Step 5: Teste de integração** (`stock.test.ts`): cria "Cimento" mínimo 10, entrada 8, saída 3 → saldo 5 e entra na lista (`toBuy: 5`); entrada de 6 → sai da lista; acompanhante lê; lançador não; nome duplicado volta `ok: false`.

- [ ] **Step 6: Tela.** `estoque/page.tsx`: tabela Item, Saldo (vermelho se `negative`, amarelo se `low`), Mínimo, ações "Entrada" e "Saída" (formulário inline com quantidade e data); bloco "Lista de compras" (`shoppingList`) com botão "Copiar lista" (texto `Cimento — 5 saco`, uma por linha, via `navigator.clipboard`). Formulário "Novo item". Lançador → `notFound()`.

- [ ] **Step 7: Commit**

```bash
git add supabase src tests
git commit -m "feat: estoque e lista de compras"
```

---

### Task 9: Andamento no link público

**Files:**
- Create: `supabase/migrations/20261010065000_link_publico_andamento.sql`
- Modify: `supabase/tests/link_publico.test.sql`
- Modify: `src/modules/transparency/summary.ts`, `public-summary-view.tsx`, `schemas.ts`, `service.ts`, `public-link-settings.tsx`

**Interfaces:**
- Produces: coluna `work_public_links.show_progress boolean default true`; chave opcional `progress: { percent: number; asOf: string }` no JSON de `get_public_summary`; `PublicSummary.progress?: { percent: number; asOf: string }`.

- [ ] **Step 1: Migration**

```sql
alter table public.work_public_links add column show_progress boolean not null default true;

-- Recria a função inteira (Postgres não faz "patch"): a da migration 20261010020000 mais o bloco "progress".
create or replace function public.get_public_summary(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_link public.work_public_links%rowtype;
  v_work public.works%rowtype;
  v_result jsonb;
  v_progress record;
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
  if v_link.show_progress then
    select d.progress_pct, d.entry_on into v_progress
    from public.work_diary_entries d
    where d.work_id = v_link.work_id and d.progress_pct is not null
    order by d.entry_on desc, d.created_at desc limit 1;
    if found then
      v_result := v_result || jsonb_build_object('progress', jsonb_build_object('percent', v_progress.progress_pct, 'asOf', v_progress.entry_on));
    end if;
  end if;
  return v_result;
end $$;
```

Terminar a migration com `revoke all on function public.get_public_summary(uuid) from public; grant execute on function public.get_public_summary(uuid) to anon, authenticated;` (o `create or replace` preserva os grants; repetir é inofensivo).

- [ ] **Step 2:** Estender `link_publico.test.sql`: obra com entradas de diário (50% em 01/10 e 65% em 05/10, uma terceira sem percentual em 08/10); link com `show_progress` ligado devolve `progress = {"percent":65,"asOf":"2026-10-05"}`; link com `show_progress = false` não tem a chave; nenhuma `note` do diário aparece no JSON (`NOT LIKE '%SEGREDO-DIARIO%'`).

- [ ] **Step 3:** `summary.ts`: `progress: z.object({ percent: z.number().int().min(0).max(100), asOf: z.string() }).optional()`. `public-summary-view.tsx`: barra "Andamento da obra: N% (atualizado em dd/mm)". `schemas.ts`: `showProgress: z.boolean()` (padrão `true` no formulário) e o `refine` passa a aceitar qualquer interruptor ligado. `service.ts`: `show_progress` no insert e no select. `public-link-settings.tsx`: checkbox "Andamento (do diário de obra)" marcado.

- [ ] **Step 4:** Rodar `npm run db:reset:local && npm run test:db && npm run test:integration -- public-links` e `npm run db:types`.

- [ ] **Step 5: Commit**

```bash
git add supabase src tests
git commit -m "feat: andamento do diário no link público"
```

---

### Task 10: Navegação, permissões de tela e gates

**Files:**
- Modify: `src/components/layout/navigation-links.tsx`, `src/components/layout/work-links.ts` (plano 01)
- Modify: `docs/superpowers/plans/2026-10-10-roadmap-funcionalidades.md` (linha das migrations, se os números mudarem)

- [ ] **Step 1:** Acrescentar à lista de links da obra (depois de "Profissionais"): `Diário` (`BookOpen`, `/diario`), `Cronograma` (`CalendarRange`, `/cronograma`), `Medição` (`Ruler`, `/medicao`), `Documentos` (`FolderOpen`, `/documentos`), `Cotações` (`Scale`, `/cotacoes`), `Estoque` (`Boxes`, `/estoque`). Em `linkAllowed(label, role)`: o lançador vê Resumo, Despesas e **Diário**; os demais ficam ocultos para ele. Conferir os nomes dos ícones em `lucide-react` 1.48 (`node_modules/lucide-react/dist/lucide-react.d.ts`) e trocar por equivalentes se algum não existir.
- [ ] **Step 2:** Atualizar `tests/unit/navigation-roles.test.ts` (plano 01): lançador vê `Diário` e não vê os outros cinco; acompanhante vê todos.
- [ ] **Step 3: Gates:** `npm run lint && npm run typecheck && npm run test:unit && npm run test:db && npm run test:integration && npm run build`; `npm run db:types` sem diferença; `CONSTRULINK_E2E_CONFIG=valid npm run test:e2e`.
- [ ] **Step 4:** Um E2E de fumaça (`tests/e2e/obra-e-pessoas.spec.ts`): dono abre cada uma das seis páginas novas sem erro de console e vê o título; lançador abre `/diario` e recebe 404 em `/estoque`.
- [ ] **Step 5:** Dividir em PRs por tarefa de banco para o gate de merge não ficar gigante: PR A (tarefas 1 a 4), PR B (5), PR C (6 e 7), PR D (8 e 9, 10). Cada PR roda `merge-sem-actions.sh <pr> --banco-conferido`.

---

### Self-Review

- Cobertura do pedido: cronograma e diário (T1, T3, T4), medição com liberação por etapa (T5), contratos/documentos (T6), cotações (T7), lista de compras e estoque (T8), andamento no link público (T9).
- Tipos: `DocType`, `attachWorkFile`, `signedWorkFileUrls` (T2) usados em T3 e T6; `measurementAmount` (T5) usado só em T5; `rankOffers` (T7); `shoppingList`/`stockLevel` (T8); `PublicSummary.progress` (T9) alinhado ao JSON.
- Pontos que o implementador deve conferir lendo o código real (o plano não os inventa): nome do formatador de data em `@/lib/format`, forma exata do helper `Scenario` (criar usuário/obra/categoria), padrão de `request.jwt.claims` nos testes pgTAP.
- Fora do escopo: alerta de documento a vencer por push (usa a base do plano 02, mas fica para depois), anexar cotação em PDF, estoque pelo lançador, baixa automática de estoque ao lançar despesa, gráfico de Gantt.
