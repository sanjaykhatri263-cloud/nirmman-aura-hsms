# Nirmman Aura HSMS — Release Readiness & Acceptance Gates

**Assessment date:** 23 December 2026  
**Purpose:** Define what “done” means, prevent feature-count from being mistaken for operational readiness, and give the committee a verifiable route from public demonstration to controlled pilot and production.

This document is a delivery control, not a certification. A gate is passed only when its evidence is recorded and independently reviewed. A green demo build does not imply that society data is safe to enter.

## Executive status

| Readiness level | Status | Meaning |
|---|---|---|
| Public sample-data demonstration | **READY, subject to current deployment check** | The application can be demonstrated using fabricated data. The static demo is not a live society database and does not persist submitted changes. |
| Controlled AURA pilot | **NOT READY** | Requires a society-controlled persistent environment, verified access/role setup, migration rehearsal, backup-and-restore proof, user acceptance and financial opening-balance reconciliation. |
| Production operations | **NOT READY** | Requires all pilot gates plus security/privacy review, operational ownership, monitoring, tested recovery, CA/advocate review of applicable rules and signed acceptance. |

Do not describe the system as production-ready, statutory-compliant, audited, or a replacement for the society's appointed professionals.

## What is already in the product

The current application includes member billing and statements, receipt recording and allocation, deposits, expense vouchers and approvals, budget-versus-voucher views, CSV bank statement matching, member opening-balance records, utility and vendor evidence, governance and action tracking, compliance evidence, annual close workflow, audit history, encrypted backup/restore tooling, and role-protected management workspaces.

These capabilities are separate registers and control workflows. They do **not** yet constitute a complete double-entry accounting system or a certified set of financial statements.

## Material boundaries and known gaps\n\nThe Render production Blueprint is committed but not applied. Render planning currently stops at `need_payment_info`; no live application service, persistent disk or customer database has been created. The proposed base hosting configuration is approximately USD $26.25/month (1 CPU / 2 GB compute plus 5 GB disk), before object storage, email, bandwidth, taxes and currency conversion. A separate customer-approved payment setup is required.

| Area | Current capability | Required before pilot / production |
|---|---|---|
| Accounting model | Bills, receipts, allocations, deposits, vouchers, budgets and selected controls are recorded in operational registers. | Decide and implement/validate the society's accounting policy and chart of accounts; establish balanced double-entry postings, journal controls and a trial-balance basis if required by the CA. |
| Bank reconciliation | Imported statement lines can be linked to existing receipts and approved vouchers by exact amount. | Add account-wise opening/closing balance reconciliation, statement-period completeness, bank charges/interest/transfers and outstanding cheque treatment; verify every statement page/period with the bank source. |
| Financial statements | Operational summaries, voucher spend, collection views, member statements and year-end readiness controls exist. | CA-reviewed mapping and reconciled schedules for receipts & payments, income & expenditure, balance-sheet schedules, cash/bank, deposits, advances, arrears, fixed assets, liabilities and prior-period balances. Do not label an operational summary as a statutory statement. |
| Opening balances | Member-wise opening balance records support evidence and independent approval. | Reconcile every flat and society-level asset/liability/control balance to signed prior-year audited records; resolve unknown/missing categories and duplicates. |
| Deposits and refunds | Deposit receipts and statuses are tracked separately from maintenance. | Reconcile opening deposit liabilities, interest, refunds, adjustments and bank evidence; validate refund/adjustment approval policy. |
| Taxes and statutory treatment | Voucher TDS support and compliance evidence registers exist. | CA/advocate must validate tax applicability, rates, return periods, filing evidence, statutory books, bye-laws and current Maharashtra requirements. |
| Data migration | Controlled migration tooling and validation exist. | Source-to-target reconciliation, exception sign-off, sample member confirmation, rollback rehearsal and signed cutover approval. |
| Security and privacy | Authenticated roles, permission checks, audit events and encrypted backup tooling exist. | Threat/security review, account lifecycle, MFA/OTP delivery review, secrets handling, access-log review, retention/privacy policy and incident-response ownership. |
| Backup and recovery | Encrypted local archives plus S3-compatible private object-store upload with signed PUT/HEAD size and SHA-256 metadata verification. | Configure provider and private bucket, least-privilege upload credentials, separate restore credentials and lifecycle policy; escrow keys; retrieve and restore in isolation; measure RPO/RTO. Remote restore has not yet been demonstrated for a customer. |
| Notifications | Notification abstraction and dry-run modes exist. | Configure and test an approved delivery provider, consent/recipient controls, failure handling and message templates. |
| Usability | Role workspaces, My Work, Simple Mode, quick navigation and bilingual labels exist. | Task-based acceptance with actual non-technical committee/member representatives in Marathi and English, on low-end Android and desktop. |
| Hosting and persistence | Render Blueprint prepared for a dedicated 1 CPU / 2 GB web service and 5 GB persistent disk; no production service has been provisioned. | Explicit recurring-cost approval, Render billing setup, persistent-volume/restart verification, one-instance operations and deployment interruption acceptance. |\n| Operations | Health and management workspaces exist. | Named system owner, support process, update/release process, monitoring/alerts, documented maintenance windows and recovery contacts. |

