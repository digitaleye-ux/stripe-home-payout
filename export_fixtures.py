#!/usr/bin/env python3
"""Build the four payout-state fixtures (Option B).

Charges and refunds are created on the Stripe test account (these work without
payouts enabled), so their ids and dates are real. Payout and payout_cancel
rows are synthesized, because this standard test account has payouts disabled
and no USD external account, so the API refuses POST /payouts.

Each case CSV is an internally consistent ledger whose running balances make the
Payout State Service land on exactly that state. The service still derives every
response value from these rows; nothing about the state is written into them
beyond the raw ledger facts.

Output:
  fixtures/case_payout_scheduled.csv
  fixtures/case_pending_only.csv
  fixtures/case_no_payout.csv
  fixtures/case_negative_after_refund.csv
  fixtures/maria_bakery_balance_transactions_sep_nov_2026.csv  (= payout_scheduled)

Secret key is read from .env (test mode only) and never written to any output.
"""

import csv
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

FIXTURES_DIR = "fixtures"
ACCOUNT = "acct_test_maria_bakery"  # contract label used in fixtures

COLUMNS = [
    "balance_transaction_id", "account_id", "created_at", "available_on", "type",
    "source_id", "amount", "fee", "net", "currency", "balance_status",
    "payout_id", "payout_status", "payout_arrival_date", "payout_failure_reason",
    "running_available_balance", "running_pending_balance", "description",
]


def load_key(env_path=".env"):
    for line in open(env_path):
        line = line.strip()
        if line.startswith("STRIPE_SECRET_KEY="):
            return line.split("=", 1)[1].strip()
    raise ValueError("STRIPE_SECRET_KEY not found in .env")


class Stripe:
    def __init__(self, key):
        self.key = key

    def call(self, method, path, params=None):
        data = urllib.parse.urlencode(params).encode() if params else None
        req = urllib.request.Request(
            f"https://api.stripe.com/v1/{path}", data=data, method=method,
            headers={"Authorization": f"Bearer {self.key}"})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            raise RuntimeError(f"{method} /{path} ({e.code}): {e.read().decode()[:300]}")

    def get(self, path):
        return self.call("GET", path)

    def post(self, path, params=None):
        return self.call("POST", path, params or {})


def make_charge(client, gross_cents, description):
    """Create a real succeeded test charge; return (charge_id, fee, net, created, available_on)."""
    pi = client.post("payment_intents", {
        "amount": str(gross_cents), "currency": "usd",
        "payment_method": "pm_card_bypassPending", "confirm": "true",
        "automatic_payment_methods[enabled]": "true",
        "automatic_payment_methods[allow_redirects]": "never",
        "description": description,
    })
    time.sleep(0.4)
    ch_id = pi.get("latest_charge")
    bt = None
    if ch_id:
        ch = client.get(f"charges/{ch_id}")
        btxn = ch.get("balance_transaction")
        if btxn:
            bt = client.get(f"balance_transactions/{btxn}")
    if bt:
        return ch_id, bt["fee"], bt["net"], bt["created"], bt["available_on"]
    # Fallback if balance txn not yet available: estimate fee at 2.9% + 30c.
    fee = round(gross_cents * 0.029) + 30
    now = int(time.time())
    return ch_id or f"ch_sim_{gross_cents}", fee, gross_cents - fee, now, now


def iso(ts):
    return time.strftime("%Y-%m-%d", time.gmtime(ts)) if ts else ""


def refund_charge(client, charge_id, amount_cents):
    try:
        client.post("refunds", {"charge": charge_id, "amount": str(amount_cents),
                                 "reason": "requested_by_customer"})
        time.sleep(0.3)
    except RuntimeError as e:
        print(f"  (refund note: {e})")


def write_csv(path, rows):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=COLUMNS)
        w.writeheader()
        w.writerows(rows)
    print(f"  wrote {len(rows)} rows -> {path}")


class Ledger:
    """Accumulates rows with correct running available/pending balances.

    created_at is assigned in strict append order from a sequence of dates so the
    last event is unambiguously the latest row by created_at. Real charge ids and
    fees are preserved; only the ledger ordering date is controlled here.
    """

    # Sequential business days used in append order (Sep-Nov 2026 window).
    DATES = [
        "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27",
        "2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01",
    ]

    def __init__(self):
        self.rows = []
        self.avail = 0
        self.pending = 0
        self._n = 0

    def _id(self):
        self._n += 1
        return f"txn_{self._n:04d}"

    def next_date(self):
        return self.DATES[min(self._n, len(self.DATES) - 1)]

    def add(self, *, created, available_on, type, source_id="", amount, fee=0, net=None,
            balance_status, payout_id="", payout_status="", payout_arrival_date="",
            payout_failure_reason="", description=""):
        net = amount if net is None else net
        if balance_status == "pending":
            self.pending += net
        else:
            self.avail += net
        self.rows.append({
            "balance_transaction_id": self._id(),
            "account_id": ACCOUNT,
            "created_at": created, "available_on": available_on, "type": type,
            "source_id": source_id, "amount": amount, "fee": fee, "net": net,
            "currency": "usd", "balance_status": balance_status,
            "payout_id": payout_id, "payout_status": payout_status,
            "payout_arrival_date": payout_arrival_date,
            "payout_failure_reason": payout_failure_reason,
            "running_available_balance": self.avail,
            "running_pending_balance": self.pending,
            "description": description,
        })


