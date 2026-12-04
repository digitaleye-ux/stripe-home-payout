# Feature Specification: Payout State Service

**Feature Branch**: `001-payout-state-service`

**Created**: 2026-12-04

**Status**: Draft

**Input**: User description: "Read Maria's balance transactions and decide which payout state she is in for each of four cases, returning one state and the right numbers per the Payout State Service Response Contract. States are checked in order and the first match wins."

## Context

The rebuilt Stripe Dashboard Home page shows a single top panel (Panel 1) with the account balance, the next payout, and a plain-language state message. Today that information is scattered across 11 panels and is four clicks away (see `Current Dashboard Home - the 11 Panels Owners See Today.md`). Panel 1 renders only what the payout state service returns; it does no computation of its own.

The service reads a connected account's balance transactions and returns one `PayoutStateResponse` object (defined in `Payout State Service Response Contract.json`). The response must be derived from the transactions on every call. It must never return a fixed state per test case.

Maria's Bakery (`acct_test_maria_bakery`) is the reference account. The feature must be correct for four cases, each a distinct balance situation drawn from the same account over Sep–Nov 2026: `case_payout_scheduled`, `case_pending_only`, `case_no_payout`, and `case_negative_after_refund`.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See the next payout without clicks (Priority: P1)

Maria opens Home the morning of her month-end payroll day. A payout is on its way. Panel 1 shows the available balance, the payout amount, and when it arrives, in one line, with no clicks.

**Why this priority**: This is the whole point of the rebuilt panel. Today the payout amount and arrival date are not on Home at all; they are four clicks deep. Delivering this one state already removes the most common "where is my money" question.

**Independent Test**: Feed the service the `case_payout_scheduled` transactions. It returns `state = payout_scheduled`, a non-null `next_payout_id`, a positive `next_payout_amount`, and a `next_payout_arrival_date`, and a message that names both figures. Validate the object against the contract schema.

**Acceptance Scenarios**:

1. **Given** an account whose available balance is >= $0 and that has a payout with `payout_status` pending or in_transit, **When** the service reads the transactions, **Then** it returns `state = payout_scheduled` with `next_payout_id`, `next_payout_amount`, and `next_payout_arrival_date` taken from that payout.
2. **Given** more than one payout is pending or in_transit, **When** the service picks the next payout, **Then** it chooses the one with the earliest `payout_arrival_date`.
3. **Given** the chosen payout, **When** the message is built, **Then** it reads `"$312.40 available · $4,200.00 on the way (arrives Tue, Dec 2)"` with the real available balance and payout amount filled in and no unfilled `{placeholders}`.

---

### User Story 2 - Understand that pending money is not lost (Priority: P2)

Maria's available balance is $0.00 but she took payments today. Today Home shows only "$0.00 available" and the money looks gone. Panel 1 must show the pending amount and the date it becomes available.

**Why this priority**: The $0.00 reading is the single most alarming thing an owner sees. Explaining the pending balance prevents support contacts and loss of trust, but it depends on the payout-scheduled line already existing.

**Independent Test**: Feed the service the `case_pending_only` transactions. It returns `state = pending_only`, `available_balance = 0`, `pending_balance > 0`, `next_payout_id = null`, and a non-null `pending_available_on`. Validate against the schema.

**Acceptance Scenarios**:

1. **Given** the available balance is exactly $0, the pending balance is > $0, and no payout is pending or in_transit, **When** the service reads the transactions, **Then** it returns `state = pending_only`.
2. **Given** some charge funds are still pending, **When** `pending_available_on` is set, **Then** it is the earliest `available_on` date among transactions whose `balance_status` is still pending.
3. **Given** the pending state, **When** the message is built, **Then** it reads `"$0.00 available · $X,XXX.XX pending (available Wed, Dec 3). Pending funds become available after settlement."` with the real pending amount and date filled in.

---

### User Story 3 - Know when nothing is scheduled (Priority: P3)

Maria has a positive available balance but no payout is on the way. Panel 1 shows the available figure and states plainly that no payout is scheduled.

**Why this priority**: A quieter case than the others, but the panel must not go blank or imply a payout exists when none does.

**Independent Test**: Feed the service the `case_no_payout` transactions. It returns `state = no_payout`, `available_balance >= 0`, `pending_balance = 0`, all three next-payout fields null, and `pending_available_on = null`.

**Acceptance Scenarios**:

