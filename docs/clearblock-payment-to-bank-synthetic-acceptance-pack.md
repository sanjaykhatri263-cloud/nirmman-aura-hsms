# ClearBlock payment-to-bank lifecycle — synthetic acceptance pack

**Status:** Acceptance specification only · **Date:** 27 December 2026  
**Environment:** Synthetic records only · **No live gateway or money movement authorised**

## 1. Outcome

Prove that one payment can be followed from resident intent through provider confirmation, receipt, allocation, bank settlement, reconciliation and exception handling—with no duplicate receipt, false success, hidden mismatch or unauthorised state change.

The current application has an office-entered receipt path: `recordPayment()` writes a payment as `CLEARED`, allocates maintenance money FIFO and creates a receipt. That is not a provider-verified checkout. The bank workbench separately imports statement CSV, matches exact-amount credits to cleared receipts and exact-amount debits to approved vouchers, and supports statement-period arithmetic and independent review. These are distinct stages and must remain distinct.

A provider-neutral payment-intent implementation is under separate engineering review. This pack defines acceptance outcomes; it does not assert that production gateway integration exists.

## 2. Canonical lifecycle to prove

| Stage | Expected state / evidence | Must not happen |
|---|---|---|
| Intent created | Immutable intent ID, society, flat/member scope, purpose, amount in paise, INR currency, provider/account configuration version, expiry and idempotency key | No receipt, bill allocation or cleared payment |
| Checkout initiated | Provider order/reference bound to the exact intent and amount | No client-controlled amount or flat reassignment |
| Provider event received | Raw event reference, signature verification result, timestamp, provider account, order/intent identity | No trust in browser redirect or unsigned callback |
| Event accepted | Exact provider, account, order, amount, currency and intent match; replay/idempotency check passes | No success on partial, stale, mismatched or replayed event |
| Payment confirmed | A single immutable confirmation record with provider transaction reference | No receipt before verified success |
| Receipt recorded | One receipt linked to one confirmed payment; receipt number unique | Retry cannot create another receipt |
| Allocation | Maintenance receipt allocated by approved deterministic rule; remainder visible as advance; deposits remain separate | Allocation cannot create a second receipt or silently consume a deposit |
| Settlement imported | Provider settlement report / bank statement evidence and settlement batch identity | Provider success is not treated as bank settlement |
| Bank matched | One-to-one match to the correct bank credit, with amount/fee/net differences explicitly represented | No fuzzy or description-only auto-match |
| Reconciled / exception | Reviewer, date, evidence, unresolved difference and disposition retained | No silent clearing of unmatched or short/over settlement |

**Important:** whether a verified provider payment may create the existing `CLEARED` receipt, and at what point, is a design/policy decision that must be explicitly reviewed. The existing office-recorded receipt route must not be reused blindly as a checkout callback handler.

## 3. Synthetic scenario set

Use synthetic society, member, bill, bank account, provider, order and statement data. Each test records expected state before/after, audit events, receipt count, allocation totals, settlement totals and reviewer-visible exceptions.

