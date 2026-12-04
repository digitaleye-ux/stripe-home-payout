# Build Prompt: Payout State Service

Hand this to `/speckit-implement` (or any coding agent) to build the feature. It names the exact data source and the behavior to implement. Do not redesign the decision logic — implement what the spec artifacts specify.

## Data source (exact)

The service reads balance transactions from CSV fixtures under `fixtures/`. The canonical per-account ledger is:

**`fixtures/maria_bakery_balance_transactions_sep_nov_2026.csv`**

Each of Maria's four cases loads its own fixture, derived from that same test-mode account:

- `fixtures/case_payout_scheduled.csv`
- `fixtures/case_pending_only.csv`
- `fixtures/case_no_payout.csv`
- `fixtures/case_negative_after_refund.csv`

**Never** use the workspace-root file `Maria's Bakery Balance Transactions, Sep-Nov 2026 (Stripe test mode).csv` as a state source. It is sample/noise data: its `running_available_balance` / `running_pending_balance` columns are not ordered (three rows share the latest date 2026-11-16 with balances of $6,412.39, $2,399.65, and $1,664.93), and its `payout_status` column holds only `paid` and `canceled` (no `pending`/`in_transit`, so it can never yield `payout_scheduled`). Use it only as a parser stress fixture if needed.

## Prompt

> **Build the Payout State Service per `specs/001-payout-state-service/`.**
>
> Read first, in order: `plan.md`, `data-model.md`, `research.md`, `contracts/payout-state-response.schema.json`, and `spec.md`. Treat the response contract schema as the authority. Do not restate or redesign the decision logic — implement exactly what those docs specify.
>
> **Stack & placement**: TypeScript 5.x on Node 20, Next.js 14+ App Router, deployed on Vercel. Decision logic is a pure, framework-agnostic module under `lib/payout-state/` (no Next.js imports). The only web surface is a Route Handler at `app/api/payout-state/[accountId]/route.ts`. Deps: `ajv` + `ajv-formats`, `zod`, `vitest`, and `Intl.DateTimeFormat` for weekday text. (Target the Dashboard Web app root; adjust paths if it lands in `stripe-home-payout`.)
>
> **Data source (exact)**: The service reads balance transactions from CSV fixtures under `fixtures/`. The canonical per-account ledger is `fixtures/maria_bakery_balance_transactions_sep_nov_2026.csv`. Each case loads its own fixture: `case_payout_scheduled.csv`, `case_pending_only.csv`, `case_no_payout.csv`, `case_negative_after_refund.csv`. **Never** read the workspace-root file `Maria's Bakery Balance Transactions, Sep-Nov 2026 (Stripe test mode).csv` as a state source — it is unordered noise with no pending/in_transit payout; use it only as a parser stress fixture if needed.
>
> **Core behavior** (implement, don't re-derive):
>
> - Parse and validate each row with `zod` at the boundary; reject a dataset whose rows don't all share one `account_id`.
> - Figures come from the running columns on the **latest row by `created_at`**, tie-broken by `balance_transaction_id`: `running_available_balance` → `available_balance`, `running_pending_balance` → `pending_balance`.
> - `pending_available_on` = earliest `available_on` among rows with `balance_status == pending`; null exactly when `pending_balance` is 0.
> - Next payout = the `payout_status` ∈ {`pending`, `in_transit`} payout with the earliest `payout_arrival_date`; take its `payout_id` / `amount` / `payout_arrival_date`. A `paid`/`failed`/`canceled` payout is never the next payout.
> - Classify by the four rules **in this fixed order, first match wins**: `negative_after_refund` → `payout_scheduled` → `pending_only` → `no_payout`. `negative_after_refund` requires both a refund that drove running available < $0 **and** a scheduled payout that became `canceled`.
> - **Derive every field on each call. Never hardcode a state or figure per case.**
> - Messages come only from `docs/payout-states.md` (seed it from `Payout state list.md`). Fill all `{placeholders}`; format cents as `$1,250.00` / `-$1,874.55`; assert the result contains no `{` or `}`.
> - The Route Handler validates the response against the contract schema with `ajv` before returning; a schema-invalid response must never be returned.
>
> **Tests** (`vitest`): unit (`ledger`, `states`, `messages`), integration (`four-cases` → each fixture resolves to its one expected state with exact figures), contract (`response-schema` → every response validates against the schema). Cover first-match ordering, the `created_at` tie-break, account-mismatch rejection, no-placeholder messages, and determinism (same input → identical output).
>
> **Done when**: all four cases return the right state and exact numbers, every response is schema-valid, messages carry no `{...}`, and the full `vitest` suite passes. Follow `quickstart.md` to verify.

## Open items to resolve before implementing

1. **Code location** — Dashboard Web app root (default assumed above) vs. the `stripe-home-payout` repo. Paths shift if it lands in the latter; nothing else changes.
2. **The `no_payout` message reason** — the `docs/payout-states.md` template offers a bracketed choice (balance below threshold / no bank account / manual schedule). Pick one concrete reason before the message can be finalized.
