/** Formats exact integer cents without converting a monetary total to Number. */
export function formatCents(centsText: string): string {
  if (!/^-?(?:0|[1-9]\d*)$/.test(centsText)) throw new TypeError("Valor em centavos inválido");
  const cents = BigInt(centsText);
  const negative = cents < BigInt(0);
  const absolute = negative ? -cents : cents;
  const reais = absolute / BigInt(100);
  const fraction = (absolute % BigInt(100)).toString().padStart(2, "0");
  const grouped = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(reais);
  return `${negative ? "−" : ""}R$ ${grouped},${fraction}`;
}

/** Chart-only conversion; exact text remains available for labels and exports. */
export function centsForChart(centsText: string): number | null {
  if (!/^-?(?:0|[1-9]\d*)$/.test(centsText)) return null;
  const cents = BigInt(centsText);
  if (cents > BigInt(Number.MAX_SAFE_INTEGER) || cents < BigInt(Number.MIN_SAFE_INTEGER)) return null;
  return Number(cents) / 100;
}

export function formatCivilDate(dateText: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) throw new TypeError("Data civil inválida");
  const [year, month, day] = dateText.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw new TypeError("Data civil inválida");
  }
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}
