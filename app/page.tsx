import { readFileSync } from "node:fs";
import { join } from "node:path";
import { payoutStateFromCsv } from "@/lib/payout-state/service";
import type { PayoutState, PayoutStateResponse } from "@/lib/payout-state/types";
import { formatCents, formatDate } from "@/lib/payout-state/messages";
import styles from "./home.module.css";

/**
 * Redesigned Home for Maria's Bakery. Panel order = the agreed rank:
 *
 *   1 Balance & Next payout (side by side, top)
 *   2 Net volume, 3 Failed payments, 4 Disputes, 5 Gross volume,
 *   6 Recent activity, 7 Successful payments, 8 Today   (two-column grid, reading order)
 *   9 New customers, 10 Recommendations, 11 Setup guide  (dropped to the bottom, dashed)
 *
 * Balance and Next payout render only what the PayoutStateResponse says; this page does
 * no balance math. Styling follows /DESIGN.md. `?case=` picks a fixture and
 * `?view=today|redesign` compares against the current Home balance box.
 */

export const dynamic = "force-dynamic";

const CASES = [
  { id: "case_payout_scheduled", label: "Payout on its way" },
  { id: "case_pending_only", label: "Money pending" },
  { id: "case_no_payout", label: "Nothing scheduled" },
  { id: "case_negative_after_refund", label: "Negative after refund" },
  { id: "case_held_out_fortnight", label: "Held-out fortnight" },
] as const;
type CaseId = (typeof CASES)[number]["id"];

const MISSING_TODAY: Record<PayoutState, string> = {
  payout_scheduled: "The next payout amount and its arrival date are not on Home (4 clicks away).",
  pending_only: "The pending amount and the date it becomes available. The money looks gone.",
  no_payout: "Any reason why no payout is scheduled.",
  negative_after_refund: "Why the balance is negative, why the payout was canceled, and when payouts start again.",
};

const PAYMENTS: [string, string][] = [
  ["Croissant box", "$18.50"],
  ["Catering order - office breakfast", "$142.50"],
  ["Wholesale order - café on Elm St", "$185.00"],
  ["Counter sale - pastry box", "$64.20"],
  ["Birthday cake pickup", "$32.00"],
];

const ACTIVITY: [string, string][] = [
  ["Harbor Café", "$2,310.00"],
  ["Wholesale order - café on Elm St", "$185.00"],
  ["Catering order - office breakfast", "$142.50"],
];

function loadResponse(caseId: CaseId): PayoutStateResponse {
  return payoutStateFromCsv(readFileSync(join(process.cwd(), "fixtures", `${caseId}.csv`), "utf8"));
}

export default function Home({ searchParams }: { searchParams?: { case?: string; view?: string } }) {
  const selected: CaseId = CASES.find((c) => c.id === searchParams?.case)?.id ?? "case_held_out_fortnight";
  const view = searchParams?.view === "today" ? "today" : "redesign";
  const res = loadResponse(selected);
  const href = (c: string, v: string) => `/?case=${c}&view=${v}`;

  return (
    <div className={styles.canvas}>
      <a className={styles.skip} href="#main">Skip to main content</a>
      <div className={styles.shell}>
        <Sidebar />
        <div className={styles.content}>
          <header className={styles.top}>
            <input className={styles.search} type="search" placeholder="Search" aria-label="Search" />
          </header>

          <main id="main" className={styles.page}>
            <h1 className={styles.greet}>Friday, <span className={styles.greetSub}>December 4</span></h1>

            {view === "today" ? (
              <TodayBalance res={res} />
            ) : (
              <div className={styles.topRow}>
                <Balance res={res} />
                <NextPayout res={res} />
              </div>
            )}

            {/* Ranks 2-8 in reading order */}
            <div className={styles.grid}>
              <Figure title="Net volume" value="$20,636.35" sub="after fees and refunds" />
              <Figure title="Failed payments" value="0 failed" sub="last 7 days" />
              <Figure title="Disputes" value="No disputes" sub="None need a response" />
              <Figure title="Gross volume" value="$47,323.04" sub="this month" />
              <List title="Recent activity" link="View all activity" rows={ACTIVITY} />
              <List title="Successful payments" link="View all payments" rows={PAYMENTS} badge="Succeeded" />
              <section className={styles.card} aria-labelledby="today-h">
                <div className={styles.cardH}><h3 id="today-h">Today</h3></div>
                <div className={styles.vs}>
                  <div><p className={`${styles.big} ${styles.num}`}>$1,284.60</p><p className={styles.sub}>Gross volume</p></div>
                  <div><p className={`${styles.big} ${styles.num} ${styles.vsDim}`}>$1,102.15</p><p className={styles.sub}>Yesterday</p></div>
                </div>
              </section>
            </div>

            {/* Ranks 9-11 */}
            <section className={styles.rest} aria-label="More">
              <p><b>New customers</b> · 12 new customers this week</p>
              <p><b>Recommendations</b> · New: send invoices by text message</p>
              <p><b>Setup guide</b> · Add your business logo to receipts</p>
            </section>
          </main>
        </div>
      </div>

      <nav className={styles.proto} aria-label="Prototype links">
        <div className={styles.pg}>
          <span className={styles.pl}>State</span>
          {CASES.map((c) => (
            <a key={c.id} href={href(c.id, view)} className={styles.link} aria-current={c.id === selected ? "page" : undefined}>{c.label}</a>
          ))}
        </div>
        <div className={styles.pg}>
          <span className={styles.pl}>View</span>
          <a href={href(selected, "today")} className={styles.link} aria-current={view === "today" ? "page" : undefined}>Today</a>
          <a href={href(selected, "redesign")} className={styles.link} aria-current={view === "redesign" ? "page" : undefined}>Redesigned</a>
        </div>
      </nav>
    </div>
  );
}

