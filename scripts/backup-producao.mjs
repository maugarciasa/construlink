// Backup de produção (banco + fotos) cifrado. Uso:
//   BACKUP_ROOT=<pasta nova fora do repo> BACKUP_PASSPHRASE=<16+ caracteres> node scripts/backup-producao.mjs
//   BACKUP_PASSPHRASE=... node scripts/backup-producao.mjs --decrypt <pasta-cifrada> <pasta-saida>
// A CLI do Supabase precisa estar logada e ligada ao projeto (`supabase link`). O texto claro é apagado ao fim.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { decryptFile, encryptFile } from "./backup-crypto.mjs";

const repo = resolve(fileURLToPath(new URL("..", import.meta.url)));
const supabase = join(repo, "node_modules", ".bin", process.platform === "win32" ? "supabase.cmd" : "supabase");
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
  await mkdir(root, { recursive: false });
  const plain = join(root, "claro");
  const enc = join(root, "cifrado");
  await mkdir(join(plain, "receipts"), { recursive: true });
  await mkdir(enc);
  try {
    run("db", "dump", "--linked", "--role-only", "-f", join(plain, "roles.sql"));
    run("db", "dump", "--linked", "-f", join(plain, "schema.sql"));
    run("db", "dump", "--linked", "--data-only", "--use-copy", "-f", join(plain, "data.sql"));
    // A CLI 2.118 lista o bucket mas recusa copiar para disco (StorageUnsupportedOperationError): o inventário vai sempre, as fotos só se a CLI deixar.
    const listing = execFileSync(supabase, ["--experimental", "storage", "ls", "--linked", "--recursive", "ss:///receipts"], { cwd: repo, encoding: "utf8", shell: process.platform === "win32" });
    await writeFile(join(plain, "receipts-inventario.json"), listing);
    let photosCopied = true;
    try {
      run("--experimental", "storage", "cp", "--linked", "--recursive", "ss:///receipts", join(plain, "receipts"));
    } catch {
      photosCopied = false;
      console.warn("AVISO: a CLI não copiou as fotos do bucket; o backup tem só o banco e o inventário das fotos.");
    }
    const manifest = { version: 1, createdAt: new Date().toISOString(), photosCopied, files: [] };
    for (const path of (await files(plain)).sort()) {
      const name = relative(plain, path).replaceAll("\\", "/");
      await mkdir(dirname(join(enc, `${name}.enc`)), { recursive: true });
      await encryptFile(path, join(enc, `${name}.enc`), passphrase);
      manifest.files.push({ path: name, bytes: (await stat(path)).size, sha256: await sha256(path) });
    }
    const photos = manifest.files.filter((item) => item.path.startsWith("receipts/")).length;
    manifest.receiptFiles = photos;
    await writeFile(join(enc, "manifest.json"), JSON.stringify(manifest, null, 2));
    console.log(`Backup cifrado em ${enc}: ${manifest.files.length} arquivos (${photos} fotos).`);
    console.log("Confira: `select count(*) from public.receipts` deve bater com o número de fotos.");
  } finally {
    await rm(plain, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--decrypt") await decrypt(resolve(process.argv[3]), resolve(process.argv[4]));
else await backup();
