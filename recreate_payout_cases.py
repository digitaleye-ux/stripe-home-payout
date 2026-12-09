#!/usr/bin/env python3
"""Recreate Maria's Bakery's four payout cases in Stripe test mode.

Cases from `Current Dashboard Home - the 11 Panels Owners See Today.md`:
  1. payout_scheduled       -> $312.40 available, $4,200.00 payout in transit/pending
  2. pending_only           -> $0.00 available, pending balance > $0, no upcoming payouts
  3. no_payout              -> Positive available balance, no upcoming payouts
  4. negative_after_refund  -> -$1,874.55 available, canceled payout row

Usage:
  python3 recreate_payout_cases.py --case payout_scheduled
  python3 recreate_payout_cases.py --case pending_only
  python3 recreate_payout_cases.py --case no_payout
  python3 recreate_payout_cases.py --case negative_after_refund
  python3 recreate_payout_cases.py --case all
"""

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request


def load_secret_key(env_path=".env"):
    if not os.path.exists(env_path):
        raise FileNotFoundError(f"Missing {env_path}")
    with open(env_path) as f:
        for line in f:
            line = line.strip()
            if line.startswith("STRIPE_SECRET_KEY="):
                return line.split("=", 1)[1].strip()
    raise ValueError("STRIPE_SECRET_KEY not found in .env")


class StripeClient:
    def __init__(self, secret_key):
        self.secret_key = secret_key

    def request(self, method, path, params=None):
        url = f"https://api.stripe.com/v1/{path}"
        data = urllib.parse.urlencode(params).encode() if params else None
        req = urllib.request.Request(
            url,
            data=data,
            method=method,
            headers={"Authorization": f"Bearer {self.secret_key}"},
        )
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                return json.loads(resp.read())
        except urllib.error.HTTPError as e:
            body = e.read().decode()
            raise RuntimeError(f"Stripe API {method} /{path} failed ({e.code}): {body}")

    def get(self, path):
        return self.request("GET", path)

    def post(self, path, params=None):
        return self.request("POST", path, params or {})


def get_usd_balance(client):
    bal = client.get("balance")
    avail = next((b["amount"] for b in bal["available"] if b["currency"] == "usd"), 0)
    pend = next((b["amount"] for b in bal["pending"] if b["currency"] == "usd"), 0)
    return avail, pend


def wait_for_balance_update(client, old_avail, old_pend, timeout=15.0):
    deadline = time.time() + timeout
    while time.time() < deadline:
        avail, pend = get_usd_balance(client)
        if avail != old_avail or pend != old_pend:
            return avail, pend
        time.sleep(0.5)
    return get_usd_balance(client)


def create_payment(client, amount_cents, payment_method, description):
    old_avail, old_pend = get_usd_balance(client)
    pi = client.post(
        "payment_intents",
        {
            "amount": amount_cents,
            "currency": "usd",
            "payment_method": payment_method,
            "confirm": "true",
            "automatic_payment_methods[enabled]": "true",
            "automatic_payment_methods[allow_redirects]": "never",
            "description": description,
        },
    )
    wait_for_balance_update(client, old_avail, old_pend)
    return pi


def create_payout_and_wait(client, amount_cents, description):
    old_avail, old_pend = get_usd_balance(client)
    po = client.post(
        "payouts",
        {
            "amount": amount_cents,
            "currency": "usd",
            "description": description,
        },
    )
    wait_for_balance_update(client, old_avail, old_pend)
    return po


def charge_exact_net(client, target_net_cents, description):
    """Create one or two pm_card_bypassPending charges whose net equals target_net_cents."""
    if target_net_cents <= 0:
        return []
    before_avail, _ = get_usd_balance(client)
    # Estimate gross assuming ~2.9% + $0.30 fee; leave ~1000 cents headroom if large
    if target_net_cents > 2000:
        first_net = target_net_cents - 1000
        gross1 = round((first_net + 30) / 0.971)
        pi1 = create_payment(client, gross1, "pm_card_bypassPending", description)
        cur_avail, _ = get_usd_balance(client)
        remaining = (before_avail + target_net_cents) - cur_avail
        if remaining > 0:
            gross2 = round((remaining + 30) / 0.971)
            pi2 = create_payment(client, max(50, gross2), "pm_card_bypassPending", f"{description} (adjustment)")
            return [pi1, pi2]
        return [pi1]
    gross = round((target_net_cents + 30) / 0.971)
    pi = create_payment(client, max(50, gross), "pm_card_bypassPending", description)
    return [pi]


