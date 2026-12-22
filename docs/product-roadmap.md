# Nirmman Aura HSMS — Command Centre Product Plan

This document defines the target operating model. The public demo must contain fabricated data only. Production data must remain on a society-controlled persistent server with verified backups.

## Product principles

- One daily command centre: exceptions, approvals, deadlines, cash, service requests and next actions.
- Task-first journeys: users should finish common work in as few steps as possible.
- Create-as-you-go master data: authorised users can add a new category, vendor, asset type, payment mode, document type or other master item without leaving the current task. New values are audited and optionally require approval.
- Role-based least privilege: each person sees only the screens and actions required for their responsibility.
- Evidence-first compliance: every statutory item has an owner, due date, applicability, evidence file, reviewer, status and next review date.
- Auditability by design: maker-checker for sensitive financial changes, immutable event history, numbered receipts and reversible corrections rather than silent deletion.
- Marathi and English labels, plain-language help, readable contrast, keyboard access and reduced-motion support.

## Target command-centre areas

1. **Daily pulse** — open requests, urgent incidents, overdue actions, approvals waiting, cash/bank snapshot, dues ageing, compliance due soon, expiring contracts and backup health.
2. **People & homes** — wings/flats, owners/co-owners/tenants, occupancy, member directory, role assignment, move-in/out, nominations and document completeness.
3. **Helpdesk & facilities** — requests, complaints, incidents, visitor/amenity registers, work orders, vendors, assets, warranties, AMC, preventive maintenance, utilities and service-level tracking.
4. **Accounts & treasury** — rate cards, billing, receipts, payment allocation, arrears, deposits, refunds, vouchers, chart of accounts, budgets, bank/cash books, bank reconciliation, petty cash, TDS/GST flags, vendor balances and month-end close.
5. **Governance** — committee, office bearers, meetings, agenda, notices, quorum/evidence, minutes, resolutions, action owners, approvals and handover.
6. **Compliance & audit** — applicability register, due-date calendar, evidence vault, filing tracker, statutory books, audit queries, management replies, rectification tracker and auditor read-only workspace.
7. **Reports & annual close** — monthly MIS, income/expense, receipts/payments, balance sheet inputs, arrears, deposits, vendor ledger, budget variance, asset register, meeting/action report, annual report pack and export index.
8. **Documents & records** — indexed documents, version history, expiry reminders, access logs, retention policy and secure export.
9. **Administration & controls** — roles, granular permissions, approval limits, master data, bilingual labels, notification settings, data retention, backup/restore drills and security events.

## Proposed access model

| Role | Default access intent |
|---|---|
| Member | Own flat statement, receipts, notices, documents and service requests |
| Helpdesk / Facility operator | Requests, incidents, work orders and assigned asset tasks |
| Accountant / Data-entry operator | Draft vouchers, receipts and reconciliations; no approval of own entries |
| Secretary | Member records, governance, notices, documents and compliance coordination |
| Treasurer | Finance, budgets, bank reconciliation, vouchers and finance approvals |
| Chairman | Society-wide oversight and designated high-risk approvals |
| Auditor | Read-only ledgers, registers, supporting evidence, exports and audit trail |
| System administrator | User/security configuration and technical health; no automatic authority to approve financial transactions |

The deployed application currently implements MEMBER, CHAIRMAN, SECRETARY, TREASURER and AUDITOR roles. Additional operational roles and granular permissions are a planned implementation, not yet available.

## Add-as-you-go master data

The intended pattern is an audited master register with:
- A stable code, display name, optional Marathi name, active/inactive state and effective dates.
- Searchable suggestions plus an **Add new…** action beside the selector.
- Duplicate detection and validation.
- Permission checks and optional approval for controlled lists.
- Historical records retaining the original label/code if a master item is later renamed or retired.

This is not implemented across all dropdowns yet. Do not bypass current server-side validation by accepting arbitrary values in the browser.

## Delivery sequence

