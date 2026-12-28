# ClearBlock Product Integration Map V1

**Purpose:** Turn the existing feature-rich application into one coherent, stakeholder-led Society Operations Platform.
**Baseline reviewed:** `feat/service-casebook-audit-timeline`, head `615c29c21ff0557b7cc75d53a595ddadd9aa9c64` (28 December 2026).
**Status:** Integration contract and capability/gap map. This document does not claim every target portal or workflow is implemented.

## 1. Product operating loop

ClearBlock is one application and one authoritative society record set, not a collection of independent dashboards.

`Stakeholder login → role/scope resolution → personal work queue → create/update record → server validation → evidence and provenance → review/approval → shared record → role-specific dashboard → decision/action → verified closure → MIS/annual/CA output`

All dashboards and exports must read the same underlying records. A dashboard KPI must drill into the records and source evidence behind it. No report-specific copy of financial totals. Missing, provisional, disputed, unreconciled and verified data remain visibly distinct.

## 2. Current application integration spine

The application already registers a broad set of connected domain modules in `src/app.js`: member and office pages; billing, payments and receipts; document and data-import workflows; bank reconciliation and opening-balance controls; procurement, contracts, purchase-order fulfilment and vendors; assets, inventory, work orders and utilities; governance, meetings and action tracking; compliance, statutory references and audit evidence; financial close; service experience, resident requests and service casebook; society intelligence, decision dossiers, scenario studio, outcome/lifecycle assurance and guided operations.

The current feature branch is 30 commits ahead of `main` and has no commits behind it. Its latest commit's push CI run (run 3137) completed successfully. The integration work should continue from this branch and preserve its tested service-casebook work.

### Shared platform rules

- Server resolves identity, role, flat relationship and permissions; browser-supplied role/society/member identifiers never confer access.
- Every write uses the existing authenticated request pipeline, same-origin and CSRF protections, server-side validation, transaction boundaries and audit event patterns.
- Financial values remain integer paise; reports are read-only; posted financial history is corrected by controlled reversal/adjustment, never silent overwrite.
- Evidence keeps source, uploader, timestamp, version/checksum and review state where supported.
- Dashboards use existing deterministic SQL/rule-based modules. Do not present deterministic intelligence as a live generative AI agent.
- Marathi and English should be available on common journeys; mobile-first task completion is the default.
- Public demo remains synthetic-only. No real society/member/bank data until durable storage, backup/restore, access, upload and security gates are independently proven.

## 3. Stakeholder-to-workflow-to-decision map

| Stakeholder / login today | Own input and interactions already present | Decision view / outputs already present | Integration gap / next work |
|---|---|---|---|
| Resident / MEMBER | Own requests, request feedback, own-flat documents and confirmations, notices/acknowledgements, own statement/receipt and permitted data export | Member home, action centre, statement, request journey, document status, notices and gate alerts | Complete one resident home that brings bills, service, documents, notices, meeting papers and personal pending actions together; verify all links and privacy boundaries |
| Chairman / CHAIRMAN | Society/committee administration, delegated approvals, escalations and permitted operational/financial actions | Role workspace, overview, tasks, approvals, control room, governance, finance and assurance views | One prioritised decision inbox with impact, authority, source evidence, deadline and next action; avoid duplicate dashboard KPIs |
| Secretary / SECRETARY | Member/flat records, notices, meetings/minutes, governance actions, documents and compliance coordination | Secretary workspace, service desk, governance, compliance, documents, ownership and committee views | Connect meeting resolutions to accountable work, compliance evidence and AGM pack; expose missing records and deadlines |
| Treasurer / TREASURER | Bills, receipts, allocations, vouchers, bank imports/reconciliation, budget and close inputs subject to existing policy | Treasurer workspace, collection/ageing, ledger, bank reconciliation, vouchers, finance assurance and annual close | Tie each financial KPI to source register and reconciliation; keep unresolved opening balance, bank and classification exceptions visible |
| Auditor / AUDITOR | Audit observations and permitted review notes; no authority to rewrite management books | Read-oriented finance, audit, compliance, evidence, exports and close-review views | A scoped audit room with period freeze, PBC checklist, evidence request/response, versioned schedules and auditor-supplied signed opinion |
| Gate operator / GATE (derived from active gate operator assignment) | Visitor/contractor entry, gate events and shift activity | Gate desk and member approval/alert interactions | Formalise shift handover and incident follow-up; preserve strict boundary from finance and member ledgers |
| Maintenance / facility operator | **No distinct staff login role currently**; some work-order and service actions are available to existing office roles with permissions | Work orders, assets, facilities reliability, utilities and service casebook | Add a distinct least-privilege staff role only after a permission matrix and security review; do not broaden current roles by convenience |
| Vendor / contractor | Procurement records can be entered by office users; **no vendor self-service login is currently evidenced** | Internal vendor intelligence, PO/delivery/invoice assurance | Future vendor portal: own profile, quote, declarations, PO, delivery, invoice and service evidence; no access to competitor bids, society member ledgers or own approvals |
| CA / external auditor | **No separate CA identity or portal currently evidenced**; existing AUDITOR role is the closest internal read/review role | Financial close, audit evidence, exports, compliance and source registers | Create scoped, time-bound, read-only external reviewer access only after privacy/security approval; CA must not post/approve management books |
| Registrar / statutory authority | No direct authority login/integration evidenced | Statutory filing evidence and export preparation through society users | Record acknowledgement/filing receipts; do not claim portal integration or filing without proof |
| Builder / handover party | No external builder login evidenced | Internal handover/document workflows where available | Time-bound submission and discrepancy-response workspace is future scope, not current capability |

