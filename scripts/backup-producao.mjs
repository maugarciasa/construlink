// Backup de produção (banco + arquivos do Storage) cifrado. Uso:
//   BACKUP_ROOT=<pasta nova fora do repo> BACKUP_PASSPHRASE=<16+ caracteres> node scripts/backup-producao.mjs
//   BACKUP_PASSPHRASE=... node scripts/backup-producao.mjs --decrypt <pasta-cifrada> <pasta-saida>
// A CLI do Supabase precisa estar logada. O texto claro é apagado ao fim; se faltar arquivo, termina com erro.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { decryptFile, encryptFile } from "./backup-crypto.mjs";
import { missingObjects, storageObjectsFromDump } from "./backup-storage.mjs";

const repo = resolve(fileURLToPath(new URL("..", import.meta.url)));
const supabase = join(repo, "node_modules", ".bin", process.platform === "win32" ? "supabase.cmd" : "supabase");
const projectRef = "rghklwmvjolbgjpsqaiv";
const passphrase = process.env.BACKUP_PASSPHRASE ?? "";

async function files(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await files(path)));
    else out.push(path);
  }
  return out;
}

const sha256 = (path) =>
  new Promise((done, fail) => {
    const hash = createHash("sha256");
    createReadStream(path).on("data", (chunk) => hash.update(chunk)).on("end", () => done(hash.digest("hex"))).on("error", fail);
  });

const run = (...args) => execFileSync(supabase, args, { cwd: repo, stdio: ["ignore", "inherit", "inherit"], shell: process.platform === "win32" });

async function decrypt(source, target) {
  const manifest = JSON.parse(await readFile(join(source, "manifest.json"), "utf8"));
  for (const item of manifest.files) {
    const out = join(target, item.path);
    await mkdir(dirname(out), { recursive: true });
    await decryptFile(join(source, `${item.path}.enc`), out, passphrase);
    if ((await sha256(out)) !== item.sha256) throw new Error(`Hash divergente em ${item.path}`);
  }
  console.log(`Restaurados ${manifest.files.length} arquivos em ${target}`);
}

async function backup() {
  const root = process.env.BACKUP_ROOT ?? "";
  if (!isAbsolute(root)) throw new Error("BACKUP_ROOT precisa ser um caminho absoluto.");
  if (!relative(repo, resolve(root)).startsWith("..")) throw new Error("BACKUP_ROOT não pode ficar dentro do repositório.");
  // Só o dono da máquina lê: durante a execução há texto claro aqui dentro.
  await mkdir(root, { recursive: false, mode: 0o700 });
  const plain = join(root, "claro");
  const enc = join(root, "cifrado");
  const storage = join(plain, "storage");
  await mkdir(storage, { recursive: true });
  await mkdir(enc);
  try {
    run("db", "dump", "--project-ref", projectRef, "--role-only", "-f", join(plain, "roles.sql"));
    run("db", "dump", "--project-ref", projectRef, "-f", join(plain, "schema.sql"));
    run("db", "dump", "--project-ref", projectRef, "--data-only", "--use-copy", "-f", join(plain, "data.sql"));
    const objects = storageObjectsFromDump(await readFile(join(plain, "data.sql"), "utf8"));
    for (const bucket of new Set(objects.map((object) => object.path.split("/")[0]))) {
      run("--experimental", "storage", "cp", "--project-ref", projectRef, "--recursive", "--jobs", "4", `ss:///${bucket}`, storage);
    }
    const copied = new Map();
    for (const path of await files(storage)) copied.set(relative(storage, path).replaceAll("\\", "/"), (await stat(path)).size);
    const missing = missingObjects(objects, copied);
    if (missing.length) throw new Error(`Backup incompleto: ${missing.length} de ${objects.length} arquivos do Storage não vieram: ${missing.slice(0, 5).join(", ")}`);
    const manifest = { version: 1, createdAt: new Date().toISOString(), files: [] };
    for (const path of (await files(plain)).sort()) {
      const name = relative(plain, path).replaceAll("\\", "/");
      await mkdir(dirname(join(enc, `${name}.enc`)), { recursive: true });
      await encryptFile(path, join(enc, `${name}.enc`), passphrase);
      manifest.files.push({ path: name, bytes: (await stat(path)).size, sha256: await sha256(path) });
    }
    manifest.storageFiles = objects.length;
    await writeFile(join(enc, "manifest.json"), JSON.stringify(manifest, null, 2));
    console.log(`Backup cifrado em ${enc}: banco e ${objects.length} arquivos do Storage, conferidos com o banco.`);
  } catch (error) {
    // Pasta criada por esta execução: um backup pela metade não pode parecer um backup.
    await rm(root, { recursive: true, force: true });
    throw error;
  } finally {
    await rm(plain, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--decrypt") await decrypt(resolve(process.argv[3]), resolve(process.argv[4]));
else await backup();
