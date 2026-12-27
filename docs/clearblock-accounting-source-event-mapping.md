# ClearBlock accounting source-to-journal specification

**Status:** Design specification for CA / authorised society review  
**Prepared:** 27 December 2026  
**Branch:** `strategy/global-product-benchmark`  
**Scope:** Source-event inventory, traceability requirements and unresolved accounting decisions. This is not an approved accounting policy and does not authorise journal posting.

## 1. Purpose and safety boundary

ClearBlock already holds operational finance records: monthly bills and bill lines, member receipts and allocations, advances, deposits, interest calculations, vendor invoices, vouchers, bank statement lines and opening-balance proposals. These records support operations and reconciliation; they are not, by themselves, a complete general ledger.

The current `src/accounting-core.js` only validates a proposed INR journal draft in memory. It does not persist or post journals, classify accounts, determine recognition dates, calculate tax, or create a trial balance. The existing accounting foundation decision explicitly reserves those steps for reviewed policy and CA sign-off.

This document maps source records to **candidate journal event families**. It intentionally does not prescribe:
- debit or credit accounts, account codes, account nature or normal balances;
- whether a charge is income, contribution, fund transfer, liability, reimbursement or another classification;
- accrual versus cash recognition, cut-off dates or reversal timing;
- GST, TDS, income-tax, interest, fund, corpus, reserve or deposit treatment;
- opening balances, prior-period corrections, write-offs, waivers or refunds;
- posting authority, approval thresholds or statutory reporting treatment.

No source record should auto-post until the relevant decisions are approved, versioned and configured for the society's legal form and jurisdiction.

## 2. Source-event map

| Candidate event family | Existing source and trigger | Evidence / current control | Decisions required before any posting |
|---|---|---|---|
| Member charge / bill issued | `bills` and `bill_lines`; `generateMonthlyBills()` creates a bill per active flat and period, with charge, GST and interest lines. | Unique bill per flat and period; bill number, issue/due dates, rate-derived lines; billing run audit event. | Recognition basis and date; charge-code mapping; treatment of each fund/charge; GST classification and tax liability; treatment of voids and later adjustments. |
| Interest assessed on arrears | Interest calculation is included in a new bill; `interest_postings` links source arrears bill to target bill and records accrual interval and amount. | Source/target bill IDs, from/through dates, amount in paise; tested calculation path. | Whether and when assessed interest is recognised; income classification; waivers, disputes, reversals and prior-period treatment. |
| Member payment / receipt recorded | `payments`; `recordPayment()` creates a numbered receipt with date, mode, reference, purpose and `CLEARED` status. | Receipt number, flat, amount, mode, operator and audit event. This is office-recorded receipt entry, not independent proof of bank settlement. | Cash/bank/clearing account selection; recognition date; handling of cash, cheque, UPI and transfers; whether receipt status must be strengthened by settlement evidence. |
| Receipt allocation to bills | `allocations`; `allocatePayment()` applies maintenance receipts to oldest open bills and reduces `unallocated_paise`. | Payment ID, bill ID, amount and allocation date; allocation and bill paid totals can be reconciled. | Whether allocation is only member-subledger settlement or also a separate GL event; allocation date vs receipt date; treatment of disputed/void bills and allocation corrections. Avoid double-counting the receipt. |
| Unallocated maintenance advance | Remaining `payments.unallocated_paise` after allocation. | Visible as member advance in statement totals; payment remains linked to receipt. | Liability/credit classification, ageing, application to future bills, refundability, expiry/write-off rules and member-transfer handling. |
| Deposit / corpus / other restricted receipt | `payments` with purpose `DEPOSIT`, plus `deposits` with kind and status `HELD`. | Payment and deposit rows linked by payment ID; held/refund-pending/refunded/adjusted states. | Separate fund/liability classification by deposit kind; restrictions and permitted use; interest allocation; refund/adjustment approval and timing. Do not assume all deposit kinds are equivalent. |
| Payment reversal / bounced receipt | `reversePayment()` marks a maintenance payment `BOUNCED`, removes its allocations and reopens bill balances. | Reason, actor, audit event; approval workflow is used by the admin route. Existing comment warns later interest is not automatically recalculated. | Accounting reversal date and period; bank charges; re-assessment of interest; whether receipt reversal and bank return are separate events; treatment after period close. Preserve original receipt history. |
| Bill void / interest waiver | Approval workflow supports `BILL_VOID` and `INTEREST_WAIVER`; approval is applied by a different authorised officer. | Maker/checker approval record, reason and target bill. Bill void is constrained by payment state in the business workflow. | Credit-note / adjustment model; current-period vs prior-period treatment; tax correction; whether waiver is expense, concession or another treatment; authority and materiality thresholds. |
| Vendor invoice verified | `vendor_invoices` records invoice evidence and verification status; verified invoices may be linked to vouchers. | Invoice reference/date/total and verified state; voucher links reserve allocated amounts and prevent exceeding remaining invoice value. | Expense/asset/prepayment classification; recognition date; capitalisation threshold and asset lifecycle; tax input eligibility; duplicate invoice policy. Verification is not payment. |
| Vendor voucher submitted / approved / rejected | `vouchers` records vendor/payee, gross, TDS, net, category, date and status. Submission creates a pending approval; independent approval changes workflow state. | Maker/checker approval, invoice/work-order links, gross/TDS/net fields and audit trail. Approval does not transfer money. | Expense/asset classification; invoice recognition vs payment-date reporting; TDS section/rate/threshold and liability; vendor payable treatment; approval/rejection accounting effect. |
| Vendor payment / bank match | Approved voucher can be matched one-to-one to a bank debit equal to `net_paise`. | Bank statement line, voucher ID, exact amount, statement date and independent period review. | Payment-date evidence and clearing treatment; gross vs net settlement; TDS payable and remittance lifecycle; bank charges/withholding differences; match must not itself create a second expense. |
| Bank fee, interest, transfer or unmatched movement | Imported `bank_statement_lines` may remain unmatched; current matching supports payment credits and approved-voucher debits. | CSV batch hash, line fingerprint, statement period balance arithmetic and independent review. | Categorisation and supporting evidence; bank fee/interest recognition; inter-account transfer pairing; unidentified item suspense process; no automatic posting from description text. |
| Opening balance proposal | `opening_balance_records` supports flat-level receivable, advance, deposit-liability and credit proposals with evidence and reviewer fields. | Pending/approved/rejected state, evidence reference, note, maker and reviewer. | Full opening trial balance, all asset/liability/fund balances, cut-off date, member-level reconciliation, source audit, balancing account and CA approval. Approval of one member row is not approval of the whole opening ledger. |
| Refund, deposit return or other adjustment | Deposit workflow and approval types include deposit refund; source records carry status/date fields. | Approval trail and deposit/payment linkage where present. | Refund execution evidence, payment rail/bank match, reversal/adjustment method, tax treatment and period policy. Never treat a request or approval as proof cash moved. |
| TDS deduction and remittance | Voucher stores gross, calculated TDS and net; tax summaries group vouchers by section/quarter. | Configured calculation and warning that current rates/thresholds require CA verification. | Applicable law, section, payee status, threshold aggregation, deduction/deposit dates, return and challan evidence, correction/interest/late fee treatment. Existing calculation is not a CA-approved tax ledger. |

