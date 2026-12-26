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


## Provider adapter contract (design-only; no gateway selected)

A gateway adapter must implement this narrow server-side boundary. The domain layer must not import a provider SDK or accept provider-shaped browser input.

- `createCheckoutOrder({ intent, merchantConfig, idempotencyKey })` creates an order using the exact immutable INR amount and server-generated order reference. It returns only the provider order reference and the provider-hosted checkout URL/token required by the browser. It must not create a payment, receipt, allocation or balance change.
- `verifyWebhook({ rawBody, headers, merchantConfig, receivedAt })` verifies the provider's documented signature over the exact raw request bytes, timestamp/replay rules, merchant/account identity and event type. It returns a normalized, typed event only after every check passes. No generic HMAC format may be assumed to match a provider.
- `fetchPaymentStatus({ providerOrderId, merchantConfig })` is an optional server-to-server recovery path for delayed or ambiguous callbacks. It must authenticate to the provider and return the same normalized event shape; it must never trust a browser return URL or client-supplied transaction status.
- `normalizeProviderEvent(...)` maps only documented provider states. Unknown states, refunds, chargebacks, reversals, partial captures, fee adjustments and settlement discrepancies must be preserved as explicit exceptions, never coerced to `SUCCESS`.

Normalized event contract:
- `provider`, `merchantAccountRef`, `eventId`, `providerOrderId`, `providerTransactionId`, `amountPaise`, `currency`, `status`, `providerOccurredAt`, and a non-sensitive verification/audit reference.
- All identifiers are bounded strings; amount is a positive safe integer in paise; currency is exactly INR; status is a closed enum.
- The server binds the event to the stored intent's provider, merchant account, order, owner, flat, bills, amount and currency. Client input cannot override any of these values.
- Persisted event IDs and transaction IDs require database uniqueness constraints and an atomic claim/settlement transaction. The in-memory `WeakSet` in the current pure helper is not a substitute.
- Webhook handling must be safe under duplicate, concurrent, delayed, out-of-order and retried delivery. A failed/expired intent cannot silently become paid; a late verified success is quarantined for reconciliation.
- Secrets are read only from server-side secret storage, never committed, rendered, logged or returned to the browser. Logs contain correlation IDs and safe outcomes, not raw payloads, signatures or credentials.

This contract is provider-neutral. Implementation must be checked against the selected provider's current official API and webhook documentation, sandbox-tested, independently reviewed and approved before any credentials or persistent settlement integration are introduced.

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


## Durable persistence and atomic settlement proposal (design-only; no migration)

This section is a proposed implementation boundary for a future reviewed migration. It is not a schema change, an accounting-policy decision, or authority to enable payment processing.

### Proposed persistence responsibilities

Use separate durable records rather than overloading the existing office-entered `payments` table:

1. **Payment intent** — immutable checkout snapshot and lifecycle. Candidate fields: internal ID; opaque intent reference; authenticated user and flat IDs; serialized, canonical bill-ID snapshot (or child rows); amount in paise; INR currency; provider and merchant-account reference; unique provider order reference; unique idempotency key scoped to the authenticated owner/session; expiry; state; created/updated timestamps; and an audit correlation reference. Enforce positive amount, INR, and valid state transitions in application logic and database constraints where practical. Never persist card/UPI PIN/OTP credentials.
2. **Provider event inbox** — one row per verified or quarantined delivery, including provider, merchant account, provider event ID, provider order/transaction references, normalized event type/status, amount/currency, provider occurrence time, received time, safe payload digest, verification result, processing state, and a non-sensitive diagnostic code. Store no raw secret-bearing payload or signature. Unique key: `(provider, merchant_account_ref, provider_event_id)`.
3. **Provider transaction mapping** — durable link from one provider transaction to at most one internal intent and one cleared payment. Unique key: `(provider, merchant_account_ref, provider_transaction_id)`; also enforce uniqueness of the provider order within its provider/merchant scope. Keep this separate from user-entered payment references, which are not gateway proof.
4. **Reconciliation exceptions** — append-only or status-transition-audited records for late success, amount/currency mismatch, conflicting transaction, refund, chargeback, fee, settlement/bank mismatch, unknown provider status, or an event whose intent is missing/expired/failed. Exceptions must not create a cleared payment or receipt automatically.

