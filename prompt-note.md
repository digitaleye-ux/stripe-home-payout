Read Current Dashboard Home - the 11 Panels Owners See Today.md and Maria's Bakery Balance Transactions CSV, then recreate Maria's four payout cases in Stripe test mode.


Use my wording exactly for these four messages:
payout_scheduled: "$312.40 available · $4,200.00 on the way (arrives Tue, Dec 2)"
pending_only: "$0.00 available · $X,XXX.XX pending (available Wed, Dec 3). Pending funds become available after settlement."
no_payout: "$Y,YYY.YY available · No payout scheduled. No payout scheduled because [balance below $X threshold / no bank account / payout schedule is manual]."
negative_after_refund: "-$1,874.55 (negative after refund). The $4,200.00 payout was canceled to cover the refund. Payouts resume once your balance is positive."

What I changed:
The negative_after_refund message was cut off, so I added the full sentence about the canceled payout and when payouts resume.
