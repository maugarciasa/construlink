/** Exact BRL amount in integer cents; never convert to a JavaScript number. */
export type Money = bigint;

/** JSON/database transport representation of cents. */
export type MoneyText = string;

/** Decimal reais per unit at numeric(18,6) precision, transported as text. */
export type DecimalUnitPrice = string;

/** Positive numeric(18,6) quantity transported as decimal text. */
export type DecimalQuantity = string;

/** Non-negative numeric(18,6) quantity used by partial receipt commands. */
export type DecimalQuantityOrZero = string;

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

export type PayCommand = FinancialCommandEnvelope & {
  type: "pay";
  occurredOn: ISODate;
  counterpartyId: string;
  amount: MoneyText;
  allocations: Array<{ installmentId: string; amount: MoneyText }>;
} & (
  | { sourceKind: "cash"; accountId: string }
  | { sourceKind: "bank_direct"; loanId: string; accountId?: never }
);

export interface AdvanceCommand extends FinancialCommandEnvelope {
  type: "advance";
  occurredOn: ISODate;
  accountId: string;
  counterpartyId: string;
  amount: MoneyText;
  reason: string;
}

export interface ApplyCreditCommand extends FinancialCommandEnvelope {
  type: "apply_credit";
  occurredOn: ISODate;
  creditEffectId: string;
  allocations: Array<{ installmentId: string; amount: MoneyText }>;
}

export interface TransferCommand extends FinancialCommandEnvelope {
  type: "transfer";
  occurredOn: ISODate;
  fromAccountId: string;
  toAccountId: string;
  amount: MoneyText;
}

export interface FundCommand extends FinancialCommandEnvelope {
  type: "fund";
  occurredOn: ISODate;
  accountId: string;
  amount: MoneyText;
  sourceName: string;
  sourceType: "own" | "gift" | "other";
}

export interface RecordExpenseCommand extends FinancialCommandEnvelope {
  type: "record_expense";
  occurredOn: ISODate;
  counterpartyId: string;
  description: string;
  totalAmountCents: MoneyText;
  items: Array<{
    scopeItemId: string;
    quantity: DecimalQuantity;
    unitPrice: DecimalUnitPrice;
    recognizedQuantity: DecimalQuantityOrZero;
  }>;
  installments: Array<{ dueOn: ISODate; amount: MoneyText }>;
  payment?:
    | { sourceKind: "cash"; accountId: string; amount: MoneyText; allocations: Array<{ installmentNumber: number; amount: MoneyText }> }
    | { sourceKind: "bank_direct"; loanId: string; amount: MoneyText; allocations: Array<{ installmentNumber: number; amount: MoneyText }> };
}

export interface DrawLoanCommand extends FinancialCommandEnvelope {
  type: "draw_loan";
  occurredOn: ISODate;
  amount: MoneyText;
  loan:
    | { mode: "create"; counterpartyId: string; name: string; contractedPrincipalCents: MoneyText }
    | { mode: "existing"; loanId: string };
  destination:
    | { kind: "account"; accountId: string }
    | { kind: "supplier_payment"; counterpartyId: string; allocations: Array<{ installmentId: string; amount: MoneyText }> };
}

export interface RepayLoanCommand extends FinancialCommandEnvelope {
  type: "repay_loan";
  occurredOn: ISODate;
  loanId: string;
  accountId: string;
  principalCents: MoneyText;
  feeCents: MoneyText;
  feeScopeItemId?: string;
}

export interface CancelCommand extends FinancialCommandEnvelope {
  type: "cancel";
  occurredOn: ISODate;
  operationId: string;
  expectedVersion: number;
  reason: string;
  items: Array<{
    operationItemId: string;
    quantity: DecimalQuantity;
    amountCents: MoneyText;
    obligationAdjustments: Array<{ installmentId: string; amountCents: MoneyText }>;
  }>;
}

export interface ReturnCommand extends FinancialCommandEnvelope {
  type: "return";
  occurredOn: ISODate;
  operationId: string;
  expectedVersion: number;
  reason: string;
  creditStatus: "claimed" | "accepted";
  items: Array<{
    operationItemId: string;
    quantity: DecimalQuantity;
    amountCents: MoneyText;
    obligationAdjustments: Array<{ installmentId: string; amountCents: MoneyText }>;
    creditAllocations: Array<{ paymentId: string; amountCents: MoneyText }>;
  }>;
}

