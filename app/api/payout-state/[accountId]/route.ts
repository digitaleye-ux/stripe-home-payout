import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextResponse } from "next/server";
import { payoutStateFromCsv } from "@/lib/payout-state/service";

/**
 * GET /api/payout-state/[accountId]
 *
 * Loads the account's balance-transaction ledger (CSV fixture in test mode),
 * classifies the payout state, and returns the validated PayoutStateResponse.
 * The response is validated against the contract schema inside the service;
 * a schema-invalid response is never returned.
 *
 * An optional ?case=<name> selects a specific case fixture (test mode).
 */

const KNOWN_CASES = new Set([
  "case_payout_scheduled",
  "case_pending_only",
  "case_no_payout",
  "case_negative_after_refund",
  "case_held_out_fortnight",
]);

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: { accountId: string } },
) {
  const { accountId } = params;
  const url = new URL(request.url);
  const requestedCase = url.searchParams.get("case");

  let fixtureName: string;
  if (requestedCase) {
    if (!KNOWN_CASES.has(requestedCase)) {
      return NextResponse.json(
        { error: `Unknown case "${requestedCase}".` },
        { status: 400 },
      );
    }
    fixtureName = `${requestedCase}.csv`;
  } else {
    // Default: Maria's real held-out payroll fortnight (17-30 Nov), a valid
    // ledger that resolves to her current payout state.
    fixtureName = "case_held_out_fortnight.csv";
  }

  let csvText: string;
  try {
    csvText = readFileSync(
      join(process.cwd(), "fixtures", fixtureName),
      "utf8",
    );
  } catch {
    return NextResponse.json(
      { error: `No ledger found for account "${accountId}".` },
      { status: 404 },
    );
  }

  try {
    const response = payoutStateFromCsv(csvText);
    if (response.account_id !== accountId) {
      return NextResponse.json(
        {
          error: `Ledger account ${response.account_id} does not match requested ${accountId}.`,
        },
        { status: 404 },
      );
    }
    return NextResponse.json(response);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Internal error." },
      { status: 500 },
    );
  }
}