## Gate 1 — Public demonstration

All must be true:
- [ ] CI tests pass on the exact main commit being demonstrated.
- [ ] Public demo build completes and contains fabricated sample data only.
- [ ] Public page is reachable and its deployed commit/release is verified.
- [ ] No production credentials, personal member data, real phone/email, bank details or confidential records are present.
- [ ] Demo banner and onboarding explain that forms do not persist and that no real society data should be entered.
- [ ] Core journeys can be shown: member view, service request, billing/receipt illustration, committee work queue, finance controls and reports.
- [ ] Known limitations are visible to the presenter.

**Pass evidence:** CI run URL, deployment URL/commit, sample-data scan result and a dated smoke-test checklist.

## Gate 2 — Controlled AURA pilot

A pilot may begin only after committee approval and all of the following:
- [ ] Select a society-controlled persistent hosting and database/storage design; confirm cost, ownership, data location and exit/export path before provisioning.
- [ ] Confirm that storage is persistent across redeploys/restarts and is not a public static demo.
- [ ] Create production secrets outside source control; document who holds encryption keys and how key rotation/recovery works.
- [ ] Verify HTTPS, secure cookies, session expiry, login/OTP delivery, rate limits and role permissions.
- [ ] Complete member/flat/user data minimisation and approve who may view/edit each category.
- [ ] Rehearse migration from source registers; reconcile counts and rupee totals; obtain independent sign-off on exceptions.
- [ ] Reconcile opening member balances, deposits, bank balances, cash, vendor balances, assets and liabilities to approved source records.
- [ ] Complete one encrypted backup and restore drill in a separate environment; record measured recovery time and data loss window.
- [ ] Test maker-checker and role separation, including that users cannot approve their own sensitive entries or closures.
- [ ] Complete at least 10 representative user-acceptance scenarios across Treasurer, Secretary, Chairman, Auditor and Member roles.
- [ ] Complete Marathi and English usability review on Android and desktop, including accessibility and low-bandwidth behaviour.
- [ ] Obtain CA review of accounting reports, opening balances, bank reconciliation and tax treatment; obtain advocate review of statutory/bye-law workflows.
- [ ] Obtain written committee approval, pilot scope, named data owner, support owner and rollback plan.

**Pass evidence:** signed pilot checklist, migration reconciliation, role test results, restore-drill report, CA/advocate observations and committee resolution.

## Gate 3 — Production operations

In addition to all Gate 2 requirements:
- [ ] Independent security review and remediation of critical/high findings.
- [ ] Documented privacy notice, data retention/deletion, member access/correction process and incident response.
- [ ] Automated off-site encrypted backups, restore monitoring and recurring restore drills.
- [ ] Monitoring and alerts for service health, storage capacity, failed jobs, login anomalies, notification failures and backup failures.
- [ ] Formal release/change management, tested rollback and versioned database migrations.
- [ ] Operational runbooks, named primary/backup administrators and vendor/support contacts.
- [ ] Complete CA-approved financial statements and statutory registers for the relevant period; resolve or disclose all material exceptions.
- [ ] Member/committee acceptance, training, handover and documented approval to go live.

