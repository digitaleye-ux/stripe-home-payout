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

## Notes

- The `no_payout` reason is fixed to "the payout schedule is manual" for this
  release. (Settled from the bracketed options in build-prompt.md.)
- `negative_after_refund` must state that the payout was canceled because of the
  refund and that payouts resume once the balance is above $0.
