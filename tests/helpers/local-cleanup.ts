import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const PROJECT_ID = "minha-obra-local-20260928-a83d";

export function deleteLocalWorkFixtures(workIds: string[]) {
  if (workIds.length === 0) return;
  if (workIds.some((id) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))) {
    throw new Error("Refusing local cleanup for an invalid work fixture ID.");
  }
  const root = process.cwd();
  const config = readFileSync(resolve(root, "supabase/config.toml"), "utf8");
  if (!config.includes(`project_id = "${PROJECT_ID}"`)) {
    throw new Error("Refusing cleanup outside the isolated local Minha Obra project.");
  }

  const ids = workIds.map((id) => `'${id}'::uuid`).join(", ");
  const cli = resolve(root, "node_modules/supabase/dist/supabase.js");
  for (const table of ["stages", "categories", "environments", "works"] as const) {
    try {
      execFileSync(process.execPath, [
        cli,
        "db",
        "query",
        table === "works"
          ? `delete from public.works where id in (${ids})`
          : `delete from public.${table} where work_id in (${ids})`,
        "--local",
        "--workdir",
        root,
        "--output-format",
        "json",
      ], { cwd: root, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    } catch {
      throw new Error("Could not clean classification fixtures from the isolated local database.");
    }
  }
}