## 3. Critical distinctions the product must preserve

1. **Bill issued is not cash received.** The member balance and any general-ledger recognition must be connected without treating both as income.
2. **Receipt recorded is not bank settlement verified.** The current payment route records an office-entered receipt as `CLEARED`; a later statement match is separate evidence.
3. **Allocation is not another receipt.** Allocation moves the member's receipt across bill balances; it must not duplicate the original receipt event in the general ledger.
4. **Deposit is not ordinary maintenance collection.** Deposit kinds require their own approved treatment and cannot be silently mapped to routine income.
5. **Voucher approved is not money paid.** The voucher approval workflow explicitly does not transfer money. Bank match is separate evidence and must not double-count expense.
6. **Invoice verification, voucher approval and bank settlement are three different states.** Each must retain its own evidence and lifecycle.
7. **Bank match is evidence, not a journal.** An unmatched bank movement requires review and categorisation; text descriptions must never drive automatic account classification.
8. **A reversal is a new traceable event.** Never delete or overwrite a posted journal. Reversal must reference the original source and preserve the original record.
9. **Operational reports are not trial balance or statutory accounts.** Bills, receipt summaries, voucher totals and bank matches must not be labelled as audited financial statements.

## 4. Proposed technical contract (not yet implemented)

When policy is approved, a source event should be represented by a deterministic, immutable posting request containing:

- society/legal-entity ID and jurisdiction/rule-pack version;
- event family and lifecycle transition ID;
- source table, source primary key and human-readable reference;
- effective date, recorded timestamp and accounting period;
- amount in integer minor units and currency;
- evidence references and approval/reviewer identity;
- mapping-policy version and mapping owner;
- idempotency key unique to the source event transition;
- a draft journal with balanced lines, validated by `inspectJournalDraft()`.

Candidate idempotency identity: `entity + source_type + source_id + transition_id + mapping_version`. A simple source ID alone is insufficient where the same source can have multiple valid lifecycle events (for example, approval, payment, reversal and later correction).

Required future safeguards:
- create journal header and all lines atomically;
- enforce exact balance in the database as well as in application validation;
- prevent duplicate posting of the same source transition;
- make posted journals immutable;
- use reversal entries with original-journal references;
- separate draft, pending review, approved and posted states;
- require independent review for configured materiality / sensitive event classes;
- block posting into closed periods unless a controlled reopen is authorised;
- retain source-to-journal and journal-to-source navigation;
- reconcile member subledger, vendor payable/TDS balances, bank balances and control accounts to the trial balance;
- provide exception queues for missing evidence, unmatched bank lines and failed control-account reconciliation.

