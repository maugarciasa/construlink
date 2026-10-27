import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const MODULES = join(process.cwd(), "src/modules");
// Pré-login por natureza: quem esquece a senha não tem sessão; o limite por IP protege a ação.
const PUBLIC_ACTIONS = new Set(["auth/requestPasswordRecoveryAction"]);
const SESSION_CALL = /\b(getSession|getUser|requireWorkRole)\(/;

function serverActions() {
  const found: { id: string; body: string }[] = [];
  for (const dir of readdirSync(MODULES)) {
    const file = join(MODULES, dir, "actions.ts");
    if (!existsSync(file)) continue;
    const source = readFileSync(file, "utf8");
    if (!/^["']use server["']/m.test(source)) continue;
    for (const part of source.split(/^export async function /m).slice(1)) {
      found.push({ id: `${dir}/${part.split("(")[0]}`, body: part });
    }
  }
  return found;
}

describe("Server Actions", () => {
  const actions = serverActions();

  it("finds the actions (a guard that scans nothing proves nothing)", () => {
    expect(actions.length).toBeGreaterThan(40);
  });

  it("every action reads the session before it does anything else, except the public allowlist", () => {
    const unguarded = actions.filter((a) => !SESSION_CALL.test(a.body) && !PUBLIC_ACTIONS.has(a.id)).map((a) => a.id);
    expect(unguarded).toEqual([]);
  });

  it("nenhuma ação usa a guarda que falha aberto (isReadOnlyWork)", () => {
    expect(actions.filter((a) => /isReadOnlyWork\(/.test(a.body)).map((a) => a.id)).toEqual([]);
  });

  it("the allowlist only names actions that still exist", () => {
    const ids = new Set(actions.map((a) => a.id));
    for (const id of PUBLIC_ACTIONS) expect(ids.has(id)).toBe(true);
  });
});
