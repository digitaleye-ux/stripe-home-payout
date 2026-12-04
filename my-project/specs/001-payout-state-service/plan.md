# Implementation Plan: Payout State Service

**Branch**: `001-payout-state-service` | **Date**: 2026-12-04 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/001-payout-state-service/spec.md`

## Summary

Build a read-only service that takes one connected account's balance transactions and returns a single `PayoutStateResponse` object. The response names the current payout state, the available and pending balances, the next payout (when one exists), and a plain-language message. State is decided from the transactions on every call by evaluating four rules in a fixed order and returning the first match: `negative_after_refund` → `payout_scheduled` → `pending_only` → `no_payout`. The service must be correct and schema-valid for Maria's four cases and must never hard-code a state or figure per case.

## Technical Context

**Language/Version**: TypeScript 5.x on Node 20, Next.js 14+ App Router. Home runs on Vercel and calls this service, so it ships inside the Dashboard Web Next.js app as a server-side route, not a standalone process. (The existing `recreate_payout_cases.py` is a one-off test-mode fixture generator, not part of the runtime service.)

**Primary Dependencies**: Next.js (App Router), TypeScript. `ajv` + `ajv-formats` (Draft 2020-12) to validate responses against the contract. `zod` for parsing/validating inbound balance-transaction rows at the trust boundary. `vitest` for unit and contract tests. Date formatting via `Intl.DateTimeFormat` (no extra date library needed for "Tue, Dec 2").

**Storage**: No database. Input is a set of balance transactions per account (CSV fixtures in test mode, or the ledger source the route is wired to). The state doc is `docs/payout-states.md`; the schema is the response contract JSON, imported and validated against at build/test time.

**Testing**: `vitest` for unit and contract tests; response-schema validation (ajv) doubles as the contract check. The Dashboard Web Playwright suite (owned by Lena Fischer) validates the live route response against the same schema; this feature produces responses in the shape it checks and keeps the route and fixtures it exercises.

**Target Platform**: Vercel (Next.js server runtime). Output is the `PayoutStateResponse` JSON object consumed by Panel 1 on Home.

**Project Type**: Web application — Next.js App Router. Core decision logic is a framework-agnostic TypeScript module; a Route Handler exposes it over HTTP.

**Performance Goals**: Not performance-sensitive. One account, hundreds of transactions (420 rows in the sample). A single pass plus a sort is ample; well under typical serverless cold-start and response budgets. Suitable for edge or Node runtime.

**Constraints**: All amounts are integer USD cents. Output dates are ISO 8601 (`YYYY-MM-DD`). Messages must contain no `{` or `}`. Determinism is required: same input → identical output, with a defined tie-break for equal `created_at`.

**Key input columns**: The date Maria's pending money lands comes from the `available_on` column. `pending_available_on` in the response is the earliest `available_on` among rows whose `balance_status` is still `pending` (null when `pending_balance` is 0). Balance figures come from `running_available_balance` / `running_pending_balance` on the latest row by `created_at`; the next payout is found via `payout_status` ∈ {pending, in_transit} with the earliest `payout_arrival_date`. See `data-model.md` for the full column-to-field derivation.

**Scale/Scope**: One account, four cases, four states, nine response fields. Read-only over the ledger.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

The project constitution at `.specify/memory/constitution.md` is an unfilled template with no ratified principles, so there are no binding gates to evaluate. The plan adopts these self-imposed guardrails in that gap, to be reconciled if a constitution is later ratified:

- **Deterministic and derived**: every field is computed from the input; nothing is fixed per case (FR-002, SC-005).
- **Contract-first**: the response contract schema is the source of truth; responses are validated against it in tests (SC-002).
- **Single source for states**: ids and messages come only from `docs/payout-states.md` (FR-009, FR-010).
- **Simplicity (YAGNI)**: no persistence; the decision logic is a pure TypeScript module and the only web surface is one Next.js Route Handler.

No violations to justify. Re-checked after Phase 1 design: still clean.

## Project Structure

### Documentation (this feature)

```text
specs/001-payout-state-service/
├── spec.md              # Feature spec (/speckit-specify output)
├── plan.md              # This file (/speckit-plan output)
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/           # Phase 1 output
│   └── payout-state-response.schema.json   # copy of the response contract under test
├── checklists/
│   └── requirements.md  # spec quality checklist (already created)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

Next.js App Router app (Dashboard Web). The payout-state logic is a pure, framework-agnostic module under `lib/`; a Route Handler under `app/api/` is the only web surface.

```text
app/
└── api/
    └── payout-state/
        └── [accountId]/
            └── route.ts         # GET Route Handler: load ledger → classify → validate → return JSON

lib/payout-state/
├── types.ts                 # BalanceTransaction, PayoutStateResponse, PayoutState types
├── ledger.ts                # parse rows (zod), account check, latest-by-created_at with tie-break
├── states.ts                # the four ordered rules, first-match-wins (pure)
├── messages.ts              # fill templates from docs/payout-states.md; cents → "$1,250.00"; Intl weekday text
├── service.ts               # orchestrates: load → classify → build response
└── schema.ts                # ajv validator built from the response contract schema

docs/
└── payout-states.md         # state ids + message templates (content from Payout state list.md)

tests/
├── contract/
│   └── response-schema.test.ts     # every response validates against the contract schema (ajv)
├── integration/
│   └── four-cases.test.ts          # each case fixture → expected state + exact figures
└── unit/
    ├── ledger.test.ts              # balances, tie-break, account mismatch
    ├── states.test.ts              # order of checks, first-match-wins, edge cases
    └── messages.test.ts            # no {placeholders}, dollar formatting, weekday text

fixtures/
├── maria_bakery_balance_transactions_sep_nov_2026.csv   # contract-named dataset
├── case_payout_scheduled.csv
├── case_pending_only.csv
├── case_no_payout.csv
└── case_negative_after_refund.csv
```

**Structure Decision**: Web application on Next.js App Router, since Home on Vercel calls this service directly. The decision logic lives in a pure `lib/payout-state/` module with no Next.js imports, so the ordered rules (`states.ts`) and derivations (`ledger.ts`) stay unit-testable in isolation and the Playwright suite exercises the same logic through the Route Handler. The Route Handler at `app/api/payout-state/[accountId]/route.ts` only wires input to the module and validates the response against the contract via `schema.ts` before returning it. Message wording stays in one place sourced from `docs/payout-states.md`. Fixtures under `fixtures/` keep each case an independent, reproducible input. Final paths are relative to the Dashboard Web app root; adjust if the service lands in the `stripe-home-payout` repo with a different layout.

## Complexity Tracking

No constitution violations and no added complexity to justify; this section is intentionally empty.