Do not implement this contract until the accounting policy decisions and data migration design have been approved.

## 5. CA / society decision register

The following decisions must be answered in writing for the actual registered entity and applicable financial year. The answers should be stored as versioned society policy, with approver, evidence, effective date and professional reviewer.

| Decision | Required answer / evidence | Owner |
|---|---|---|
| Legal entity and reporting basis | Registered legal form, registration details, adopted bye-laws and amendments, applicable accounting framework / reporting requirements. | Society + advocate / CA |
| Chart of accounts | Approved account list, numbering, account nature, normal balance, control accounts, fund segmentation and mapping owner. | CA |
| Billing recognition | Recognition date and treatment for each charge code, including maintenance, sinking/corpus/reserve contributions, non-occupancy charges, GST and interest. | CA + society |
| GST | Registration status, threshold basis, member exemption/treatment, tax split, invoice/credit-note requirements and return mapping. | CA |
| Member receipts and advances | Cash/bank/clearing treatment, receipt-date evidence, allocation policy, advances and unapplied credits. | CA |
| Deposits and restricted funds | Classification by each deposit kind, restriction, interest allocation, refunds and permitted use. | CA + society |
| Vendor invoices and vouchers | Expense vs asset vs prepayment, recognition date, payable lifecycle, gross/net/TDS split and approval requirements. | CA |
| TDS | Applicable section, payee classification, threshold aggregation, rates, deduction/deposit dates, returns and corrections. | CA |
| Bank reconciliation | Bank account inventory, statement completeness, transfers, fees/interest, suspense handling and independent reviewer. | Treasurer + CA |
| Reversals and adjustments | Bounced receipts, bill voids, interest waivers, credit notes, refunds, prior-period corrections and closed-period handling. | CA + society |
| Opening balances | Cut-off date, source documents, all account balances, flat/member schedules, deposits, advances, fixed assets, liabilities, funds and independent reconciliation. | CA + society |
| Close and reporting | Period close authority, reopen rules, financial statements, schedules, audit trail and statutory export scope. | CA + society |

### Existing remediation decision references

The current engineering handover identifies **AP-16 and AP-17** as unresolved accounting-policy decisions. Their exact decision text must be retrieved from the controlling issue / decision record before either is interpreted or marked resolved. This document deliberately does not guess their meaning. Keep both blocked until the authoritative wording, proposed alternatives, CA response and founder/society approval are attached.

## 6. Acceptance gates before implementation

**Gate A — policy:** Legal form and adopted governing documents confirmed; CA-reviewed chart of accounts and event mappings; GST/TDS/fund/deposit/interest decisions recorded; AP-16/AP-17 resolved against their source records.

**Gate B — design:** Journal lifecycle, idempotency, reversals, maker-checker, period locks, subledger controls, migration and audit design independently reviewed. All account mappings are versioned and explainable.

**Gate C — synthetic proof:** Tests cover each event family, duplicates, retries, concurrent posting, partial allocation, advances, deposit separation, bounced receipts, waivers, voucher approval vs payment, TDS, bank fees, unmatched movements, period close/reopen and full reconciliation. No live member/bank records.

**Gate D — migration rehearsal:** Full source-to-ledger reconciliation on synthetic or anonymised copies; opening balances independently checked and signed; backup/restore rehearsal completed.

**Gate E — production approval:** Separate explicit approval for migration and production writes. A passing test suite or CA design review alone does not authorise live posting.

## 7. Current implementation status

- **Built:** INR/paise journal-draft validator; bills and bill lines; receipts, allocations, advances and deposits; payment reversals; interest assessment records; voucher and TDS workflow; bank statement import/matching and statement-period review; opening-balance proposal/review records.
- **Not demonstrated as implemented:** persistent journal headers/lines, chart of accounts, automated source-event posting, general-ledger trial balance, complete account reconciliation, period close/locks and CA-approved opening ledger.
- **This increment:** documentation only. No application code, database schema, accounting rule, tax rule, opening balance, live record or deployment is changed.

## 8. Repository evidence inspected

- `src/accounting-core.js` and `docs/accounting-foundation-decision.md`: validator-only boundary and deferred ledger layers.
- `src/billing.js`: bill creation, bill lines, interest postings and allocation of existing credits.
- `src/payments.js`: receipt recording, FIFO allocations, deposit creation and bounced-payment reversal.
- `src/pages/admin-money.js`: payment entry, approval workflows, voucher submission, independent approval, TDS calculation and finance reports.
- `src/db.js`: source tables for bills, payments, allocations, deposits, opening-balance records, approvals, vouchers and bank statement matching.
- `src/bank-reconciliation.js`: statement import, duplicate controls, exact payment/voucher matching and statement-period review.
- `tests/ledger.test.js` and `tests/accounting-core.test.js`: source-level test coverage exists; this documentation increment does not claim a new test run.
