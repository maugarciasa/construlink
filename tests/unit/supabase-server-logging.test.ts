import { afterEach, describe, expect, it, vi } from "vitest";
import { loggingFetch } from "@/lib/supabase/server";

describe("server Supabase client fetch", () => {
  afterEach(() => vi.restoreAllMocks());

  it("logs failed PostgREST calls and keeps the body readable for the caller", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ code: "23503", message: "fk violation" }, { status: 409 }));

    const response = await loggingFetch("http://127.0.0.1:56321/rest/v1/expenses?select=id", { method: "POST" });

    expect(JSON.parse(log.mock.calls[0][0])).toEqual({ action: "db POST /rest/v1/expenses", name: "Error", message: "fk violation", code: "23503" });
    expect(await response.json()).toEqual({ code: "23503", message: "fk violation" });
  });

  it("does not log the expected denial for a signed-out visitor", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ code: "42501", message: "permission denied for table works" }, { status: 401 }));
    await loggingFetch("http://127.0.0.1:56321/rest/v1/works");
    expect(log).not.toHaveBeenCalled();
  });

  it("does not log successful calls or non-database endpoints", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json([], { status: 200 }));
    await loggingFetch("http://127.0.0.1:56321/rest/v1/works");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("", { status: 400 }));
    await loggingFetch("http://127.0.0.1:56321/auth/v1/token");
    expect(log).not.toHaveBeenCalled();
  });
});
