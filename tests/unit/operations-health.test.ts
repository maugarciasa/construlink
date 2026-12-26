import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as getLive } from "../../src/app/api/health/live/route";
import { GET as getReady } from "../../src/app/api/health/ready/route";
import { GET as getRelease } from "../../src/app/api/health/release/route";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("health endpoints", () => {
  it("reports liveness without exposing runtime configuration", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://secret-project.example");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_private-test");

    const response = await getLive();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("x-versao")).toMatch(/^\d+\.\d+\.\d+$/);
    expect(body).toEqual({ status: "live" });
    expect(JSON.stringify(body)).not.toContain("secret-project");
    expect(JSON.stringify(body)).not.toContain("publishable");
  });

  it("reports readiness only when configuration and the database API are available", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:56321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_local-test");
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await getReady();

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      "http://127.0.0.1:56321/rest/v1/works?select=id&limit=1",
    );
    const requestOptions = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    expect(requestOptions?.headers).toEqual({
      apikey: "sb_publishable_local-test",
    });
    expect(requestOptions?.cache).toBe("no-store");
    expect(requestOptions?.signal).toBeInstanceOf(AbortSignal);
  });

  it("uses the server-only Supabase URL for container readiness probes", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:56321");
    vi.stubEnv("CONSTRULINK_SUPABASE_INTERNAL_URL", "http://host.docker.internal:56321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_local-test");
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await getReady();

    expect(response.status).toBe(200);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      "http://host.docker.internal:56321/rest/v1/works?select=id&limit=1",
    );
  });

  it("supports internal container DNS names and RFC 1918 private IPs for readiness probes", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("CONSTRULINK_SUPABASE_INTERNAL_URL", "http://supabase-kong:8000");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_local-test");
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await getReady();

    expect(response.status).toBe(200);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      "http://supabase-kong:8000/rest/v1/works?select=id&limit=1",
    );
  });

  it("is ready when Postgres itself refuses the anonymous read", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_hosted-test");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ code: "42501", message: "permission denied for table works" }, { status: 401 })));

    expect((await getReady()).status).toBe(200);
  });

  it.each([
    ["the gateway rejects the key", 401, { message: "Invalid API key" }],
    ["PostgREST cannot reach the database", 503, { code: "PGRST001", message: "Database client error" }],
  ])("stays not ready when %s", async (_case, status, body) => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_hosted-test");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(body, { status })));

    const response = await getReady();

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "not_ready" });
  });

  it("fails closed when Supabase configuration is missing or invalid", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.example/with-path");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await getReady();

    expect(response.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await response.json()).toEqual({ status: "not_ready" });
  });

  it("does not make an unencrypted readiness request to a remote host", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://db.example.com");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_local-test");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await getReady();

    expect(response.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fails closed when the server-only Supabase URL is invalid", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("CONSTRULINK_SUPABASE_INTERNAL_URL", "http://database.example.com");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_local-test");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await getReady();

    expect(response.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fails closed when the database API times out or returns an error", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:56321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_local-test");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("request failed")));

    const response = await getReady();

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "not_ready" });
  });

  it("returns 503 when PostgREST reports a database or schema error", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:56321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_local-test");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 503 })));

    const response = await getReady();

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "not_ready" });
  });

  it("returns only the release identifier", async () => {
    vi.stubEnv("APP_RELEASE_SHA", "abc1234");
    vi.stubEnv("SUPABASE_SECRET_KEY", "must-never-appear");

    const response = await getRelease();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("x-versao")).toMatch(/^\d+\.\d+\.\d+$/);
    expect(body).toEqual({ release: "abc1234" });
    expect(JSON.stringify(body)).not.toContain("must-never-appear");
  });
});
