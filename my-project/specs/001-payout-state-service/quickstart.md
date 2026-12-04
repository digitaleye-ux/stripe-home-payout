# Quickstart: Payout State Service

A run-and-validate guide. Implementation detail lives in `tasks.md` and the source; this file shows how to prove the feature works end to end for Maria's four cases.

## Prerequisites

- Node 20+ and the Dashboard Web Next.js app (App Router, TypeScript)
- `npm install` (brings in `next`, `ajv`, `ajv-formats`, `zod`, `vitest`)
- The response contract at `specs/001-payout-state-service/contracts/payout-state-response.schema.json`
- The state doc at `docs/payout-states.md` (seeded from `Payout state list.md`)
- The four case fixtures under `fixtures/` (produced in Stripe test mode; see `recreate_payout_cases.py`)

## What each case must return

| Case (fixture) | `state` | Shape of the response |
|---|---|---|
| `case_negative_after_refund` | `negative_after_refund` | `available_balance < 0`; all next-payout fields null; message names the refund and says payouts resume once positive |
| `case_payout_scheduled` | `payout_scheduled` | `available_balance >= 0`; next-payout id/amount/arrival all set from the earliest-arrival pending/in_transit payout |
| `case_pending_only` | `pending_only` | `available_balance == 0`, `pending_balance > 0`, next-payout fields null, `pending_available_on` set (from `available_on`) |
| `case_no_payout` | `no_payout` | `available_balance >= 0`, `pending_balance == 0`, all next-payout fields and `pending_available_on` null |

Figures (dollar amounts and dates) must match the running balances and payout rows in each fixture exactly; see `data-model.md` for the derivation rules and `spec.md` for the message wording.

## Run the app and call the route

```bash
npm run dev
# with the payout_scheduled fixture loaded for Maria's account:
curl -s http://localhost:3000/api/payout-state/acct_test_maria_bakery | jq
```

Expected: a JSON object with `"state": "payout_scheduled"`, a non-null `next_payout_id` matching `po_...`, a positive `next_payout_amount`, a `next_payout_arrival_date`, and a `message` of the form `"$<available> available · $<amount> on the way (arrives <Day, Mon D>)"` with no `{` or `}`.

## Validate a response against the contract

The Route Handler validates every response against the contract schema (ajv) before returning, so a schema-invalid response never reaches Home. To check a captured response directly:

```ts
// scripts/validate-response.ts — run with: npx tsx scripts/validate-response.ts out/case_payout_scheduled.json
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import schema from "../specs/001-payout-state-service/contracts/payout-state-response.schema.json";
import resp from "../out/case_payout_scheduled.json";

const ajv = addFormats(new Ajv2020({ allErrors: true }));
const validate = ajv.compile(schema);
if (!validate(resp)) throw new Error(JSON.stringify(validate.errors, null, 2));
console.log("valid");
```

Expected: `valid`. The validator also enforces the conditional rules: next-payout fields all-null-or-all-set, `pending_available_on` null exactly when `pending_balance` is 0, and the per-state balance and next-payout constraints.

## Run the test suite

```bash
npx vitest run
```

Expected outcomes:

- `tests/integration/four-cases.test.ts`: each fixture resolves to its one expected state with exact figures (SC-001, SC-004).
- `tests/contract/response-schema.test.ts`: every produced response validates against the contract schema (SC-002).
- `tests/unit/states.test.ts`: order of checks and first-match-wins hold; a refund-driven negative with a canceled payout resolves to `negative_after_refund` even when other fields could read as another state.
- `tests/unit/ledger.test.ts`: balances come from the latest row by `created_at` with the id tie-break; a mixed-account dataset is rejected.
- `tests/unit/messages.test.ts`: no `{placeholders}` remain; cents format as `$1,250.00` / `-$1,874.55`.

The Dashboard Web Playwright suite (owned by Lena Fischer) runs separately and validates the live route response against the same schema.

## Determinism check

```bash
curl -s http://localhost:3000/api/payout-state/acct_test_maria_bakery > a.json   # case_pending_only loaded
curl -s http://localhost:3000/api/payout-state/acct_test_maria_bakery > b.json
diff a.json b.json && echo "deterministic"
```

Expected: no diff (SC-005).
