# Accounting source-event posting contract

**Status:** Technical design only. No source workflow is connected to the general ledger by this document. No account mapping or accounting treatment is approved here.

## Purpose

Connect existing society workflows to the persistent double-entry ledger without duplicate postings, half-completed transactions, hidden failures or guessed accounting treatment. Operational records remain authoritative source documents; posted journals become the authoritative general-ledger record.

## 1. Source event envelope

The first implementation slice is the side-effect-free `buildAccountingSourceEvent` helper in `src/accounting-events.js`. It validates stable event identifiers, effective dates, actor IDs, evidence references and JSON-safe payloads; it canonicalises payload keys, computes a SHA-256 payload hash, and freezes the returned envelope. Synthetic coverage lives in `tests/accounting-events.test.js`. This helper deliberately does not persist, approve, enqueue, map or post events. Database/outbox atomicity remains a separate reviewed implementation step.

Each financially relevant state transition emits an immutable event with:

- event_id: database-generated stable ID.
- event_key: globally unique idempotency key.
- source_type and source_id: originating table/domain and primary key.
- event_kind: exact transition, e.g. BILL_ISSUED, RECEIPT_CLEARED, RECEIPT_BOUNCED, DEPOSIT_RECEIVED, VOUCHER_APPROVED, VOUCHER_PAID, BANK_LINE_RECONCILED.
- event_version: schema version for the event payload.
- occurred_on: business-effective ISO date; separate from recorded timestamp.
- recorded_at, actor_id, correlation_id.
- approval_reference: required approval ID/state where the source workflow requires approval.
- evidence_references: immutable document IDs/checksums, not free-text-only evidence.
- payload_json and payload_hash: canonical, validated snapshot of event facts needed by a mapping. Never include credentials or unnecessary personal data.
- mapping_code and mapping_version: exact approved mapping used, if any.
- posting_status: AWAITING_POLICY, READY, POSTED, HELD, REVERSED or SUPERSEDED.
- journal_entry_id, processed_at, failure_code and safe diagnostic metadata.

Event keys must be deterministic for the business transition, not based on a retry timestamp. Example shape: PAYMENT:<id>:CLEARED:v1. Reversal/bounce is a new event, not mutation of the original event.

## 2. Atomicity and idempotency

- Insert the source event in the same database transaction as the source state transition. If the source transaction rolls back, the event must not exist.
- A processor claims one READY event using a write-serialised transaction (BEGIN IMMEDIATE or equivalent).
- Mapping validation, journal draft creation, checker/approval checks, journal posting and event-to-journal link must commit atomically.
- The unique event_key prevents duplicate source events. A unique journal reference to the event prevents duplicate journals.
- A retry after an uncertain response must return the existing journal/result, not create another journal.
- A failed posting transaction must leave neither a partial journal nor a POSTED event.
- If policy or evidence is missing, the event becomes HELD/AWAITING_POLICY with a reason and owner; it is not silently dropped or posted to a guessed suspense account.
- Recovery is a controlled replay of the same event and mapping version, with a new attempt record; never edit the original event payload.

## 3. Mapping registry

A mapping is data and reviewed code, not an arbitrary user-entered debit/credit pair.

Each mapping version must store:

- stable mapping code, source type and event kind;
- supported event payload version(s);
- approved effective dates and society scope;
- required source status, approval and evidence;
- CA-reviewed policy decision IDs and supporting references;
- deterministic line-generation specification and rounding rule;
- maker, reviewer, approval date and status (DRAFT, UNDER_REVIEW, APPROVED, RETIRED);
- test fixture IDs, expected journals and regression-suite version;
- supersedes/superseded-by references.

Only APPROVED mappings can post. A mapping change creates a new version and does not rewrite historical journals. If an event date falls outside an approved mapping's effective period, it is held for review. Never infer an account code from a label or use a catch-all suspense account to make the trial balance appear complete.

## 4. Initial source families (not yet approved for posting)

| Source family | Event candidates | Existing workflow facts to snapshot | Policy/evidence gate |
|---|---|---|---|
| Billing | BILL_ISSUED, BILL_VOIDED, BILL_ADJUSTED | Bill ID/version, flat, charge lines, dates, gross/tax components, approval | Recognition basis, income/receivable mapping, tax treatment, void/credit-note policy |
| Receipts | RECEIPT_CLEARED, RECEIPT_BOUNCED, RECEIPT_REFUNDED, RECEIPT_ALLOCATED | Receipt ID, flat, amount, mode, bank reference, allocation IDs and status | Cash/bank timing, advance treatment, bounced/returned payment and allocation corrections |
| Deposits/funds | DEPOSIT_RECEIVED, DEPOSIT_REFUNDED, FUND_TRANSFER_APPROVED | Deposit kind, member, amount, source receipt, approval, fund designation | Liability vs fund classification, restriction, refund and transfer authority |
| Vendor procurement | INVOICE_VERIFIED, VOUCHER_APPROVED, VOUCHER_REJECTED, VENDOR_PAYMENT_CLEARED | PO, delivery acceptance, invoice, voucher, deductions, payment evidence | Expense/capitalisation, payable timing, GST input credit, TDS, retention and payment treatment |
| Bank | BANK_LINE_IMPORTED, BANK_LINE_MATCHED, BANK_CHARGE_CONFIRMED, BANK_INTEREST_CONFIRMED | Statement batch/line, account, date, debit/credit, reference, match and reviewer | Bank-book recognition and distinction between matching evidence and accounting event |
| Tax | TAX_DEDUCTED, TAX_DEPOSITED, TAX_RETURN_FILED, TAX_CREDIT_CONFIRMED | Source transaction, tax type, counterparty classification, challan/return evidence | Applicable law, rate, timing, tax credit and return treatment |
| Interest/adjustments | INTEREST_ASSESSED, INTEREST_WAIVED, WRITE_OFF_APPROVED | Calculation version, member, period, principal, rate, approval and reversal link | Registered bye-law/resolution authority, recognition and waiver policy |
| Opening balances | OPENING_BALANCE_APPROVED | Approved member/vendor/bank/fund schedules, evidence and control totals | Signed closing statements, CA approval, migration cut-off and balancing policy |