1. **Given** the available balance is >= $0, the pending balance is $0, and no payout is pending or in_transit, **When** the service reads the transactions, **Then** it returns `state = no_payout`.
2. **Given** the no-payout state, **When** the message is built, **Then** it reads `"$Y,YYY.YY available · No payout scheduled. ..."` with the real available figure filled in and a single concrete reason retained (not the bracketed list of options).

---

### User Story 4 - Explain a negative balance after a refund (Priority: P1)

The morning after Maria refunds a large catering order, her balance is negative and her scheduled payout was canceled. Today Home shows "-$1,874.55" in grey with no label. Panel 1 must say the balance is negative because of the refund, that the payout was canceled to cover it, and that payouts resume once the balance is positive.

**Why this priority**: A negative, unexplained figure with a vanished payout is the most frightening state an owner can land in. It is checked first of all four states, so it must be unambiguous and reassuring.

**Independent Test**: Feed the service the `case_negative_after_refund` transactions. It returns `state = negative_after_refund`, `available_balance < 0`, `next_payout_id = null`, and a message that says the payout was canceled because of the refund and that payouts resume once the balance is above $0.

**Acceptance Scenarios**:

1. **Given** a refund pushed the running available balance below $0 and the scheduled payout's `payout_status` became canceled, **When** the service reads the transactions, **Then** it returns `state = negative_after_refund`.
2. **Given** the balance is negative, **When** the next-payout fields are filled, **Then** `next_payout_id`, `next_payout_amount`, and `next_payout_arrival_date` are all null; a canceled payout is never the next payout.
3. **Given** the negative state, **When** the message is built, **Then** it reads `"-$1,874.55 (negative after refund). The $4,200.00 payout was canceled to cover the refund. Payouts resume once your balance is positive."` with the real figures filled in.

---

### Edge Cases

