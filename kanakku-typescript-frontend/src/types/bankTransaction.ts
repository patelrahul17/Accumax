export type BankTransactionType =
  | 'DEPOSIT'
  | 'WITHDRAWAL'
  | 'TRANSFER_IN'
  | 'TRANSFER_OUT'
  | 'PAYMENT'
  | 'RECEIPT';

export type BankTransactionRelatedType =
  | 'INVOICE_PAYMENT'
  | 'SUPPLIER_PAYMENT'
  | 'PETTYCASH'
  | 'EXPENSE'
  | 'MANUAL';

// Human-readable labels for `relatedType`, shared by the list page (row badge)
// and the inline explain form (linked/read-only panel).
export const BANK_TXN_RELATED_TYPE_LABEL: Record<BankTransactionRelatedType, string> = {
  MANUAL: 'Manual',
  INVOICE_PAYMENT: 'Invoice payment',
  SUPPLIER_PAYMENT: 'Supplier payment',
  PETTYCASH: 'Petty cash',
  EXPENSE: 'Expense',
};

// A row is "payment-born" (already tied to a source document) when it has a
// relatedType other than MANUAL — mirrors the backend's double-post guard in
// lib/moneyFlow/explainPosting.ts (`relatedType != null && relatedType !== 'MANUAL'`).
// Such rows must never be offered Explain/Analyse; they can only be reversed
// via the existing Unexplain/Undo action.
export const isBankTxnPaymentBorn = (relatedType: BankTransactionRelatedType | null | undefined): boolean =>
  !!relatedType && relatedType !== 'MANUAL';

// Explanation/proposal labels returned by the backend list/getById endpoints
// (mirrors ExplanationLabel/ProposalLabel in bankTransactionController.ts).
export interface BankTransactionExplanation {
  kind: string;
  label: string;
  documentNo?: string | null;
  partyName?: string | null;
  link?: string | null;
  // GL account this txn posts to (added by backend; e.g. "6201" / "Office Costs")
  accountCode?: string | null;
  accountName?: string | null;
  // Linked source document — mirrors the row's relatedType/relatedId, plus the
  // picker-friendly id + label used to prefill the SmartDropdown on re-edit.
  relatedType?: BankTransactionRelatedType | null;
  relatedId?: string | null;
  id?: string | null;
}

export interface BankTransactionProposal extends BankTransactionExplanation {
  confidence: string | null;
  score: number | null;
}

export interface BankTransactionRow {
  id: string;
  bankAccountId: string;
  bankAccount: {
    id: string;
    bankName: string;
    accountNumber: string;
    accountHoldername?: string;
  } | null;
  transactionDate: string;
  type: BankTransactionType;
  amount: string | number;
  balanceBefore: string | number;
  balanceAfter: string | number;
  paymentMode: { id: string; name: string; slug?: string } | null;
  referenceNo: string;
  remarks: string;
  relatedType: BankTransactionRelatedType | null;
  relatedId: string | null;
  isReconciled: boolean;
  reconciledBy: string | null;
  reconciliationDate: string | null;
  // Money In / Money Out explain fields
  explainStatus: 'UNEXPLAINED' | 'FOR_APPROVAL' | 'EXPLAINED';
  // True when this EXPLAINED row was posted automatically by the auto-post tier
  // (bankAutoPostEnabled) rather than via manual approval. Set by the backend
  // list endpoint (bankTransactionController). Used to render the "Auto-posted"
  // badge and surface a prominent "Undo" action.
  autoPosted: boolean;
  direction: 'money_in' | 'money_out';
  currencyCode: string | null;
  category?: { id: string; name: string } | null;
  transactionTypeKey?: string | null;
  // Saved note from the prior explain, retained on unexplain for prefill.
  explainedDescription?: string | null;
  // What this txn is explained as (EXPLAINED) or proposed as (FOR_APPROVAL).
  explanation?: BankTransactionExplanation | null;
  proposal?: BankTransactionProposal | null;
}

export interface BankTransactionPreviewRow {
  date: string;
  description: string;
  amount: number;
  type: 'DEPOSIT' | 'WITHDRAWAL';
  // Parsed reference/cheque number column (backend: extractReference in
  // bankTransactionController.ts). Always a string ('' when no matching
  // column/value found), forwarded verbatim to importConfirm as `reference`.
  reference: string;
  error?: string;
}
