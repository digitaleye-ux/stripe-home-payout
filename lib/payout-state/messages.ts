import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PayoutState } from "./types";

/**
 * Message rendering. Templates are the ONLY source of wording and come from
 * docs/payout-states.md. Placeholders are filled; a rendered message must
 * contain no "{" or "}".
 */

/** Format integer USD cents as dollars, e.g. 125000 -> "$1,250.00", -187455 -> "-$1,874.55". */
export function formatCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.trunc(abs / 100);
  const remainder = abs % 100;
  const grouped = dollars.toLocaleString("en-US");
  const decimals = remainder.toString().padStart(2, "0");
  return `${sign}$${grouped}.${decimals}`;
}

const weekdayFormatter = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  timeZone: "UTC",
});

const monthDayFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

/**
 * Format an ISO date (YYYY-MM-DD) as its true calendar weekday and date,
 * e.g. 2026-12-02 -> "Wed, Dec 2". Formatting uses UTC so the day number
 * never shifts across time zones.
 */
export function formatDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  const weekday = weekdayFormatter.format(date);
  const monthDay = monthDayFormatter.format(date);
  return `${weekday}, ${monthDay}`;
}

const DOCS_PATH = join(process.cwd(), "docs", "payout-states.md");

let templateCache: Record<string, string> | null = null;

/** Load the message templates from docs/payout-states.md (the markdown table rows). */
export function loadTemplates(): Record<string, string> {
  if (templateCache) return templateCache;
  const md = readFileSync(DOCS_PATH, "utf8");
  const templates: Record<string, string> = {};
  // Rows look like: | `state_id` | `template text` |
  const rowRe = /^\|\s*`([a-z_]+)`\s*\|\s*`(.+?)`\s*\|\s*$/gm;
  let match: RegExpExecArray | null;
  while ((match = rowRe.exec(md)) !== null) {
    const [, id, template] = match;
    templates[id] = template;
  }
  templateCache = templates;
  return templates;
}

export interface MessageFields {
  available?: string;
  payout_amount?: string;
  arrival?: string;
  pending?: string;
  pending_date?: string;
  canceled_payout_amount?: string;
}

/** Fill a template for a state and assert no "{"/"}" remain. */
export function renderMessage(
  state: PayoutState,
  fields: MessageFields,
): string {
  const templates = loadTemplates();
  const template = templates[state];
  if (!template) {
    throw new Error(`No message template found for state "${state}".`);
  }
  let out = template;
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    out = out.split(`{${key}}`).join(value);
  }
  if (out.includes("{") || out.includes("}")) {
    throw new Error(
      `Rendered message for "${state}" still contains unfilled placeholders: ${out}`,
    );
  }
  return out;
}