export type AdjustCommand = FinancialCommandEnvelope & (
  | {
      type: "adjust";
      mode: "accept_credit" | "reject_credit";
      occurredOn: ISODate;
      claimId: string;
      amountCents: MoneyText;
      reason: string;
    }
  | {
      type: "adjust";
      mode: "discount";
      occurredOn: ISODate;
      operationId: string;
      expectedVersion: number;
      reason: string;
      items: Array<{
        operationItemId: string;
        amountCents: MoneyText;
        obligationAdjustments: Array<{ installmentId: string; amountCents: MoneyText }>;
        creditAllocations: Array<{ paymentId: string; amountCents: MoneyText }>;
      }>;
    }
);

export interface RefundCommand extends FinancialCommandEnvelope {
  type: "refund";
  occurredOn: ISODate;
  creditEffectId: string;
  accountId: string;
  amountCents: MoneyText;
  reason: string;
}

export interface ReverseCommand extends FinancialCommandEnvelope {
  type: "reverse";
  occurredOn: ISODate;
  sourceEventId: string;
  paymentId?: string;
  creditEffectId?: string;
  amountCents: MoneyText;
  allocations: Array<{ installmentId: string; amountCents: MoneyText }>;
  reason: string;
}

export type FinancialCommand =
  | ConfirmCommitmentCommand
  | CreateObligationCommand
  | RecognizeCommand
  | PayCommand
  | AdvanceCommand
  | ApplyCreditCommand
  | TransferCommand
  | FundCommand
  | RecordExpenseCommand
  | DrawLoanCommand
  | RepayLoanCommand
  | CancelCommand
  | ReturnCommand
  | AdjustCommand
  | RefundCommand
  | ReverseCommand;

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
    }
  | {
      type: "pay";
      eventId: string;
      paymentId: string;
      allocatedAmountCents: MoneyText;
      cashAmountCents: MoneyText;
    }
  | {
      type: "advance";
      eventId: string;
      paymentId: string;
      creditEffectId: string;
      amountCents: MoneyText;
      creditGrantedCents: MoneyText;
    }
  | {
      type: "apply_credit";
      eventId: string;
      creditEffectId: string;
      allocatedAmountCents: MoneyText;
      remainingCreditCents: MoneyText;
    }
  | {
      type: "transfer";
      eventId: string;
      transferKey: string;
      amountCents: MoneyText;
    }
  | {
      type: "fund";
      eventId: string;
      fundingSourceId: string;
      cashEntryId: string;
      amountCents: MoneyText;
    }
  | {
      type: "record_expense";
      eventId: string;
      operationId: string;
      obligationId: string;
      paymentId: string | null;
      totalAmountCents: MoneyText;
      recognizedAmountCents: MoneyText;
      paidAmountCents: MoneyText;
    }
  | {
      type: "draw_loan";
      eventId: string;
      loanId: string;
      loanEffectId: string;
      paymentId: string | null;
      amountCents: MoneyText;
      cashAmountCents: MoneyText;
    }
  | {
      type: "repay_loan";
      eventId: string;
      loanId: string;
      paymentId: string;
      principalCents: MoneyText;
      feeCents: MoneyText;
      cashAmountCents: MoneyText;
    }
  | {
      type: "cancel";
      eventId: string;
      operationId: string;
      adjustedAmountCents: MoneyText;
      operationVersion: number;
    }
  | {
      type: "return";
      eventId: string;
      operationId: string;
      returnedAmountCents: MoneyText;
      creditClaimIds: string[];
      acceptedCreditCents: MoneyText;
      operationVersion: number;
    }
  | {
      type: "adjust";
      eventId: string;
      mode: "accept_credit" | "reject_credit" | "discount";
      claimId?: string;
      operationId?: string;
      decision?: "accept" | "reject";
      decidedAmountCents: MoneyText;
      operationVersion?: number;
      creditClaimIds?: string[];
    }
  | {
      type: "refund";
      eventId: string;
      paymentId: string;
      creditEffectId: string;
      amountCents: MoneyText;
    }
  | {
      type: "reverse";
      eventId: string;
      sourceEventId: string;
      paymentId?: string | null;
      creditEffectId?: string;
      reversedAmountCents: MoneyText;
    };
