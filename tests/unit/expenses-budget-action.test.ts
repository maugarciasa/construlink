import { beforeEach, describe, expect, it, vi } from "vitest";

const { saveBudgetItem, state } = vi.hoisted(() => ({ saveBudgetItem: vi.fn(), state: { archived: false } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ getSession: async () => ({ db: {}, userId: "owner" }) }));
vi.mock("@/modules/sharing/access", async (importOriginal) => ({ ...(await importOriginal<object>()), getWorkAccess: async () => ({ role: "owner", ownerId: "owner" }) }));
vi.mock("@/modules/works/archived", () => ({ ARCHIVED_WORK_ERROR: "Obra arquivada.", isArchivedWork: async () => state.archived }));
vi.mock("@/modules/expenses/service", async (importOriginal) => ({ ...(await importOriginal<object>()), saveBudgetItem }));

import { saveBudgetItemAction } from "@/modules/expenses/actions";

const WORK = "11111111-1111-4111-8111-111111111111";
const CATEGORY = "22222222-2222-4222-8222-222222222222";

describe("saveBudgetItemAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.archived = false;
    saveBudgetItem.mockResolvedValue({ ok: true, data: undefined });
  });
  const form = (planned: string) => {
    const data = new FormData();
    data.set("workId", WORK);
    data.set("categoryId", CATEGORY);
    data.set("planned", planned);
    return data;
  };
  it("treats a cleared field as zero budget", async () => {
    await saveBudgetItemAction({}, form("  "));
    expect(saveBudgetItem).toHaveBeenCalledWith(expect.anything(), "owner", { workId: WORK, categoryId: CATEGORY, plannedCents: 0 });
  });
  it("parses a typed amount", async () => {
    await saveBudgetItemAction({}, form("1.234,56"));
    expect(saveBudgetItem).toHaveBeenCalledWith(expect.anything(), "owner", { workId: WORK, categoryId: CATEGORY, plannedCents: 123456 });
  });
  it("refuses edits on an archived work", async () => {
    state.archived = true;
    expect(await saveBudgetItemAction({}, form("100,00"))).toEqual({ error: "Obra arquivada." });
    expect(saveBudgetItem).not.toHaveBeenCalled();
  });
});
