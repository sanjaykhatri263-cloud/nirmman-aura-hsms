# ClearBlock Migration Factory — Phase 2

## Product outcome

A society should not need a consultant to understand why an import failed. ClearBlock should show the source row, the issue, and the correction needed—then let the operator upload a corrected file and repeat the dry run.

## Delivered in this increment

- Downloadable correction CSVs for flat, member, vendor and asset register validation errors.
- Each issue carries the source row, a stable issue code, a plain-language explanation and a next step.
- CSV cells are escaped and formula-prefixed so untrusted source text is not interpreted as a spreadsheet formula.
- Failed validation does not stage a migration batch or write live records.
- Templates are branded ClearBlock rather than the first-customer configuration.
- Public positioning now describes the end-to-end evidence trail, guided first-use experience and optional AI Companion with deterministic controls.

## Delivered in the next increment

- A row-accounting reconciliation summary is stored with each staged batch and shown in the batch control ledger.
- Source rows are partitioned exactly once into accepted, duplicate and rejected rows; warning rows are reported separately because they can overlap accepted rows.
- The reconciliation helper rejects negative, fractional or incomplete counts rather than displaying a misleading balanced result.
- The same summary is included in the append-only migration staging audit event.
- This is a count reconciliation only; it does not claim financial, ownership or source-to-ledger reconciliation.

## Delivered in this increment

- Warning-only rows can be downloaded separately from the batch ledger as a spreadsheet-safe CSV.
- Each warning includes its source row, stable warning code, explanation and recommended action.
- Downloading is read-only; existing warnings continue to block application until the source is corrected and a fresh dry run is completed.

## Next controlled increments

1. Add explicit mapping profiles and a column-mapping review before validation.
2. Introduce financial opening-balance imports only after source-to-target amount reconciliation, maker/checker separation, pre-apply backup verification, idempotency and controlled reversal are implemented.
4. Add an exportable migration evidence pack with source fingerprint, operator, reviewer, timestamp, validation summary and final sign-off.

## Non-negotiable controls

- A correction report is guidance, not an approval.
- Never silently drop, merge, overwrite, net off or infer records.
- Never convert missing financial values to zero.
- Never import passwords, OTPs, Aadhaar or PAN.
- No financial opening balance, bill or receipt is included in this increment.
- Static demo data remains synthetic and separate from customer data.

## Positioning

**One society. Every task. One clear evidence trail.**

ClearBlock is guided enough for a first-time committee member, connected enough for experienced office-bearers, and designed so that evidence and accountability travel with the work. The optional AI Companion may explain and prepare; the application remains the authority for permissions, calculations, approvals and records.


## Column mapping profiles — current increment

- Flat imports offer a ClearBlock canonical-heading profile and a named common Indian society-register profile.
- The Indian profile maps only explicit, documented aliases (for example building → wing, flat_no → number, carpet_area_sqft → carpet_sqft).
- The chosen profile and resolved source-to-target mapping are retained in the staged preview metadata.
- Unknown columns, missing required targets and two source columns mapping to the same target block the preview; no data is silently dropped or guessed.
- This is a controlled alias profile, not a free-form mapping editor. Additional aliases require tests and a versioned profile change.