- **Phase 1 — Experience:** command-centre visual language, quick mobile navigation, search affordance, readable density and accessible motion.
- **Phase 2 — Master data:** reusable add-as-you-go registers for expense heads, vendors, asset types, request categories, meeting types and document types.
- **Phase 3 — Governance & access:** additional staff roles, granular permissions, approval limits, assignment queues and role-specific home screens.
- **Phase 4 — Finance controls:** chart of accounts, bank reconciliation, month-end close, audit schedules, opening balances and controlled financial exports.
- **Phase 5 — Compliance & annual pack:** applicability review with CA/advocate, evidence workflow, statutory registers, audit query/rectification workflow and annual report assembly.
- **Phase 6 — Production hardening:** persistent hosting, off-site encrypted backups, restore drills, monitoring, security review, data migration and user acceptance testing.

## Important production boundary

A static demo is a visual sample only: forms do not persist. A free hosting tier may sleep, have ephemeral storage or impose resource limits. Do not store actual member, bank, identity or financial records on a public sample deployment. Before production, verify persistent storage, HTTPS, access controls, backup/restore, notifications, privacy and applicable Maharashtra co-operative housing society requirements with the society's CA and advocate. This software does not certify legal or statutory compliance.


## Delivered accountable ownership and personal work queues

- Committee actions and work orders can now be assigned to a registered, active committee officer. Assignment is stored as a user relationship rather than relying only on free-text labels.
- Committee actions preserve the human-readable owner label for external groups / sub-committees and legacy records. Work orders separately retain vendor assignment and internal accountability.
- Added a personal `My assigned work` queue for each signed-in officer, with due-date and overdue indicators. Members cannot access the officer queue.
- Added schema v7 migration with nullable foreign-key columns so existing tasks and records remain compatible.
- Assignment creation is recorded in the existing audit trail. This phase does not create additional staff roles or send automated notifications.

## Delivered task accountability experience

- Added a task command centre that combines open committee actions and work orders, highlighting overdue items, work due in seven days and tasks without target dates.
- Added evidence-first closure: committee actions and work orders cannot be marked complete without a short outcome / service-report note. Closure notes are retained on the record and included in the audit event metadata.
- The command centre is read-only navigation and does not grant new permissions. Existing maintenance-management checks still govern task updates.
- Staff-account assignment, automatic escalation notifications and reminder delivery remain future work; the dashboard states this boundary clearly.

## Delivered workspace experience

- The office overview now opens with a role-specific launchpad for Chairman, Secretary, Treasurer and Auditor.
- Launchpad destinations are filtered using the same server-side permission policy as the underlying routes; this is navigation assistance, not a replacement for route authorization.
- Auditor launch links are read-only destinations. Operational roles beyond the five currently supported roles remain planned until dedicated permissions, assignment queues and tests are delivered.


## Delivered controlled data intake and monthly MIS export

- Added a role-protected Data Import Centre for the vendor master with a downloadable CSV template and current-register export.
- CSV intake validates the file type, UTF-8 content, exact column set, required values, email syntax, row widths and a 2 MB limit. Any invalid row aborts the batch; duplicate vendor names are skipped rather than overwritten.
- A successful import runs in one database transaction and appends an audit event containing the operator, source filename, row counts, parser version and SHA-256 file fingerprint. The uploaded file itself is not retained.
- Added a monthly MIS CSV export combining bill issue activity, cleared receipts and recorded vendor vouchers by month. It is an operational activity summary, not a cash-flow statement or audited financial statement; receipts and bills may differ in timing and allocation.
- This first upload workflow intentionally supports vendors only. Member, bank, payment and voucher migrations require dedicated field mapping, reconciliation, maker-checker approval and rollback design before enabling bulk writes.


## Delivered audit assurance and corrective-action workflow

- Added an audit observation register with numbered references, severity, control area, source reference, accountable committee owner and target date.
- Management response captures the explanation, corrective action, evidence reference, revised owner and due date.
- Closure requires a response, action and evidence reference, and a different user from the original finding creator. Every create, response and closure is recorded in the hash-chained audit log.
- Permissions separate observation creation, management updates and closure verification. Auditor role can raise findings and read records but cannot change management responses; auditor or chairman may verify closure, subject to creator-separation.
- This is an internal assurance workflow. It does not establish statutory audit independence or replace an appointed auditor's professional judgement.


## Delivered cross-functional Society Intelligence Radar

