# Payout states

The payout state service returns one of these four states for a connected
account. They are checked in this order and the first match wins:

1. `negative_after_refund`
2. `payout_scheduled`
3. `pending_only`
4. `no_payout`

Messages are shown in Panel 1 on Home. `{placeholders}` are filled with dollar
amounts formatted as `$1,250.00` (and `-$1,874.55` for negatives) and with
dates formatted like `Tue, Dec 2`. A rendered message must contain no `{` or `}`.

| State ID | Message template |
|---|---|
| `payout_scheduled` | `{available} available · {payout_amount} on the way (arrives {arrival})` |
| `pending_only` | `{available} available · {pending} pending (available {pending_date}). Pending funds become available after settlement.` |
| `no_payout` | `{available} available · No payout scheduled. No payout scheduled because the payout schedule is manual.` |
| `negative_after_refund` | `{available} (negative after refund). The {canceled_payout_amount} payout was canceled to cover the refund. Payouts resume once your balance is positive.` |

## Placeholders

- `{available}` — the available balance (`available_balance`), e.g. `$312.40` or `-$1,874.55`.
- `{payout_amount}` — the next payout amount (`next_payout_amount`), e.g. `$4,200.00`.
- `{arrival}` — the next payout arrival date (`next_payout_arrival_date`), formatted as a weekday and date, e.g. `Tue, Dec 2`.
- `{pending}` — the pending balance (`pending_balance`), e.g. `$3,179.43`.
- `{pending_date}` — the date pending funds become available (`pending_available_on`), formatted e.g. `Wed, Dec 3`.
- `{canceled_payout_amount}` — the amount of the payout that was canceled, e.g. `$4,200.00`.

## States across the held-out payroll fortnight

The held-out fortnight (`fixtures/case_held_out_fortnight.csv`, Maria's Bakery,
17–30 Nov 2026) moves through three of the four states as the ledger grows. The
rows below are cut-off points: the service is run on the ledger truncated *after*
that row (`balance_transaction_id`), and the expected state and figures are what
it returns at that point. Figures are in the response's format (dollars).

| Cut after row | What just happened | Expected state | available | pending | Next payout |
|---|---|---|---|---|---|
| `txn_0450` | Both scheduled payouts canceled after the wedding-cake refund | `negative_after_refund` | -$24.92 | $1,715.23 | — (null) |
| `txn_0474` | Pre-holiday payout empties available to $0 | `pending_only` | $0.00 | $145.05 | — (null) |
| `txn_0479` | First in-transit payroll payout (po_0090) appears | `payout_scheduled` | $83.55 | $113.00 | $40.00, arrives Mon, Nov 30 |
| `txn_0480` | Second in-transit payout (po_0091); end of ledger | `payout_scheduled` | $0.00 | $113.00 | $40.00, arrives Mon, Nov 30 |

Notes on this fortnight:

- `no_payout` never occurs here: every point with a positive available balance
  still has pending funds outstanding and no open payout, which matches no rule,
  so those intermediate cut-offs are not valid single-state snapshots.
- `negative_after_refund` holds from the refund (`txn_0448`) until the balance
  recovers to $0 at the pre-holiday payout (`txn_0474`).
- The next payout is always the earliest-arriving in-transit payout (po_0090,
  $40.00), never po_0091 ($83.55, arrives a day later).

## Notes

- The `no_payout` reason is fixed to "the payout schedule is manual" for this
  release. (Settled from the bracketed options in build-prompt.md.)
- `negative_after_refund` must state that the payout was canceled because of the
  refund and that payouts resume once the balance is above $0.
