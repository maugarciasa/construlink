const MAX_BIGINT = BigInt("9223372036854775807");
const MIN_BIGINT = -MAX_BIGINT - BigInt(1);
const MAX_INSTALLMENT_COUNT = 1200;
const MAX_BRL_TEXT_LENGTH = 128;

/** Parse a Brazilian Real input into exact integer cents. */
export function parseBRL(text: string): bigint {
  if (typeof text !== "string") throw new TypeError("Valor monetário inválido");
  if (text.length > MAX_BRL_TEXT_LENGTH) {
    throw new RangeError(`A entrada monetária não pode exceder ${MAX_BRL_TEXT_LENGTH} caracteres`);
  }

  let input = text.trim();
  if (input.startsWith("R$")) input = input.slice(2).trim();

  const match = /^(-?)(0|[1-9]\d*|[1-9]\d{0,2}(?:\.\d{3})+)(?:,(\d{1,2}))?$/.exec(input);
  if (!match) throw new TypeError("Valor monetário BRL inválido ou ambíguo");

  const [, sign, integerText, fractionText = ""] = match;
  const integer = integerText.replaceAll(".", "");
  const fraction = fractionText.padEnd(2, "0");
  const absoluteCents = BigInt(integer) * BigInt(100) + BigInt(fraction || "0");
  const cents = sign === "-" ? -absoluteCents : absoluteCents;

  if (cents < MIN_BIGINT || cents > MAX_BIGINT) {
    throw new RangeError("Valor monetário excede o limite de centavos suportado");
  }

  return cents;
}

/** Split positive cents evenly, assigning remainder cents to earlier installments. */
export function splitInstallments(total: bigint, count: number): bigint[] {
  if (typeof total !== "bigint" || total <= BigInt(0)) {
    throw new RangeError("O total deve ser positivo");
  }
  if (total > MAX_BIGINT) {
    throw new RangeError("O total excede o limite positivo int64 em centavos");
  }
  if (!Number.isSafeInteger(count) || count <= 0) {
    throw new RangeError("A quantidade de parcelas deve ser um inteiro positivo");
  }
  if (count > MAX_INSTALLMENT_COUNT) {
    throw new RangeError(`A quantidade de parcelas não pode exceder ${MAX_INSTALLMENT_COUNT}`);
  }
  if (BigInt(count) > total) {
    throw new RangeError("O valor não comporta parcelas positivas para essa quantidade");
  }

  const divisor = BigInt(count);
  const quotient = total / divisor;
  const remainder = total % divisor;
  return Array.from({ length: count }, (_, index) =>
    quotient + (BigInt(index) < remainder ? BigInt(1) : BigInt(0)),
  );
}
