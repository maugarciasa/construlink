import { describe, expect, it } from "vitest";
import {
  DRAFT_FIELDS,
  draftFromFormData,
  draftsForWork,
  draftToFormData,
  isNetworkFailure,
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
    const draft = draftFromFormData(Object.assign(new FormData(), {}));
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
