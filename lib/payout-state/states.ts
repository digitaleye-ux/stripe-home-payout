import type { BalanceTransaction, PayoutState } from "./types";
import {
  availableBalance,
  nextPayout,
  pendingBalance,
  type NextPayout,
} from "./ledger";

/**
 * The four ordered state rules, first-match-wins, in the fixed order:
 * negative_after_refund -> payout_scheduled -> pending_only -> no_payout.
 * Pure functions over the ledger; no message or schema concerns here.
 */

/** A refund row drove running available below $0. */
export function refundDroveNegative(rows: BalanceTransaction[]): boolean {
  return rows.some(
    (r) => r.type === "refund" && r.running_available_balance < 0,
  );
}

/** A payout's payout_status became canceled. */
export function scheduledPayoutCanceled(
  rows: BalanceTransaction[],
): BalanceTransaction | null {
  // The canceled payout amount comes from the payout row (magnitude), not the
  // payout_cancel reversal row.
  const canceledPayout = rows.find(
    (r) => r.type === "payout" && r.payout_status === "canceled",
  );
  if (canceledPayout) return canceledPayout;
  // Fall back to any row tagged canceled (e.g. payout_cancel row).
  return rows.find((r) => r.payout_status === "canceled") ?? null;
}

export interface Classification {
  state: PayoutState;
  next: NextPayout | null;
  /** Magnitude of the canceled payout, for negative_after_refund messaging. */
  canceledPayoutAmount: number | null;
}

/**
 * Apply the four rules in fixed order and return the first match.
 * Throws if no rule matches (the four rules are exhaustive for valid ledgers).
 */
export function classify(rows: BalanceTransaction[]): Classification {
  const available = availableBalance(rows);
  const pending = pendingBalance(rows);
  const next = nextPayout(rows);

  // (1) negative_after_refund
  // The rule requires the *current* available balance to be negative
  // (data-model invariant: negative_after_refund => available_balance < 0).
  // A ledger that went negative mid-history but has since recovered does not
  // match; it falls through to the next rule.
  const canceled = scheduledPayoutCanceled(rows);
  if (available < 0 && refundDroveNegative(rows) && canceled) {
    return {
      state: "negative_after_refund",
      next: null, // forced null: a canceled payout is never the next payout
      canceledPayoutAmount: Math.abs(canceled.amount),
    };
  }

  // (2) payout_scheduled
  if (available >= 0 && next) {
    return { state: "payout_scheduled", next, canceledPayoutAmount: null };
  }

  // (3) pending_only
  if (available === 0 && pending > 0 && !next) {
    return { state: "pending_only", next: null, canceledPayoutAmount: null };
  }

  // (4) no_payout
  if (available >= 0 && pending === 0 && !next) {
    return { state: "no_payout", next: null, canceledPayoutAmount: null };
  }

  throw new Error(
    `No payout state rule matched (available=${available}, pending=${pending}, nextPayout=${next ? next.next_payout_id : "none"}).`,
  );
}
