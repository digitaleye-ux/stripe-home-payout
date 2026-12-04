import { z } from "zod";
import type { BalanceTransaction } from "./types";

/**
 * Parsing and pure derivations over the balance-transaction ledger.
 * All amounts are integer USD cents; dates are ISO 8601 (YYYY-MM-DD).
 */

/** Treat an empty CSV cell as null. */
function emptyToNull(v: unknown): unknown {
  if (typeof v === "string" && v.trim() === "") return null;
  return v;
}

const intCents = z.preprocess(
  (v) => (typeof v === "string" ? v.trim() : v),
  z.coerce.number().int(),
);

const nullableString = z.preprocess(emptyToNull, z.string().nullable());

/** zod schema for one CSV row. Amounts are coerced to integers. */
export const balanceTransactionSchema = z
  .object({
    balance_transaction_id: z.string().min(1),
    account_id: z.string().min(1),
    created_at: z.string().min(1),
    available_on: z.string().min(1),
    type: z.string(),
    source_id: nullableString,
    amount: intCents,
    fee: intCents,
    net: intCents,
    currency: z.string(),
    balance_status: z.string(),
    payout_id: nullableString,
    payout_status: nullableString,
    payout_arrival_date: nullableString,
    payout_failure_reason: nullableString,
    running_available_balance: intCents,
    running_pending_balance: intCents,
    description: z.string(),
  })
  .transform((row): BalanceTransaction => row);

/** Minimal CSV parser for the fixture format (no embedded newlines in fields). */
export function parseCsv(text: string): Record<string, string>[] {
  const lines = text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((l) => l.trim() !== "");
  if (lines.length === 0) return [];
  const header = splitCsvLine(lines[0]);
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i]);
    const obj: Record<string, string> = {};
    header.forEach((h, idx) => {
      obj[h] = cells[idx] ?? "";
    });
    rows.push(obj);
  }
  return rows;
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

/**
 * Parse and validate raw rows into BalanceTransactions.
 * Rejects a dataset whose rows do not all share one account_id (FR-013).
 */
export function parseLedger(
  rawRows: Record<string, unknown>[],
): BalanceTransaction[] {
  if (rawRows.length === 0) {
    throw new Error("Empty dataset: no balance transactions to classify.");
  }
  const rows = rawRows.map((r, i) => {
    const result = balanceTransactionSchema.safeParse(r);
    if (!result.success) {
      throw new Error(
        `Invalid balance transaction at row ${i + 1}: ${result.error.message}`,
      );
    }
    return result.data;
  });

  const accountId = rows[0].account_id;
  const mismatch = rows.find((r) => r.account_id !== accountId);
  if (mismatch) {
    throw new Error(
      `Mixed-account dataset rejected: expected all rows to be ${accountId} but found ${mismatch.account_id}.`,
    );
  }
  return rows;
}

/** Load a ledger directly from CSV text. */
export function parseLedgerCsv(text: string): BalanceTransaction[] {
  return parseLedger(parseCsv(text));
}

/**
 * The latest row by created_at, tie-broken by balance_transaction_id (descending).
 */
export function latestRow(rows: BalanceTransaction[]): BalanceTransaction {
  if (rows.length === 0) {
    throw new Error("Cannot determine latest row of an empty ledger.");
  }
  return rows.reduce((best, row) => {
    if (row.created_at > best.created_at) return row;
    if (row.created_at < best.created_at) return best;
    // Tie on created_at: higher balance_transaction_id wins (descending).
    return row.balance_transaction_id > best.balance_transaction_id
      ? row
      : best;
  });
}

export function availableBalance(rows: BalanceTransaction[]): number {
  return latestRow(rows).running_available_balance;
}

export function pendingBalance(rows: BalanceTransaction[]): number {
  return latestRow(rows).running_pending_balance;
}

/**
 * Earliest available_on among rows with balance_status == "pending", else null.
 */
export function pendingAvailableOn(rows: BalanceTransaction[]): string | null {
  const pendingDates = rows
    .filter((r) => r.balance_status === "pending")
    .map((r) => r.available_on)
    .filter((d): d is string => typeof d === "string" && d.length > 0);
  if (pendingDates.length === 0) return null;
  return pendingDates.reduce((min, d) => (d < min ? d : min));
}

export interface NextPayout {
  next_payout_id: string;
  next_payout_amount: number;
  next_payout_arrival_date: string;
}

/**
 * The payout with payout_status in {pending, in_transit} and the earliest
 * payout_arrival_date. Returns its id, positive amount, and arrival date.
 * A paid/failed/canceled payout is never the next payout (FR-012).
 */
export function nextPayout(rows: BalanceTransaction[]): NextPayout | null {
  const open = rows.filter(
    (r) =>
      r.type === "payout" &&
      (r.payout_status === "pending" || r.payout_status === "in_transit") &&
      r.payout_id != null &&
      r.payout_arrival_date != null,
  );
  if (open.length === 0) return null;

  const chosen = open.reduce((best, row) => {
    const a = row.payout_arrival_date as string;
    const b = best.payout_arrival_date as string;
    if (a < b) return row;
    if (a > b) return best;
    // Tie-break deterministically by payout_id.
    return (row.payout_id as string) < (best.payout_id as string) ? row : best;
  });

  return {
    next_payout_id: chosen.payout_id as string,
    next_payout_amount: Math.abs(chosen.amount),
    next_payout_arrival_date: chosen.payout_arrival_date as string,
  };
}