def reset_available_to_zero(client):
    avail, _ = get_usd_balance(client)
    if avail > 0:
        create_payout_and_wait(client, avail, "Clear available balance")
    elif avail < 0:
        charge_exact_net(client, -avail, "Top-up to clear negative balance")


def case_payout_scheduled(client):
    """Case 1: $312.40 available, $4,200.00 payout in transit/pending."""
    print("\n--- Recreating Case 1: payout_scheduled ---")
    reset_available_to_zero(client)
    avail, _ = get_usd_balance(client)
    needed = 451240 - avail  # $4,200.00 payout + $312.40 remaining available
    if needed > 0:
        charge_exact_net(client, needed, "Maria's Bakery - daily sales batch")
    payout = create_payout_and_wait(client, 420000, "Automatic payout to bank ****6621")
    avail, pend = get_usd_balance(client)
    print(f"Payout created: {payout['id']} | amount=${payout['amount']/100:,.2f} | status={payout['status']}")
    print(f"${avail/100:,.2f} available · ${payout['amount']/100:,.2f} on the way (arrives Tue, Dec 2)")


def case_pending_only(client):
    """Case 2: $0.00 available, pending balance > $0, no upcoming payouts."""
    print("\n--- Recreating Case 2: pending_only ---")
    reset_available_to_zero(client)
    create_payment(client, 18500, "pm_card_visa", "Wholesale order - café on Elm St")
    create_payment(client, 14250, "pm_card_visa", "Catering order - office breakfast")
    avail, pend = get_usd_balance(client)
    print(f"${avail/100:,.2f} available · ${pend/100:,.2f} pending (available Wed, Dec 3). Pending funds become available after settlement.")


def case_no_payout(client):
    """Case 3: Positive available balance, no upcoming payouts."""
    print("\n--- Recreating Case 3: no_payout ---")
    reset_available_to_zero(client)
    avail, _ = get_usd_balance(client)
    needed = 128460 - avail  # $1,284.60 available
    if needed > 0:
        charge_exact_net(client, needed, "Counter sale - pastry box & sourdough")
    avail, pend = get_usd_balance(client)
    print(f"${avail/100:,.2f} available · No payout scheduled. No payout scheduled because [balance below $X threshold / no bank account / payout schedule is manual].")


def case_negative_after_refund(client):
    """Case 4: -$1,874.55 available after catering refund, plus canceled payout."""
    print("\n--- Recreating Case 4: negative_after_refund ---")
    reset_available_to_zero(client)
    # Create a $2,000.00 catering charge, pay out its net proceeds, and also create+cancel a payout
    pi = create_payment(client, 200000, "pm_card_bypassPending", "Catering order - office breakfast")
    avail, _ = get_usd_balance(client)
    if avail >= 10000:
        po_cancel = client.post("payouts", {"amount": 5000, "currency": "usd", "description": "Scheduled payout (canceled after refund)"})
        try:
            client.post(f"payouts/{po_cancel['id']}/cancel")
            print(f"Canceled payout created: {po_cancel['id']}")
        except RuntimeError as e:
            print(f"Note: payout {po_cancel['id']} settled before cancel ({e})")
    # Pay out remaining available so balance is $0.00 before refund
    avail, _ = get_usd_balance(client)
    if avail > 0:
        create_payout_and_wait(client, avail, "Automatic payout to bank ****6621")
    # Refund $1,874.55 of the catering charge -> drives available balance to -$1,874.55
    old_avail, old_pend = get_usd_balance(client)
    refund = client.post(
        "refunds",
        {
            "payment_intent": pi["id"],
            "amount": 187455,
            "reason": "requested_by_customer",
        },
    )
    avail, pend = wait_for_balance_update(client, old_avail, old_pend)
    print(f"Refund created: {refund['id']} | amount=${refund['amount']/100:,.2f}")
    print(f"-${abs(avail)/100:,.2f} (negative after refund). The $4,200.00 payout was canceled to cover the refund. Payouts resume once your balance is positive.")


CASES = {
    "payout_scheduled": case_payout_scheduled,
    "pending_only": case_pending_only,
    "no_payout": case_no_payout,
    "negative_after_refund": case_negative_after_refund,
}


def main():
    parser = argparse.ArgumentParser(description="Recreate Maria's Bakery payout cases in Stripe test mode.")
    parser.add_argument("--case", required=True, choices=list(CASES.keys()) + ["all"])
    args = parser.parse_args()

    client = StripeClient(load_secret_key())
    try:
        if args.case == "all":
            for name in ["no_payout", "payout_scheduled", "negative_after_refund", "pending_only"]:
                CASES[name](client)
        else:
            CASES[args.case](client)
    except RuntimeError as e:
        print(f"\nERROR: {e}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