- Added a read-only /admin/intelligence command view that derives transparent control signals across committee actions, work orders, asset servicing, warranties, compliance, approvals, audit observations, member requests and approved-budget variance.
- Each signal carries a severity, count, plain-language explanation and link to the authoritative source register. A compact exception register provides record-level drill-through.
- Added data-quality warnings for assets without a next-service date and member requests older than seven days.
- Rules are explicit and deterministic; the page does not make autonomous decisions, label people, or claim that an alert proves wrongdoing or statutory non-compliance.
- Budget signals use recorded voucher entries only; they are not bank reconciliation. The radar is only as complete as the data entered and must be reviewed by committee members.


## Delivered financial voucher maker-checker control

- New vendor vouchers are created as PENDING_APPROVAL and create a linked approval request in the same database transaction.
- The approval queue identifies the voucher, vendor, description, amount, maker and decision history. The maker cannot approve their own request.
- A second authorised officer's approval changes the voucher to APPROVED; rejection changes it to REJECTED. Failed decisions leave the approval and voucher unchanged.
- Approved-spend, budget variance, monthly spend, vendor spend and TDS quarter summaries now exclude pending and rejected vouchers. TDS threshold calculations consider approved and pending vouchers to avoid ignoring already-submitted vendor amounts.
- Existing historical vouchers migrate as APPROVED so prior records are preserved.
- Voucher approval is an internal control over the recorded voucher. It does not initiate a bank transfer, confirm a bank debit, or replace bank reconciliation and invoice verification.


## Delivered bank reconciliation workbench

- Added a controlled bank-statement CSV import with UTF-8 validation, a template, a 2 MB limit, exact-file SHA-256 duplicate refusal, row fingerprints and an audited batch register.
- Added a read-only statement-to-ledger matching workbench. Credits can be linked to cleared member receipts; debits can be linked to approved vendor vouchers.
- Matches are exact-amount, direction-aware, one-to-one and recorded transactionally with operator and timestamp. The system never auto-matches or creates accounting entries from a bank line.
- Chairman and Treasurer can import and match; Auditor and other authorised office roles can inspect the reconciliation view without changing it.
- Unmatched statement lines older than three days feed the Society Intelligence Radar.
- The workbench does not reconcile opening/closing balances, create missing ledger transactions, or certify a complete bank reconciliation. Reference, date, payee and supporting evidence still require human review.


## Platform evolution — integrated Society Intelligence Platform

The next product direction is an evidence-led operating platform that connects people, homes, money, procurement, assets, governance, compliance and documents through stable relationships and traceable events. “Above ERP” means better decision support and workflow orchestration; it does not mean autonomous financial decisions or unsupported legal certification.

### Non-negotiable architecture

- **System of record:** transactional relational database. Every financial amount is stored in integer paise; every business record has a stable ID, creator, timestamps and provenance.
- **Document system:** object/file storage for original documents, with database metadata, content hash, version, access classification, related entity IDs and retention policy.
- **Event and audit layer:** append-only business events, hash-chained audit trail, idempotency keys for imports, explicit correction/reversal rather than destructive edits.
- **Workflow layer:** maker-checker, delegated ownership, due dates, escalation rules, evidence requirements and state transitions enforced on the server.
- **Intelligence layer:** transparent deterministic rules first; every alert explains its source records, calculation, confidence/coverage limitations and suggested human next step. No opaque risk score about individuals.
- **Experience layer:** role-specific home screens, Marathi/English, mobile-first progressive disclosure, keyboard accessibility, reduced motion and printable exports.
- **Deployment boundary:** no paid service is to be introduced without explicit approval. Static hosting remains a fabricated-data demo; real operations require persistent storage, secrets management, secure authentication, backups and restore testing.

### Google Drive storage decision

Google Drive is approved as an optional **document repository and encrypted backup destination**, not as the primary relational database or transaction ledger.

