const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export const formatBRL = (cents: number) => brl.format(cents / 100);

const brlCompact = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 });

/** Short BRL for tight spaces, e.g. 1234567 -> "R$ 12,3 mil". */
export const formatBRLCompact = (cents: number) => brlCompact.format(cents / 100);

export function formatDateBR(iso: string) {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

export function formatMonthBR(iso: string) {
  const [year, month] = iso.split("-");
  return `${month}/${year}`;
}

const MONTHS_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "2026-10-01" -> "out/26". */
export function formatMonthShortBR(iso: string) {
  const [year, month] = iso.split("-");
  return `${MONTHS_SHORT[Number(month) - 1]}/${year.slice(2)}`;
}

/** Cents as the BRL text the forms accept, e.g. 123456 -> "1234,56". */
export const centsToInput = (cents: number) => {
  const [integer, fraction] = (Math.abs(cents) / 100).toFixed(2).split(".");
  return `${cents < 0 ? "-" : ""}${integer.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${fraction}`;
};

/** Today as YYYY-MM-DD in America/Sao_Paulo. */
export const todayISO = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
