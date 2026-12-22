# Migration and procurement control-plane blueprint

**Status:** Design specification for staged implementation. No real data is imported by this document.

## 1. Migration batch lifecycle

```text
Upload source
   -> identify entity + template version
   -> parse / validate / normalize
   -> dry-run preview
   -> duplicate & conflict resolution
   -> control-total reconciliation
   -> independent approval (where financial)
   -> atomic commit
   -> post-import reconciliation
   -> immutable batch close / export manifest
```

A batch must have a stable ID, source SHA-256, original filename, operator, parser version, mapping version, created time, entity type, row counts and lifecycle state. Same file + same mapping version must be idempotent. A changed file must be treated as a new source and compared, not silently overlaid.

## 2. Preview contract

For each row, preserve source row number and original values. Return exactly one disposition: CREATE, UPDATE_PROPOSED, SKIP_DUPLICATE, REJECT or NEEDS_REVIEW. No writes occur during preview.

Preview summary must include accepted/rejected/duplicate/conflict counts and financial totals where applicable. Never display rejected amounts as imported amounts. Export a row-level error report suitable for spreadsheet correction.

## 3. Entity-specific safety

- **Flats:** wing + flat number is a candidate natural key; duplicate and wing/number conflicts require review.
- **People:** phone/email are matching hints, not proof of identity. Never merge two people automatically. Preserve owner/co-owner/tenant relation and flat history.
- **Vendors:** normalized name plus contact/tax identifiers can identify likely duplicates; conflicting GSTIN/PAN or bank details always require review.
- **Assets:** asset code/serial/location and evidence determine matching; do not overwrite service history.
- **Opening balances:** import only with an approved cut-off date, source schedule, debit/credit or category controls, independent sign-off and total reconciliation.
- **Receipts and vouchers:** source references, dates, amount, party, status and supporting evidence required. Historical approval status must not be fabricated; distinguish migrated legacy approval from a verified maker-checker event.

## 4. Rollback model

Before commit, create a batch-to-record relationship for every created or updated row. Never hard-delete a row after it has been referenced by a financial or audit record. Rollback should create compensating entries or restore prior values only where safe and only before downstream use; otherwise open a controlled correction workflow. Every rollback is a new audited event.

## 5. Procurement lifecycle

1. Requisition with requester, need, specification, quantity, budget line, delivery location and target date.
2. Approval of need and budget availability.
3. Vendor invitation and controlled quotation receipt; preserve original quote file and timestamp.
4. Comparative statement normalizes base price, tax, freight, warranty, AMC, exclusions, delivery and payment terms.
5. Conflict-of-interest declarations from requester, evaluator and approver.
6. Award recommendation with rationale and any single-source exception.
7. Independent award approval; maker cannot approve own requisition or award.
8. Purchase order / work order with scope, schedule, milestones and variation controls.
9. Goods/service receipt with inspection, evidence and partial acceptance.
10. Invoice verification against order and receipt; duplicate invoice detection.
11. Voucher maker-checker; bank statement match; payment evidence.
12. Vendor scorecard from measured delivery, defect, response, warranty and cost variance data.

## 6. Cross-module invariants

- A requisition cannot create a payable by itself.
- A quotation is not an approved commitment.
- An award must reference an approved requisition and selected quote snapshot.
- A purchase order total and approved variations define the commitment ceiling.
- Invoice matching checks vendor, order, receipt, quantity, price, taxes and duplicate invoice fingerprint.
- Voucher approval is separate from bank debit confirmation.
- Bank matching is separate from invoice verification.
- Asset capitalization / depreciation treatment is a policy decision requiring accountant review; the app must not infer it.

## 7. Intelligence rules

Signals may include: unapproved commitment, quote expiry, single-source exception, purchase split pattern, invoice duplicate candidate, PO/invoice variance, partial receipt overdue, warranty expiry, repeated service failure, vendor concentration and committed-spend budget pressure.

Each signal must show the underlying records, rule version, calculation, coverage and human next action. Signals are review prompts, not findings of misconduct. Do not create personal “trust scores”.

## 8. Acceptance tests before activation

- Identical source file imported twice creates no duplicates.
- Invalid row aborts the entire batch.
- Two ambiguous member matches are sent to review, never auto-merged.
- Financial control totals reconcile exactly to the source schedule.
- A user cannot approve their own requisition, award or voucher.
- Conflict declarations and quote snapshots are immutable after award.
- Duplicate invoice candidate is flagged before voucher creation.
- Bank line match cannot bypass approved voucher state.
- Every state transition writes an audit event in the same transaction.
- Unauthorized role cannot preview restricted data or download sensitive source files.
