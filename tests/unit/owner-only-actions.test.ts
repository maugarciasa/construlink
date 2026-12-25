import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  archived: false,
  session: vi.fn(),
  access: vi.fn(),
  services: {
    createItem: vi.fn(), updateItem: vi.fn(), registerMove: vi.fn(), deleteItem: vi.fn(),
    createQuote: vi.fn(), addOffer: vi.fn(), chooseOffer: vi.fn(), launchChosenOffer: vi.fn(), deleteQuote: vi.fn(),
    createMeasurement: vi.fn(), releaseMeasurement: vi.fn(), deleteMeasurement: vi.fn(),
    savePhase: vi.fn(), deletePhase: vi.fn(),
    createPublicLink: vi.fn(), revokePublicLink: vi.fn(),
  },
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ getSession: mocks.session }));
vi.mock("@/modules/sharing/access", () => ({ getWorkAccess: mocks.access }));
vi.mock("@/modules/works/archived", () => ({ ARCHIVED_WORK_ERROR: "arquivada", isArchivedWork: async () => mocks.archived }));
vi.mock("@/modules/stock/service", () => mocks.services);
vi.mock("@/modules/quotes/service", () => mocks.services);
vi.mock("@/modules/measurements/service", () => mocks.services);
vi.mock("@/modules/schedule/service", () => mocks.services);
vi.mock("@/modules/transparency/service", () => mocks.services);

import * as stock from "@/modules/stock/actions";
import * as quotes from "@/modules/quotes/actions";
import * as measurements from "@/modules/measurements/actions";
import * as schedule from "@/modules/schedule/actions";
import * as diary from "@/modules/diary/actions";
import * as documents from "@/modules/documents/actions";
import * as transparency from "@/modules/transparency/actions";
import { NOT_SIGNED_IN } from "@/modules/shared/result";
import { READ_ONLY_ERROR } from "@/modules/sharing/invite";

type Action = (prev: Record<string, never>, data: FormData) => Promise<{ error?: string }>;
const WORK = "11111111-1111-4111-8111-111111111111";
const form = () => {
  const data = new FormData();
  data.set("workId", WORK);
  // delete actions check the id shape before they look at the session
  for (const field of ["itemId", "quoteId", "measurementId", "offerId", "phaseId", "id"]) data.set(field, "22222222-2222-4222-8222-222222222222");
  return data;
};

// Cada ação de escrita é só do dono: sem sessão, ou como acompanhante/lançador, nada chega ao serviço.
const ownerOnly: [string, Action][] = [
  ["stock.createItem", stock.createItemAction], ["stock.updateItem", stock.updateItemAction],
  ["stock.registerMove", stock.registerMoveAction], ["stock.deleteItem", stock.deleteItemAction],
  ["quotes.createQuote", quotes.createQuoteAction], ["quotes.addOffer", quotes.addOfferAction],
  ["quotes.chooseOffer", quotes.chooseOfferAction], ["quotes.launchChosenOffer", quotes.launchChosenOfferAction],
  ["quotes.deleteQuote", quotes.deleteQuoteAction],
  ["measurements.create", measurements.createMeasurementAction], ["measurements.release", measurements.releaseMeasurementAction],
  ["measurements.delete", measurements.deleteMeasurementAction],
  ["schedule.savePhase", schedule.savePhaseAction], ["schedule.deletePhase", schedule.deletePhaseAction],
  ["diary.updateEntry", diary.updateDiaryEntryAction], ["documents.updateDocument", documents.updateDocumentAction],
];

