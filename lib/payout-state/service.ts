import type { BalanceTransaction, PayoutStateResponse } from "./types";
import {
  availableBalance,
  parseLedger,
  parseLedgerCsv,
  pendingAvailableOn,
  pendingBalance,
} from "./ledger";
import { classify } from "./states";
import { formatCents, formatDate, renderMessage } from "./messages";
import { validate } from "./schema";

/**
 * Orchestrates: load -> classify -> build response -> validate against the
 * contract schema. A schema-invalid response is never returned.
 */

/** Build and validate a PayoutStateResponse from already-parsed ledger rows. */
export function buildPayoutState(
  rows: BalanceTransaction[],
): PayoutStateResponse {
  const account_id = rows[0].account_id;
  const available_balance = availableBalance(rows);
  const pending_balance = pendingBalance(rows);
  const { state, next, canceledPayoutAmount } = classify(rows);

  // pending_available_on is null exactly when pending_balance is 0.
  const pending_available_on =
    pending_balance === 0 ? null : pendingAvailableOn(rows);

  const next_payout_id = next ? next.next_payout_id : null;
  const next_payout_amount = next ? next.next_payout_amount : null;
  const next_payout_arrival_date = next ? next.next_payout_arrival_date : null;

  let message: string;
  switch (state) {
    case "payout_scheduled":
      message = renderMessage(state, {
        available: formatCents(available_balance),
        payout_amount: formatCents(next_payout_amount as number),
        arrival: formatDate(next_payout_arrival_date as string),
      });
      break;
    case "pending_only":
      message = renderMessage(state, {
        available: formatCents(available_balance),
        pending: formatCents(pending_balance),
        pending_date: formatDate(pending_available_on as string),
      });
      break;
    case "no_payout":
      message = renderMessage(state, {
        available: formatCents(available_balance),
      });
      break;
    case "negative_after_refund":
      message = renderMessage(state, {
        available: formatCents(available_balance),
        canceled_payout_amount: formatCents(canceledPayoutAmount as number),
      });
      break;
  }

  const response: PayoutStateResponse = {
    account_id,
    state,
    available_balance,
    pending_balance,
    next_payout_id,
    next_payout_amount,
    next_payout_arrival_date,
    pending_available_on,
    message,
  };

  return validate(response);
}

/** Parse raw row objects, then build the validated response. */
export function payoutStateFromRows(
  rawRows: Record<string, unknown>[],
): PayoutStateResponse {
  return buildPayoutState(parseLedger(rawRows));
}

/** Parse CSV text, then build the validated response. */
export function payoutStateFromCsv(csvText: string): PayoutStateResponse {
  return buildPayoutState(parseLedgerCsv(csvText));
}
