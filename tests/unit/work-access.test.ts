import { describe, expect, it } from "vitest";
import { canLaunchExpense, canSeeMoney } from "@/modules/sharing/access";

describe("papéis da obra", () => {
  it("dono e lançador lançam; acompanhante não", () => {
    expect(canLaunchExpense("owner")).toBe(true);
    expect(canLaunchExpense("launcher")).toBe(true);
    expect(canLaunchExpense("viewer")).toBe(false);
  });
  it("lançador não vê dinheiro agregado", () => {
    expect(canSeeMoney("owner")).toBe(true);
    expect(canSeeMoney("viewer")).toBe(true);
    expect(canSeeMoney("launcher")).toBe(false);
  });
});
