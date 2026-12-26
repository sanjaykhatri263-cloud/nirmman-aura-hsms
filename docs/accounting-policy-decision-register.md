# Accounting policy decision register

This register is a controlled hand-off between product implementation and the society's founder/appointed chartered accountant (CA). It records decisions that must be explicit before operational source events are mapped to general-ledger journals. It intentionally contains no recommended accounting treatment, rates, opening balances or account assignments.

## Approval rule

For each decision below, retain:
- the exact question and approved answer;
- the decision owner and CA reviewer;
- the supporting society records, agreement/by-law references and applicable professional/statutory advice;
- effective date and financial periods covered;
- the source workflows affected;
- acceptance examples and expected debit/credit treatment;
- a dated approval record.

A blank or disputed item is a blocker. Do not infer a policy from existing code, historical practice, a bill label or a balanced journal. Existing application calculations remain unchanged until their own policy and legal status are confirmed.

## Decision register

| ID | Decision required | Evidence to bring to review | Blocks |
|---|---|---|---|
| AP-01 | Accounting basis (cash/accrual or any approved hybrid) and reporting framework | CA advice, society registration/by-laws, reporting obligations | All source-event mappings and financial statements |
| AP-02 | Financial-year boundaries, accounting-period granularity, close authority and exceptional reopening process | Society financial year, committee resolutions, audit process | Period close and year-end |
| AP-03 | Chart of accounts, numbering, hierarchy, control accounts and account ownership | Existing bank accounts, member/vendor registers, prior audited statements | All journal mappings |
| AP-04 | Treatment of maintenance billing, income recognition, arrears, concessions and billing corrections | Approved budgets/rates, invoices, prior audited treatment, governing documents | Bill and receivable postings |
| AP-05 | Receipt allocation, unapplied receipts, member advances, refunds and bounced instruments | Receipt register, bank credits/returns, allocation rules and approval records | Receipt, advance and refund postings |
| AP-06 | Deposit, corpus, entrance fee, security deposit, sinking/reserve and other fund classification | Deposit register, member receipts, resolutions, by-laws and bank evidence | Deposit and fund postings |
| AP-07 | Vendor invoice, expense recognition, advances, retention, credit notes and payment treatment | Purchase orders, invoices, work completion, vouchers, payment proofs | Payables, expense and vendor settlement postings |
| AP-08 | Bank interest, charges, transfers, cash handling and reconciliation differences | Bank statements, cash records, bank mandates and reconciliation policy | Bank/cash book and reconciliation postings |
| AP-09 | GST applicability, taxability, input credit and return/settlement treatment | CA/tax advice, registration status, invoices and filed returns | GST-related journal mappings |
| AP-10 | TDS applicability, deduction timing, rates, deposits, returns and corrections | CA/tax advice, vendor PAN/status evidence, challans and returns | TDS-related journal mappings |
| AP-11 | Interest on member arrears: authority, rate, day-count, recognition, waiver and reversal | Governing documents, resolutions, legal/CA advice, approved calculation policy | Interest income and member-interest postings |
| AP-12 | Depreciation, fixed assets, capitalisation threshold, disposals and impairment | Asset register, invoices, useful-life advice and prior audited schedules | Fixed-asset and depreciation postings |
| AP-13 | Opening trial balance and member/vendor/bank control totals | Signed audited closing statements, bank confirmations, flat-wise ledgers, vendor schedules and evidence references | Live opening balances and go-live |
| AP-14 | Waivers, write-offs, bounced receipts, disputed invoices, corrections and fraud/error response | Delegation matrix, committee resolutions, audit requirements and documented examples | Exception and reversal workflows |
| AP-15 | Financial statement formats, schedules, audit trail and export authority | CA-approved reporting templates and auditor requirements | Financial statements and controlled exports |
| AP-16 | Draft journal disposition, abandonment and reversal reservation: who may cancel a draft, what immutable audit evidence is required, when a reversal reservation is released, and how unresolved drafts affect period close | Committee-approved control procedure, delegated authority, auditor/CA advice and worked synthetic examples | Draft lifecycle, reversal recovery and period close |
| AP-17 | Ledger authority matrix: who may create accounts/periods/drafts, independently post, lock periods, create reversals and read/export ledgers; authenticated actor derivation and service-level authorization | Founder-approved role/permission matrix, committee delegation, independent security review | Any authenticated ledger route or operational source posting |

## Source-event mapping sign-off

After the relevant policies are approved, create a separate versioned mapping specification for each source family:

1. Member bills and bill adjustments.
2. Receipts, allocations, unapplied amounts and advances.
3. Deposits and refunds.
4. Vendor invoices, vouchers, advances and settlements.
5. Bank statement credits/debits, transfers, charges and interest.
6. GST and TDS events.
7. Interest, waivers, write-offs and reversals.
8. Opening balances and year-end transfers.

Each mapping specification must identify the triggering source event, idempotency key, evidence references, required approvals, exact journal lines, posting date rule, correction/reversal path, reconciliation control total and synthetic test cases. The mapping must be created in the same database transaction as its source event or use a durable outbox/idempotency design that prevents phantom or duplicate postings.

## Current implementation boundary

The ledger foundation supports explicit account masters, accounting periods, draft journals, balanced integer-paise INR lines, maker-checker posting, immutable posted journals, reversal drafts and a posted-only trial balance. It does not yet integrate the source families above. This register is a planning and approval control, not an accounting opinion or statutory compliance statement.
