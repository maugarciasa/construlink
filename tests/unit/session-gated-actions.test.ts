import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ archived: false, session: vi.fn(), access: vi.fn() }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ getSession: mocks.session }));
vi.mock("@/modules/sharing/access", async (importOriginal) => ({ ...(await importOriginal<object>()), getWorkAccess: mocks.access }));
vi.mock("@/modules/works/archived", () => ({ ARCHIVED_WORK_ERROR: "arquivada", isArchivedWork: async () => mocks.archived }));
vi.mock("@/modules/sharing/service");
vi.mock("@/modules/works/service");
vi.mock("@/modules/professionals/service");
vi.mock("@/modules/documents/service");
vi.mock("@/modules/diary/service");
vi.mock("@/modules/notifications/service");

import * as works from "@/modules/works/actions";
import * as sharing from "@/modules/sharing/actions";
import * as professionals from "@/modules/professionals/actions";
import * as documents from "@/modules/documents/actions";
import * as diary from "@/modules/diary/actions";
import * as notifications from "@/modules/notifications/actions";
import * as worksService from "@/modules/works/service";
import * as professionalsService from "@/modules/professionals/service";
import * as documentsService from "@/modules/documents/service";
import * as diaryService from "@/modules/diary/service";
import * as sharingService from "@/modules/sharing/service";
import { NOT_SIGNED_IN } from "@/modules/shared/result";
import { READ_ONLY_ERROR } from "@/modules/sharing/invite";

type Action = (prev: Record<string, never>, data: FormData) => Promise<{ error?: string }>;
const WORK = "11111111-1111-4111-8111-111111111111";
const form = () => {
  const data = new FormData();
  data.set("workId", WORK);
  for (const field of ["agreementId", "entryId", "documentId", "memberId", "inviteId", "id"]) data.set(field, "22222222-2222-4222-8222-222222222222");
  return data;
};

const needSession: [string, Action][] = [
  ["works.create", works.createWorkAction], ["works.update", works.updateWorkAction],
  ["works.expectedEnd", works.updateWorkExpectedEndAction], ["works.archive", works.archiveWorkAction],
  ["works.unarchive", works.unarchiveWorkAction], ["works.delete", works.deleteWorkAction],
  ["sharing.createInvite", sharing.createInviteAction], ["sharing.revokeInvite", sharing.revokeInviteAction],
  ["sharing.removeMember", sharing.removeMemberAction],
  ["professionals.save", professionals.saveAgreementAction], ["professionals.delete", professionals.deleteAgreementAction],
  ["documents.upload", documents.uploadDocumentAction], ["documents.delete", documents.deleteDocumentAction],
  ["diary.save", diary.saveDiaryEntryAction], ["diary.delete", diary.deleteDiaryEntryAction],
  ["notifications.subscribe", notifications.subscribeAction], ["notifications.unsubscribe", notifications.unsubscribeAction],
  ["notifications.savePrefs", notifications.savePrefsAction],
];

const readOnlyGuarded: [string, Action][] = [
  ["works.update", works.updateWorkAction], ["works.expectedEnd", works.updateWorkExpectedEndAction],
  ["works.archive", works.archiveWorkAction], ["works.unarchive", works.unarchiveWorkAction], ["works.delete", works.deleteWorkAction],
  ["professionals.save", professionals.saveAgreementAction], ["professionals.delete", professionals.deleteAgreementAction],
];

const ownerGuarded: [string, Action][] = [
  ["sharing.createInvite", sharing.createInviteAction], ["sharing.revokeInvite", sharing.revokeInviteAction],
  ["sharing.removeMember", sharing.removeMemberAction],
];

const memberGuarded: [string, Action][] = [
  ["documents.upload", documents.uploadDocumentAction], ["documents.delete", documents.deleteDocumentAction],
  ["diary.save", diary.saveDiaryEntryAction], ["diary.delete", diary.deleteDiaryEntryAction],
];

describe("session-gated actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.archived = false;
    mocks.session.mockResolvedValue({ db: {}, userId: "user" });
    mocks.access.mockResolvedValue({ role: "viewer", ownerId: "owner" });
  });

  it.each(needSession)("%s needs a session", async (_name, action) => {
    mocks.session.mockResolvedValue(null);
    expect(await action({}, form())).toEqual(NOT_SIGNED_IN);
  });

  it.each(readOnlyGuarded)("%s refuses a read-only member", async (_name, action) => {
    expect(await action({}, form())).toEqual({ error: READ_ONLY_ERROR });
    for (const service of [worksService, professionalsService]) for (const fn of Object.values(service)) if (vi.isMockFunction(fn)) expect(fn).not.toHaveBeenCalled();
  });

  it.each(memberGuarded)("%s refuses a viewer", async (_name, action) => {
    expect(await action({}, form())).toEqual({ error: READ_ONLY_ERROR });
    for (const service of [documentsService, diaryService]) for (const fn of Object.values(service)) if (vi.isMockFunction(fn)) expect(fn).not.toHaveBeenCalled();
  });

  it.each(memberGuarded)("%s refuses someone with no access to the work", async (_name, action) => {
    mocks.access.mockResolvedValue(null);
    expect(await action({}, form())).toEqual({ error: READ_ONLY_ERROR });
  });

  it.each(ownerGuarded)("%s refuses a viewer and never reaches the service", async (_name, action) => {
    expect(await action({}, form())).toEqual({ error: READ_ONLY_ERROR });
    for (const fn of Object.values(sharingService)) if (vi.isMockFunction(fn)) expect(fn).not.toHaveBeenCalled();
  });

  it("falha fechada: sem acesso à obra, a escrita é recusada", async () => {
    mocks.access.mockResolvedValue(null);
    const denied: Action[] = [works.updateWorkAction, professionals.saveAgreementAction, sharing.createInviteAction];
    for (const action of denied) expect(await action({}, form())).toEqual({ error: READ_ONLY_ERROR });
  });

  it("asks the visitor to sign in before accepting an invite", async () => {
    mocks.session.mockResolvedValue(null);
    expect(await sharing.acceptInviteAction({}, form())).toEqual({ error: "Entre na sua conta para aceitar o convite." });
  });

  it("rejects an upload without a file before reaching the service", async () => {
    mocks.access.mockResolvedValue({ role: "owner", ownerId: "owner" });
    expect(await documents.uploadDocumentAction({}, form())).toEqual({ error: "Escolha o arquivo do documento." });
    expect(documentsService.uploadDocument).not.toHaveBeenCalled();
  });

  it("refuses professionals and documents mutations on archived works", async () => {
    mocks.access.mockResolvedValue({ role: "owner", ownerId: "owner" });
    mocks.archived = true;
    const upload = form();
    upload.set("file", new File([new Uint8Array([37, 80, 68, 70])], "alvara.pdf", { type: "application/pdf" }));
    expect(await professionals.saveAgreementAction({}, form())).toEqual({ error: "arquivada" });
    expect(await professionals.deleteAgreementAction({}, form())).toEqual({ error: "arquivada" });
    expect(await documents.uploadDocumentAction({}, upload)).toEqual({ error: "arquivada" });
    expect(await documents.deleteDocumentAction({}, form())).toEqual({ error: "arquivada" });
  });
});
