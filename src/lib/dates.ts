const MAX_MONTHLY_DUE_DATES = 1200;

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return leap ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function isISODate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

export function monthlyDueDates(firstISO: string, count: number): string[] {
  if (!isISODate(firstISO)) throw new RangeError("A data inicial deve ser uma data ISO válida");
  if (!Number.isSafeInteger(count) || count <= 0) {
    throw new RangeError("A quantidade de vencimentos deve ser um inteiro positivo");
  }
  if (count > MAX_MONTHLY_DUE_DATES) {
    throw new RangeError(`A quantidade de vencimentos não pode exceder ${MAX_MONTHLY_DUE_DATES}`);
  }

  const [yearText, monthText, dayText] = firstISO.split("-");
  const firstYear = Number(yearText);
  const firstMonth = Number(monthText);
  const firstDay = Number(dayText);
  const startMonthIndex = firstYear * 12 + firstMonth - 1;

  return Array.from({ length: count }, (_, offset) => {
    const monthIndex = startMonthIndex + offset;
    const year = Math.floor(monthIndex / 12);
    const month = (monthIndex % 12) + 1;
    if (year > 9999) throw new RangeError("A data excede o intervalo ISO suportado");
    const day = Math.min(firstDay, daysInMonth(year, month));
    return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  });
}

/** YYYY-MM with month 01 to 12. */
export const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** First day of the month and of the next one (YYYY-MM-DD): the half-open range [from, to). */
export function monthRange(month: string) {
  const [year, m] = month.split("-").map(Number);
  const to = m === 12 ? `${year + 1}-01-01` : `${year}-${String(m + 1).padStart(2, "0")}-01`;
  return { from: `${month}-01`, to };
}

export function addDaysISO(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