A bank statement match is evidence of settlement, not automatically a second expense or receipt. Purchase order, accepted delivery, invoice, voucher and bank payment are stages of one underlying procurement chain and must never be summed as five separate expenses.

## 5. Control-account reconciliation contract

For each reporting cutoff, generate a reconciliation record with:

- source population criteria and cutoff;
- subledger opening, movement and closing;
- posted journal opening, debit, credit and closing;
- variance by account and source record;
- unmatched/unmapped/held event counts and amounts;
- stale-item ageing and named owner;
- preparer, independent reviewer, timestamps and sign-off note;
- report query/version and export checksum.

Required initial reconciliations: member receivable/advance, deposits, vendor payable, each bank/cash account, tax control accounts, fixed assets and restricted funds. No report may call a control account reconciled if its source population is incomplete or contains unexplained differences.

## 6. Failure and exception taxonomy

- MISSING_POLICY: no approved mapping or unresolved policy decision.
- MISSING_EVIDENCE: required invoice/receipt/approval/statement is absent.
- SOURCE_NOT_APPROVED: source workflow has not reached required approved state.
- PERIOD_CLOSED: effective date is outside an open posting period.
- DUPLICATE_EVENT: event key already exists; return prior outcome.
- INVALID_PAYLOAD: source facts fail schema/amount/date checks.
- ACCOUNT_INACTIVE: mapped account is not active/effective.
- CONTROL_ACCOUNT_VARIANCE: subledger does not reconcile.
- POSTING_CONFLICT: concurrency/transaction conflict; retry safely.
- REVIEW_REQUIRED: source facts conflict or need professional decision.

Every held event must be visible in the finance command centre with amount, source link, reason, age, owner and next action. No automatic discard, silent retry loop or fabricated balancing entry.

## 7. Required tests before each source family is enabled

1. Approved synthetic happy path creates the exact expected balanced journal.
2. Unapproved mapping, missing evidence or pending source approval creates no journal and a visible held event.
3. Duplicate delivery/retry produces one source event and one journal.
4. Concurrent processors cannot double-post.
5. Crash/failure at each boundary leaves no partial source/journal state.
6. Source reversal/bounce creates a linked reversal/correction; original source and posted journal remain immutable.
7. Backdated event in a locked period is held; it is not posted into another period without approved policy.
8. Control-account reconciliation equals the source subledger at the same cutoff.
9. Actor, approval, evidence, mapping version and journal are traceable end-to-end.
10. Role tests prove that members, auditors and technical administrators cannot bypass finance approval rules.

## 8. Implementation order

1. Independently review and approve PR #216's schema and ledger invariants.
2. Add event/outbox tables and pure envelope validation, with no active source mappings.
3. Add a synthetic processor harness, failure injection and idempotency/concurrency tests.
4. Add one source family at a time only after its mapping decision is signed off.
5. Run a synthetic full-year close and reconcile all control accounts.
6. Run a parallel non-posting shadow comparison on fabricated data before any real society data migration.
7. Obtain founder approval, CA sign-off, independent security review and restore evidence before production enablement.

## 9. Non-goals

This contract does not approve a chart of accounts, choose cash/accrual basis, determine GST/TDS/interest treatment, seed society accounts, import real opening balances, enable automatic posting, initiate payments, file statutory returns or certify audit compliance.


## 8. Review gates before persistent source posting

The initial ledger review identified two controls that must not be silently decided by implementation:

- **Draft disposition and reversal reservation:** a reversal draft currently reserves its original journal through a unique reversal link, while period close refuses to proceed with unresolved drafts. The application needs an approved cancel/abandon/retry policy before changing this lifecycle; no automatic release or deletion is introduced here.
- **Authenticated actor authority:** the service layer must derive the actor from the authenticated session and enforce the approved create/post/review/close permissions. The role matrix and authority to post or lock are security decisions; do not infer them from a caller-supplied numeric actor ID or broaden officer permissions without founder approval.

Persistent outbox tables, processors and source-event mappings remain deferred until these gates and the independent ledger review findings are reconciled. The policy-neutral envelope validator is not an outbox and cannot post a journal.