**Pass evidence:** signed production readiness certificate from the committee and relevant professional reviewers, with evidence references.

## Non-negotiable financial acceptance scenarios

Before pilot approval, test these using controlled test data and reconcile every rupee:
1. One flat bill, partial receipt, second receipt and full settlement; statement, bill paid amount and allocations agree.
2. Receipt greater than dues; excess remains an advance and is not counted twice.
3. Deposit receipt; it appears as a separate liability and never reduces maintenance dues.
4. Bounced/reversed receipt; linked bills reopen, history remains and any interest impact is reviewed.
5. Approved voucher, bank debit match, unmatched bank charge and duplicate statement import.
6. Opening receivable, advance, credit and deposit liability; missing opening categories remain explicitly unknown, not zero.
7. Refund/adjustment workflow; maker and checker are different and source evidence is retained.
8. Period-end reconciliation: statement coverage, ledger totals, unmatched items, pending approvals and audit chain.
9. Financial-year close: all tasks and controls pass only with evidence; a workflow status is not CA certification.
10. Exported member and finance schedules agree with the underlying source registers and can be traced back to each record.

## Non-technical usability acceptance

A task passes only when a first-time user can complete it without coaching, or the screen gives a clear next step:
- Find today's most important work.
- Find and update an assigned task.
- Record a member request and follow its status.
- Find one flat's statement and explain the balance.
- Record a receipt and understand where the excess went.
- Find an expense voucher and its approval/evidence.
- Identify what is overdue, unassigned or awaiting independent review.
- Export a report and identify its source records.
- Switch English/Marathi without losing the current task.
- Recover safely from validation errors without duplicate submission.

Prefer one clear next action, plain language, sensible defaults, inline help and progressive disclosure. Keep specialist registers available, but do not make them the normal starting point.

## Release decision rule

- **Demo-ready** means Gate 1 only.
- **Pilot-ready** means Gate 1 and Gate 2 are fully evidenced and approved.
- **Production-ready** means all three gates are fully evidenced and signed off.
- An unchecked item is a gap, not an implied pass. A feature being present in the menu is not proof that its workflow is complete.
- No readiness claim is based only on a green build, a successful deployment or a long feature list.

## Next delivery sequence

1. Finish a source-to-report financial acceptance matrix and identify missing controls without changing accounting records automatically.
2. Close the highest-risk finance gaps with reversible, auditable workflows and tests.
3. Run the non-technical task acceptance review and simplify the highest-friction journeys.
4. Complete security, migration, backup/restore and operations evidence.
5. Only then request a controlled pilot decision.


## ClearBlock Gate — additional pilot acceptance

Gate v1 is part of the controlled-pilot scope only after the following evidence is recorded:
- [ ] Every guard has an individual account, unique OTP contact, named shift and supervisor; no shared login.
- [ ] Member-to-flat mapping is reconciled to the approved source roster.
- [ ] A member cannot view or decide another flat's visitor request.
- [ ] A guard cannot access member finance, committee administration or unrestricted member data.
- [ ] Only member-approved requests can be admitted; denied, pending and expired states cannot be admitted.
- [ ] Notification tests prove that Resend sends only to a verified email address and webhook sends only to the configured SMS/WhatsApp gateway. DRY_RUN and FAILED are visibly distinct from SENT.
- [ ] Operator deactivation is tested with an existing session and next request.
- [ ] Duplicate submissions, race conditions, failed notifications and shift handover are tested.
- [ ] Emergency, no-response, delivery-at-gate, parcel custody, retention and offline fallback policies are approved by the committee.
- [ ] Day/night guard acceptance is completed with fabricated data and a signed issue log.

Known Gate v1 exclusions: offline synchronisation, resident push/chime, QR pre-authorised passes, parcel custody/collection proof, recurring staff attendance, patrol checkpoints, visitor parking and emergency muster. These must not be represented as shipped or relied on operationally until implemented and separately accepted.
