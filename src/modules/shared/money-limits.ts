/** Money ceiling shared by every amount schema (R$ 1 bilhão, em centavos). */
export const MAX_AMOUNT_CENTS = 100_000_000_000;

/** Mensagem única para valor que não virou número (ex.: 1.23 com ponto nos centavos). */
export const INVALID_AMOUNT_MESSAGE = "Valor inválido. Use vírgula nos centavos, ex.: 1.234,56";
