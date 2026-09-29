import { access, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const backupModule = await import(
  /* @vite-ignore */ pathToFileURL(resolve("scripts/backup.mjs")).href
);

const temporaryPaths: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryPaths.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe("local-only backup safeguards", () => {
  it.each(["localhost", "127.0.0.1", "127.255.1.5", "::1"])(
    "accepts the loopback host %s",
    (host) => {
      expect(backupModule.isLoopbackHost(host)).toBe(true);
    },
  );

  it.each(["db.example.com", "192.168.1.4", "::ffff:127.0.0.1"])(
    "rejects the non-loopback host %s",
    (host) => {
      expect(backupModule.isLoopbackHost(host)).toBe(false);
    },
  );

  it("accepts PostgreSQL URLs only when their destination is loopback", () => {
    expect(
      backupModule.parseLocalDatabaseUrl("postgresql://postgres:p%40ss@127.0.0.1:56322/postgres"),
    ).toMatchObject({
      hostname: "127.0.0.1",
      port: "56322",
      username: "postgres",
      password: "p@ss",
      database: "postgres",
    });
    expect(() => backupModule.parseLocalDatabaseUrl("postgres://user:secret@db.example.com/app"))
      .toThrow(/loopback/i);
    expect(() => backupModule.parseLocalDatabaseUrl("https://localhost/app"))
      .toThrow(/PostgreSQL/i);
  });

  it("detects repository paths without rejecting a sibling backup directory", () => {
    const repository = resolve("C:/workspace/construlink");

    expect(backupModule.isPathWithin(repository, join(repository, "backups"))).toBe(true);
    expect(backupModule.isPathWithin(repository, join(repository, "..", "backups"))).toBe(false);
  });

  it("accepts only an absolute local destination outside the repository", async () => {
    const directory = await mkdtemp(join(tmpdir(), "construlink-destination-test-"));
    temporaryPaths.push(directory);
    const repository = join(directory, "repository");
    const inRepository = join(repository, "backups");
    const sibling = join(directory, "private-backups");
    await mkdir(repository);

    await expect(backupModule.resolveLocalBackupDestination(inRepository, repository))
      .rejects.toThrow(/outside the repository/i);
    await expect(access(inRepository)).rejects.toMatchObject({ code: "ENOENT" });
    await expect(backupModule.resolveLocalBackupDestination(sibling, repository))
      .resolves.toBe(sibling);
    await expect(backupModule.resolveLocalBackupDestination("relative-backups", repository))
      .rejects.toThrow(/absolute local/i);
  });

  it("rejects a broken symlink before creating a destination inside the repository", async () => {
    const directory = await mkdtemp(join(tmpdir(), "construlink-broken-link-test-"));
    temporaryPaths.push(directory);
    const repository = join(directory, "repository");
    const outside = join(directory, "outside");
    const symlinkPath = join(outside, "repository-alias");
    const inRepository = join(repository, "future-target", "backups");
    await mkdir(repository);
    await mkdir(outside);
    await symlink(join(repository, "future-target"), symlinkPath, "junction");

    await expect(backupModule.resolveLocalBackupDestination(join(symlinkPath, "backups"), repository))
      .rejects.toThrow(/symbolic link/i);
    await expect(access(inRepository)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("detects backup artifact tampering from its SHA-256 manifest", async () => {
    const directory = await mkdtemp(join(tmpdir(), "construlink-backup-test-"));
    temporaryPaths.push(directory);
    const archive = join(directory, "database.dump");
    await writeFile(archive, "backup-content");

    const validManifest = {
      version: 1,
      artifact: "database.dump",
      bytes: 14,
      sha256: "0".repeat(64),
    };

    await expect(backupModule.assertManifestMatches(archive, validManifest)).rejects.toThrow(/SHA-256/i);
    await expect(
      backupModule.assertManifestMatches(archive, { ...validManifest, sha256: "invalid" }),
    ).rejects.toThrow(/manifest/i);
  });
});