- **Order of checks**: States are evaluated in this fixed order and the first match wins: (1) `negative_after_refund`, (2) `payout_scheduled`, (3) `pending_only`, (4) `no_payout`. A negative balance after a refund with a canceled payout is `negative_after_refund` even though its pending/available figures might otherwise read as another state.
- **Negative balance without a refund-driven cancellation**: If the balance is below $0 but no refund drove it there or no scheduled payout was canceled, it does not match `negative_after_refund`; the service falls through to the next matching rule.
- **Multiple pending/in_transit payouts**: the next payout is the one with the earliest `payout_arrival_date`.
- **Latest transaction ties**: `available_balance` and `pending_balance` come from `running_available_balance` and `running_pending_balance` on the latest balance transaction by `created_at`. The service MUST define a deterministic tie-break when two transactions share the latest `created_at` (e.g. by transaction id order) so the figures are reproducible.
- **Account mismatch**: every transaction read MUST belong to the account named in `account_id`; a dataset mixing accounts is rejected rather than silently summed.
- **Message hygiene**: a returned message MUST contain no unfilled `{placeholders}` and no `{` or `}` characters.
- **Pending/available consistency**: `pending_available_on` is null exactly when `pending_balance` is 0, and the three next-payout fields are all null or all filled together.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The service MUST accept the balance transactions for one connected account and return exactly one `PayoutStateResponse` object that validates against `Payout State Service Response Contract.json`.
- **FR-002**: The service MUST derive every field from the transactions on each call and MUST NOT hard-code a state or figures per test case.
- **FR-003**: The service MUST evaluate the four states in this order and return the first match: `negative_after_refund`, `payout_scheduled`, `pending_only`, `no_payout`.
- **FR-004**: `negative_after_refund` MUST match when a refund pushed the running available balance below $0 and the scheduled payout's `payout_status` became canceled. In this state `available_balance < 0` and all three next-payout fields are null.
- **FR-005**: `payout_scheduled` MUST match when the available balance is >= $0 and a payout with `payout_status` pending or in_transit exists. The next payout is the pending/in_transit payout with the earliest `payout_arrival_date`; its id, amount, and arrival date populate the next-payout fields.
- **FR-006**: `pending_only` MUST match when the available balance is exactly $0, the pending balance is > $0, and no payout is pending or in_transit. `pending_available_on` MUST be set to the earliest `available_on` date among still-pending transactions.
- **FR-007**: `no_payout` MUST match when the available balance is >= $0, the pending balance is $0, and no payout is pending or in_transit. All next-payout fields and `pending_available_on` are null.
- **FR-008**: `available_balance` MUST equal `running_available_balance`, and `pending_balance` MUST equal `running_pending_balance`, on the latest balance transaction by `created_at`, using a deterministic tie-break for equal timestamps. Amounts are integer USD cents.
- **FR-009**: The `state` id MUST be spelled exactly as in `docs/payout-states.md` using underscores: `payout_scheduled`, `pending_only`, `no_payout`, `negative_after_refund`.
- **FR-010**: The `message` MUST be taken from the matched state's entry in `docs/payout-states.md`, with its dollar figures filled in as dollars with two decimals and thousands separators (e.g. `125000` cents → `$1,250.00`), and MUST contain no `{` or `}` characters.
- **FR-011**: The `negative_after_refund` message MUST state that the payout was canceled because of the refund and that payouts resume once the balance is above $0.
- **FR-012**: A canceled, paid, or failed payout MUST never be reported as the next payout.
- **FR-013**: `account_id` MUST equal the account the transactions belong to (`acct_test_maria_bakery` for Maria's cases); the service MUST reject a dataset whose transactions do not all share that account.
- **FR-014**: The service MUST produce a correct, schema-valid response for each of the four cases: `case_payout_scheduled`, `case_pending_only`, `case_no_payout`, `case_negative_after_refund`.

### Key Entities *(include if feature involves data)*

- **Balance transaction**: one row of the account's ledger. Carries `created_at`, `available_on`, `type` (charge, refund, payout, payout_cancel, fee), `balance_status` (available or pending), `payout_id`, `payout_status` (pending, in_transit, paid, failed, canceled), `payout_arrival_date`, and the running `running_available_balance` / `running_pending_balance` after that row, all in integer USD cents. This is the sole input.
- **Payout state**: one of four ids with a fixed check order and a plain-language message, sourced from `docs/payout-states.md`.
- **PayoutStateResponse**: the single object returned per account, defined by `Payout State Service Response Contract.json`. Fields: `account_id`, `state`, `available_balance`, `pending_balance`, `next_payout_id`, `next_payout_amount`, `next_payout_arrival_date`, `pending_available_on`, `message`.
- **Case**: a named balance situation for Maria's account that must resolve to one specific state: `case_payout_scheduled` → `payout_scheduled`, `case_pending_only` → `pending_only`, `case_no_payout` → `no_payout`, `case_negative_after_refund` → `negative_after_refund`.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For each of the four cases, the service returns the one expected state id, matching the case name, with zero misclassifications across repeated runs.
- **SC-002**: Every returned response validates against the response contract schema, including the conditional rules (next-payout fields all-null-or-all-set; `pending_available_on` null exactly when `pending_balance` is 0; per-state balance and next-payout constraints).
- **SC-003**: Every returned `message` is free of `{placeholders}` and matches its state's wording from `docs/payout-states.md` with figures filled as dollars with two decimals.
- **SC-004**: Dollar figures in each response match the running balances and payout amounts in that case's transactions exactly, to the cent.
- **SC-005**: Running the service twice on the same transactions yields identical responses (deterministic), and no state or figure is hard-coded per case.
- **SC-006**: An owner can read the available balance, the next payout (amount and arrival date when one exists), and the reason for the current state from Panel 1 with no clicks.

## Assumptions

- The state ids and message templates live in `docs/payout-states.md`. The content currently in `Payout state list.md` (the four rows and their wording, including the completed `negative_after_refund` sentence) is that source and will be placed at `docs/payout-states.md` as part of this feature.
- The four cases are distinct balance situations for the same account, `acct_test_maria_bakery`. Each case is supplied as its own set of balance transactions (its own fixture); the single file `Maria's Bakery Balance Transactions, Sep-Nov 2026 (Stripe test mode).csv` present in the workspace is sample/noise data, not a per-case fixture, since its running balances and dates are not internally ordered and it contains no pending or in_transit payout. The contract-named `maria_bakery_balance_transactions_sep_nov_2026.csv` and per-case datasets are produced by this feature (test mode, via the existing `recreate_payout_cases.py` flow).
- All amounts are integer USD cents; a single currency (USD) applies.
- "Available balance >= $0" includes exactly $0; `pending_only` requires available to be exactly $0 and is reached only after the higher-priority rules fail.
- Dates in the response are ISO 8601 calendar dates (`YYYY-MM-DD`); any day-of-week text inside a message (e.g. "Tue, Dec 2") is derived from the payout's arrival date.
- No panel other than Panel 1 consumes this response; the service is read-only over the ledger and performs no payout actions.
