import { describe, it, expect } from "vitest";
import {
  formatCents,
  formatDate,
  loadTemplates,
  renderMessage,
} from "@/lib/payout-state/messages";

describe("formatCents", () => {
  it("formats positive cents with thousands separators", () => {
    expect(formatCents(125000)).toBe("$1,250.00");
    expect(formatCents(31240)).toBe("$312.40");
    expect(formatCents(0)).toBe("$0.00");
    expect(formatCents(420000)).toBe("$4,200.00");
  });

  it("formats negative cents with a leading minus", () => {
    expect(formatCents(-187455)).toBe("-$1,874.55");
  });
});

describe("formatDate", () => {
  it("formats an ISO date as short weekday and date in UTC", () => {
    expect(formatDate("2026-12-02")).toBe("Wed, Dec 2");
    expect(formatDate("2026-12-03")).toBe("Thu, Dec 3");
  });
});

describe("renderMessage", () => {
  it("leaves no { or } in any rendered message", () => {
    const templates = loadTemplates();
    const rendered = [
      renderMessage("payout_scheduled", {
        available: "$312.40",
        payout_amount: "$4,200.00",
        arrival: "Wed, Dec 2",
      }),
      renderMessage("pending_only", {
        available: "$0.00",
        pending: "$3,179.43",
        pending_date: "Thu, Dec 3",
      }),
      renderMessage("no_payout", { available: "$1,284.60" }),
      renderMessage("negative_after_refund", {
        available: "-$1,874.55",
        canceled_payout_amount: "$4,200.00",
      }),
    ];
    expect(Object.keys(templates).length).toBe(4);
    for (const msg of rendered) {
      expect(msg.includes("{")).toBe(false);
      expect(msg.includes("}")).toBe(false);
    }
  });

  it("throws if a placeholder is left unfilled", () => {
    expect(() => renderMessage("payout_scheduled", { available: "$1.00" })).toThrow(
      /unfilled placeholders/,
    );
  });
});
