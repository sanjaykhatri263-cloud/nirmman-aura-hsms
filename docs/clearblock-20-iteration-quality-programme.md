# ClearBlock A-to-Z — 20-Iteration Quality Programme

**Product promise:** Clear records. Confident decisions.  
**Marathi promise:** सोसायटीचे प्रत्येक काम स्पष्ट, सोपे आणि पुराव्यासह.

This programme is a controlled delivery plan for the first customer and the reusable ClearBlock platform. Twenty iterations are a maximum planning envelope, not permission to waive a quality gate or declare unfinished work complete. Each iteration must be scoped against the current codebase so existing capabilities are strengthened rather than duplicated.

> **Alignment note (24 December 2026):** See [`docs/CLEARBLOCK-MASTER-PROJECT-REFERENCE.md`](./CLEARBLOCK-MASTER-PROJECT-REFERENCE.md) v1.2 for the current capability status register, the **Pilot v1** exit gates (3–4 week founder-assisted target for 1–3 societies), and the separation from the longer self-service SaaS programme. Green automated tests or static demo audits are evidence of specific checks, not production certification.

## Non-negotiable delivery rules

1. **Evidence before status:** distinguish implemented, tested, deployed, configured, customer-verified and independently reviewed. Never collapse these into one green badge.
2. **No silent financial mutation:** maker-checker for sensitive actions; append-only audit evidence; corrections by reversal/adjustment; period locks and reconciliations where applicable.
3. **Least privilege:** enforce authorization on the server for every read and write. Navigation hiding is not access control.
4. **Source-of-truth discipline:** retain source references, file fingerprints, control totals, reviewer identity, timestamps and exception reasons. Never invent missing society facts.
5. **Marathi-first, plain language:** every primary journey must be understandable to a first-time, non-technical user; English remains available. Mentor, handholding and tips/tricks/traps must be independently switchable.
6. **Safe defaults:** fabricated data in demos; no live payment execution; no real customer import, external notification, paid resource or production cutover without explicit authorization.
7. **Prove recovery:** backups are not accepted as reliable until a separate restore drill and integrity verification succeed.
8. **No false certification:** software controls and evidence assist the society and its CA/auditor; they do not certify statutory compliance or replace professional review.

## Iteration sequence and exit criteria

| # | Workstream | Main outcome | Required exit evidence |
|---:|---|---|---|
| 01 | Product baseline and delivery governance | This programme, capability inventory, risk register and measurable definition of done | Repo/route/module inventory; open gaps classified as implemented, partial, missing, unverified or blocked; owner and next action for each critical gap |
| 02 | First-run experience and personal mentor | Role-aware onboarding, Marathi-first plain-language journeys, independently switchable mentor / handholding / tips | New-user task tests; no dead-end onboarding; settings persist safely; keyboard and mobile checks |
| 03 | Identity, roles and privacy boundaries | Permission matrix for every role and resource; safe session, account recovery and access lifecycle | Positive and negative route tests; cross-flat and cross-society isolation tests; access review evidence |
| 04 | Resident and flat experience | Member directory, occupancy, move-in/out, member self-service, requests and personal records | Resident journey tests; only own-flat data exposed; member-visible status and receipts trace to source records |
| 05 | Gate and security operations | Fast one-hand Gate workflow, shift continuity, resident approvals and incident escalation | Guard-only permission tests; midnight/shift tests; pending/inside visitor continuity; fabricated demo separation; clear emergency limitations |
| 06 | Helpdesk and service experience | Request intake, triage, SLA, assignment, escalation, closure and resident feedback | End-to-end request tests; evidence-based closure; overdue and unassigned exceptions; resident status visibility |
| 07 | Assets, facilities and preventive maintenance | Asset register, warranty/AMC, inspections, breakdowns and lifecycle cost | Asset-to-work-order traceability; due/overdue alerts; repair history; sample lifecycle scenario |
| 08 | Vendor and procurement controls | Vendor onboarding, conflict checks, quotations, approvals, PO, delivery and invoice lifecycle | Maker-checker tests; quote comparison; accepted-vs-invoiced controls; evidence and exception report |
| 09 | Member billing and receivables | Rate cards, bill generation, member statements, ageing and controlled adjustments | Reproducible bill calculation; duplicate prevention; statement totals; opening balance separation; reversals |
| 10 | Receipts, deposits and refunds | Receipt numbering, allocation, advances, deposit liabilities, bounced/reversed receipts and refund approvals | Gap/duplicate tests; deposit never offsets maintenance by accident; maker-checker and audit chain tests |
| 11 | Accounting foundation and period close | Decide and implement a defensible accounting model, chart of accounts, journals and trial-balance controls where required | Debit/credit equality; posting idempotency; immutable posted entries; reversal tests; locked-period protection; CA review of treatment before live use |
| 12 | Bank, cash and treasury reconciliation | Statement import, duplicate detection, matching, unmatched queue, cashbook and month-end bank close | Opening-to-closing balance proof; unmatched exceptions; no forced matches; independent period review; CSV edge-case tests |
| 13 | Committee, AGM and governance | Meetings, notices, agenda, quorum evidence, minutes, resolutions, approvals, action owners and handover | Resolution-to-action traceability; approval authority tests; version history; accessible member communications |
| 14 | Compliance and bylaw navigator | Applicability register, due dates, source references, evidence, owner, reviewer and change history | Every rule labelled verified/unverified/not applicable/needs professional review; source and review dates; no auto-certification |
| 15 | Documents and evidence vault | Searchable records, versioning, access logs, retention, secure export and optional storage integration | Document-to-transaction links; least-privilege download tests; checksum/version evidence; retention and restore tests |
| 16 | Reports, auditor workspace and annual pack | Trustworthy MIS, registers, audit query/rectification workflow and CA review pack | Every report reconciles to source totals; export index; read-only auditor tests; unresolved differences surfaced, not hidden |
| 17 | Notifications and stakeholder communications | Reliable email/WhatsApp/SMS routing, templates, consent, delivery status and retry discipline | Channel validation; no wrong-channel leakage; opt-out/consent controls; idempotent retry; demo sends disabled |
| 18 | Data migration, security and resilience | Controlled intake, dry-run, conflict resolution, rollback, threat review, backup/restore and operational monitoring | Signed control totals; migration rehearsal; restore drill; vulnerability and privacy review; measured recovery objectives |
| 19 | End-to-end acceptance and usability | Full role-based scenarios, accessibility, mobile performance, Marathi quality, support runbooks and failure drills | Stakeholder UAT sign-offs; zero open critical/high defects; no unresolved data-integrity or authorization defect; documented limitations |
| 20 | First-customer cutover and hypercare | Approved production configuration, controlled opening balances, training, go-live checklist and monitored stabilization | Explicit go/no-go; customer-authorized data migration; verified backups and recovery; security and CA/advocate review where relevant; rollback and support owner |

