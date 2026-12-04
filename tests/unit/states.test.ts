import { describe, it, expect } from "vitest";
import {
  classify,
  refundDroveNegative,
  scheduledPayoutCanceled,
} from "@/lib/payout-state/states";
import type { BalanceTransaction } from "@/lib/payout-state/types";

function row(overrides: Partial<BalanceTransaction>): BalanceTransaction {
  return {
    balance_transaction_id: "txn_0001",
    account_id: "acct_test_maria_bakery",
    created_at: "2026-11-24",
    available_on: "2026-11-24",
    type: "charge",
    source_id: null,
    amount: 0,
    fee: 0,
    net: 0,
    currency: "usd",
    balance_status: "available",
    payout_id: null,
    payout_status: null,
    payout_arrival_date: null,
    payout_failure_reason: null,
    running_available_balance: 0,
    running_pending_balance: 0,
    description: "",
    ...overrides,
  };
}

describe("negative_after_refund rule", () => {
  it("matches only when both a refund drove negative AND a payout was canceled", () => {
    const rows: BalanceTransaction[] = [
      row({
        balance_transaction_id: "txn_0001",
        created_at: "2026-11-26",
        type: "payout",
        payout_id: "po_1",
        payout_status: "canceled",
        payout_arrival_date: "2026-12-01",
        amount: -420000,
        running_available_balance: -187455,
      }),
      row({
        balance_transaction_id: "txn_0002",
        created_at: "2026-11-28",
        type: "refund",
        amount: -420000,
        running_available_balance: -187455,
      }),
    ];
    expect(refundDroveNegative(rows)).toBe(true);
    expect(scheduledPayoutCanceled(rows)).not.toBeNull();
    const c = classify(rows);
    expect(c.state).toBe("negative_after_refund");
    expect(c.next).toBeNull();
    expect(c.canceledPayoutAmount).toBe(420000);
  });

  it("does not match a plain negative balance with no refund and no cancellation", () => {
    // Negative balance, but driven by a fee, not a refund, and no canceled payout.
    const rows: BalanceTransaction[] = [
      row({
        type: "fee",
        amount: -5000,
        running_available_balance: -5000,
      }),
    ];
    expect(refundDroveNegative(rows)).toBe(false);
    expect(scheduledPayoutCanceled(rows)).toBeNull();
    // Falls through; no rule matches a negative-with-pending-0 that isn't >= 0.
    expect(() => classify(rows)).toThrow();
  });

  it("does not match when a refund drove negative but no payout was canceled", () => {
    const rows: BalanceTransaction[] = [
      row({
        type: "refund",
        amount: -420000,
        running_available_balance: -187455,
      }),
    ];
    expect(refundDroveNegative(rows)).toBe(true);
    expect(scheduledPayoutCanceled(rows)).toBeNull();
    expect(() => classify(rows)).toThrow();
  });
});

describe("first-match-wins ordering", () => {
  it("prefers payout_scheduled over no_payout when a pending payout exists", () => {
    const rows: BalanceTransaction[] = [
      row({
        type: "payout",
        payout_id: "po_9",
        payout_status: "pending",
        payout_arrival_date: "2026-12-05",
        amount: -10000,
        running_available_balance: 5000,
        running_pending_balance: 0,
      }),
    ];
    expect(classify(rows).state).toBe("payout_scheduled");
  });

  it("picks the earliest-arrival open payout among several", () => {
    const rows: BalanceTransaction[] = [
      row({
        balance_transaction_id: "txn_0001",
        created_at: "2026-11-24",
        type: "payout",
        payout_id: "po_late",
        payout_status: "pending",
        payout_arrival_date: "2026-12-10",
        amount: -10000,
        running_available_balance: 9000,
      }),
      row({
        balance_transaction_id: "txn_0002",
        created_at: "2026-11-25",
        type: "payout",
        payout_id: "po_early",
        payout_status: "in_transit",
        payout_arrival_date: "2026-12-02",
        amount: -20000,
        running_available_balance: 9000,
      }),
    ];
    const c = classify(rows);
    expect(c.state).toBe("payout_scheduled");
    expect(c.next?.next_payout_id).toBe("po_early");
    expect(c.next?.next_payout_amount).toBe(20000);
  });
});
