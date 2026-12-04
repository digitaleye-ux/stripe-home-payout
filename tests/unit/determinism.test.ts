import { describe, it, expect } from "vitest";
import { payoutStateFromCsv } from "@/lib/payout-state/service";
import { readFixture } from "../helpers";

describe("determinism (SC-005)", () => {
  it("produces identical output on repeated runs over the same ledger", () => {
    const csv = readFixture("case_pending_only");
    const first = payoutStateFromCsv(csv);
    const second = payoutStateFromCsv(csv);
    expect(second).toStrictEqual(first);
  });
});
