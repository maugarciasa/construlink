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

export interface ConfirmCommitmentCommand extends FinancialCommandEnvelope {
  type: "confirm_commitment";
  occurredOn: ISODate;
  counterpartyId: string;
  items: Array<{
    scopeItemId: string;
    quantity: DecimalQuantity;
    unitPrice: DecimalUnitPrice;
  }>;
}

export interface CreateObligationCommand extends FinancialCommandEnvelope {
  type: "create_obligation";
  occurredOn: ISODate;
  operationId: string;
  expectedVersion: number;
  counterpartyId: string;
  installments: Array<{ dueOn: ISODate; amount: MoneyText }>;
}

export interface RecognizeCommand extends FinancialCommandEnvelope {
  type: "recognize";
  occurredOn: ISODate;
  operationId: string;
  expectedVersion: number;
  items: Array<{ operationItemId: string; quantity: DecimalQuantity }>;
}

export type FinancialCommand = ConfirmCommitmentCommand | CreateObligationCommand | RecognizeCommand;

export type FinancialCommandResult =
  | {
      type: "confirm_commitment";
      eventId: string;
      operationId: string;
      operationItemIds: string[];
      confirmedTotalCents: MoneyText;
      operationVersion: number;
    }
  | {
      type: "create_obligation";
      eventId: string;
      operationId: string;
      obligationId: string;
      totalAmountCents: MoneyText;
      operationVersion: number;
    }
  | {
      type: "recognize";
      eventId: string;
      operationId: string;
      recognizedAmountCents: MoneyText;
      operationVersion: number;
    };
