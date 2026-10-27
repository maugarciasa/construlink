import { describe, expect, it } from "vitest";
import {
  DRAFT_FIELDS,
  draftFromFormData,
  draftsForUser,
  draftsForWork,
  failedDrafts,
  isBlockingError,
  MAX_AUTOMATIC_ATTEMPTS,
  syncableDrafts,
  draftToFormData,
  isNetworkFailure,
  offlineMessageOrThrow,
  EDIT_OFFLINE_MESSAGE,
  ACTION_FAILED_MESSAGE,
  offlineDecision,
  pendingLabel,
  sortDrafts,
} from "@/modules/expenses/offline-draft";

describe("isNetworkFailure", () => {
  it("trata aparelho offline como falha de rede", () => {
    expect(isNetworkFailure(new Error("qualquer"), false)).toBe(true);
  });

  it("reconhece erros de fetch dos navegadores", () => {
    expect(isNetworkFailure(new TypeError("Failed to fetch"), true)).toBe(true);
    expect(isNetworkFailure(new TypeError("Load failed"), true)).toBe(true);
    expect(isNetworkFailure(new TypeError("NetworkError when attempting to fetch resource."), true)).toBe(true);
  });

  it("não confunde erro de código ou de servidor com rede", () => {
    expect(isNetworkFailure(new TypeError("x is undefined"), true)).toBe(false);
    expect(isNetworkFailure(new Error("Failed to fetch"), true)).toBe(false);
    expect(isNetworkFailure("Failed to fetch", true)).toBe(false);
  });
});

describe("rascunho", () => {
  it("preserves the creation identity on every retry, including old queued drafts", () => {
    const body = new FormData();
    body.set("creationKey", "11111111-1111-4111-8111-111111111111");
    const draft = draftFromFormData(body);
    expect(draftToFormData(draft).get("creationKey")).toBe("11111111-1111-4111-8111-111111111111");
    expect(draftToFormData({ ...draftFromFormData(new FormData()), id: "22222222-2222-4222-8222-222222222222" }).get("creationKey")).toBe("22222222-2222-4222-8222-222222222222");
  });
  it("guarda só texto: ignora foto, áudio e campos desconhecidos", () => {
    const body = new FormData();
    body.set("workId", "w1");
    body.set("amount", "12,50");
    body.set("description", "Cimento");
    body.set("receipt", new File(["x"], "nota.jpg", { type: "image/jpeg" }));
    body.set("audio", "dados");
    const draft = draftFromFormData(body);
    expect(Object.keys(draft).sort()).toEqual([...DRAFT_FIELDS].sort());
    expect(draft.amount).toBe("12,50");
    expect(draft.notes).toBe("");
  });

  it("reconstrói o formulário da action com confirmDuplicate", () => {
    const draft = draftFromFormData(new FormData());
    const body = draftToFormData({ ...draft, workId: "w1", description: "Areia" });
    expect(body.get("workId")).toBe("w1");
    expect(body.get("description")).toBe("Areia");
    expect(body.get("confirmDuplicate")).toBe("1");
    expect(body.has("receipt")).toBe(false);
  });
});

describe("offlineDecision", () => {
  it("despesa nova só de texto entra na fila", () => {
    expect(offlineDecision(new FormData())).toBe("queue");
    const empty = new FormData();
    empty.set("receipt", new File([], "", { type: "application/octet-stream" }));
    expect(offlineDecision(empty)).toBe("queue");
  });

  it("com foto não enfileira", () => {
    const body = new FormData();
    body.set("receipt", new File(["x"], "nota.jpg", { type: "image/jpeg" }));
    expect(offlineDecision(body)).toBe("photos");
  });

  it("edição não enfileira", () => {
    const body = new FormData();
    body.set("id", "abc");
    expect(offlineDecision(body)).toBe("edit");
  });
});

describe("ordenação e filtro", () => {
  const drafts = [
    { id: "b", createdAt: 2, workId: "w1" },
    { id: "a", createdAt: 2, workId: "w2" },
    { id: "c", createdAt: 1, workId: "w1" },
  ];

  it("envia do mais antigo ao mais novo, desempatando pelo id", () => {
    expect(sortDrafts(drafts).map((d) => d.id)).toEqual(["c", "a", "b"]);
    expect(drafts[0].id).toBe("b");
  });

  it("filtra por obra e devolve tudo sem obra", () => {
    expect(draftsForWork(drafts, "w1").map((d) => d.id)).toEqual(["b", "c"]);
    expect(draftsForWork(drafts)).toHaveLength(3);
  });
});

describe("pendingLabel", () => {
  it("concorda no singular e no plural", () => {
    expect(pendingLabel(1)).toBe("1 despesa aguardando sinal");
    expect(pendingLabel(3)).toBe("3 despesas aguardando sinal");
  });
});

describe("rascunhos por usuário e com erro", () => {
  const drafts = [
    { id: "a", userId: "u1", createdAt: 3 },
    { id: "b", userId: "u2", createdAt: 1 },
    { id: "c", userId: "u1", createdAt: 2, lastError: "Valor inválido", attempts: MAX_AUTOMATIC_ATTEMPTS },
    { id: "d", userId: "u1", createdAt: 1 },
  ];

  it("só considera os rascunhos do usuário atual", () => {
    expect(draftsForUser(drafts, "u1").map((d) => d.id)).toEqual(["a", "c", "d"]);
    expect(draftsForUser(drafts, "u3")).toEqual([]);
  });

  it("só falta de sessão para a fila inteira", () => {
    expect(isBlockingError({ code: "signed_out" })).toBe(true);
    expect(isBlockingError({})).toBe(false);
  });

  it("envio automático ignora só os que esgotaram as tentativas e mantém a ordem", () => {
    expect(syncableDrafts(drafts).map((d) => d.id)).toEqual(["b", "d", "a"]);
    expect(failedDrafts(drafts).map((d) => d.id)).toEqual(["c"]);
  });

  it("erro anterior não tira o rascunho da fila enquanto houver tentativas", () => {
    const retrying = [{ id: "r", createdAt: 1, lastError: "Não foi possível salvar.", attempts: MAX_AUTOMATIC_ATTEMPTS - 1 }];
    expect(syncableDrafts(retrying).map((d) => d.id)).toEqual(["r"]);
    expect(failedDrafts(retrying)).toEqual([]);
  });

  it("o rascunho enviado à action não leva userId nem lastError", () => {
    const body = draftToFormData({ ...draftFromFormData(new FormData()), ...{ userId: "u1", lastError: "x" } } as never);
    expect(body.has("userId")).toBe(false);
    expect(body.has("lastError")).toBe(false);
  });
});

describe("offlineMessageOrThrow", () => {
  it("turns a network failure into the offline notice", () => {
    expect(offlineMessageOrThrow(new TypeError("Failed to fetch"), true)).toBe(EDIT_OFFLINE_MESSAGE);
    expect(offlineMessageOrThrow(new Error("qualquer"), false)).toBe(EDIT_OFFLINE_MESSAGE);
  });

  it("returns a generic message (never throws) for any other error", () => {
    expect(offlineMessageOrThrow(new TypeError("x is undefined"), true)).toBe(ACTION_FAILED_MESSAGE);
  });
});