| ID | Scenario | Expected result |
|---|---|---|
| PAY-01 | Valid exact-amount INR success event | One confirmed payment; one receipt at the approved transition; expected allocation |
| PAY-02 | Same callback delivered repeatedly | Idempotent response; no second payment, receipt or allocation |
| PAY-03 | Browser returns success but provider event absent | Intent remains pending; no receipt |
| PAY-04 | Invalid signature / unknown key | Rejected and auditable; no financial mutation |
| PAY-05 | Correct signature but wrong provider account | Rejected; no financial mutation |
| PAY-06 | Correct order but amount differs by one paisa | Rejected or quarantined; no receipt |
| PAY-07 | Currency mismatch | Rejected; no INR receipt |
| PAY-08 | Intent expired before event | Quarantined/review path; no automatic receipt |
| PAY-09 | Callback arrives before checkout response | Correctly correlated by immutable provider order reference |
| PAY-10 | Two concurrent duplicate callbacks | Exactly one accepted transition under database uniqueness/transaction controls |
| PAY-11 | Same provider transaction reference reused across intents | Duplicate/replay rejected |
| PAY-12 | Resident retries after timeout | Same intent/order or a safe new intent according to explicit expiry rules; never two successful receipts for one charge |
| PAY-13 | Payment exceeds current bill | Receipt amount preserved; only approved allocation; excess shown as advance |
| PAY-14 | Deposit payment | Deposit remains separate from maintenance allocation |
| PAY-15 | Provider success followed by delayed settlement | Payment remains confirmed but settlement outstanding |
| PAY-16 | Settlement net differs due to provider fee | Gross, fee, net and bank evidence separately visible; no invented balancing entry |
| PAY-17 | Partial settlement / split settlement | Linked settlement components; remaining amount visible |
| PAY-18 | Bank credit matches amount but wrong reference | Candidate only; human review required unless a strong verified identifier exists |
| PAY-19 | Bank line imported twice | Duplicate fingerprint blocks duplicate line |
| PAY-20 | Statement period arithmetic does not balance | Period cannot pass independent review |
| PAY-21 | Maker attempts own period review | Denied; no review event |
| PAY-22 | Refund requested but not executed | Request/approval visible; original payment remains historically intact |
| PAY-23 | Provider refund confirmed | Separate linked refund event; bank debit/settlement evidence remains independently reconciled |
| PAY-24 | Chargeback / payment reversal | Dispute state and evidence retained; original receipt not deleted; member balance correction follows approved policy |
| PAY-25 | Provider outage / callback unavailable | Pending state, safe retry/reconciliation queue; no false success |
| PAY-26 | Unknown webhook event type | Safely ignored/quarantined and logged; no state mutation |
| PAY-27 | Out-of-order success then pending event | State cannot regress from confirmed to pending |
| PAY-28 | Provider account key rotation | Versioned key validation; old key acceptance follows controlled overlap policy |
| PAY-29 | User belongs to another flat/society | Server scope rejects; no cross-community intent or statement access |
| PAY-30 | Settlement cannot be linked to a single intent | Exception queue with totals and evidence; no guessed allocation |

## 4. Required invariants

- Money is represented as integer minor units; no floating-point arithmetic.
- Every intent is scoped to the authenticated society and member/flat relationship server-side.
- The amount, currency, purpose, provider and account snapshot cannot be changed by a browser after intent creation.
- Callback verification includes signature, timestamp/replay window and provider-account identity as appropriate to the provider contract.
- Idempotency is enforced in persistent storage, not only process memory.
- A successful transition is atomic; partial writes cannot leave a receipt without its confirmed payment lineage.
- Provider event identity, intent identity and transaction identity are unique under the approved provider contract.
- Retries and concurrent deliveries cannot duplicate payment, receipt, allocation or settlement records.
- A provider success, receipt, settlement and bank match are separate facts with separate timestamps and evidence.
- Refunds, chargebacks, reversals and disputes append linked events; they do not erase history.
- Every exception has an owner, status, reason, evidence and next action.
- No webhook handler can invoke an unrestricted administrative action or bypass maker/checker.
- External notification and live provider activation remain disabled until separately approved.

## 5. Operational views required for acceptance

1. **Resident:** pending / confirmed / failed / expired status; clear next action; downloadable receipt only after the approved receipt event.
2. **Treasurer:** intents awaiting provider confirmation; confirmed but unsettled; settlement batches; unmatched bank lines; fees/differences; refunds/chargebacks.
3. **Reviewer:** source evidence, provider event verification, maker/checker identity, statement period and exception history.
4. **Support:** safe lookup by intent, receipt, provider reference and masked member reference—without exposing credentials or full bank data.

## 6. Evidence bundle for each run

- Synthetic dataset seed and scenario ID.
- Build commit and environment identifier.
- Request/event payload with secrets and personal data removed.
- Signature-verification outcome and provider-account identity (never secret key).
- State-transition timeline and audit trail.
- Before/after counts for intents, payments, receipts, allocations and statement lines.
- Duplicate/replay/concurrency evidence.
- Bank statement and settlement reconciliation totals.
- Screenshots or machine-readable test output.
- Independent reviewer and unresolved defects.

## 7. Release gates

**Synthetic engineering gate:** automated scenario tests and concurrency tests pass; no real member/bank/provider credentials.

**Independent review gate:** security review of callback verification, tenancy, replay protection, idempotency, persistence constraints, refund/chargeback lifecycle and audit evidence.

**Provider selection gate:** compare providers, fees, settlement schedules, refunds, disputes, supported payment modes, data residency, contract terms and operational support. No provider is selected by this specification.

**Production gate:** requires separate explicit founder approval, reviewed migration/constraints, provider contract and credentials, customer/committee authorisation, operational runbook, monitoring, support and rollback plan. This document grants none of these approvals.

## 8. Current boundary

This is a synthetic acceptance pack. It changes no application code, database schema, payment provider, credentials, receipt, bank record, member data or production configuration. It does not claim that these scenarios have been executed.