Recommended integration model:
1. Keep operational records and relationships in the HSMS database.
2. Store uploaded files in a society-controlled Drive folder (or Shared Drive where available); keep only Drive file ID, parent folder ID, MIME type, size, checksum, version, classification and related record IDs in HSMS.
3. Use OAuth 2.0 with the narrowest viable Drive scope. A backend service must hold refresh tokens / credentials; never expose client secrets, service-account keys or access tokens in browser JavaScript or public repositories.
4. Provide explicit connect/disconnect, folder selection, upload/download, permission review and audit logging. Avoid public-link sharing by default.
5. Encrypt sensitive backups before upload; verify checksum after download and run periodic restore drills. Keep at least one independent backup copy so a Drive account deletion or permission mistake cannot destroy the only copy.
6. Use appDataFolder only for private app configuration/state, not society documents requiring member/committee visibility; Google documents that appDataFolder is hidden and cannot be shared.
7. Treat quota, account ownership, storage limits, OAuth consent and data-retention policy as deployment prerequisites. A personal account must not become the only owner of society records.

**Decision:** Drive is a useful storage adapter for files. It is not a substitute for SQLite/PostgreSQL transactions, referential integrity, concurrent writes, ledger controls or database backups. Drive integration remains disabled until a society-controlled Google account / Shared Drive, folder ownership, OAuth consent and secret storage are configured and tested. No credentials are to be committed to Git.

### Next build sequence — controlled and reversible

**A. Migration control plane**
- Import batches with source file hash, parser version, operator, timestamp, row counts and dry-run result.
- Entity-specific mapping for flats, people, vendors, assets, opening balances, receipts and vouchers; never infer missing identities or financial values.
- Duplicate detection with deterministic keys plus a human resolution queue; do not silently merge people or flats.
- Preview create/update/skip/reject counts and field-level errors before commit.
- Financial migration requires opening/closing control totals, source-to-target reconciliation, independent reviewer approval and a batch rollback/compensating-entry plan.
- Preserve source references and original values. Bulk import must not bypass maker-checker or audit controls.

**B. Procurement and contract intelligence**
- Requisition → approval → invitation to quote → sealed/controlled quotation intake → side-by-side comparison → conflict declaration → award approval → purchase/work order → invoice/voucher → bank match → vendor performance.
- Record scope, quantity, tax treatment, validity, exclusions, delivery schedule, warranty, AMC, service levels and evaluation rationale.
- Require minimum comparable quote rules configurable by policy; allow documented single-source exception with independent approval.
- Prevent requester/maker from approving their own award or payment; preserve every version and decision.
- Vendor scorecards must show measurable delivery, quality, response and cost evidence, not subjective hidden ratings.

**C. Executive intelligence and annual governance**
- Cross-link budget commitments, purchase orders, invoices, vouchers, bank lines, assets, warranties and service outcomes.
- Show committed vs approved vs invoiced vs paid spend; flag duplicate invoices, split purchases, missing evidence, expired quotes and unusual variance for human review.
- AGM pack builder: agenda, notice, attendance, quorum inputs, resolutions, minutes, assigned actions and evidence index. Legal quorum and notice rules remain configurable and must be validated by the society's professional adviser.
- Annual close checklist with ledger/control totals, bank statements, deposits, member balances, vendor balances, asset register, compliance evidence and export manifest.

### Data trust and intelligence standards

- Every KPI must disclose its formula, period, included statuses and missing-data caveat.
- “Zero” must never be displayed when the source is missing; distinguish zero, not recorded, not applicable and incomplete.
- Reconcile totals at each boundary: source file → accepted rows → database records → report totals.
- All imports are dry-run first; no silent overwrite. Re-running the same source file must be idempotent.
- Every alert links to source records and can be acknowledged, assigned, resolved with evidence or dismissed with a reason.
- AI may summarise or explain records only after permission filtering; AI must not post entries, approve purchases, alter member balances or make legal/tax determinations.

### Delivery gates

1. Architecture and threat model approved; current schema and permission boundaries reviewed.
2. Migration preview and reconciliation test fixtures pass; malformed and duplicate batches are rejected safely.
3. Procurement workflow passes maker-checker, conflict, evidence and audit-chain tests.
4. Cross-module reports reconcile against fixture ledgers and statement lines.
5. Marathi usability testing with non-technical committee users.
6. Persistent production environment, secrets, off-site backups and successful restore drill verified before real data is entered.
