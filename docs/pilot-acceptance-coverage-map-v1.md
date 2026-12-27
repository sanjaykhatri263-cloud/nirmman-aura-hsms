# Pilot Acceptance — Automated Coverage Map v1

**Date:** 27 December 2026  
**Checklist:** `docs/pilot-acceptance-checklist-v1.md`  
**Repository baseline inspected:** `cc8d41801378be8fb10e2f813c0417a80d98214a` (main)

## Important interpretation

This is a **static source inventory**, not a test run, independent code review, UAT result or acceptance sign-off. Test files and test titles were inspected on the stated main baseline. The existence of a test is only a candidate coverage signal: it does not prove that every condition in an acceptance check is asserted, that the test passes today, or that the exact target commit has green CI.

No check in the 67-check acceptance checklist is changed from **NOT RUN** by this mapping.

## Candidate automated coverage by acceptance area

| Acceptance IDs | Existing test evidence candidates | Coverage assessment |
|---|---|---|
| A01–A08 Governance/readiness | `tests/app.test.js` (workflow-level smoke coverage); CI and release docs | Mostly documentary/manual. Customer scope approval, named owners, deployment identity, risk acceptance and rollback ownership require evidence outside unit tests. |
| B01–B09 Identity/roles/privacy | `tests/auth-policy.test.js`, `tests/app.test.js`, `tests/gate.test.js`, `tests/committee-identity.test.js`, `tests/committee-directory.test.js`, `tests/documents.test.js` | Strong candidate coverage for role policy, direct route access, member/flat isolation, Gate boundary, identity verification and document ownership. OTP provider operations, full route/resource matrix, masking across all exports/logs and real account lifecycle still need targeted verification. |
| C01–C07 Resident/helpdesk/Gate | `tests/app.test.js`, `tests/service-experience.test.js`, `tests/gate.test.js` | Candidate end-to-end coverage exists for member requests, closure, cross-flat restrictions, Gate role and visitor response. Duplicate/concurrent submission and the full visitor state matrix need explicit evidence review. |
| D01–D12 Finance/reporting | `tests/app.test.js`, `tests/accounting-core.test.js`, `tests/opening-balance-control.test.js`, `tests/bank-period-control.test.js`, `tests/approvals-transaction.test.js`, `tests/utility-reconciliation.test.js` | Partial and high-risk. Journal balance, opening snapshot duplicate handling, bank period arithmetic, maker-checker and some receipt/report journeys have tests. Cross-period opening/closing continuity, statement completeness, account inventory parsing, robust bank corroboration/unmatch, complete warning-rich exports and CA mapping are not established by this inventory. |
| E01–E08 Migration/documents | `tests/migration-core.test.js`, `tests/migration-schema.test.js`, `tests/documents.test.js`, `tests/app.test.js` | Candidate coverage for CSV parsing, preview-only behavior, duplicate/malformed rows, reconciliation, formula-safe migration reports, document encryption/versioning and member document access. Full production source fingerprinting, end-to-end rollback and retention policy acceptance need additional evidence. |
| F01–F09 Security/backup/operations | `tests/auth-policy.test.js`, `tests/gate.test.js`, `tests/backup.test.js`, `tests/backup-object-store.test.js`, `tests/app.test.js` | Candidate coverage for fail-closed policy, backup integrity, local restore and mocked object-store upload verification. Real off-site retrieval, isolated restore, RPO/RTO measurement, TLS/configuration scan, monitoring alert drill and incident-response rehearsal remain unproven. |
| G01–G08 Usability/accessibility | `tests/app.test.js` contains server-rendered journey assertions; other test files cover domain behavior | Automated unit/integration coverage is not a substitute for observed first-time-user testing, low-end Android/desktop checks, Marathi human review, keyboard/screen-reader review or visual layout verification. |
| H01–H06 AI trust/fallback | `docs/ai-companion-trust-architecture.md`; no dedicated AI Companion test file was found in the inspected paths | Architecture is documented, but implementation/evaluation evidence is not established by this test inventory. Treat all six as manual/implementation-gated until a dedicated tool inventory, authorization tests, injection evaluations and AI-off tests exist. |

## Specific known gaps to turn into tests or evidence

1. **Financial period continuity:** add synthetic adjacent-period tests where prior closing and next opening match, mismatch, missing and approved-adjustment cases. The existing bank period tests verify statement-line arithmetic, not annual close continuity.
2. **Opening-balance integrity:** existing tests cover duplicate categories and pending records, but verify the PR #219 remediation against missing categories, export warnings, provisional totals and all supported balance types.
3. **Bank matching:** add date/reference/account corroboration tests, audited unmatch/correction tests, reversal behavior and parser fixtures for leading whitespace, repeated Accounts lines and case variations.
4. **Finance exports:** test that incomplete/duplicate opening categories and reconciliation exceptions remain visible in every relevant CSV/JSON/HTML export; add formula-injection payload tests to every export path, not only migration reports.
5. **Migration lifecycle:** supplement parser/preview tests with authorized apply, duplicate retry, interruption, rollback and source-to-target totals in an isolated disposable database.
6. **Backup recovery:** supplement local restore and mocked upload tests with a real provider retrieval and isolated restore rehearsal. This requires an approved provider/account and credentials; do not provision or incur cost as part of this task.
7. **Authentication operations:** test the configured OTP delivery path, expiry, throttling, deactivation and recovery only in an authorized test environment with test contacts.
8. **Browser/mobile/accessibility:** create a repeatable browser matrix for the top resident, Treasurer, Auditor, Chairman and Gate journeys, including Android viewport, keyboard, labels, focus and Marathi language review.
9. **AI Companion:** first establish whether any implementation exists; if it does, inventory typed tools and permission checks. Add AI-off fallback, prompt-injection, cross-flat/tenant isolation, source grounding, action-tier and maker-checker tests before any production activation.
10. **Independent evidence:** record independent security review, customer UAT, CA/advocate observations and named operational ownership as external evidence; these cannot be inferred from unit tests.

## Execution order

1. Recheck current main and the exact intended test commit.
2. Run the repository's full `npm test` suite in a controlled environment; record exact commit, runtime version, command, exit code and full result summary.
3. Convert the specific gaps above into narrowly scoped tests, prioritising financial integrity and authorization.
4. Execute browser/UAT and restore drills only in isolated synthetic environments.
5. Update the 67-check register one check at a time with evidence links and reviewer identity. Keep **NOT RUN** where evidence is missing.

## Non-authorization statement

This map does not authorize live society data, customer migration, restore against production, new credentials, paid infrastructure, external notifications, financial-policy changes, deployment or go-live. Those gates remain governed by the founder/customer approval policy.