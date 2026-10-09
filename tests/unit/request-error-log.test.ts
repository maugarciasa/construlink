import { describe, expect, it } from "vitest";
import { requestErrorLine } from "@/lib/log";

const context = { routePath: "/auth/callback", routeType: "route" };

describe("linha de log de erro de requisição", () => {
  it("tira a query string do caminho", () => {
    const line = JSON.parse(requestErrorLine(new Error("falhou"), { path: "/auth/callback?code=segredo&next=/obras", method: "GET" }, context));
    expect(line).toEqual({
      event: "request_error",
      method: "GET",
      path: "/auth/callback",
      routePath: "/auth/callback",
      routeType: "route",
      name: "Error",
      message: "falhou",
    });
  });

  it("inclui o digest quando o React o acrescenta", () => {
    const error = Object.assign(new Error("render"), { digest: "123456" });
    const line = JSON.parse(requestErrorLine(error, { path: "/obras", method: "GET" }, { routePath: "/obras", routeType: "render" }));
    expect(line.digest).toBe("123456");
  });

  it("aceita erro que não é Error e não leva campos extras da requisição", () => {
    const request = { path: "/obras", method: "POST", headers: { cookie: "sb-access-token=x" } };
    const text = requestErrorLine("texto", request, { routePath: "/obras", routeType: "action" });
    expect(JSON.parse(text)).toMatchObject({ name: "Error", message: "texto" });
    expect(text).not.toContain("cookie");
  });
});
