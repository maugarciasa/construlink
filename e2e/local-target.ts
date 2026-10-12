/** Fixed loopback-only profiles. No caller-provided project, host or reset target. */
export function localE2ETarget() {
  const mobile = process.env.CONSTRULINK_E2E_MOBILE_ISOLATED === "1";
  const navigation = process.env.CONSTRULINK_E2E_NAVIGATION_ISOLATED === "1";
  if (mobile && navigation) throw new Error("Select only one isolated E2E stack.");
  if (mobile) return { projectId: "construlink-mobile-gate", workdir: ".superpowers/mobile-gate", port: "58521", mailPort: "58524" };
  if (navigation) return { projectId: "construlink-navigation-gate", workdir: ".superpowers/navigation-gate", port: "57421", mailPort: "57424" };
  return { projectId: "construlink-local-20260928-a83d", workdir: ".", port: "56321", mailPort: "56324" };
}

export function assertLocalE2EUrl(url: string) {
  const parsed = new URL(url);
  const { port } = localE2ETarget();
  if (parsed.protocol !== "http:" || parsed.hostname !== "127.0.0.1" || parsed.port !== port || parsed.username || parsed.password) {
    throw new Error(`Refusing an E2E Auth target outside the isolated loopback API on port ${port}.`);
  }
}