**Important:** The database's user role constraint currently contains CHAIRMAN, SECRETARY, TREASURER, AUDITOR and MEMBER. Gate access is overlaid through active gate-operator assignment. The application policy does not currently establish separate vendor, maintenance-staff, external-CA, Registrar or builder roles. Do not add these casually: role/schema/auth changes are security-sensitive and require explicit founder approval after a complete permission design.

## 4. Connected end-to-end journeys

### A. Resident issue to independently reviewed closure
Resident submits request and evidence → office triages and assigns → maintenance job is linked where needed → staff records inspection/scope/progress/completion evidence → independent reviewer verifies or returns completion → resident receives safe progress and submits feedback → service casebook retains the connected timeline → service MIS aggregates the outcome.

Acceptance: member can see only their own case; internal notes/costs and other residents' data remain hidden; active linked work blocks premature closure; each status has actor/time/source; no claim of workmanship certification.

### B. Society expense from need to audit evidence
Committee resolution/budget authority → procurement request → vendor declarations and comparable quotes → approval/award → PO → delivery/inspection → invoice verification → voucher/payment workflow → bank reconciliation → annual close → CA workbook and source manifest.

Acceptance: all stages link by stable IDs; vendor cannot approve its own work; delivery and invoice differences are visible; no posting, tax treatment or payment authority is inferred from a dashboard.

### C. Resident money to reconciled society records
Approved rate card and bill → receipt/payment → allocation/unallocated balance → bank statement import → corroborated match and exception review → member ledger and collection MIS → financial close and audit schedules.

Acceptance: no missing balance becomes zero; reversals retain lineage; bank matches show corroboration and reviewer; member view is own-flat scoped; annual close cannot be marked reconciled/audited without the required evidence.

### D. Governance decision to accountable outcome
Notice and meeting pack → attendance/quorum evidence → minutes and resolution → assigned owner/due date → execution workflow → source evidence → independent closure where required → committee dashboard and AGM/annual report.

Acceptance: decision authority is traceable to minutes/delegation; overdue actions have an owner; closure is not inferred from a status label alone.

### E. Statutory obligation to filing evidence
Applicability assessment → due-date owner → required documents and schedules → preparer review → authorised signatory → filing/portal submission outside ClearBlock unless separately integrated → acknowledgement/receipt upload → filed status and audit trail.

Acceptance: NOT APPLICABLE has reviewed rationale; FILED requires acknowledgement; ClearBlock never claims legal compliance solely because a task is green.

## 5. One dashboard contract, different role scopes

Each role home should use the same information architecture, with role-appropriate data:

