const MAX_KEYS = 1000;

interface RateLimitRecord {
  count: number;
  resetAt: number;
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
}

export interface RateLimitResult {
  success: boolean;
  remaining: number;
  resetMs: number;
}

// ponytail: estado por processo. Reinício zera o contador e, com mais de uma réplica, cada uma conta à parte.
// Única instância no compose.yaml, então fica assim. Para escalar: contador no Postgres (como consume_ai_call),
// ao custo de escrita anônima no banco na recuperação de senha.
export function createRateLimiter({ windowMs, maxRequests }: RateLimiterOptions) {
  const store = new Map<string, RateLimitRecord>();

  return {
    check(key: string, now: number = Date.now()): RateLimitResult {
      if (store.size > MAX_KEYS) {
        for (const [k, v] of store) if (v.resetAt <= now) store.delete(k);
        // Still full of live keys (someone rotating keys): drop the oldest, so memory stays bounded.
        for (const k of store.keys()) {
          if (store.size <= MAX_KEYS) break;
          store.delete(k);
        }
      }

      const existing = store.get(key);

      if (!existing || existing.resetAt <= now) {
        store.set(key, {
          count: 1,
          resetAt: now + windowMs,
        });
        return {
          success: true,
          remaining: maxRequests - 1,
          resetMs: windowMs,
        };
      }

      if (existing.count >= maxRequests) {
        return {
          success: false,
          remaining: 0,
          resetMs: Math.max(0, existing.resetAt - now),
        };
      }

      existing.count += 1;
      return {
        success: true,
        remaining: maxRequests - existing.count,
        resetMs: Math.max(0, existing.resetAt - now),
      };
    },
    reset(): void {
      store.clear();
    },
  };
}