A verified delivery should be durably claimed before it is acknowledged to the provider. A repeated event with the same provider/merchant/event ID and same canonical digest is an idempotent duplicate. The same key with a different digest or transaction identity is a security/reconciliation conflict, not a harmless retry.

### Atomic confirmation boundary

The future settlement service should execute one database transaction (SQLite `BEGIN IMMEDIATE`, consistent with the repository's transaction helper) for the final application step:

1. Load the persisted intent and verify its current state, expiry, provider, merchant account, order reference, authenticated owner/flat binding, bill snapshot, exact amount and INR currency. Re-read all authoritative values from the database; never use browser-supplied flat, amount, bill list or success status.
2. Insert/claim the provider transaction mapping under its unique provider/merchant/transaction key. If another intent already owns that transaction, roll back and create/retain a reconciliation exception through a separate safe transaction.
3. If the intent is already confirmed by the same provider transaction, return the previously recorded payment/receipt result without allocating again. If confirmed by a different transaction, do not overwrite it.
4. For a first valid confirmation, call the existing cleared-payment operation only inside this outer transaction, after the verified provider event and stored intent have passed every check. The current `recordPayment()` function itself uses the repository transaction helper, so its nested savepoint can participate in the outer transaction. It creates the cleared payment, receipt counter entry, FIFO allocations/bill updates and audit event together.
5. Insert the provider-transaction-to-payment link; mark the intent CONFIRMED; mark the inbox event APPLIED; append the settlement audit evidence. Commit all of these together. Any error must roll back the payment, receipt counter, allocations, intent transition, event application and transaction mapping together.

The existing helper currently accepts office-entered payment data and has no gateway transaction uniqueness parameter. A future implementation must add a narrow internal settlement entry point or equivalent guarded wrapper so only the verified server-side settlement service can invoke this path. It must not expose a route that lets a member or browser call `recordPayment()` directly.

### Duplicate, concurrent and out-of-order delivery

- **Same event delivered repeatedly:** the unique inbox key makes later deliveries return the already recorded outcome; do not reapply.
- **Two different events for the same provider transaction:** transaction uniqueness permits only one application. The loser becomes a conflict/duplicate exception and cannot create a second receipt.
- **Concurrent success callbacks:** the write transaction serializes the decision; the second transaction observes CONFIRMED and returns the same receipt only if the provider transaction matches.
- **Success after local FAILED/EXPIRED:** do not reopen the intent or create a receipt. Record a late-settlement exception for an authorised reconciliation decision; any eventual accounting treatment needs a separately approved workflow.
- **Failure after CONFIRMED:** never downgrade a confirmed payment. Record the contradictory event as an exception.
- **Unknown/refund/chargeback/partial-capture event:** preserve and quarantine it; do not coerce it into ordinary success or silently reverse a cleared payment.
- **Process crash:** because the event claim, transaction mapping, payment, allocations, receipt and intent state share durable database transactions, a crash before commit leaves none of the application effects; a crash after commit is safe to retry by unique keys.

### Receipt date and amount policy remains unresolved

The provider's event occurrence time, provider settlement time, bank credit date and society's legally/accountingly recognised receipt date may differ. The software must not choose among them. Before live settlement, the committee and CA must approve the receipt-date rule, fee treatment, partial-capture/refund handling, settlement account reconciliation, and whether provider fees are separately recorded. Store source timestamps distinctly so a later approved policy can be applied transparently.

### Required migration and verification plan (approval-gated)

Before writing any migration, prepare a reviewed migration plan with: backup and restore test; forward and rollback strategy; schema-version compatibility; foreign-key and unique-index checks; concurrency/retry tests; transaction rollback tests proving no orphan receipt/counter/allocation; duplicate and conflicting event tests across process restarts; legacy payment compatibility; and a read-only reconciliation report. Test only against synthetic fixtures until explicit founder approval for a real-data migration and pilot.

**No migration or persistence code is included in this change.** Provider choice, merchant onboarding, fees, receipt/accounting policy, credentials, live payment, production enablement and real-member data remain explicit approval gates.