## Definition of done for every iteration

An iteration is complete only when all applicable items below are true:

- [ ] Scope and affected stakeholder journeys are stated.
- [ ] Existing implementation is inspected before changing it.
- [ ] Server-side authorization and data boundaries are tested.
- [ ] Success, failure, duplicate, retry, boundary-date and reversal paths are tested where relevant.
- [ ] Audit events and source evidence are verified for sensitive operations.
- [ ] Marathi-first labels, error messages and help are reviewed.
- [ ] Mobile, keyboard and accessibility checks are performed.
- [ ] CI passes on the exact proposed commit.
- [ ] Pull request is reviewed and merged; deployment is separately verified where applicable.
- [ ] Known limitations, residual risks and next actions are documented.

A skipped item must be recorded as **not applicable with reason** or **blocked**; it must not be silently treated as passed.

## Programme scorecard

Track these separately; do not combine them into a misleading overall percentage:

- **Critical defects:** target zero open.
- **High-severity security/data-integrity defects:** target zero open.
- **Authorization coverage:** every protected route has positive and negative tests.
- **Financial integrity:** every money movement is traceable to a source, approval, posting/allocation and reconciliation state.
- **Evidence completeness:** every critical record has an owner, source reference, timestamp and review state.
- **Recovery confidence:** last successful isolated restore drill, measured RPO/RTO and unresolved exceptions.
- **First-time task success:** measured with non-technical users for each core journey.
- **Marathi quality:** human-reviewed language for critical resident, guard and office workflows.
- **Operational readiness:** named owner, backup owner, escalation path and runbook for each production-critical service.

## Current known programme constraints

- The public demo is a fabricated-data experience, not a production system.
- A free static deployment is not suitable for society personal, financial or identity records.
- Production infrastructure and any associated spend require explicit approval.
- Customer records, opening balances and migration files require customer-authorized source documents and independent review.
- Email/WhatsApp/SMS delivery remains disabled until the provider, consent, sender identity and channel configuration are approved and tested.
- Legal, tax, accounting and bylaw applicability must be confirmed against current source documents by the society's qualified CA/advocate; the application must show uncertainty rather than guess.

## Execution method

Work proceeds in order, but iteration boundaries may be split when the quality gate requires it. Existing modules can satisfy part of an iteration only after their behavior and tests are verified. The next iteration is selected from the highest-risk unresolved dependency, not from whichever feature looks most impressive.
