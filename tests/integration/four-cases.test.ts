import { describe, it, expect } from "vitest";
import { payoutStateFromCsv } from "@/lib/payout-state/service";
import { readFixture } from "../helpers";

describe("four cases integration", () => {
  it("case_negative_after_refund (US4)", () => {
    const r = payoutStateFromCsv(readFixture("case_negative_after_refund"));
    expect(r.state).toBe("negative_after_refund");
    expect(r.available_balance).toBe(-187455);
    expect(r.pending_balance).toBe(0);
    expect(r.next_payout_id).toBeNull();
    expect(r.next_payout_amount).toBeNull();
    expect(r.next_payout_arrival_date).toBeNull();
    expect(r.pending_available_on).toBeNull();
    expect(r.message).toBe(
      "-$1,874.55 (negative after refund). The $4,200.00 payout was canceled to cover the refund. Payouts resume once your balance is positive.",
    );
  });

  it("case_payout_scheduled (US1)", () => {
    const r = payoutStateFromCsv(readFixture("case_payout_scheduled"));
    expect(r.state).toBe("payout_scheduled");
    expect(r.available_balance).toBe(31240);
    expect(r.pending_balance).toBe(0);
    expect(r.next_payout_id).toBe("po_0061");
    expect(r.next_payout_amount).toBe(420000);
    expect(r.next_payout_arrival_date).toBe("2026-12-02");
    expect(r.pending_available_on).toBeNull();
    expect(r.message).toBe(
      "$312.40 available \u00b7 $4,200.00 on the way (arrives Wed, Dec 2)",
    );
  });

  it("case_pending_only (US2)", () => {
    const r = payoutStateFromCsv(readFixture("case_pending_only"));
    expect(r.state).toBe("pending_only");
    expect(r.available_balance).toBe(0);
    expect(r.pending_balance).toBe(317943);
    expect(r.next_payout_id).toBeNull();
    expect(r.next_payout_amount).toBeNull();
    expect(r.next_payout_arrival_date).toBeNull();
    expect(r.pending_available_on).toBe("2026-12-03");
    expect(r.message).toBe(
      "$0.00 available \u00b7 $3,179.43 pending (available Thu, Dec 3). Pending funds become available after settlement.",
    );
  });

  it("case_no_payout (US3)", () => {
    const r = payoutStateFromCsv(readFixture("case_no_payout"));
    expect(r.state).toBe("no_payout");
    expect(r.available_balance).toBe(128460);
    expect(r.pending_balance).toBe(0);
    expect(r.next_payout_id).toBeNull();
    expect(r.next_payout_amount).toBeNull();
    expect(r.next_payout_arrival_date).toBeNull();
    expect(r.pending_available_on).toBeNull();
    expect(r.message).toBe(
      "$1,284.60 available \u00b7 No payout scheduled. No payout scheduled because the payout schedule is manual.",
    );
  });
});
