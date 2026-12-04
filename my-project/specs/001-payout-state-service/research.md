# Phase 0 Research: Payout State Service

## Decision: Where state ids and messages come from

- **Decision**: Treat `docs/payout-states.md` as the single source of the four state ids and their message templates. Seed it from the four rows in `Payout state list.md`, including the completed `negative_after_refund` sentence.
- **Rationale**: Both the contract (`$comment`) and FR-009/FR-010 pin ids and messages to `docs/payout-states.md`. The file does not yet exist; `Payout state list.md` holds the intended content.
- **Alternatives considered**: Read directly from `Payout state list.md` — rejected, because the contract names `docs/payout-states.md` and downstream reviewers (Grace Liu) expect it there.

## Decision: Input datasets for the four cases

- **Decision**: Model each case as its own balance-transactions CSV fixture, plus one contract-named file `maria_bakery_balance_transactions_sep_nov_2026.csv`. Produce them in Stripe test mode via the existing `recreate_payout_cases.py` flow and export the resulting ledgers.
- **Rationale**: The four cases are four distinct balance situations. The single workspace CSV, `Maria's Bakery Balance Transactions, Sep-Nov 2026 (Stripe test mode).csv`, cannot represent all four at once:
  - its `running_available_balance` and `running_pending_balance` columns are not internally ordered (rows sharing the latest `created_at` of 2026-11-16 carry $6,412.39, $2,399.65, and $1,664.93), so no single coherent "latest balance" exists;
  - its `payout_status` values are only `paid` and `canceled` — there is no `pending` or `in_transit` payout, so it could never yield `payout_scheduled`.
  It is sample/noise data, useful for exercising the parser but not as a per-case fixture.
- **Alternatives considered**: Derive all four states by slicing the one CSV by date — rejected, because the running balances are not monotonic and there is no pending/in_transit payout to find. **Open confirmation for the owner**: if a single authoritative, ordered CSV is expected instead of per-case fixtures, the fixture plan changes; flagged in the spec checklist notes.

## Decision: Order of state checks

- **Decision**: Evaluate strictly in this order and return the first match: (1) `negative_after_refund`, (2) `payout_scheduled`, (3) `pending_only`, (4) `no_payout`.
- **Rationale**: Stated identically in the user request, the state doc, and the contract. First-match-wins means a refund-driven negative balance with a canceled payout is `negative_after_refund` even if other fields might read as another state.
- **Alternatives considered**: Evaluate by "most specific condition" — rejected; the order is fixed and explicit, so no heuristic is needed.

## Decision: Deriving balances and the latest transaction

- **Decision**: `available_balance` = `running_available_balance` and `pending_balance` = `running_pending_balance` on the latest balance transaction by `created_at`. On a tie in `created_at`, break deterministically by transaction id (last in id order).
- **Rationale**: FR-008 ties the figures to the running balances on the latest row. A tie-break is required because real exports can share a timestamp; without one the output is non-deterministic (SC-005).
- **Alternatives considered**: Sum amounts independently — rejected; the contract says read the running columns, not recompute them.

## Decision: Identifying the next payout

- **Decision**: The next payout is the payout whose `payout_status` is `pending` or `in_transit` with the earliest `payout_arrival_date`. Canceled, paid, and failed payouts are never the next payout.
- **Rationale**: FR-005, FR-012, and the contract `next_payout_id` description.
- **Alternatives considered**: Earliest `created_at` — rejected; the contract keys off `payout_arrival_date`.

## Decision: `negative_after_refund` detection

- **Decision**: Match when a refund transaction pushed `running_available_balance` below $0 **and** a scheduled payout's `payout_status` became `canceled`. Both conditions are required; a negative balance alone, or a cancellation alone, does not match.
- **Rationale**: FR-004 and the contract. The `else` fall-through covers negatives that are not refund-driven.
- **Alternatives considered**: Negative balance only — rejected; it would misclassify unrelated negatives and would not justify the "canceled to cover the refund" message.

## Decision: Money formatting and message filling

- **Decision**: Format integer cents as US dollars with two decimals and thousands separators (`125000` → `$1,250.00`); negative as `-$1,874.55`. Fill every `{placeholder}` in the matched template; assert the result contains no `{` or `}`. Weekday/date phrases inside a message (e.g. "Tue, Dec 2") are derived from the relevant date.
- **Rationale**: Contract `message` pattern `^[^{}]*$` and FR-010/FR-011.
- **Alternatives considered**: Locale-library formatting — rejected as overkill for a single USD locale.

## Decision: Validation approach

- **Decision**: Validate every produced response against the response contract schema using a Draft 2020-12 validator (`ajv` + `ajv-formats`) in a contract test and inside the Route Handler before returning, exercising the conditional `allOf` rules (all-null-or-all-set next-payout fields; `pending_available_on` null iff `pending_balance` is 0; per-state constraints).
- **Rationale**: SC-002; the contract is the authority and the Dashboard Web Playwright suite validates the live route response against the same schema downstream.
- **Alternatives considered**: Hand-written assertions only — rejected; the schema already encodes the invariants precisely.

## Decision: Runtime stack and placement

- **Decision**: Build the service in the Dashboard Web Next.js app (App Router, TypeScript on Node 20). Expose it as a server-side Route Handler (`app/api/payout-state/[accountId]/route.ts`) that calls a pure `lib/payout-state/` module. Deploy on Vercel.
- **Rationale**: Home runs on Vercel and calls this service to render Panel 1, and the Playwright suite checks the route's response. A standalone Python CLI could not be called by Home. Keeping the decision logic in a framework-agnostic module preserves unit-testability while the route is the only web surface.
- **Alternatives considered**: Standalone Python 3.11 library + CLI (earlier draft) — rejected; it does not integrate with the Next.js/Vercel Home that consumes the response. `recreate_payout_cases.py` is retained only as a test-mode fixture generator, not as the runtime service.

## Open items for planning review

- Confirm with the owner (and reviewers Tomas Herrera / Keiko Sato) whether per-case fixtures are acceptable, or a single ordered CSV is required.
- Confirm the concrete `no_payout` reason to keep in the message (the template offers a bracketed choice: balance below threshold / no bank account / manual schedule).
