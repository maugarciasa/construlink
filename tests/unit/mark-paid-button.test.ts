import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { MarkPaidButton } from "@/modules/expenses/mark-paid-button";

const harness = vi.hoisted(() => ({
  submit: undefined as undefined | ((previous: object, body: FormData) => Promise<object>),
  server: vi.fn(),
  undo: vi.fn(),
}));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useActionState: (action: NonNullable<typeof harness.submit>) => {
    harness.submit = action;
    return [{}, () => {}, false];
  },
}));
vi.mock("@/modules/expenses/actions", () => ({ markExpensePaidAction: harness.server, undoExpensePaidAction: harness.undo }));

afterEach(() => vi.unstubAllGlobals());

it("avisa fora da lista só quando a despesa foi mesmo marcada como paga", async () => {
  const dispatchEvent = vi.fn();
  vi.stubGlobal("window", { dispatchEvent });
  renderToStaticMarkup(React.createElement(MarkPaidButton, { workId: "w", expenseId: "e", description: "Areia" }));

  harness.server.mockResolvedValueOnce({ error: "Não foi possível marcar como paga. Tente de novo." });
  expect(await harness.submit!({}, new FormData())).toEqual({ error: "Não foi possível marcar como paga. Tente de novo." });
  expect(dispatchEvent).not.toHaveBeenCalled();

  harness.server.mockResolvedValueOnce({ success: "Marcada como paga." });
  await harness.submit!({}, new FormData());
  expect(dispatchEvent).toHaveBeenCalledOnce();
  const notice = dispatchEvent.mock.calls[0][0].detail;
  expect(notice.message).toBe("Areia marcada como paga.");
  expect(harness.undo).not.toHaveBeenCalled();
  await notice.undo();
  expect(harness.undo).toHaveBeenCalledExactlyOnceWith("w", "e");
});
