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

## Next controlled increments

1. Add downloadable warning reports for non-blocking issues and missing-but-required-before-activation values.
2. Add a reconciliation panel showing source rows, accepted rows, duplicate/conflict rows, warnings and rejected rows.
3. Add explicit mapping profiles and a column-mapping review before validation.
4. Introduce financial opening-balance imports only after source-to-target amount reconciliation, maker/checker separation, pre-apply backup verification, idempotency and controlled reversal are implemented.
5. Add an exportable migration evidence pack with source fingerprint, operator, reviewer, timestamp, validation summary and final sign-off.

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
