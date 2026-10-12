import { describe, expect, it, vi } from "vitest";
import { isReadOnlyWork } from "@/modules/sharing/service";
import { getWorkAccess } from "@/modules/sharing/access";
import type { Db } from "@/modules/shared/result";

const OWNER = "11111111-1111-4111-8111-111111111111";
const WORK = "22222222-2222-4222-8222-222222222222";

/** Db falso: `from()` devolve uma cadeia que termina em maybeSingle() com a linha dada. */
function fakeDb(rows: Record<string, unknown>) {
  const from = vi.fn((table: string) => {
    const chain: Record<string, unknown> = {};
    for (const method of ["select", "eq"]) chain[method] = () => chain;
    chain.maybeSingle = async () => ({ data: rows[table] ?? null });
    return chain;
  });
  return { db: { from } as unknown as Db, from };
}

describe("isReadOnlyWork", () => {
  it("fails closed for a malformed id without touching the database", async () => {
    const { db, from } = fakeDb({});
    for (const id of ["", "not-a-uuid", `${WORK}/../${WORK}`]) expect(await isReadOnlyWork(db, OWNER, id)).toBe(true);
    expect(from).not.toHaveBeenCalled();
  });
  it("is false for the owner and true for someone else's visible work", async () => {
    expect(await isReadOnlyWork(fakeDb({ works: { owner_id: OWNER } }).db, OWNER, WORK)).toBe(false);
    expect(await isReadOnlyWork(fakeDb({ works: { owner_id: "someone-else" } }).db, OWNER, WORK)).toBe(true);
  });
});

describe("getWorkAccess", () => {
  it("returns null for a malformed id without touching the database", async () => {
    const { db, from } = fakeDb({});
    expect(await getWorkAccess(db, OWNER, "nope")).toBeNull();
    expect(from).not.toHaveBeenCalled();
  });
  it("maps owner, launcher, viewer and stranger", async () => {
    expect(await getWorkAccess(fakeDb({ works: { owner_id: OWNER } }).db, OWNER, WORK)).toEqual({ role: "owner", ownerId: OWNER });
    const other = { works: { owner_id: "boss" } };
    expect(await getWorkAccess(fakeDb({ ...other, work_members: { role: "launcher" } }).db, OWNER, WORK)).toEqual({ role: "launcher", ownerId: "boss" });
    expect(await getWorkAccess(fakeDb({ ...other, work_members: { role: "viewer" } }).db, OWNER, WORK)).toEqual({ role: "viewer", ownerId: "boss" });
    expect(await getWorkAccess(fakeDb(other).db, OWNER, WORK)).toBeNull();
  });
});
