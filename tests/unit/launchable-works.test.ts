import { describe, expect, it } from "vitest";
import { launchableWorks } from "@/modules/works/launchable";

const work = (id: string, owner_id: string, status = "active") => ({ id, owner_id, status });

describe("launchableWorks", () => {
  it("fica com as obras ativas do dono e as em que a pessoa é lançadora", () => {
    const works = [work("minha", "eu"), work("arquivada", "eu", "archived"), work("lanco", "outro"), work("acompanho", "outro"), work("alheia", "outro")];
    const memberships = [
      { work_id: "lanco", user_id: "eu", role: "launcher" },
      { work_id: "acompanho", user_id: "eu", role: "viewer" },
      { work_id: "alheia", user_id: "terceiro", role: "launcher" },
    ];
    expect(launchableWorks(works, memberships, "eu").map((w) => w.id)).toEqual(["minha", "lanco"]);
  });

  it("sem usuário não libera nada", () => {
    expect(launchableWorks([work("a", "eu")], [], undefined)).toEqual([]);
  });
});
