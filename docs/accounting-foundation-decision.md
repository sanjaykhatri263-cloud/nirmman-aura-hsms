# Accounting foundation — design boundary

## Decision

Build the accounting foundation in controlled layers. The first layer is a pure, side-effect-free journal-draft validator (src/accounting-core.js). It enforces structural accounting invariants before any future persistence or posting workflow can consume a draft.

## Why this boundary comes first

The product has operational finance records (bills, receipts, deposits, vouchers, approvals and bank reconciliation). Those records are useful source documents, but they are not yet a complete general ledger. Treating a receipt register or voucher list as a trial balance would create false confidence.

The validator establishes:
- INR amounts represented as integer paise only.
- Real ISO calendar dates.
- Stable source type and source reference for traceability.
- Two to 100 lines, with one account per entry.
- Positive safe-integer amounts; no floats, strings, zeroes or negatives.
- Exact debit/credit equality, with no rounding tolerance.
- Immutable normalized validation output and no mutation of caller input.
- No database writes, posting, account classification or tax interpretation.

## Explicitly not implemented

This layer does not create a chart of accounts, journal tables, trial balance, GST/TDS rules, accrual policy, revenue/expense recognition, opening balances, period locks, or automated postings. Those choices require a reviewed accounting policy and CA sign-off for the society's applicable treatment. It does not execute payments or change existing source records.

## Required next layers

1. Approved chart-of-accounts template with account nature, normal balance, control-account flags and mapping owner.
2. Source-to-journal mapping reviewed for bills, receipts, deposit liabilities, vendor invoices/vouchers, bank charges, interest and reversals.
3. Transactional posting with idempotency key, immutable posted entries and balanced-entry database constraints.
4. Reversal-only correction workflow; never edit or delete posted journals.
5. Period close/reopen controls with independent authority and reasoned audit trail.
6. Trial balance and financial reports reconciled to operational source registers.
7. Migration rehearsal and CA-reviewed opening balances before any live posting.

## Safety posture

The validator is a technical guardrail, not an accounting opinion, statutory certification or proof that a particular transaction should be recognized. Until the subsequent layers and independent reviews exist, existing finance screens must not be represented as a complete double-entry accounting system.
