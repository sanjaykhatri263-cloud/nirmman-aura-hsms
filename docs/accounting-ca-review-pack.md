# ClearBlock accounting design review pack — CA and society approval required

## Purpose

This pack converts the accounting-foundation design into a controlled review exercise. It is deliberately a **blank decision register**, not a proposed or approved chart of accounts. It prevents developers from silently deciding accounting treatment on behalf of the society.

No production journal posting, trial balance, GST/TDS calculation, revenue recognition, accrual, opening-balance migration or statutory report may be enabled merely because this template is completed informally.

## Required sign-offs

| Gate | Required reviewer | Evidence to retain | Status at creation |
|---|---|---|---|
| Society accounting policy and applicable framework | Society-appointed practising CA | Signed policy note, scope and effective date | NOT REVIEWED |
| Chart of accounts and account nature | CA | Versioned COA with code, name, nature, normal balance and control-account designation | NOT REVIEWED |
| Source-to-journal treatment | CA | Completed mapping register with debit/credit, trigger, date basis and exceptions | NOT REVIEWED |
| Delegated authority and maker-checker matrix | Society committee / authorised office bearer | Approved resolution and role matrix | NOT REVIEWED |
| Opening balances and source-register reconciliation | CA + independent society reviewer | Reconciliation pack, variance explanations and signed acceptance | NOT REVIEWED |
| Period close and reversal policy | CA + society committee | Approved close/reopen and correction procedure | NOT REVIEWED |
| Technical controls and recovery | Independent technical reviewer | Test evidence, backup/restore drill and access review | NOT REVIEWED |

A reviewer must not approve their own preparer work. Record the person's name, professional capacity, organisation (if applicable), review date, scope, exceptions and evidence reference. A blank field means unknown/not approved; it must never be interpreted as approval.

## Chart-of-accounts register — blank template

Create one row per approved account. Do not assign account codes or choose account nature in software before the CA has approved them.

| Field | Required entry |
|---|---|
| Account code | CA-approved unique code |
| Account name | Clear human-readable name |
| Account nature | Asset / liability / equity or fund / income / expense / other CA-defined category |
| Normal balance | Debit / credit, as approved |
| Control account? | Yes / no; identify the subsidiary register if yes |
| Reconciliation frequency | Monthly / quarterly / annual / other |
| Source register owner | Role responsible for completeness |
| Permitted source types | Exact source event identifiers |
| Effective from / to | Approved policy dates |
| GST/TDS relevance | CA determination; include applicability basis and effective period |
| Mapping owner | Named preparer |
| Reviewer | Different authorised reviewer |
| Approval evidence | Resolution / signed CA note reference |
| Status | DRAFT / UNDER_REVIEW / APPROVED / RETIRED |

Account names and account nature above are field guidance only, not a recommended chart or tax treatment.

## Source-to-journal decision register — initial inventory

For each source family, the CA must decide whether it creates a journal, which event is the trigger, which date is used, the debit/credit accounts, the treatment of tax/withholding, whether it is a balance-sheet control account, and how it is reversed. Do not infer treatment from the source screen label.

| Source family | Questions that must be resolved before mapping | Required source evidence | Status |
|---|---|---|---|
| Maintenance demand / bill | When is a receivable and income/fund recognised? Is any component a liability or restricted fund? | Approved rate resolution, bill and bill lines | NOT REVIEWED |
| Member receipt / allocation | Separate receipt from allocation? How are unapplied receipts, bounced payments and reversals treated? | Receipt, bank evidence, allocation history | NOT REVIEWED |
| Member advance / credit balance | Which balances are liabilities, advances or adjustments, and when may they be applied? | Member ledger, receipt, allocation approval | NOT REVIEWED |
| Deposits and corpus | Which deposit types are refundable, restricted or non-refundable under approved policy? | Deposit receipt, governing resolution, agreement | NOT REVIEWED |
| Deposit refund / adjustment | What authorisation and liability-release trigger is required? | Original deposit, approval, refund bank evidence | NOT REVIEWED |
| Vendor invoice / purchase order | Recognition trigger: invoice, accepted delivery, service period or another CA-approved basis? | PO, inspection, invoice, credit note | NOT REVIEWED |
| Voucher / vendor payment | Distinguish gross expense/liability, TDS and net bank payment; define non-invoice expense treatment | Approved voucher, invoice/receipt, TDS support, bank line | NOT REVIEWED |
| TDS payable / remittance | Applicable section, threshold, timing, rounding, challan and correction policy | CA determination, deduction record, challan and return evidence | NOT REVIEWED |
| GST input/output or ineligible tax | Eligibility, blocked credits, reverse charge, tax point and return reconciliation | Tax invoice, registration facts, CA determination | NOT REVIEWED |
| Bank charges / interest income | Recognition date and bank-account control reconciliation | Bank statement, advice and bank reconciliation | NOT REVIEWED |
| Utility and service accruals | Whether service-month accruals are required and how estimates are reversed/true-upped | Bill, service period, meter/tanker evidence, approval | NOT REVIEWED |
| Fixed assets / capital work | Capitalisation threshold, componentisation, depreciation and disposal treatment | Invoice, acceptance, asset register, policy | NOT REVIEWED |
| Opening balances | How member-wise balances, deposits, creditors, bank and funds reconcile to verified source records | Signed cutover schedule and independent reconciliation | NOT REVIEWED |
| Journal reversal / correction | Which errors require reversal, whether partial reversal is allowed, and linkage to original journal | Original journal, reason, approval, correcting source | NOT REVIEWED |

