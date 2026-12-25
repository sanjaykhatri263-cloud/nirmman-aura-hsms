# Double-entry accounting foundation

## Purpose

This is the technical foundation for a complete co-operative housing society accounting system. It deliberately does not decide the society's accounting policy or post existing operational transactions automatically.

## What this foundation provides

- A controlled chart-of-accounts master with stable account codes and five standard account classes: asset, liability, equity, income and expense.
- Explicit, non-overlapping accounting periods with an irreversible lock in this first release.
- Draft journal entries with source type/reference idempotency.
- Integer-paise INR lines, 2–100 lines per entry, unique account per journal, and exact debit/credit equality.
- Maker-checker posting: the journal creator cannot post their own entry.
- Database-level balance, open-period and immutability guards in addition to application validation.
- Posted journals and lines cannot be edited or deleted. Corrections use a separate exact-opposite reversal journal with its own maker-checker posting.
- Trial balance derived only from posted journal lines. Drafts are excluded.

## Current boundary

The foundation is not yet connected to maintenance bills, receipts, advances, deposits, vendor vouchers, bank statement lines, GST, TDS or interest. It does not seed a society-specific chart of accounts, choose cash/accrual treatment, create opening balances, calculate depreciation, classify statutory funds or generate statutory financial statements.

No production or member data is migrated. Tests use synthetic records only.

## Next implementation sequence

1. Add a CA-reviewed chart-of-accounts template and account-control hierarchy.
2. Approve transaction mapping specifications for bills, receipts, advances, deposits, vouchers, TDS and bank movements.
3. Connect each source event to a journal draft in the same database transaction; require independent posting approval where the source workflow requires it.
4. Reconcile member, vendor, deposit, bank and cash control accounts to their source registers.
5. Build period trial balance, general ledger, cash book, bank book, income and expenditure schedules and balance-sheet schedules.
6. Add opening-trial-balance import only after signed source control totals and a rehearsed rollback plan.
7. Validate reporting and accounting treatment with the society's CA before live use.

## Founder / CA decisions before transaction mappings

- Cash or accrual basis and required reporting format.
- Chart of accounts, fund accounting and reserve/sinking-fund treatment.
- Recognition of maintenance income, arrears, advances, deposits, interest and vendor expenses.
- GST/TDS posting and settlement treatment under current law.
- Bounced receipt, waiver, refund, write-off and correction treatment.
- Opening balances and member-wise/vendor-wise/bank-wise control totals.
- Month-end and year-end close authority, review and exceptional reopening process.

A balanced journal is a necessary integrity condition; it is not by itself proof that the underlying accounting treatment is correct.
