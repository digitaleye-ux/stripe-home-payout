import { describe, it, expect } from "vitest";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import schema from "@/lib/payout-state/payout-state-response.schema.json";
import { payoutStateFromCsv } from "@/lib/payout-state/service";
import { readFixture } from "../helpers";

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
const validate = ajv.compile(schema);

const CASES = [
  "case_payout_scheduled",
  "case_pending_only",
  "case_no_payout",
  "case_negative_after_refund",
] as const;

describe("response contract schema", () => {
  for (const name of CASES) {
    it(`${name} validates against the contract schema`, () => {
      const response = payoutStateFromCsv(readFixture(name));
      const ok = validate(response);
      if (!ok) {
        // Surface ajv errors on failure.
        console.error(validate.errors);
      }
      expect(ok).toBe(true);
    });
  }

  it("exercises conditional allOf rules (next-payout all-null or all-set)", () => {
    const scheduled = payoutStateFromCsv(readFixture("case_payout_scheduled"));
    expect(scheduled.next_payout_id).not.toBeNull();
    expect(scheduled.next_payout_amount).not.toBeNull();
    expect(scheduled.next_payout_arrival_date).not.toBeNull();

    const noPayout = payoutStateFromCsv(readFixture("case_no_payout"));
    expect(noPayout.next_payout_id).toBeNull();
    expect(noPayout.next_payout_amount).toBeNull();
    expect(noPayout.next_payout_arrival_date).toBeNull();

    // pending_available_on null exactly when pending_balance is 0.
    const pending = payoutStateFromCsv(readFixture("case_pending_only"));
    expect(pending.pending_balance).toBeGreaterThan(0);
    expect(pending.pending_available_on).not.toBeNull();
    expect(noPayout.pending_balance).toBe(0);
    expect(noPayout.pending_available_on).toBeNull();
  });

  it("rejects a schema-invalid response", () => {
    const bad = {
      account_id: "acct_test_maria_bakery",
      state: "payout_scheduled",
      available_balance: -100, // violates payout_scheduled minimum 0
      pending_balance: 0,
      next_payout_id: "po_1",
      next_payout_amount: 1000,
      next_payout_arrival_date: "2026-12-02",
      pending_available_on: null,
      message: "x",
    };
    expect(validate(bad)).toBe(false);
  });
});
