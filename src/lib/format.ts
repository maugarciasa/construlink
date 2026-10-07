const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export const formatBRL = (cents: number) => brl.format(cents / 100);

export function formatDateBR(iso: string) {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

export function formatMonthBR(iso: string) {
  const [year, month] = iso.split("-");
  return `${month}/${year}`;
}

/** Cents as the BRL text the forms accept, e.g. 123456 -> "1234,56". */
export const centsToInput = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

/** Today as YYYY-MM-DD in America/Sao_Paulo. */
export const todayISO = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
