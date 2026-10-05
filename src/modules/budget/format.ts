const decimalPattern = /^(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/;
const inputPattern = /^(?:0|[1-9]\d{0,11})(?:[,.]\d{1,6})?$/;
const centsPattern = /^(?:0|[1-9]\d*|-[1-9]\d*)$/;
const wholeNumberFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/** Parse one Brazilian decimal separator into the canonical exact NUMERIC text. */
export function parseDecimalInput(input: string): string {
  const value = input.trim();
  if (!inputPattern.test(value)) throw new TypeError("Informe um decimal sem separador de milhar e com até seis casas.");
  return value.replace(",", ".");
}

/** Render exact NUMERIC(18,6) text without converting it to a JavaScript number. */
export function formatDecimalInput(value: string): string {
  if (!decimalPattern.test(value)) throw new TypeError("Decimal fora do formato numeric(18,6).");
  const [wholeText, fractionText] = value.split(".");
  const whole = wholeNumberFormat.format(BigInt(wholeText));
  const fraction = fractionText?.replace(/0+$/, "");
  return fraction ? `${whole},${fraction}` : whole;
}

/** Format exact NUMERIC text for editable form inputs (without thousands separators). */
export function formatDecimalForInput(value: string): string {
  if (!decimalPattern.test(value)) throw new TypeError("Decimal fora do formato numeric(18,6).");
  const [whole, fraction] = value.split(".");
  const cleanFraction = fraction?.replace(/0+$/, "");
  return cleanFraction ? `${whole},${cleanFraction}` : whole;
}

/** Format integer cents exactly, including values larger than Number.MAX_SAFE_INTEGER. */
export function formatCents(value: string): string {
  if (!centsPattern.test(value)) throw new TypeError("Centavos devem ser inteiros decimais canônicos.");
  const cents = BigInt(value);
  const negative = cents < BigInt(0);
  const absolute = negative ? -cents : cents;
  const whole = wholeNumberFormat.format(absolute / BigInt(100));
  const fraction = (absolute % BigInt(100)).toString().padStart(2, "0");
  return `${negative ? "-" : ""}R$ ${whole},${fraction}`;
}

/** Preserve fractional unit prices while showing at least two decimal places. */
export function formatUnitPrice(value: string): string {
  if (!decimalPattern.test(value)) throw new TypeError("Preço unitário fora do formato numeric(18,6).");
  const [wholeText, fractionText = ""] = value.split(".");
  const fraction = fractionText.replace(/0+$/, "").padEnd(2, "0");
  return `R$ ${wholeNumberFormat.format(BigInt(wholeText))},${fraction}`;
}

/** Format exact unit price text for editable form inputs (without currency symbol or thousands separators). */
export function formatUnitPriceForInput(value: string): string {
  if (!decimalPattern.test(value)) throw new TypeError("Preço unitário fora do formato numeric(18,6).");
  const [wholeText, fractionText = ""] = value.split(".");
  const fraction = fractionText.replace(/0+$/, "").padEnd(2, "0");
  return `${wholeText},${fraction}`;
}
