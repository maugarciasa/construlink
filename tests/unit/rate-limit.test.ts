import { describe, expect, it } from "vitest";
import { createRateLimiter } from "@/lib/rate-limit";

describe("createRateLimiter", () => {
  it("allows requests within the limit", () => {
    const limiter = createRateLimiter({ windowMs: 1000, maxRequests: 2 });
    const now = 100000;

    const res1 = limiter.check("user-1", now);
    expect(res1.success).toBe(true);
    expect(res1.remaining).toBe(1);

    const res2 = limiter.check("user-1", now + 100);
    expect(res2.success).toBe(true);
    expect(res2.remaining).toBe(0);

    const res3 = limiter.check("user-1", now + 200);
    expect(res3.success).toBe(false);
    expect(res3.remaining).toBe(0);
  });

  it("resets limit after the window expires", () => {
    const limiter = createRateLimiter({ windowMs: 1000, maxRequests: 1 });
    const now = 100000;

    expect(limiter.check("user-2", now).success).toBe(true);
    expect(limiter.check("user-2", now + 500).success).toBe(false);
    expect(limiter.check("user-2", now + 1001).success).toBe(true);
  });

  it("tracks different keys separately", () => {
    const limiter = createRateLimiter({ windowMs: 1000, maxRequests: 1 });
    const now = 100000;

    expect(limiter.check("user-a", now).success).toBe(true);
    expect(limiter.check("user-a", now + 100).success).toBe(false);
    expect(limiter.check("user-b", now + 100).success).toBe(true);
  });

  it("keeps memory bounded when keys rotate inside the window", () => {
    const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 1 });
    expect(limiter.check("first", 0).success).toBe(true);
    expect(limiter.check("first", 0).success).toBe(false);
    for (let i = 0; i < 2000; i++) limiter.check(`spoof-${i}`, 0);
    // the oldest live key was evicted to keep the map at its cap
    expect(limiter.check("first", 0).success).toBe(true);
  });
});
