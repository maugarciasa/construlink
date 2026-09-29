import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const PROJECT_ID = "construlink-local-20260928-a83d";

export function cleanupLocalProfessionalRows(workId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(workId)) throw new Error("Invalid professional fixture work ID.");
  const root = process.cwd();
  const config = readFileSync(resolve(root, "supabase/config.toml"), "utf8");
  if (!config.includes(`project_id = "${PROJECT_ID}"`)) throw new Error("Refusing professional cleanup outside isolated local Supabase.");
  const sql = `do $cleanup$
  begin
    alter table public.professional_contract_versions disable trigger professional_contract_versions_immutable;
    alter table public.professional_contract_lines disable trigger professional_contract_lines_immutable;
    alter table public.professional_measurement_revisions disable trigger professional_measurement_revisions_immutable;
    alter table public.professional_advances disable trigger professional_advances_immutable;
    alter table public.professional_contract_credits disable trigger professional_contract_credits_immutable;
    delete from public.professional_contract_credits where work_id='${workId}'::uuid;
    delete from public.professional_advances where work_id='${workId}'::uuid;
    delete from public.professional_measurement_lines where work_id='${workId}'::uuid;
    delete from public.professional_measurement_revisions where work_id='${workId}'::uuid;
    delete from public.professional_measurements where work_id='${workId}'::uuid;
    delete from public.professional_contract_lines where work_id='${workId}'::uuid;
    delete from public.professional_contract_versions where work_id='${workId}'::uuid;
    delete from public.professional_contracts where work_id='${workId}'::uuid;
    delete from public.professional_profiles where work_id='${workId}'::uuid;
    alter table public.professional_contract_versions enable trigger professional_contract_versions_immutable;
    alter table public.professional_contract_lines enable trigger professional_contract_lines_immutable;
    alter table public.professional_measurement_revisions enable trigger professional_measurement_revisions_immutable;
    alter table public.professional_advances enable trigger professional_advances_immutable;
    alter table public.professional_contract_credits enable trigger professional_contract_credits_immutable;
  end;
  $cleanup$;`;
  execFileSync(process.execPath, [resolve(root, "node_modules/supabase/dist/supabase.js"), "db", "query", sql, "--local", "--workdir", root, "--output-format", "json"], {
    cwd: root, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
  });
}
