# ClearBlock — Flat-owner maintenance payment journey

**Status:** design and synthetic UX first; live gateway explicitly gated.

## Owner experience

1. The signed-in member opens **My account → Pay maintenance**.
2. The page shows the member's own wing/flat, statement date, outstanding amount, overdue amount, advance credit and the bill periods included.
3. The member may choose **Pay full outstanding** or enter a partial amount. The server derives the flat and eligible bills from the authenticated session; it never trusts a client-supplied flat ID or outstanding balance.
4. A review step repeats the flat, amount, currency (INR), bill references and any disclosed provider/convenience fee before the member continues.
5. The checkout returns a clear state: **Pending**, **Confirmed**, **Failed**, or **Expired**. Pending is not paid. The owner can revisit payment history and retry a failed/expired attempt without duplicating an earlier intent.
6. A final receipt appears only after verified settlement. It includes the receipt number, paid amount, date, provider reference and allocation to bills.

## First implementation slice — safe synthetic preview

- Use fabricated member/bill data only in the public static demo.
- Make the simulation unmistakable: “Demo only — no money will be collected”.
- Exercise full and partial amount selection, review, pending, success, failure and expiry states.
- The demo must not call a gateway, create a real payment, alter a bill, write to the society database or generate a receipt.
- Keep a separate test suite for the simulated flow. Never describe the simulation as a working payment integration.

## Payment intent contract

A future server-side intent should store:
- Opaque internal ID and unique provider order ID.
- Authenticated user ID and flat ID derived server-side.
- Snapshot of bill IDs / periods to be settled.
- Positive integer `amount_paise`, currency `INR`, and any separately disclosed fee.
- Provider name, idempotency key, expiry, status, timestamps and audit linkage.
- Provider transaction ID after confirmation, protected by a unique constraint.

Do not store card numbers, CVV, UPI PIN, OTP, banking passwords, payment app credentials, or unnecessary raw provider payloads. Logs must redact tokens and personal/payment data.

## State machine

`CREATED → PENDING → CONFIRMED`

Alternative terminal paths: `PENDING → FAILED`, `PENDING → EXPIRED`. A late provider success after local expiry must be reconciled as an exception, not silently discarded or applied twice. Refund/chargeback is a separate audited workflow; never rewrite a confirmed payment as if it never happened.

Only a verified server-to-server provider status or signed webhook can confirm settlement. Validate signature, timestamp, replay window, provider order, transaction ID, exact amount, currency, merchant account and expected status. Enforce idempotency at both provider-event and payment-application layers. The provider return URL is informational only. The current pure intent helper also brands snapshots and transitions in-process with a `WeakSet`, so caller-created frozen objects cannot impersonate trusted intents. This is process-local integrity only; it is not durable persistence or replay protection across restarts.

## Accounting and receipt invariants

- Pending / failed / expired intents do not create rows in `payments`, `allocations`, or `deposits`; they do not reduce outstanding balances and do not consume receipt numbers.
- A confirmed settlement creates exactly one cleared payment and one receipt in a single database transaction, then allocates using the approved allocation rule.
- Duplicate callbacks, retries, concurrent webhook delivery and out-of-order events must never create a second payment or receipt.
- All calculations remain integer paise. The server compares provider amount/currency with the immutable intent snapshot.
- Reconciliation must show provider settlements, bank credits, fees, refunds and unmatched exceptions separately.

## Tests required before any live pilot

- Full and partial payment amount validation; zero, negative, over-balance and unsafe integer rejection.
- Member cannot create or inspect an intent for another flat.
- Pending, failure, expiry and provider outage leave dues and receipts unchanged.
- Invalid signature, replay, wrong merchant, wrong order, wrong flat, amount/currency mismatch are rejected and audited safely.
- Duplicate and concurrent callbacks produce one cleared payment, one receipt and one allocation set.
- Late success, refund, chargeback, fee and bank-settlement mismatch remain explicit reconciliation exceptions.
- No secrets or raw sensitive provider payloads appear in logs, exports, or public demo output.

## Approval gates

Before connecting a real gateway: founder approval of provider and fee model; society/committee authorisation and merchant KYC; CA review of receipts, payment date, fees, refunds, chargebacks and accounting treatment; privacy/security review; provider sandbox evidence; restore and reconciliation drill; explicit approval of live credentials and production enablement. No such approval is implied by the synthetic UX request.

## Existing-ledger integration boundary (source audit, 26 Dec 2026)

The current ledger API must not be called when an owner merely starts checkout or returns from a gateway:

- `recordPayment()` in `src/payments.js` inserts a payment with status `CLEARED`, allocates a receipt number immediately, and calls FIFO bill allocation inside its transaction.
- The `payments` table in `src/db.js` permits only `CLEARED` and `BOUNCED`; it has no pending gateway state, provider order/transaction uniqueness, or webhook event ledger.
- Therefore a pending intent must remain outside the cleared-payment/receipt/allocation tables. A browser redirect, owner screenshot, client-side success state, or unverified callback must never call `recordPayment()`.
- A future settlement integration needs a reviewed persistence design that atomically claims a provider event/transaction, verifies the stored intent and owner/flat/bill snapshot, creates exactly one cleared payment and FIFO allocation, and records the reconciliation/audit evidence. Unique constraints and transaction rollback must make retries safe across process restarts, not just within one JavaScript process.
- Adding these persistence tables/constraints or changing existing payment status semantics requires a separately reviewed schema migration. It is deliberately not included in this provider-neutral slice.

This is a source-code boundary finding, not an approval of the existing accounting policy or a statement that live payment integration is ready.
