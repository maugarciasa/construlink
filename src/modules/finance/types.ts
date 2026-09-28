/** Exact BRL amount in integer cents; never convert to a JavaScript number. */
export type Money = bigint;

/** JSON/database transport representation of cents. */
export type MoneyText = string;

/** Decimal reais per unit at numeric(18,6) precision, transported as text. */
export type DecimalUnitPrice = string;

/** Positive numeric(18,6) quantity transported as decimal text. */
export type DecimalQuantity = string;

/** Civil calendar date in YYYY-MM-DD form. */
export type ISODate = string;

export const financialCommandTypes = [
  "record_expense",
  "confirm_commitment",
  "create_obligation",
  "recognize",
  "pay",
  "advance",
  "apply_credit",
  "adjust",
  "cancel",
  "return",
  "refund",
  "reverse",
  "transfer",
  "fund",
  "draw_loan",
  "repay_loan",
] as const;

export type FinancialCommandType = (typeof financialCommandTypes)[number];

export interface FinancialCommandEnvelope {
  type: FinancialCommandType;
  version: 1;
}