The inventory is intentionally broad. The CA may mark a family not applicable only with a reason and evidence. The table does not assert that every society has every transaction type.

## Mandatory mapping record fields

Every approved mapping must be versioned and contain:

- Stable mapping ID and version; no reuse after retirement.
- Source type, source table/register, immutable source ID and source event/status.
- Trigger rule, posting date basis, service period basis (if applicable), and timezone convention.
- Debit and credit account codes; account nature and control-account designation inherited from the approved COA version.
- Amount basis (gross/net/tax/withholding/other) and exact integer-paise derivation.
- Tax and withholding treatment reference, effective dates and explicit CA decision.
- Required evidence references and completeness checks.
- Reversal trigger, original-journal linkage and permitted correction path.
- Idempotency key definition and uniqueness scope.
- Preparer, independent reviewer, approval evidence, effective date and retirement date.
- Exception handling when a source is incomplete, duplicated, disputed, backdated or outside a closed period.

## Technical invariants required before posting can be enabled

1. A source event may post at most once for a mapping version and posting purpose. Enforce this in the database with a unique idempotency key, not only in application code.
2. Journal header and all lines are committed in one database transaction. Any validation, source-state, balance or write failure rolls back the entire operation.
3. The source record is re-read and its expected state/version is checked inside the same transaction immediately before posting.
4. Posted entries and lines are append-only. No edit or delete path exists for posted accounting evidence.
5. Corrections use linked reversal and replacement entries, each with its own authority and audit event.
6. Database constraints enforce positive integer paise, valid sides, valid account references and balanced totals at the posting boundary. Application validation alone is insufficient.
7. A closed period rejects new postings and backdated changes. Reopening requires a distinct authority, reason, time-bounded scope and immutable audit event.
8. Control-account balances reconcile to their source subledgers. A report must show unreconciled differences and missing source coverage; it must not hide them.
9. A journal cannot be marked posted if the mapping or COA version is not approved and effective on the posting date.
10. Reports identify the COA, mapping and policy versions used to generate them.

## Go-live acceptance tests

- Duplicate request/retry posts one journal only.
- Concurrent duplicate requests cannot create duplicate postings.
- A source state changed between draft and posting is rejected atomically.
- A failure on any line leaves no header, lines, source mutation or success audit event.
- One-paisa imbalance is rejected.
- Integer overflow, invalid dates, invalid accounts and inactive mappings are rejected.
- A closed period rejects posting; approved reopen is auditable.
- Posted rows cannot be updated or deleted by application routes or direct normal application DB access.
- Reversal exactly links to and does not mutate the original.
- Control accounts reconcile to bills, receipts, deposits, vouchers and bank records for a defined period.
- A full restore rehearsal preserves journal immutability, idempotency and audit-chain verification.
- Reports clearly distinguish posted, draft, reversed, pending, unreconciled and incomplete records.

## Explicit non-goals for this stage

- No default COA, debit/credit mapping, tax rate, threshold or recognition rule is supplied.
- No live journal table or posting route is introduced by this review pack.
- No payment execution, bank integration or source-register mutation is enabled.
- No statutory compliance or audit certification is implied.
- No live society data is imported or transformed.

## Approval record

| Item | Entry |
|---|---|
| Society / entity | To be confirmed from governing records |
| Applicable accounting framework / policy | CA to determine |
| CA reviewer and professional details | To be completed |
| Society approving resolution reference | To be completed |
| COA version and hash | To be completed |
| Mapping register version and hash | To be completed |
| Effective date | To be completed |
| Exceptions / conditions | To be completed |
| Independent technical review reference | To be completed |
| Final release decision | NOT APPROVED |
