/** Obras ativas em que a pessoa pode lançar despesa: as dela e as em que é lançadora. */
export function launchableWorks<W extends { id: string; owner_id: string; status: string }>(
  works: W[],
  memberships: { work_id: string; user_id: string; role: string }[],
  userId: string | undefined,
): W[] {
  const launcherIds = new Set(memberships.filter((m) => m.user_id === userId && m.role === "launcher").map((m) => m.work_id));
  return works.filter((work) => work.status === "active" && (work.owner_id === userId || launcherIds.has(work.id)));
}