describe("owner-only actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.archived = false;
    mocks.session.mockResolvedValue({ db: {}, userId: "user" });
    mocks.access.mockResolvedValue({ role: "viewer" });
  });

  it.each(ownerOnly)("%s needs a session", async (_name, action) => {
    mocks.session.mockResolvedValue(null);
    expect(await action({}, form())).toEqual(NOT_SIGNED_IN);
  });

  it.each(ownerOnly)("%s refuses a read-only member and never reaches the service", async (_name, action) => {
    expect(await action({}, form())).toEqual({ error: READ_ONLY_ERROR });
    for (const service of Object.values(mocks.services)) expect(service).not.toHaveBeenCalled();
  });

  it("stock and quotes also refuse someone with no access to the work", async () => {
    mocks.access.mockResolvedValue(null);
    expect(await stock.createItemAction({}, form())).toEqual({ error: READ_ONLY_ERROR });
    expect(await quotes.createQuoteAction({}, form())).toEqual({ error: READ_ONLY_ERROR });
  });

  it("returns the service validation error without claiming success", async () => {
    mocks.access.mockResolvedValue({ role: "owner" });
    mocks.services.createItem.mockResolvedValue({ ok: false, error: "Informe o item" });
    expect(await stock.createItemAction({}, form())).toEqual({ error: "Informe o item" });
  });

  it("passes the signed-in owner and the typed form to the service", async () => {
    mocks.access.mockResolvedValue({ role: "owner" });
    mocks.services.createItem.mockResolvedValue({ ok: true, data: { id: "item-1" } });
    const data = form();
    data.set("name", "Cimento");
    data.set("unit", "saco");
    data.set("minQty", "");
    expect(await stock.createItemAction({}, data)).toEqual({ success: "Item criado", id: "item-1" });
    expect(mocks.services.createItem).toHaveBeenCalledWith({}, "user", { workId: WORK, name: "Cimento", unit: "saco", minQty: 0 });
  });

  it("parses pt-BR comma decimals in stock and quote quantities", async () => {
    mocks.access.mockResolvedValue({ role: "owner" });
    mocks.services.createItem.mockResolvedValue({ ok: true, data: { id: "item-2" } });
    mocks.services.registerMove.mockResolvedValue({ ok: true, data: { id: "move-1" } });
    mocks.services.createQuote.mockResolvedValue({ ok: true, data: { id: "quote-1" } });

    const itemData = form();
    itemData.set("name", "Areia");
    itemData.set("unit", "m3");
    itemData.set("minQty", "1,5");
    expect(await stock.createItemAction({}, itemData)).toEqual({ success: "Item criado", id: "item-2" });
    expect(mocks.services.createItem).toHaveBeenCalledWith({}, "user", { workId: WORK, name: "Areia", unit: "m3", minQty: 1.5 });

    const moveData = form();
    moveData.set("kind", "in");
    moveData.set("qty", "2,25");
    moveData.set("movedOn", "2026-10-10");
    await stock.registerMoveAction({}, moveData);
    expect(mocks.services.registerMove).toHaveBeenCalledWith({}, "user", expect.objectContaining({ qty: 2.25 }));

    const quoteData = form();
    quoteData.set("item", "Tubo PVC");
    quoteData.set("quantity", "12,5");
    quoteData.set("unit", "m");
    await quotes.createQuoteAction({}, quoteData);
    expect(mocks.services.createQuote).toHaveBeenCalledWith({}, "user", { workId: WORK, item: "Tubo PVC", quantity: 12.5, unit: "m" });
  });

  it.each(ownerOnly)("%s refuses an archived work and never reaches the service", async (_name, action) => {
    mocks.access.mockResolvedValue({ role: "owner" });
    mocks.archived = true;
    expect(await action({}, form())).toEqual({ error: "arquivada" });
    for (const service of Object.values(mocks.services)) expect(service).not.toHaveBeenCalled();
  });
});

describe("public link actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.session.mockResolvedValue({ db: {}, userId: "user" });
    mocks.access.mockResolvedValue({ role: "owner", ownerId: "user" });
  });
  it("need a session", async () => {
    mocks.session.mockResolvedValue(null);
    expect(await transparency.createPublicLinkAction({}, form())).toEqual(NOT_SIGNED_IN);
    expect(await transparency.revokePublicLinkAction({}, form())).toEqual(NOT_SIGNED_IN);
    expect(mocks.services.createPublicLink).not.toHaveBeenCalled();
  });
  it("hands the token back so the screen can build the URL", async () => {
    mocks.session.mockResolvedValue({ db: {}, userId: "user" });
    mocks.services.createPublicLink.mockResolvedValue({ ok: true, data: { token: "tok" } });
    const data = form();
    data.set("showTotals", "on");
    data.set("expiresInDays", "7");
    expect(await transparency.createPublicLinkAction({}, data)).toEqual({ success: "Link criado", id: "tok" });
    expect(mocks.services.createPublicLink).toHaveBeenCalledWith({}, expect.objectContaining({ workId: WORK, showTotals: true, showBudget: false, expiresInDays: 7 }));
  });
  it("refuses a viewer and never reaches the service", async () => {
    mocks.access.mockResolvedValue({ role: "viewer", ownerId: "dono" });
    expect(await transparency.createPublicLinkAction({}, form())).toEqual({ error: READ_ONLY_ERROR });
    expect(await transparency.revokePublicLinkAction({}, form())).toEqual({ error: READ_ONLY_ERROR });
    expect(mocks.services.createPublicLink).not.toHaveBeenCalled();
    expect(mocks.services.revokePublicLink).not.toHaveBeenCalled();
  });
});
