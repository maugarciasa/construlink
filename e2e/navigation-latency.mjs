// Test process only: model remote latency without touching production or the DB.
import { setTimeout } from "node:timers/promises";

const supabase = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL);
const port = process.env.CONSTRULINK_E2E_NAVIGATION_ISOLATED === "1" ? "57421" : "56321";
if (supabase.origin !== `http://127.0.0.1:${port}`) {
  throw new Error("Latency harness only supports the isolated local Supabase.");
}
const delay = Number(process.env.CONSTRULINK_TEST_LATENCY_MS ?? "220");
if (!Number.isFinite(delay) || delay < 0 || delay > 2000) throw new Error("Invalid test latency");
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input.toString());
  if (url.origin !== supabase.origin) return originalFetch(input, init);
  // Await delay and actual I/O together; retain the original response and errors.
  const [response] = await Promise.all([originalFetch(input, init), setTimeout(delay)]);
  return response;
};
