import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cliPath = resolve(projectRoot, "node_modules/supabase/dist/supabase.js");
const outputPath = resolve(projectRoot, "src/types/database.generated.ts");

const result = spawnSync(process.execPath, [
  cliPath,
  "gen",
  "types",
  "typescript",
  "--local",
  "--schema",
  "public",
  "--workdir",
  projectRoot,
], {
  cwd: projectRoot,
  encoding: "utf8",
  windowsHide: true,
  stdio: ["ignore", "pipe", "pipe"],
});

if (result.error) throw result.error;
if (result.status !== 0 || !result.stdout.includes("export type Database")) {
  process.stderr.write(result.stderr || "Supabase type generation failed against the local database.\n");
  process.exit(result.status ?? 1);
}

mkdirSync(dirname(outputPath), { recursive: true });
const generated = result.stdout.replace(/[ \t]+$/gm, "").replace(/\n*$/, "\n");
writeFileSync(outputPath, generated, "utf8");
process.stdout.write(`Generated ${outputPath}\n`);