1. **My work:** assigned tasks, submissions returned, approvals awaiting the user, deadlines.
2. **Decisions needed:** decision requested, delegated authority, impact, alternatives, evidence and prior approvals.
3. **Exceptions and risks:** missing source, overdue, disputed, duplicate, unreconciled, failed control or blocked item.
4. **Performance:** period, numerator/denominator, target/basis, comparison and freshness.
5. **Recent activity:** relevant changes, actor, timestamp and linked evidence.
6. **Drill-down:** underlying records and documents, filtered by server-enforced role and ownership scope.
7. **Reports:** only outputs the role is authorised to view/export.

A role home is complete only if the user can start the next permitted action from the dashboard, finish it, and see the resulting record and next owner without searching unrelated modules.

## 6. Integration delivery sequence

### I0 — Capability inventory and route integrity
- Map every registered route to role, read/write action, source table, audit event, input form, downstream workflow and report.
- Identify orphan routes, duplicate KPIs, stale navigation links, unowned records and write actions without visible downstream state.
- Test role allow/deny matrix, member ownership and export/attachment parity.
- No schema or permission changes in this step.

### I1 — One role home and task inbox
- Consolidate existing member action centre, officer work queues, gate desk and role workspaces.
- Present only actionable, deduplicated tasks and decisions with source links.
- Ensure a completed action disappears from the pending queue and appears in activity history.
- Preserve existing route compatibility; no broad navigation rewrite before route inventory.

### I2 — Workflow handoffs
- Link resident request → work order → completion evidence → independent review → feedback.
- Link governance resolution → action owner → proof → closure.
- Link procurement → PO → delivery → invoice → voucher context.
- Link finance records → bank reconciliation → annual close and evidence pack.
- Use stable references and explicit state transitions, not copied free-text summaries.

### I3 — Stakeholder-owned entry expansion
- Improve existing resident/member and current office-role input journeys.
- Add missing staff/vendor/external-reviewer roles only after explicit permission model approval and tests.
- Every new form needs source, validation, evidence, owner, status, review and correction lineage.

### I4 — Reporting and decision layer
- Build report queries from authoritative source records and frozen cutoffs.
- Implement MIS-01–24 and CA/PBC schedules only where field-level source mappings exist.
- Mark unsupported columns and schedules as unavailable; never fabricate values.
- Same filters and access scope for screen, PDF, XLSX and CSV.

### I5 — Production readiness and release
- Prove persistent storage, encrypted off-instance backups, database+vault restore, monitoring, upload controls, access review and incident response.
- Complete synthetic-to-production migration rehearsal and independent security review.
- Obtain CA/legal review for applicable accounting/statutory templates.
- Founder approval remains required for live data, schema migration, accounting rules, new roles/permissions, external notifications, paid services and production deployment.

## 7. Definition of a stitched product

ClearBlock is not “stitched” merely because every module has a menu link. It is stitched when:

- A stakeholder can sign in and land in a useful role-specific workspace.
- Every input enters the correct authoritative record and retains provenance.
- The next stakeholder receives the right work item without duplicate re-entry.
- Approvals and independent checks enforce authority and separation of duties.
- Dashboards show decisions and exceptions, not disconnected vanity metrics.
- Every KPI drills into permitted source records and evidence.
- Corrections propagate to all views and create history.
- Reports reproduce from versioned source data and disclose missing coverage.
- Automated tests prove both permitted and forbidden access.
- The product remains usable if AI/notifications are unavailable.

## 8. Non-negotiable current limitations

- The latest feature branch CI is green for its latest commit, but this does not certify every unmerged branch or production deployment.
- The existing product has five database user roles plus the gate-operator overlay; it is not yet a complete external stakeholder identity platform.
- The annual/statutory report contracts are specified; the complete 24 MIS and 28 CA schedules are not thereby implemented.
- The AI Companion is not a live generative AI agent; deterministic intelligence modules remain the current source of operational insight.
- A static demo is not a durable production system of record.
- No new schema, financial policy, access role, production data, provider, paid infrastructure or deployment is authorised by this integration map.

## 9. Immediate next engineering slice

Start I0 on the existing integration branch: produce the route-to-role-to-source-to-output inventory, run the existing automated test suite in CI, and fix safe navigation/route/visibility inconsistencies. Then ship I1 as a narrow, tested, read-only consolidation of existing task queues before adding new roles or changing financial workflows.
