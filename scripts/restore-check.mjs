import { spawn } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { basename, dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { assertManifestMatches } from "./backup.mjs";

export function backupManifestPath(archivePath) {
  return join(dirname(archivePath), "manifest.json");
}

function listArchive(archivePath) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn("pg_restore", ["--list", archivePath], {
      shell: false,
      stdio: "ignore",
    });
    child.once("error", () => rejectPromise(new Error("pg_restore could not be started.")));
    child.once("close", (code) => {
      if (code === 0) resolvePromise();
      else rejectPromise(new Error("pg_restore could not read the archive."));
    });
  });
}

export async function checkArchive(archivePath) {
  const resolvedArchivePath = resolve(archivePath);
  const info = await stat(resolvedArchivePath);
  if (!info.isFile() || basename(resolvedArchivePath) !== "database.dump") {
    throw new Error("Provide the database.dump file produced by scripts/backup.mjs.");
  }

  let manifest;
  try {
    manifest = JSON.parse(await readFile(backupManifestPath(resolvedArchivePath), "utf8"));
  } catch {
    throw new Error("Backup manifest is missing or invalid.");
  }
  const fingerprint = await assertManifestMatches(resolvedArchivePath, manifest);
  await listArchive(resolvedArchivePath);
  return fingerprint;
}

async function main() {
  if (process.argv.length !== 3) {
    process.stderr.write("Usage: node scripts/restore-check.mjs <backup-directory/database.dump>\n");
    process.exitCode = 2;
    return;
  }

  try {
    const fingerprint = await checkArchive(process.argv[2]);
    process.stdout.write(
      `Archive and SHA-256 verified (${fingerprint.bytes} bytes). No database was restored.\n`,
    );
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : "Archive check failed."}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
