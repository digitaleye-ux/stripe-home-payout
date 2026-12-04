# Phase 1 Data Model: Payout State Service

All monetary amounts are integer USD cents. All dates are ISO 8601 calendar dates (`YYYY-MM-DD`).

## Entity: BalanceTransaction (input row)

One row of the account ledger. Columns taken from the balance-transactions CSV.

| Field | Type | Notes |
|---|---|---|
| `balance_transaction_id` | string | Unique row id; used as the tie-break key for equal `created_at`. |
| `account_id` | string | Must equal the response `account_id`; all rows share one account. |
| `created_at` | date | Orders the ledger; latest row drives the balances. |
| `available_on` | date | When pending charge funds become available. |
| `type` | enum | `charge`, `refund`, `payout`, `payout_cancel`, `fee`. |
| `source_id` | string | Source object (charge/refund/payout) id. |
| `amount`, `fee`, `net` | integer cents | Row amounts; the service reads running balances, not these, for the response figures. |
| `currency` | string | `usd`. |
| `balance_status` | enum | `available` or `pending`; `pending` rows feed `pending_available_on`. |
| `payout_id` | string \| null | Present on payout / payout_cancel rows. |
| `payout_status` | enum \| null | `pending`, `in_transit`, `paid`, `failed`, `canceled`. |
| `payout_arrival_date` | date \| null | Orders candidate next payouts. |
| `payout_failure_reason` | string \| null | Present on failed payouts. |
| `running_available_balance` | integer cents | Available balance after this row; latest row → `available_balance`. |
| `running_pending_balance` | integer cents | Pending balance after this row; latest row → `pending_balance`. |
| `description` | string | Human description. |

**Validation rules**

- Every row's `account_id` equals the others; otherwise the dataset is rejected (FR-013).
- `running_pending_balance` is never negative; `running_available_balance` may be negative.

## Entity: PayoutState (reference)

The four states, in check order, with their message templates sourced from `docs/payout-states.md`.

| Order | State id | Match condition (summary) | Next payout fields | `pending_available_on` |
|---|---|---|---|---|
| 1 | `negative_after_refund` | refund drove running available below $0 **and** scheduled payout became `canceled` | all null | per pending rule |
| 2 | `payout_scheduled` | available >= $0 **and** a `pending`/`in_transit` payout exists | from earliest-arrival pending/in_transit payout | per pending rule |
| 3 | `pending_only` | available == $0, pending > $0, no pending/in_transit payout | all null | required (non-null) |
| 4 | `no_payout` | available >= $0, pending == $0, no pending/in_transit payout | all null | null |

First match wins.

## Entity: PayoutStateResponse (output)

One object per account; validated against `contracts/payout-state-response.schema.json`.

| Field | Type | Source |
|---|---|---|
| `account_id` | string | the account all rows belong to |
| `state` | enum | matched state id (exact spelling, underscores) |
| `available_balance` | integer cents | `running_available_balance` of latest row (may be < 0) |
| `pending_balance` | integer cents (>= 0) | `running_pending_balance` of latest row |
| `next_payout_id` | string \| null | earliest-arrival `pending`/`in_transit` payout id |
| `next_payout_amount` | integer cents (> 0) \| null | that payout's amount |
| `next_payout_arrival_date` | date \| null | that payout's `payout_arrival_date` |
| `pending_available_on` | date \| null | earliest `available_on` among still-pending rows; null iff `pending_balance` == 0 |
| `message` | string | filled template for the matched state; no `{` or `}` |

**Cross-field invariants (enforced by the schema `allOf`)**

- The three next-payout fields are all null or all set.
- `pending_available_on` is null exactly when `pending_balance` is 0.
- `negative_after_refund` ⇒ `available_balance < 0` and `next_payout_id` null.
- `payout_scheduled` ⇒ `available_balance >= 0` and `next_payout_id` set.
- `pending_only` ⇒ `available_balance == 0`, `pending_balance >= 1`, `next_payout_id` null, `pending_available_on` set.
- `no_payout` ⇒ `available_balance >= 0`, `pending_balance == 0`, `next_payout_id` null, `pending_available_on` null.

## Entity: Case

A named balance situation for `acct_test_maria_bakery`, each resolving to one state.

| Case | Expected state | Fixture |
|---|---|---|
| `case_payout_scheduled` | `payout_scheduled` | `fixtures/case_payout_scheduled.csv` |
| `case_pending_only` | `pending_only` | `fixtures/case_pending_only.csv` |
| `case_no_payout` | `no_payout` | `fixtures/case_no_payout.csv` |
| `case_negative_after_refund` | `negative_after_refund` | `fixtures/case_negative_after_refund.csv` |

## Derivations (pure functions over the ledger)

- `latest_row` = row with max `created_at`, tie-broken by `balance_transaction_id`.
- `available_balance` = `latest_row.running_available_balance`; `pending_balance` = `latest_row.running_pending_balance`.
- `pending_rows` = rows with `balance_status == pending`; `pending_available_on` = min `available_on` over `pending_rows`, else null.
- `open_payouts` = payouts with `payout_status in {pending, in_transit}`; `next_payout` = the one with min `payout_arrival_date`, else none.
- `refund_drove_negative` = a `refund` row at/after which `running_available_balance < 0`.
- `scheduled_payout_canceled` = a payout whose `payout_status == canceled` (a `payout_cancel` row).
