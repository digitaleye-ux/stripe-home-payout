import { describe, it, expect } from "vitest";
import {
  availableBalance,
  latestRow,
  parseLedger,
  pendingBalance,
} from "@/lib/payout-state/ledger";

function raw(overrides: Record<string, unknown>): Record<string, unknown> {
  return {
    balance_transaction_id: "txn_0001",
    account_id: "acct_test_maria_bakery",
    created_at: "2026-11-24",
    available_on: "2026-11-24",
    type: "charge",
    source_id: "",
    amount: "0",
    fee: "0",
    net: "0",
    currency: "usd",
    balance_status: "available",
    payout_id: "",
    payout_status: "",
    payout_arrival_date: "",
    payout_failure_reason: "",
    running_available_balance: "0",
    running_pending_balance: "0",
    description: "",
    ...overrides,
  };
}

describe("latestRow tie-break", () => {
  it("breaks ties on created_at by higher balance_transaction_id", () => {
    const rows = parseLedger([
      raw({
        balance_transaction_id: "txn_0001",
        created_at: "2026-11-24",
        running_available_balance: "100",
      }),
      raw({
        balance_transaction_id: "txn_0002",
        created_at: "2026-11-24",
        running_available_balance: "200",
      }),
    ]);
    expect(latestRow(rows).balance_transaction_id).toBe("txn_0002");
    expect(availableBalance(rows)).toBe(200);
  });

  it("takes balances from the latest row by created_at", () => {
    const rows = parseLedger([
      raw({
        balance_transaction_id: "txn_0001",
        created_at: "2026-11-24",
        running_available_balance: "100",
        running_pending_balance: "500",
      }),
      raw({
        balance_transaction_id: "txn_0002",
        created_at: "2026-11-26",
        running_available_balance: "300",
        running_pending_balance: "700",
      }),
    ]);
    expect(availableBalance(rows)).toBe(300);
    expect(pendingBalance(rows)).toBe(700);
  });
});

describe("account mismatch", () => {
  it("rejects a dataset mixing account_ids", () => {
    expect(() =>
      parseLedger([
        raw({ account_id: "acct_test_maria_bakery" }),
        raw({ account_id: "acct_other" }),
      ]),
    ).toThrow(/Mixed-account/);
  });
});
