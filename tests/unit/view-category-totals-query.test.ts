import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

describe("work_category_totals migration", () => {
  it("elimina subqueries correlacionadas triplas sobre expenses usando agregação agrupada", () => {
    const migrationsDir = resolve(process.cwd(), "supabase/migrations");
    const migrationFiles = readdirSync(migrationsDir).filter((f) => f.includes("otimizar_view_category_totals"));
    expect(migrationFiles.length).toBe(1);

    const content = readFileSync(resolve(migrationsDir, migrationFiles[0]), "utf8");
    expect(content).toContain("create or replace view public.work_category_totals");
    expect(content).toContain("security_invoker = true");
    expect(content).toContain("group by");
    // Garante que não repete 3 subqueries 'from public.expenses where e.work_id = c.work_id'
    const subqueryMatches = content.match(/select\s+sum\([^\)]+\)\s+from\s+public\.expenses/gi) ?? [];
    expect(subqueryMatches.length).toBeLessThanOrEqual(1);
  });

  it("preserva contrato rigoroso de colunas e permissões de acesso da view", () => {
    const migrationsDir = resolve(process.cwd(), "supabase/migrations");
    const migrationFiles = readdirSync(migrationsDir).filter((f) => f.includes("otimizar_view_category_totals"));
    expect(migrationFiles.length).toBe(1);

    const content = readFileSync(resolve(migrationsDir, migrationFiles[0]), "utf8");

    // Valida colunas obrigatórias
    const expectedColumns = [
      "work_id",
      "category_id",
      "name",
      "kind",
      "position",
      "spent_cents",
      "planned_cents",
      "paid_cents",
      "pending_cents",
    ];

    for (const col of expectedColumns) {
      expect(content).toContain(col);
    }

    // Valida casting explícito para bigint nos totais
    expect(content).toContain("coalesce(e.spent_cents, 0)::bigint as spent_cents");
    expect(content).toContain("coalesce(b.planned_cents, 0)::bigint as planned_cents");
    expect(content).toContain("coalesce(e.paid_cents, 0)::bigint as paid_cents");
    expect(content).toContain("coalesce(e.pending_cents, 0)::bigint as pending_cents");

    // Valida permissões e segurança
    expect(content).toContain("security_invoker = true");
    expect(content).toContain("revoke all on public.work_category_totals from public, anon;");
    expect(content).toContain("grant select on public.work_category_totals to authenticated;");
  });
});
