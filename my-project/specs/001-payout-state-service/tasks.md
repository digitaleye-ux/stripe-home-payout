---
description: "Task list for Payout State Service"
---

# Tasks: Payout State Service

**Input**: Design documents from `specs/001-payout-state-service/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/

**Tests**: Included — the spec's Success Criteria (SC-001..SC-006) and the plan's test suite require unit, integration, and contract tests.

**Code location (settled)**: `stripe-home-payout` repo root. Logic in `lib/payout-state/`, route in `app/api/payout-state/[accountId]/route.ts`, tests in `tests/`, fixtures already in `fixtures/`, state doc in `docs/payout-states.md`.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no incomplete dependencies)
- **[Story]**: US1 payout_scheduled, US2 pending_only, US3 no_payout, US4 negative_after_refund

---

## Phase 1: Setup

- [x] T001 Initialize a Next.js 14 App Router + TypeScript project at the repo root (`package.json`, `tsconfig.json`, `next.config.mjs`, `app/`), keeping existing `fixtures/`, `docs/`, and `my-project/` in place.
- [x] T002 Add dependencies and scripts to `package.json`: `next`, `react`, `react-dom`, `typescript`, `@types/node`, `ajv`, `ajv-formats`, `zod`, `vitest`; add `"test": "vitest run"` and `"dev": "next dev"`.
- [x] T003 [P] Add `vitest.config.ts` at the repo root with `test.environment = "node"` and resolve of `@/` to the repo root.
- [x] T004 [P] Copy the response contract to `lib/payout-state/payout-state-response.schema.json` (source: `specs/001-payout-state-service/contracts/payout-state-response.schema.json`) so the runtime imports it directly.

## Phase 2: Foundational (blocking prerequisites for all stories)

- [x] T005 Define types in `lib/payout-state/types.ts`: `BalanceTransaction` (fields per `data-model.md` BalanceTransaction, all amounts integer cents) and `PayoutStateResponse` (fields per `data-model.md` PayoutStateResponse); `state` is the union `"payout_scheduled" | "pending_only" | "no_payout" | "negative_after_refund"` (data-model.md PayoutStateResponse.state).
- [x] T006 Implement row parsing and validation in `lib/payout-state/ledger.ts`: a `zod` schema for a CSV row; parse integers for `amount`/`fee`/`net`/`running_available_balance`/`running_pending_balance`; reject a dataset whose rows do not all share one `account_id` (data-model.md BalanceTransaction.account_id).
- [x] T007 In `lib/payout-state/ledger.ts`, implement `latestRow(rows)` = max by `created_at` tie-broken by `balance_transaction_id` (data-model.md BalanceTransaction.created_at, BalanceTransaction.balance_transaction_id), and derive `available_balance` from `running_available_balance` and `pending_balance` from `running_pending_balance` of that row (data-model.md PayoutStateResponse.available_balance, PayoutStateResponse.pending_balance).
- [x] T008 In `lib/payout-state/ledger.ts`, implement `pendingAvailableOn(rows)` = earliest `available_on` among rows with `balance_status == "pending"`, else null (data-model.md BalanceTransaction.available_on, BalanceTransaction.balance_status, PayoutStateResponse.pending_available_on).
- [x] T009 In `lib/payout-state/ledger.ts`, implement `nextPayout(rows)` = the payout with `payout_status` in {`pending`,`in_transit`} and earliest `payout_arrival_date`; return its `payout_id`, positive amount (abs of the payout row amount), and `payout_arrival_date`; never a `paid`/`failed`/`canceled` payout (data-model.md BalanceTransaction.payout_status, BalanceTransaction.payout_arrival_date, PayoutStateResponse.next_payout_id, PayoutStateResponse.next_payout_amount, PayoutStateResponse.next_payout_arrival_date).
- [x] T010 Build the ajv Draft 2020-12 validator in `lib/payout-state/schema.ts` using `ajv/dist/2020` + `ajv-formats`, compiled from the imported schema; export a `validate(response)` that throws on failure with the ajv errors.

## Phase 3: US4 — negative_after_refund (Priority: P1, checked first)

**Goal**: A refund-driven negative balance with a canceled payout is reported with the reassuring message. First in check order.

**Independent test**: `fixtures/case_negative_after_refund.csv` → `state = negative_after_refund`, `available_balance < 0`, all next-payout fields null, message names the refund and says payouts resume once positive.

- [x] T011 [US4] In `lib/payout-state/states.ts`, implement the `negative_after_refund` rule: a `refund` row drove running available below $0 AND a payout's `payout_status` became `canceled` (data-model.md PayoutState negative_after_refund; BalanceTransaction.type, BalanceTransaction.payout_status). On match, force next-payout fields null (PayoutStateResponse.next_payout_id).
- [x] T012 [US4] In `lib/payout-state/messages.ts`, implement cents→dollars formatting (`$1,250.00`, `-$1,874.55`) and date→`Tue, Dec 2` via `Intl.DateTimeFormat`; load templates from `docs/payout-states.md`; fill the `negative_after_refund` template with `{available}` and `{canceled_payout_amount}`; assert no `{`/`}` remain (data-model.md PayoutStateResponse.message).
- [x] T013 [US4] In `lib/payout-state/service.ts`, wire load→classify→build for this state and return a validated `PayoutStateResponse` (uses `schema.ts`).
- [x] T014 [P] [US4] Unit test `tests/unit/states.test.ts`: negative_after_refund matches only when both conditions hold; a plain negative balance does not match.
- [x] T015 [P] [US4] Integration test `tests/integration/four-cases.test.ts` (negative case): `fixtures/case_negative_after_refund.csv` → `state=negative_after_refund`, `available_balance=-187455`, next-payout fields null, message = "-$1,874.55 (negative after refund). The $4,200.00 payout was canceled to cover the refund. Payouts resume once your balance is positive."

## Phase 4: US1 — payout_scheduled (Priority: P1)

**Goal**: Show the available balance and the next payout (amount + arrival) with no clicks.

**Independent test**: `fixtures/case_payout_scheduled.csv` → `state=payout_scheduled`, non-null next-payout fields from the earliest-arrival pending payout.

- [x] T016 [US1] In `lib/payout-state/states.ts`, implement the `payout_scheduled` rule: `available_balance >= 0` and `nextPayout` exists; populate next-payout fields from it (data-model.md PayoutState payout_scheduled; PayoutStateResponse.next_payout_id/next_payout_amount/next_payout_arrival_date).
- [x] T017 [US1] In `lib/payout-state/messages.ts`, fill the `payout_scheduled` template with `{available}`, `{payout_amount}`, `{arrival}`; assert no placeholders remain (data-model.md PayoutStateResponse.message).
- [x] T018 [P] [US1] Integration test `tests/integration/four-cases.test.ts` (scheduled case): → `state=payout_scheduled`, `available_balance=31240`, `next_payout_id=po_0061`, `next_payout_amount=420000`, `next_payout_arrival_date=2026-12-02`, message = "$312.40 available · $4,200.00 on the way (arrives Tue, Dec 2)".

## Phase 5: US2 — pending_only (Priority: P2)

**Goal**: Explain that $0.00 available does not mean the money is gone.

**Independent test**: `fixtures/case_pending_only.csv` → `state=pending_only`, `available=0`, `pending>0`, next-payout null, `pending_available_on` set.

- [x] T019 [US2] In `lib/payout-state/states.ts`, implement the `pending_only` rule: `available_balance == 0`, `pending_balance > 0`, no pending/in_transit payout; set `pending_available_on` (data-model.md PayoutState pending_only; PayoutStateResponse.pending_available_on).
- [x] T020 [US2] In `lib/payout-state/messages.ts`, fill the `pending_only` template with `{available}`, `{pending}`, `{pending_date}`; assert no placeholders remain (data-model.md PayoutStateResponse.message).
- [x] T021 [P] [US2] Integration test `tests/integration/four-cases.test.ts` (pending case): → `state=pending_only`, `available_balance=0`, `pending_balance=317943`, `pending_available_on=2026-12-03`, message = "$0.00 available · $3,179.43 pending (available Wed, Dec 3). Pending funds become available after settlement."

## Phase 6: US3 — no_payout (Priority: P3)

**Goal**: Positive balance, nothing scheduled, stated plainly.

**Independent test**: `fixtures/case_no_payout.csv` → `state=no_payout`, `available>=0`, `pending=0`, all next-payout + `pending_available_on` null.

- [x] T022 [US3] In `lib/payout-state/states.ts`, implement the `no_payout` rule as the final fallthrough: `available_balance >= 0`, `pending_balance == 0`, no pending/in_transit payout (data-model.md PayoutState no_payout).
- [x] T023 [US3] In `lib/payout-state/messages.ts`, fill the `no_payout` template with `{available}` (reason fixed to "the payout schedule is manual"); assert no placeholders remain (data-model.md PayoutStateResponse.message).
- [x] T024 [P] [US3] Integration test `tests/integration/four-cases.test.ts` (no_payout case): → `state=no_payout`, `available_balance=128460`, `pending_balance=0`, all next-payout fields null, `pending_available_on=null`, message = "$1,284.60 available · No payout scheduled. No payout scheduled because the payout schedule is manual."

## Phase 7: Classifier assembly + HTTP route

- [x] T025 In `lib/payout-state/states.ts`, assemble `classify(rows)` applying the four rules in fixed order (negative_after_refund → payout_scheduled → pending_only → no_payout), first match wins; `service.ts` returns the full `PayoutStateResponse` validated via `schema.ts` before returning (SC-002).
- [x] T026 Implement the Route Handler `app/api/payout-state/[accountId]/route.ts` (GET): load the account's fixture/ledger, call `service`, validate against the contract, return JSON; a schema-invalid response is never returned.

## Phase 8: Polish & cross-cutting

- [x] T027 [P] Unit test `tests/unit/ledger.test.ts`: `latestRow` tie-break by id; balances from running columns; mixed-`account_id` dataset rejected.
- [x] T028 [P] Unit test `tests/unit/messages.test.ts`: cents format as `$1,250.00`/`-$1,874.55`; no `{`/`}` in any rendered message; weekday formatting.
- [x] T029 [P] Contract test `tests/contract/response-schema.test.ts`: every case's response validates against `lib/payout-state/payout-state-response.schema.json`, exercising the conditional `allOf` rules (SC-002).
- [x] T030 Determinism check: run `service` twice on `case_pending_only.csv` and assert identical output (SC-005). Run `npm test` and confirm all suites pass.

---

## Dependencies

- Setup (T001–T004) → Foundational (T005–T010) → story phases.
- All four state rules live in `states.ts` and share `ledger.ts`/`messages.ts`/`schema.ts`; within a story the rule → message → test order holds.
- T025 (classifier assembly) depends on T011, T016, T019, T022. T026 depends on T025 + T013.
- Polish (T027–T030) after the stories.

## Parallel opportunities

- T003, T004 in parallel.
- Integration test tasks T015, T018, T021, T024 target one shared file but assert independent cases; write sequentially or as separate `describe` blocks.
- Unit/contract tests T027, T028, T029 in parallel (different files).

## MVP scope

US4 (negative_after_refund) + US1 (payout_scheduled) — the two P1 stories — deliver the highest-value, most-alarming states first. US2 and US3 follow.
