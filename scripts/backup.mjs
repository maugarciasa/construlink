import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import {
  mkdir,
  lstat,
  mkdtemp,
  realpath,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { basename, dirname, isAbsolute, join, parse, relative, resolve, sep } from "node:path";
import { isIP } from "node:net";

const projectRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));

export function isLoopbackHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost") return true;

  const addressType = isIP(host);
  if (addressType === 4) return Number(host.split(".")[0]) === 127;
  return addressType === 6 && host === "::1";
}

export function parseLocalDatabaseUrl(value) {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error("BACKUP_DATABASE_URL is required.");
  }

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("BACKUP_DATABASE_URL must be a PostgreSQL URL.");
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error("BACKUP_DATABASE_URL must use the PostgreSQL scheme.");
  }
  if (!isLoopbackHost(parsed.hostname)) {
    throw new Error("BACKUP_DATABASE_URL must target a loopback host in local mode.");
  }
  if (!parsed.username || parsed.pathname.length < 2 || parsed.pathname.slice(1).includes("/")) {
    throw new Error("BACKUP_DATABASE_URL must include a user and database name.");
  }
  if (parsed.search || parsed.hash) {
    throw new Error("BACKUP_DATABASE_URL query parameters and fragments are not supported.");
  }

  try {
    return {
      hostname: parsed.hostname.replace(/^\[|\]$/g, ""),
      port: parsed.port || "5432",
      username: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database: decodeURIComponent(parsed.pathname.slice(1)),
    };
  } catch {
    throw new Error("BACKUP_DATABASE_URL contains invalid encoding.");
  }
}

export function isPathWithin(parentPath, candidatePath) {
  const relativePath = relative(resolve(parentPath), resolve(candidatePath));
  return relativePath === "" ||
    (!relativePath.startsWith(`..${sep}`) && relativePath !== ".." && !isAbsolute(relativePath));
}

function isNetworkPath(value) {
  return /^\\\\|^\/\//.test(value);
}

async function assertNoSymlinkComponents(value) {
  const absolutePath = resolve(value);
  const root = parse(absolutePath).root;
  const segments = relative(root, absolutePath).split(sep).filter(Boolean);
  let currentPath = root;

  for (const segment of segments) {
    currentPath = join(currentPath, segment);
    let info;
    try {
      info = await lstat(currentPath);
    } catch (error) {
      if (error instanceof Error && error.code === "ENOENT") continue;
      throw error;
    }
    if (info.isSymbolicLink()) throw new Error("BACKUP_DESTINATION must not contain symbolic links.");
  }
}

export async function resolveLocalBackupDestination(value, repositoryRoot = projectRoot) {
  if (typeof value !== "string" || !isAbsolute(value) || isNetworkPath(value)) {
    throw new Error("BACKUP_DESTINATION must be an absolute local filesystem path.");
  }

  const repository = await realpath(repositoryRoot);
  const requestedDestination = resolve(value);
  await assertNoSymlinkComponents(requestedDestination);
  let candidate = requestedDestination;
  const missingSegments = [];
  let resolvedCandidate;

  while (!resolvedCandidate) {
    try {
      resolvedCandidate = resolve(await realpath(candidate), ...missingSegments.reverse());
    } catch (error) {
      if (!(error instanceof Error) || !["ENOENT", "ENOTDIR"].includes(error.code)) throw error;
      const parent = dirname(candidate);
      if (parent === candidate) throw error;
      missingSegments.push(basename(candidate));
      candidate = parent;
    }
  }

  if (isNetworkPath(resolvedCandidate) || isPathWithin(repository, resolvedCandidate)) {
    throw new Error("BACKUP_DESTINATION must be local and outside the repository.");
  }

  await mkdir(resolvedCandidate, { recursive: true, mode: 0o700 });
  await assertNoSymlinkComponents(resolvedCandidate);
  const destination = await realpath(resolvedCandidate);
  if (isNetworkPath(destination) || isPathWithin(repository, destination)) {
    throw new Error("BACKUP_DESTINATION must be local and outside the repository.");
  }
  return destination;
}

export async function fileFingerprint(filePath) {
  const fileInfo = await stat(filePath);
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) hash.update(chunk);
  return {
    bytes: fileInfo.size,
    sha256: hash.digest("hex"),
  };
}

export async function assertManifestMatches(archivePath, manifest) {
  if (
    !manifest ||
    manifest.version !== 1 ||
    manifest.artifact !== "database.dump" ||
    !Number.isSafeInteger(manifest.bytes) ||
    manifest.bytes < 0 ||
    typeof manifest.sha256 !== "string" ||
    !/^[a-f0-9]{64}$/i.test(manifest.sha256)
  ) {
    throw new Error("Backup manifest is invalid.");
  }

  const actual = await fileFingerprint(archivePath);
  if (actual.bytes !== manifest.bytes) {
    throw new Error("Backup size does not match its manifest.");
  }
  if (actual.sha256 !== manifest.sha256.toLowerCase()) {
    throw new Error("Backup SHA-256 does not match its manifest.");
  }
  return actual;
}

function libpqEnvironment(connection) {
  const environment = {};
  for (const variable of ["PATH", "Path", "SystemRoot", "WINDIR", "TEMP", "TMP", "HOME", "USERPROFILE"]) {
    if (process.env[variable]) environment[variable] = process.env[variable];
  }
  environment.PGHOST = connection.hostname;
  environment.PGPORT = connection.port;
  environment.PGUSER = connection.username;
  environment.PGPASSWORD = connection.password;
  environment.PGDATABASE = connection.database;
  environment.PGSSLMODE = "disable";
  return environment;
}

function runPgDump(outputPath, environment) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(
      "pg_dump",
      ["--format=custom", "--no-owner", "--no-acl", "--file", outputPath],
      { env: environment, shell: false, stdio: "ignore" },
    );
    child.once("error", () => rejectPromise(new Error("pg_dump could not be started.")));
    child.once("close", (code) => {
      if (code === 0) resolvePromise();
      else rejectPromise(new Error("pg_dump failed; no backup was retained."));
    });
  });
}

async function createBackup() {
  const connection = parseLocalDatabaseUrl(process.env.BACKUP_DATABASE_URL);
  const destination = await resolveLocalBackupDestination(process.env.BACKUP_DESTINATION);
  const timestamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const backupDirectory = await mkdtemp(join(destination, `construlink-${timestamp}-`));
  const archivePath = join(backupDirectory, "database.dump");

  try {
    await runPgDump(archivePath, libpqEnvironment(connection));
    const fingerprint = await fileFingerprint(archivePath);
    const manifest = {
      version: 1,
      createdAtUtc: new Date().toISOString(),
      artifact: "database.dump",
      ...fingerprint,
    };
    await writeFile(join(backupDirectory, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, {
      encoding: "utf8",
      flag: "wx",
      mode: 0o600,
    });
    process.stdout.write(`Local database archive created. SHA-256: ${fingerprint.sha256}\n`);
  } catch (error) {
    await rm(backupDirectory, { recursive: true, force: true });
    throw error;
  }
}

async function main() {
  try {
    await createBackup();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : "Backup failed."}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
