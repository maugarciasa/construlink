import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  load: vi.fn(), members: vi.fn(), invites: vi.fn(), links: vi.fn(), payables: vi.fn(),
}));
vi.mock("@/modules/works/queries", () => ({ loadWorkData: mocks.load }));
vi.mock("@/modules/sharing/service", () => ({ listMembers: mocks.members, listPendingInvites: mocks.invites }));
vi.mock("@/modules/transparency/service", () => ({ listPublicLinks: mocks.links }));
vi.mock("@/modules/dashboard/service", () => ({ loadPayables: mocks.payables }));
vi.mock("@/modules/works/work-settings", () => ({ WorkSettings: () => React.createElement("section", null, "Ajustes da obra") }));
import WorkSummaryPage from "../../src/app/(private)/obras/[workId]/page";
import { WorkSettingsSection } from "@/modules/works/work-settings-section";
import type { Db } from "@/modules/shared/result";

const response = { data: [], error: null };
const query = {
  select: () => query, eq: () => query,
  order: () => Promise.resolve(response),
  then: Promise.resolve(response).then.bind(Promise.resolve(response)),
};
const db = { from: () => query };
const props = { params: Promise.resolve({ workId: "work" }), searchParams: Promise.resolve({}) };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.payables.mockResolvedValue(null);
  mocks.members.mockResolvedValue({ ok: true, data: [] });
  mocks.invites.mockResolvedValue({ ok: true, data: [] });
  mocks.links.mockResolvedValue({ ok: true, data: [] });
  mocks.load.mockImplementation(async (_id, read: (client: typeof db) => PromiseLike<unknown>) => ({
    db, role: "owner", work: { id: "work", name: "Casa", status: "active", expected_end_on: null },
    data: await read(db),
  }));
});

it("returns the financial summary while owner settings reads are still pending", async () => {
  let release!: (value: { ok: true; data: never[] }) => void;
  const pending = new Promise<{ ok: true; data: never[] }>((resolve) => { release = resolve; });
  for (const read of [mocks.members, mocks.invites, mocks.links]) read.mockReturnValue(pending);
  let completed = false;
  const result = WorkSummaryPage(props).then((page) => { completed = true; return page; });
  try {
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(completed).toBe(true);
  } finally {
    release({ ok: true, data: [] });
    await result;
  }
});

it("does not query or render owner settings for a viewer", async () => {
  mocks.load.mockImplementation(async (_id, read: (client: typeof db) => PromiseLike<unknown>) => ({
    db, role: "viewer", work: { id: "work", name: "Casa", status: "active", expected_end_on: null },
    data: await read(db),
  }));
  const html = renderToStaticMarkup(await WorkSummaryPage(props));
  expect(html).toContain("Casa");
  expect(html).toContain("somente leitura");
  expect(html).not.toContain("Ajustes da obra");
  expect(mocks.members).not.toHaveBeenCalled();
  expect(mocks.invites).not.toHaveBeenCalled();
  expect(mocks.links).not.toHaveBeenCalled();
});

it("still waits for financial reads before returning the summary", async () => {
  let release!: (value: null) => void;
  mocks.payables.mockReturnValue(new Promise<null>((resolve) => { release = resolve; }));
  let completed = false;
  const result = WorkSummaryPage(props).then((page) => { completed = true; return page; });
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect(completed).toBe(false);
  release(null);
  await result;
  expect(completed).toBe(true);
});

it("starts all settings reads together and preserves their data", async () => {
  let release!: (value: { ok: true; data: { userId: string; role: string; joinedAt: string }[] }) => void;
  mocks.members.mockReturnValue(new Promise((resolve) => { release = resolve; }));
  const invites = [{ token: "invite", expiresAt: "2026-12-01" }];
  mocks.invites.mockResolvedValue({ ok: true, data: invites });
  mocks.links.mockResolvedValue({ ok: false, error: "unavailable" });
  const work = { id: "work", name: "Casa", status: "archived", expected_end_on: "2026-12-01" };
  const result = WorkSettingsSection({ db: db as unknown as Db, work });
  for (const read of [mocks.members, mocks.invites, mocks.links]) expect(read).toHaveBeenCalledWith(db, "work");
  const members = [{ userId: "viewer", role: "viewer", joinedAt: "2026-10-01" }];
  release({ ok: true, data: members });
  expect((await result).props).toMatchObject({ archived: true, name: "Casa", expectedEndOn: "2026-12-01", invites, members, publicLinks: [] });
});