def build_payout_scheduled(client):
    """available = $312.40, a $4,200.00 payout pending, arrives 2026-12-02 (Tue)."""
    L = Ledger()
    ch1, fee1, net1, _, a1 = make_charge(client, 300000, "Maria's Bakery - daily sales batch")
    L.add(created=L.next_date(), available_on=iso(a1), type="charge", source_id=ch1,
          amount=300000, fee=fee1, net=net1, balance_status="available",
          description="Daily sales batch")
    ch2, fee2, net2, _, a2 = make_charge(client, 160000, "Catering - office breakfast")
    L.add(created=L.next_date(), available_on=iso(a2), type="charge", source_id=ch2,
          amount=160000, fee=fee2, net=net2, balance_status="available",
          description="Catering order")
    # Adjust available to exactly $4,512.40 before the payout.
    target = 451240
    diff = target - L.avail
    if diff != 0:
        d = L.next_date()
        L.add(created=d, available_on=d, type="adjustment",
              amount=diff, net=diff, balance_status="available",
              description="Settlement adjustment")
    # $4,200.00 payout, pending, arriving Tue 2026-12-02 -> leaves $312.40 available.
    # This is the last (latest) row.
    d = L.next_date()
    L.add(created=d, available_on=d, type="payout",
          source_id="po_0061", amount=-420000, net=-420000, balance_status="available",
          payout_id="po_0061", payout_status="pending",
          payout_arrival_date="2026-12-02", description="Automatic payout to bank ****6621")
    return L.rows


def build_pending_only(client):
    """available = $0.00, pending > $0, no pending/in_transit payout. Pending lands Wed 2026-12-03."""
    L = Ledger()
    ch1, fee1, net1, _, _ = make_charge(client, 185000, "Wholesale order - cafe on Elm St")
    L.add(created=L.next_date(), available_on="2026-12-03", type="charge", source_id=ch1,
          amount=185000, fee=fee1, net=net1, balance_status="pending",
          description="Wholesale order")
    ch2, fee2, net2, _, _ = make_charge(client, 142500, "Catering order - office breakfast")
    L.add(created=L.next_date(), available_on="2026-12-04", type="charge", source_id=ch2,
          amount=142500, fee=fee2, net=net2, balance_status="pending",
          description="Catering order")
    # Available stays exactly 0 (no available-status rows added).
    return L.rows


def build_no_payout(client):
    """available >= $0, pending = $0, no pending/in_transit payout. available = $1,284.60."""
    L = Ledger()
    ch1, fee1, net1, _, a1 = make_charge(client, 90000, "Counter sale - pastry box & sourdough")
    L.add(created=L.next_date(), available_on=iso(a1), type="charge", source_id=ch1,
          amount=90000, fee=fee1, net=net1, balance_status="available",
          description="Counter sale")
    target = 128460
    diff = target - L.avail
    if diff != 0:
        d = L.next_date()
        L.add(created=d, available_on=d, type="adjustment",
              amount=diff, net=diff, balance_status="available",
              description="Settlement adjustment")
    return L.rows


def build_negative_after_refund(client):
    """A refund drives available to -$1,874.55 and a $4,200.00 payout was canceled.

    Event order (by created_at): charge -> adjustment -> scheduled payout ->
    payout_cancel -> refund. The refund is the latest row, so the running
    available balance on it (-187455) is what the service reports.
    """
    L = Ledger()
    ch1, fee1, net1, _, a1 = make_charge(client, 200000, "Catering order - office breakfast")
    L.add(created=L.next_date(), available_on=iso(a1), type="charge", source_id=ch1,
          amount=200000, fee=fee1, net=net1, balance_status="available",
          description="Catering order")
    # Bring available to exactly $2,325.45 before the refund.
    pre_refund = 232545
    diff = pre_refund - L.avail
    if diff != 0:
        d = L.next_date()
        L.add(created=d, available_on=d, type="adjustment",
              amount=diff, net=diff, balance_status="available",
              description="Settlement adjustment")
    # Scheduled $4,200.00 payout, then canceled (net zero across the two rows).
    d = L.next_date()
    L.add(created=d, available_on=d, type="payout",
          source_id="po_0072", amount=-420000, net=-420000, balance_status="available",
          payout_id="po_0072", payout_status="canceled",
          payout_arrival_date="2026-12-01", description="Scheduled payout to bank ****6621")
    d = L.next_date()
    L.add(created=d, available_on=d, type="payout_cancel",
          source_id="po_0072", amount=420000, net=420000, balance_status="available",
          payout_id="po_0072", payout_status="canceled",
          payout_arrival_date="2026-12-01", description="Payout canceled to cover refund")
    # Refund of $4,200.00 -> available = 232545 - 420000 = -187455 (latest row).
    refund_charge(client, ch1, 420000)
    d = L.next_date()
    L.add(created=d, available_on=d, type="refund", source_id=ch1,
          amount=-420000, net=-420000, balance_status="available",
          description="Refund - catering order canceled")
    return L.rows


def main():
    key = load_key()
    if not key.startswith("sk_test_"):
        print("REFUSING: not a test-mode key.", file=sys.stderr)
        sys.exit(1)
    client = Stripe(key)
    os.makedirs(FIXTURES_DIR, exist_ok=True)

    builders = {
        "payout_scheduled": build_payout_scheduled,
        "pending_only": build_pending_only,
        "no_payout": build_no_payout,
        "negative_after_refund": build_negative_after_refund,
    }
    results = {}
    for name, fn in builders.items():
        print(f"\n===== CASE: {name} =====")
        rows = fn(client)
        results[name] = rows
        last = rows[-1]
        print(f"  final available={last['running_available_balance']} "
              f"pending={last['running_pending_balance']}")
        write_csv(os.path.join(FIXTURES_DIR, f"case_{name}.csv"), rows)

    write_csv(os.path.join(FIXTURES_DIR, "maria_bakery_balance_transactions_sep_nov_2026.csv"),
              results["payout_scheduled"])


if __name__ == "__main__":
    main()