/** Rank 1 (right). Headline and detail summarise the state; `message` is the service's wording, verbatim. */
function NextPayout({ res }: { res: PayoutStateResponse }) {
  let headline: string;
  let detail: string | null = null;
  switch (res.state) {
    case "payout_scheduled":
      headline = `${formatCents(res.next_payout_amount as number)} on the way`;
      detail = `Arrives ${formatDate(res.next_payout_arrival_date as string)}`;
      break;
    case "pending_only":
      headline = `${formatCents(res.pending_balance)} pending`;
      detail = `Available ${formatDate(res.pending_available_on as string)}`;
      break;
    case "no_payout":
      headline = "No payout scheduled";
      break;
    case "negative_after_refund":
      headline = `${formatCents(res.available_balance)} (negative after refund)`;
      break;
  }
  const alarming = res.state === "negative_after_refund";
  return (
    <section className={`${styles.key} ${alarming ? styles.banner : ""}`} aria-labelledby="next-h">
      <h2 id="next-h" className={styles.eyebrow}>Next payout</h2>
      {alarming && <p className={styles.bannerIcon}>Action needed</p>}
      <p className={`${styles.headline} ${styles.num} ${alarming ? styles.neg : ""}`}>{headline}</p>
      {detail && <p className={styles.detail}>{detail}</p>}
      <p className={styles.message} role="status">{res.message}</p>
    </section>
  );
}

/** Rank 1 (left). */
function Balance({ res }: { res: PayoutStateResponse }) {
  const negative = res.available_balance < 0;
  const blocked = res.available_balance <= 0;
  return (
    <section className={styles.key} aria-labelledby="bal-h">
      <h2 id="bal-h" className={styles.eyebrow}>Balance</h2>
      <p className={`${styles.headline} ${styles.num} ${negative ? styles.neg : ""}`}>{formatCents(res.available_balance)}</p>
      <p className={styles.sub}>available</p>
      <div className={styles.pending}><span className={styles.sub}>Pending</span><span className={`${styles.amt} ${styles.num}`}>{formatCents(res.pending_balance)}</span></div>
      <div className={styles.act}>
        {blocked && (
          <span id="payout-hint" className={styles.hint}>
            {negative ? "Pay out is unavailable while your balance is negative." : "No available funds to pay out yet."}
          </span>
        )}
        <button type="button" className={`${styles.btn} ${styles.btnPrimary}`} disabled={blocked} aria-describedby={blocked ? "payout-hint" : undefined}>
          Pay out funds
        </button>
      </div>
    </section>
  );
}

function TodayBalance({ res }: { res: PayoutStateResponse }) {
  const negative = res.available_balance < 0;
  return (
    <section className={styles.old} aria-label="Balance (current Home)">
      <div>
        <p className={styles.eyebrow}>Balance · current Home</p>
        <p className={`${styles.oldVal} ${negative ? styles.oldNeg : ""}`}>{formatCents(res.available_balance)}{negative ? "" : " available"}</p>
      </div>
      <p className={styles.gap}><b>Missing today:</b> {MISSING_TODAY[res.state]}</p>
    </section>
  );
}

function Figure({ title, value, sub }: { title: string; value: string; sub: string }) {
  return (
    <section className={styles.card} aria-label={title}>
      <div className={styles.cardH}><h3>{title}</h3></div>
      <p className={`${styles.big} ${styles.num}`}>{value}</p>
      <p className={styles.sub}>{sub}</p>
    </section>
  );
}

function List({ title, link, rows, badge }: { title: string; link: string; rows: [string, string][]; badge?: string }) {
  return (
    <section className={styles.card} aria-label={title}>
      <div className={styles.cardH}><h3>{title}</h3><a className={`${styles.link} ${styles.cardLink}`} href="#">{link}</a></div>
      <ul className={styles.list}>
        {rows.map(([d, a]) => (
          <li key={d}><span>{d}</span><span><span className={`${styles.amt} ${styles.num}`}>{a}</span>{badge && <span className={styles.badge}>{badge}</span>}</span></li>
        ))}
      </ul>
    </section>
  );
}

function Sidebar() {
  const link = (label: string, on = false) => (
    <a key={label} href="#" className={`${styles.navLink} ${on ? styles.navOn : ""}`} aria-current={on ? "page" : undefined}>{label}</a>
  );
  return (
    <aside className={styles.side}>
      <div className={styles.acct}>
        <span className={styles.acctName}>Maria&apos;s Bakery</span>
        <span className={styles.acctSub}>Sandbox</span>
      </div>
      <nav aria-label="Main">
        {link("Home", true)}
        {link("Balances")}
        {link("Transactions")}
        {link("Customers")}
        {link("Product catalog")}
        <p className={styles.navH}>Shortcuts</p>
        {link("Radar")}
        {link("Disputes")}
        {link("Payments analytics")}
        <p className={styles.navH}>Products</p>
        {link("Payments")}
        {link("Billing")}
        {link("Reporting")}
      </nav>
    </aside>
  );
}
