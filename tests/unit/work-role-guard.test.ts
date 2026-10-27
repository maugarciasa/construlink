import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: vi.fn(), access: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({ getSession: mocks.session }));
vi.mock("@/modules/sharing/access", async (importOriginal) => ({ ...(await importOriginal<object>()), getWorkAccess: mocks.access }));

import { NOT_SIGNED_IN } from "@/modules/shared/result";
import { requireWorkRole } from "@/modules/sharing/guard";
import { READ_ONLY_ERROR } from "@/modules/sharing/invite";

const WORK = "11111111-1111-4111-8111-111111111111";

describe("requireWorkRole", () => {
  beforeEach(() => {
    mocks.session.mockReset().mockResolvedValue({ db: {}, userId: "u1" });
    mocks.access.mockReset();
  });

  it("recusa sem sessão", async () => {
    mocks.session.mockResolvedValue(null);
    expect(await requireWorkRole(WORK, "owner")).toEqual(NOT_SIGNED_IN);
  });

  it("recusa quem não enxerga a obra", async () => {
    mocks.access.mockResolvedValue(null);
    expect(await requireWorkRole(WORK, "launcher")).toEqual({ error: READ_ONLY_ERROR });
  });

  it.each([
    ["owner", "owner", true],
    ["launcher", "owner", false],
    ["viewer", "owner", false],
    ["owner", "launcher", true],
    ["launcher", "launcher", true],
    ["viewer", "launcher", false],
  ] as const)("papel %s pedindo %s: liberado=%s", async (role, need, allowed) => {
    mocks.access.mockResolvedValue({ role, ownerId: "o1" });
    const result = await requireWorkRole(WORK, need);
    expect("db" in result).toBe(allowed);
    if (!allowed) expect(result).toEqual({ error: READ_ONLY_ERROR });
  });
});
