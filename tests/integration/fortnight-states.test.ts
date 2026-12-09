import { describe, it, expect } from "vitest";
import { parseCsv } from "@/lib/payout-state/ledger";
import { payoutStateFromRows } from "@/lib/payout-state/service";
import { readFixture } from "../helpers";

/**
 * The held-out payroll fortnight (case_held_out_fortnight.csv) moves through
 * three of the four states as the ledger grows. Each test cuts the ledger
 * *after* a named balance_transaction_id and asserts the state and figures the
 * service returns at that point. See docs/payout-states.md ("States across the
 * held-out payroll fortnight") for the mapping these rows come from.
 */

const ROWS = parseCsv(readFixture("case_held_out_fortnight")) as Record<
  string,
  string
>[];

/** Service result on the ledger truncated after the row with this id. */
function stateAfter(id: string) {
  const i = ROWS.findIndex((r) => r.balance_transaction_id === id);
  if (i < 0) throw new Error(`row ${id} not found in held-out fortnight`);
  return payoutStateFromRows(
    ROWS.slice(0, i + 1) as unknown as Record<string, unknown>[],
  );
}

describe("held-out fortnight state at each cut-off row", () => {
  it("after txn_0450 -> negative_after_refund (both payouts canceled)", () => {
    const r = stateAfter("txn_0450");
    expect(r.state).toBe("negative_after_refund");
    expect(r.available_balance).toBe(-2492);
    expect(r.pending_balance).toBe(171523);
    expect(r.next_payout_id).toBeNull();
    expect(r.next_payout_amount).toBeNull();
    expect(r.next_payout_arrival_date).toBeNull();
    expect(r.message).toBe(
      "-$24.92 (negative after refund). The $500.00 payout was canceled to cover the refund. Payouts resume once your balance is positive.",
    );
  });

  it("after txn_0474 -> pending_only (pre-holiday payout empties available)", () => {
    const r = stateAfter("txn_0474");
    expect(r.state).toBe("pending_only");
    expect(r.available_balance).toBe(0);
    expect(r.pending_balance).toBe(14505);
    expect(r.next_payout_id).toBeNull();
    expect(r.pending_available_on).toBe("2026-11-19");
    expect(r.message).toBe(
      "$0.00 available \u00b7 $145.05 pending (available Thu, Nov 19). Pending funds become available after settlement.",
    );
  });

  it("after txn_0479 -> payout_scheduled (first in-transit payroll payout)", () => {
    const r = stateAfter("txn_0479");
    expect(r.state).toBe("payout_scheduled");
    expect(r.available_balance).toBe(8355);
    expect(r.pending_balance).toBe(11300);
    expect(r.next_payout_id).toBe("po_0090");
    expect(r.next_payout_amount).toBe(4000);
    expect(r.next_payout_arrival_date).toBe("2026-11-30");
    expect(r.message).toBe(
      "$83.55 available \u00b7 $40.00 on the way (arrives Mon, Nov 30)",
    );
  });

  it("after txn_0480 (end of ledger) -> payout_scheduled, available back to $0", () => {
    const r = stateAfter("txn_0480");
    expect(r.state).toBe("payout_scheduled");
    expect(r.available_balance).toBe(0);
    expect(r.pending_balance).toBe(11300);
    // The earliest-arriving in-transit payout wins, never po_0091.
    expect(r.next_payout_id).toBe("po_0090");
    expect(r.next_payout_amount).toBe(4000);
    expect(r.next_payout_arrival_date).toBe("2026-11-30");
    expect(r.message).toBe(
      "$0.00 available \u00b7 $40.00 on the way (arrives Mon, Nov 30)",
    );
  });
});
