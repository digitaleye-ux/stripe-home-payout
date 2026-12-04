/**
 * Types for the Payout State Service.
 * All monetary amounts are integer USD cents. All dates are ISO 8601 (YYYY-MM-DD).
 * Fields mirror data-model.md.
 */

export type PayoutState =
  | "payout_scheduled"
  | "pending_only"
  | "no_payout"
  | "negative_after_refund";

/** One row of the account ledger (a balance transaction). */
export interface BalanceTransaction {
  balance_transaction_id: string;
  account_id: string;
  created_at: string;
  available_on: string;
  type: string;
  source_id: string | null;
  amount: number;
  fee: number;
  net: number;
  currency: string;
  balance_status: string;
  payout_id: string | null;
  payout_status: string | null;
  payout_arrival_date: string | null;
  payout_failure_reason: string | null;
  running_available_balance: number;
  running_pending_balance: number;
  description: string;
}

/** The single object returned per account; validated against the contract schema. */
export interface PayoutStateResponse {
  account_id: string;
  state: PayoutState;
  available_balance: number;
  pending_balance: number;
  next_payout_id: string | null;
  next_payout_amount: number | null;
  next_payout_arrival_date: string | null;
  pending_available_on: string | null;
  message: string;
}
