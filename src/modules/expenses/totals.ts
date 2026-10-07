export function monthSeries(rows: { month: string; spent_cents: number }[], now: Date, count = 12) {
  const byMonth = new Map(rows.map((row) => [row.month, row.spent_cents]));
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (count - 1 - i), 1));
    const month = date.toISOString().slice(0, 10);
    return { month, spentCents: byMonth.get(month) ?? 0 };
  });
}
