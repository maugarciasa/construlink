/** Acumulado em centavos no percentual, arredondando meio centavo para cima (bigint: sem erro de ponto flutuante). */
const cumulative = (agreed: bigint, pct: number) => (agreed * BigInt(pct) + BigInt(50)) / BigInt(100);

/** Valor da etapa = acumulado arredondado no novo percentual menos o acumulado do percentual anterior. */
export function measurementAmount(agreedCents: number, previousPct: number, newPct: number): number {
  if (!Number.isInteger(previousPct) || !Number.isInteger(newPct) || previousPct < 0 || newPct <= previousPct || newPct > 100) {
    throw new RangeError("Percentual inválido");
  }
  const agreed = BigInt(agreedCents);
  return Number(cumulative(agreed, newPct) - cumulative(agreed, previousPct));
}
