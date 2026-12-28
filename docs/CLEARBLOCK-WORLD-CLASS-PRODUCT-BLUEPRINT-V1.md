# ClearBlock World-Class Product Blueprint V1

**Status:** Strategy and architecture baseline — not an implementation or release claim  
**Date:** 28 December 2026  
**Branch:** `docs/world-class-product-blueprint-v1`  
**Product:** ClearBlock A-to-Z  
**Positioning:** Your AI Society Operations Partner  
**Promise:** One society. Every task. One clear evidence trail.

## 1. Purpose and decision

This blueprint changes the product-development method from feature-by-feature additions to outcome-first reverse engineering.

We will study proven product patterns in enterprise ERP, financial close, business intelligence, asset/facilities management, internal controls and Indian community-management software. We will translate the useful patterns into a housing-society operating model. We will not copy proprietary code, protected designs or unverified marketing claims.

The target is one connected operating platform in which:
- every important dashboard number has a defined metric, period, source, owner and drill-through path;
- every report distinguishes verified, provisional, incomplete and unreconciled information;
- every operational workflow has an accountable owner, due date, next action and closure evidence;
- every consequential decision and transaction has the appropriate authority, history and independent check;
- residents, committee, office staff, facility teams, vendors and auditors see role-appropriate experiences;
- AI explains and prepares work over authoritative application records, but never becomes the system of record or bypasses deterministic controls.

This is a target architecture. It must not be described as already delivered.

## 2. Reverse-engineering method

For each benchmark product or workflow, record:
1. User and job-to-be-done.
2. Inputs, records and source of truth.
3. Workflow states and exception paths.
4. Roles, authority and segregation of duties.
5. Metrics, reports and drill-down.
6. Evidence, audit history and retention.
7. Mobile/accessibility and language needs.
8. Failure modes and recovery.
9. What is relevant to a housing society.
10. What ClearBlock should adopt, adapt or deliberately reject.

Benchmark families and public references:

| Benchmark family | Product/reference | Patterns to study | ClearBlock application |
|---|---|---|---|
| Enterprise ERP | SAP S/4HANA and SAP Advanced Financial Closing | Close orchestration, assigned tasks, dependencies, exception handling, review and close status | Annual/monthly close control centre |
| Enterprise performance management | Oracle Cloud EPM / Modern Best Practice | Period close sequence, reconciliations, routed tasks, management reporting, audit trail | Financial close and committee reporting |
| Business intelligence | Microsoft Power BI | Audience-specific dashboards, uncluttered summaries, consistent filters, drill-through to detail | Common MIS design and report navigation |
| Asset/facilities management | IBM Maximo | Asset/location context, preventive maintenance, work-order hierarchy and history | Asset lifecycle and maintenance operations |
| Indian community operations | NoBrokerHood and comparable RWA platforms | Resident self-service, maintenance billing, complaints, gate and facility workflows | Resident/office experience and local operating context |

Public reference material (reviewed 28 Dec 2026):
- Microsoft dashboard design: https://learn.microsoft.com/en-us/power-bi/create-reports/service-dashboards-design-tips
- Microsoft drill-through: https://learn.microsoft.com/en-us/power-bi/create-reports/desktop-drillthrough
- Oracle EPM dashboard design checklist: https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/ebest/designing_design_checklist_overview.html
- Oracle Modern Best Practice, period close to financial reports: https://www.oracle.com/sa-ar/a/ocom/docs/applications/modern-best-practice/mbp-erp-epm.pdf
- SAP Advanced Financial Closing: https://www.sap.com/blogs/sap-advanced-financial-closing
- IBM Maximo work orders: https://www.ibm.com/docs/en/masv-and-l/maximo-manage/cd?topic=overview-work-orders
- IBM preventive maintenance records: https://www.ibm.com/docs/en/masv-and-l/maximo-manage/cd?topic=records-creating-preventive-maintenance
- NoBrokerHood society management overview: https://www.nobrokerhood.com/solutions/society-management-system

These are benchmark inputs, not endorsements or a claim that any single product is the universal best. A deeper product-by-product teardown, hands-on evaluation and competitive matrix remain a planned research deliverable.

## 3. Product experience architecture

### 3.1 One operating model, multiple role workspaces

**Chairman / committee command centre**
- Society health and unresolved exceptions.
- Decisions awaiting authority, overdue commitments and meeting actions.
- Financial position and collection/expense trends with clear status labels.
- Service reliability, asset risks, vendor obligations and resident experience.
- Audit findings, compliance calendar and annual-close readiness.

**Treasurer / finance workspace**
- Demand, receipts, allocations, advances, arrears and ageing.
- Bank statement import, matching, unmatched items and reconciliation status.
- Expense vouchers, approvals, vendor bills and payment status.
- Fund/deposit/liability registers with approved classification.
- Period close tasks, exceptions, reviewer status and financial statements.

**Secretary / administration workspace**
- Member and flat administration, notices, resolutions, documents and correspondence.
- Request triage, accountable officer, due dates, escalation and closure.
- Meeting calendar, agenda, minutes and decision-to-delivery actions.
- Compliance obligations and evidence register.

**Facility / maintenance workspace**
- Asset register, condition, warranty, AMC and service schedule.
- Preventive and corrective work orders.
- Inspection, scope, progress, completion evidence and independent review.
- Vendor/service-level obligations, downtime and repeat failures.

**Auditor / independent reviewer workspace**
- Read-only, period-scoped access.
- Reconciliation and completeness status.
- Samples, source documents, approvals, changes and exceptions.
- Prior findings, management responses, independent closure and evidence export.
- No ability to create or approve the transactions being reviewed.

**Resident workspace**
- Own bills, payments, receipts, statement, deposits and permitted documents.
- Own requests, progress history, responsible office and feedback.
- Notices, community information and service status.
- Clear explanation of what is confirmed, pending or disputed.

**Vendor workspace**
- Assigned scope, work order, milestones, due dates and evidence requests.
- Submission of completion documents and invoice references.
- Review status and authorized payment-status visibility only.

**Security / Gate workspace**
- Minimal gate-specific tasks and information.
- Fast mobile-first interaction.
- No access to finance, member documents or committee administration unless a narrowly approved use case requires it.

### 3.2 Executive dashboard design rules

1. First screen answers: What is healthy? What needs attention? What decision is required today?
2. Show a small number of high-value KPIs, with period, comparison and status—not decorative metric tiles.
3. Every KPI opens a filtered report; every report row opens its source record where the viewer is authorized.
4. Use a consistent global context bar: financial year, period, wing/building, category and status. Filters must be visible and applied consistently.
5. Separate trends, current position, exceptions and actions. Never mix different periods or units on one scale.
6. Prefer readable bars/lines/tables over 3-D or decorative charts. Use colour consistently and never rely on colour alone.
7. Mobile view prioritizes tasks, exceptions and concise KPIs; detailed analysis can be progressively disclosed.
8. Show last refreshed time, data coverage, missing sources and reconciliation state.
9. A dashboard must not imply that an underlying report is audited or complete when it is not.
10. Provide a printable/shareable board pack with report period, generated time, source scope and caveats.

## 4. Master MIS and report catalogue

Every report specification must define: business question, audience, metric definitions, source tables/registers, inclusion/exclusion rules, period logic, filters, reconciliation controls, permissions, export rules, refresh time, drill-through target and acceptance tests.

| ID | Report / MIS | Key measures and dimensions | Required drill-through / controls |
|---|---|---|---|
| MIS-01 | Executive society health | Open risks, overdue actions, collection, expense trend, service ageing, asset availability, audit exceptions | Each metric to underlying report and action owner |
| MIS-02 | Demand and billing | Demand raised, billed flats, rate/category, period, adjustments | Bill, flat and approved rate-card version |
| MIS-03 | Collection performance | Demand, collected, outstanding, advance, collection %, ageing buckets | Receipt, allocation, bill and member statement |
| MIS-04 | Arrears and recovery | Outstanding by age, flat, wing and follow-up status | Member-scoped record, notices and follow-up history |
| MIS-05 | Member ledger / statement | Opening, charges, receipts, adjustments, closing and source references | Each ledger line to source voucher/receipt; fail closed on incomplete opening evidence |
| MIS-06 | Bank reconciliation | Book balance, bank balance, matched, unmatched, duplicate, timing and exceptions | Statement line, book entry, match decision and correction history |
| MIS-07 | Income and expenditure | Period/category/account, budget vs actual where approved, variance | Voucher, bill, approval, source and account mapping |
| MIS-08 | Cash/bank/fund position | Account-wise balances, restrictions and reconciliation state | Account register and bank evidence; no unsupported consolidated balance |
| MIS-09 | Deposits and liabilities | Opening, received, adjusted, refunded, closing by approved category | Receipt, authorization, refund/adjustment and supporting evidence |
| MIS-10 | Vendor and procurement | Requests, quotations, comparisons, PO, delivery, invoice, approval and performance | Complete procurement decision lineage |
| MIS-11 | Work-order operations | Open/overdue jobs, priority, asset, owner, stage, downtime and repeat work | Job file, inspection, scope, updates, completion and independent review |
| MIS-12 | Asset lifecycle | Asset inventory, condition, criticality, warranty, AMC, maintenance and replacement | Asset record, work orders, service history and evidence |
| MIS-13 | Preventive maintenance | Due/overdue schedule, completed work, missed tasks and repeat failures | PM schedule, generated work order and completion evidence |
| MIS-14 | Resident request / grievance | Volume, ageing, category, assignment, response, resolution and feedback | Private resident case and internal service casebook with separate visibility |
| MIS-15 | Staff and service performance | Workload, overdue tasks, response/resolution time, quality-review return rate | Assigned tasks and evidence; avoid simplistic punitive ranking |
| MIS-16 | Compliance calendar | Applicable obligation, source, due date, owner, status and evidence | Obligation record, filing/receipt and reviewer |
| MIS-17 | Governance and decisions | Meetings, quorum evidence, resolutions, conflicts, action owner and due date | Agenda, minutes, resolution, approvals and delivery evidence |
| MIS-18 | Audit and assurance | Findings by severity, age, owner, response, evidence, reviewer and closure | Finding dossier and independent closure trail |
| MIS-19 | Document custody | Document type, owner/scope, version, checksum, expiry, verification and access | Document version, upload source and access history |
| MIS-20 | Annual society report | Year summary, income/expenditure, balance-sheet views where supported, collections, assets, service, governance and audit | Every published figure to period-specific source report and approval |
| MIS-21 | Water and utility consumption/cost | Month-wise tanker count/volume/cost, municipal supply, electricity and DG fuel | Supplier invoice, delivery evidence, meter/reading and voucher |
| MIS-22 | Budget and forecast | Approved budget, commitments, actuals, variance and forecast assumptions | Budget approval, source actuals and versioned assumptions |
| MIS-23 | Resident experience | Request feedback, service themes, communication reach and unresolved concerns | Aggregated privacy-safe insights; individual feedback access remains scoped |
| MIS-24 | Data quality and migration | Missing/duplicate records, unresolved mappings, control totals and rejected rows | Source file, row-level exception, correction and reconciliation |

### Annual report pack

The annual pack should be a controlled collection, not one unqualified PDF:
- Management/committee overview.
- Period-specific income and expenditure.
- Balance sheet and fund/liability statements only when the accounting ledger and classifications support them.
- Demand/collection/arrears analysis.
- Bank reconciliation and period-close status.
- Vendor, procurement and major expense schedules.
- Asset and maintenance summary.
- Resident request/service performance.
- Governance resolutions and pending actions.
- Compliance status and supporting evidence.
- Audit observations, management replies and independent closure.
- Data limitations, unresolved exceptions, approvals and generation metadata.

Do not label operational summaries as audited accounts, statutory statements or CA-certified reports. Tax, accounting classification and statutory applicability require professional review.

## 5. Audit, internal-control and evidence architecture

Use the Three Lines Model as a governance reference: operational management owns and controls work; oversight functions monitor and challenge; independent assurance evaluates. ClearBlock should support this separation without pretending software replaces an auditor.

### 5.1 Control matrix

| Control ID | Control objective | Minimum system evidence |
|---|---|---|
| CTRL-01 Identity and scope | Only authorized person and society/flat scope can act | Authenticated actor, tenant/role/flat scope, server-side authorization result |
| CTRL-02 Maker-checker | Initiator cannot approve own consequential action | Maker/checker identities, timestamps, rejected self-approval test |
| CTRL-03 Authority | Action follows documented delegation/committee authority | Policy/version reference, approval event and limits |
| CTRL-04 Completeness | Missing/duplicate source data is not silently treated as zero or complete | Completeness checks, explicit unknowns and blocked definitive totals |
| CTRL-05 Accuracy | Calculations reconcile to independently reproducible source records | Formula/version, source IDs, control totals and test fixtures |
| CTRL-06 Period integrity | Financial periods are controlled and adjacent periods reconcile | Period boundaries, opening/closing linkage, adjustments and reviewer |
| CTRL-07 Bank integrity | Imported statements and matching decisions preserve provenance | File fingerprint, account, line IDs, match criteria and correction trail |
| CTRL-08 Change management | Material changes are attributable and reviewable | Before/after values, actor, timestamp, reason and immutable event reference |
| CTRL-09 Evidence custody | Documents retain ownership, version and integrity context | Uploader, scope, checksum, version, access and verification history |
| CTRL-10 Procurement | Selection and commitments have transparent lineage | Request, quotations, comparison, conflict declarations, approval and PO |
| CTRL-11 Work completion | Completion has evidence and, where required, independent review | Work stages, actor, evidence reference, reviewer separation and outcome |
| CTRL-12 Reconciliation | Independent source-to-ledger checks are possible | Reconciliation statement, unmatched list, resolution and sign-off |
| CTRL-13 Exception management | Exceptions cannot disappear without disposition | Severity, owner, due date, action, evidence, reviewer and closure |
| CTRL-14 Export safety | Exports respect scope and resist spreadsheet formula injection | Export authorization, safe cell encoding, generated-by/time and audit event |
| CTRL-15 Privacy | Only minimum required data is exposed to each role | Data classification, field/route matrix, negative access tests |
| CTRL-16 Backup and recovery | Recovery is testable and auditable | Backup inventory, integrity verification, isolated restore evidence and recovery result |
| CTRL-17 Report integrity | Published report can be reproduced for its period and filters | Report definition version, data cutoff, filters, source IDs and output hash |
| CTRL-18 AI governance | AI can only use narrow, authorized, read-only tools initially | Tool schema, policy decision, source citations, prompt-injection tests and evaluation record |

### 5.2 Evidence chain

For every important task or transaction, preserve the relevant sequence:

**Source → Initiation → Validation → Authority → Execution → Evidence → Reconciliation → Independent review → Closure**

Not every workflow needs every stage. The applicable stages must be defined by risk and authority. An audit log alone does not prove the underlying event was true, the work was good, the invoice was correct or a statutory obligation was met.

### 5.3 Exception states

Use explicit states such as:
- VERIFIED — required evidence and checks passed for the stated scope.
- PROVISIONAL — usable for operational awareness but not final.
- INCOMPLETE — required source or evidence is missing.
- UNRECONCILED — related records do not agree.
- EXCEPTION — rule or threshold failed and needs disposition.
- NOT APPLICABLE — documented reason and authority.
- NOT REVIEWED — no independent assurance yet.

Never map missing data to zero, missing review to approval, or a warning to a passed control.

## 6. Data and reporting architecture

### 6.1 Layered model

1. **Operational systems of record:** residents/flats, requests, work orders, assets, vendors, procurement, notices, documents, receipts and vouchers.
2. **Financial ledger:** chart of accounts, journals, subledgers, posting rules, period controls, opening balances, bank reconciliation and financial statements. This requires a separately approved accounting design and professional review.
3. **Evidence and audit events:** source references, actor, authority, before/after, timestamps, evidence metadata, review and closure.
4. **Canonical reporting model:** consistent dimensions and definitions for society, flat, wing, period, account/category, vendor, asset, request and workflow owner.
5. **Metric/semantic layer:** versioned formulas, time windows, denominators, status definitions and permitted aggregation.
6. **Report and dashboard layer:** role-aware filters, drill-through, exports and board packs.
7. **AI read-only assistance layer:** typed tools over approved report queries and source records, with citations and freshness.

Do not build parallel calculations independently in each dashboard. One metric definition should power all relevant views.

### 6.2 Metric contract

Each KPI/report measure must have:
- Stable ID and human-readable name.
- Business definition and formula.
- Unit, sign convention and rounding.
- Period/date basis and timezone.
- Included/excluded statuses.
- Source registers and data freshness.
- Completeness/reconciliation prerequisites.
- Role and row/field access rules.
- Drill-through target.
- Owner and change/version history.
- Synthetic tests including boundary, missing, duplicate and reversal cases.

### 6.3 Financial architecture boundary

The current product contains useful financial workflows and assurance concepts, but they must not be represented as a complete double-entry accounting system without a verified chart of accounts, journal/subledger design, posting controls, period close, bank reconciliation, financial statement mapping and CA review.

Any change to accounting rules, opening balances, fund/deposit classification, member balances, GST/TDS/tax/interest, statutory treatment or financial posting remains founder-gated and requires the appropriate CA/committee review. This blueprint does not select those policies.

## 7. Current repository baseline — evidence-aware assessment

This is a first-pass inventory based on repository documentation and the known implementation work as of 28 Dec 2026. It is not a fresh full source audit or pilot acceptance.

| Capability | Baseline assessment | Next evidence/action |
|---|---|---|
| Resident service requests and private tracking | Implemented in part; member-owned detail and progress history exist | Exact-head browser/mobile and privacy journey tests |
| Committee service casebook and action desk | Implemented in part; internal case file, assignment/progress actions and linked work context exist | Validate role matrix and full lifecycle |
| Work-order stages and independent review | Implemented in part; inspection/scope/progress/completion and separate review path exist | Verify evidence completeness, exceptions and user journeys |
| Facilities reliability/request integration | Implemented in part | Connect asset PM schedules, vendor obligations and reporting |
| Annual financial close readiness/review history | Implemented in part; checklist/snapshot/review history exists | Validate period continuity and evidence coverage; not a complete ledger |
| Bank-to-member statement pilot | Draft PR #219; independent review requested changes | Keep draft; remediate financial continuity, opening completeness, matching, parsing and export findings; resolve founder policy decisions |
| Request-resolution permission correction | PR #193 open; security-sensitive | Exact-head independent formal approval and explicit founder approval before merge |
| Migration CSV formula hardening | Narrow whitespace/control-prefix fix recorded on separate branch; no test result claimed in queue note | Recheck exact branch head, CI and isolated review; do not assume passed |
| AI Society Companion | Trust architecture and deterministic intelligence only; no generative provider runtime/tool executor/evaluation harness | Start with deterministic read-only typed tools and synthetic evaluation design |
| Full double-entry accounting | Not established as verified complete capability | Design separately; CA review and founder approval |
| Unified executive MIS and report catalogue | Partial registers/dashboards exist; complete shared metric/report architecture not established | Define canonical metric contracts and traceable drill-through |
| Audit and compliance assurance | Several evidence and review workflows exist; end-to-end audit pack not proven | Control matrix, report reproducibility and independent assurance tests |
| Production readiness | Not established | Complete pilot acceptance checklist; restore, security, UAT, professional and deployment gates |

Known delivery constraints:
- Maximum two open PRs; #193 and #219 currently occupy both slots.
- No third PR until a slot is genuinely free.
- No substantial direct pushes to main.
- Safe documentation and design work may proceed on a dedicated branch.
- Public demo uses fabricated data; static demo persistence is not assumed.
- No paid infrastructure, production cutover, real member/bank data, external notifications or payment activation under this blueprint.
- Production and financial-policy approval gates remain unchanged.

## 8. Prioritized implementation roadmap

### Wave 0 — Product truth and design control (now)
- Publish and maintain this blueprint.
- Build the benchmark comparison matrix with screenshots/notes from publicly accessible product workflows where permitted.
- Map every existing route/module/table/test to the master MIS catalogue.
- Mark each capability IMPLEMENTED, PARTIAL, DESIGNED, NOT BUILT, BLOCKED or NOT VERIFIED.
- Define the shared KPI/report contract and data-quality status vocabulary.
- Produce role-specific dashboard wireframes before changing dashboard UI.

**Exit criteria:** product map, report catalogue, role matrix, metric contract template, baseline gaps and reviewed wireframes.

### Wave 1 — Reporting foundations (safe, read-only first)
- Inventory current sources and query paths for each report.
- Define versioned metrics and common filters.
- Build a report registry with owner, source, freshness, completeness and drill-through metadata.
- Add source-to-report traceability and synthetic fixtures.
- Add report reproducibility metadata and export safety tests.

**Exit criteria:** selected high-value reports reconcile to their source registers and pass missing/duplicate/reversal tests.

### Wave 2 — Executive and role dashboards
- Build the committee command centre around exceptions, decisions and actions.
- Build finance, operations, auditor and resident workspaces from the same metric contracts.
- Make every KPI drill through to an authorized detail view.
- Add mobile-first layouts and Marathi/English labels.
- Use synthetic data for public demonstration.

**Exit criteria:** end-to-end role journeys and report navigation pass browser/device checks.

### Wave 3 — Financial accounting and close architecture
- Design chart of accounts and subledger boundaries.
- Design journal lifecycle, posting, reversal, adjustments and audit events.
- Define period opening/closing and bank reconciliation controls.
- Map financial statements and disclosures.
- Obtain CA/committee approval before implementation of policy-dependent rules or real financial posting.

**Exit criteria:** signed accounting design, independent review, comprehensive synthetic reconciliation tests and explicit founder approval.

### Wave 4 — Audit, compliance and evidence assurance
- Connect audit findings to source workflows.
- Build compliance obligation register with source and due date.
- Build audit sampling and evidence pack.
- Verify backup, restore and report reproducibility.
- Add independent review and closure workflow where appropriate.

**Exit criteria:** independent reviewer can reproduce sampled report figures and trace selected decisions/actions to source evidence.

### Wave 5 — AI Society Operations Partner
- Expose typed read-only tools for approved report and source queries.
- Derive user context and authorization on the server.
- Cite source records, filters, period and freshness.
- Evaluate Marathi/English accuracy, prompt injection, data leakage and refusal behavior using synthetic scenarios.
- Add drafting and preparation before any consequential tool action.
- Provider integration, data transfer and cost require separate explicit approval.

**Exit criteria:** documented evaluation threshold, security review, safe fallback and explicit provider/data approval.

### Wave 6 — Pilot assurance and scale
- Complete the existing 67-check acceptance checklist.
- Run mobile/accessibility, performance, privacy, security, restore and UAT.
- Validate customer-owned low-cost hosting and support operations.
- Obtain customer authority and professional approvals before any live society pilot.

**Exit criteria:** evidence-backed pilot decision; no inference from CI or demo deployment alone.

## 9. Definition of done for any dashboard or MIS

A report/dashboard slice is not done until:
1. The business question and audience are clear.
2. Metric definitions and source registers are documented.
3. Role/row/field permissions are tested server-side.
4. Global filters and period boundaries behave consistently.
5. Every headline metric drills to detail and source.
6. Missing, duplicate, stale, reversed and unreconciled cases are visible.
7. Totals reconcile to source records or are explicitly marked provisional.
8. CSV/PDF exports preserve scope, warnings, filters and generated metadata.
9. Synthetic positive and negative tests pass.
10. Mobile and accessibility checks are recorded.
11. An independent reviewer can reproduce the key result.
12. Any policy-sensitive behaviour has the required founder/professional approval.

## 10. Immediate next engineering work

After this blueprint, the highest-value next task is a **repository-wide MIS Source Map**: enumerate existing routes, modules, database tables, calculations, tests and exports against MIS-01 through MIS-24. Identify duplicate metrics, unsupported figures, missing drill-throughs and evidence gaps. This is read-only analysis and documentation; it must not change accounting logic, permissions, schema or production behavior.

The first dashboard implementation should be selected only after this source map reveals which high-value metrics can be produced accurately from current data.

## 11. Implementation progress against this blueprint

### Slice 1 — Canonical MIS report registry

**Implemented on the dedicated blueprint branch:** `src/report-registry.js` defines the 24-report catalogue, report IDs, domain, priority, intended audiences, source-module/register candidates, drill-through candidates, data classification, control notes and explicit non-certified lifecycle state. The catalogue is immutable and exposes lookup, filtering and summary helpers. It contains no SQL, financial calculations, permission decisions or production data access.

**Verification:** `tests/report-registry.test.js` covers catalogue IDs, metadata contract, source-module existence, immutability and summary counts. GitHub Actions CI passed at commit `7dfeb73909477c3d16512e338fe6abb902643afd`: 270 tests passed, 0 failed; sample-data demo build completed; demo audit passed with 428 HTML pages and 37,034 local links/assets checked. This is repository CI evidence, not a public Render deployment or production acceptance.

**Remaining:** metric formulas, source completeness, reconciliation rules, server-side permission enforcement, report handlers and UI integration are deliberately not implemented by the registry. They require report-by-report specifications and tests.

## 12. Success measures

Measure product outcomes, not screen count:
- Percentage of priority KPIs with tested source drill-through.
- Percentage of report totals independently reconciled.
- Number and age of unresolved high-severity exceptions.
- Month/annual close task completion and exception ageing.
- Service request response/resolution time and overdue rate.
- Preventive maintenance completion and repeat-failure rate.
- Percentage of consequential actions with complete authority/evidence chain.
- Report generation reproducibility.
- Role-based task completion time and error rate.
- Mobile task completion and accessibility defects.
- AI answer grounding, citation correctness and unsafe-action refusal rate.

**North star:** A committee member should be able to ask “What needs my attention, why, who owns it, what evidence supports it, and what happens next?” and ClearBlock should answer from current, authorized records—with a clear path to act and verify.

---
**Governance note:** This blueprint is a product design artifact. It does not authorize production deployment, real-data processing, accounting-policy changes, statutory filings, paid infrastructure, external notifications, payments or AI-provider data transfer.


## Annual, statutory, audit and stakeholder reporting specification

See [CLEARBLOCK-ANNUAL-STATUTORY-AUDIT-STAKEHOLDER-REPORTING-V1.md](./CLEARBLOCK-ANNUAL-STATUTORY-AUDIT-STAKEHOLDER-REPORTING-V1.md) for the Maharashtra annual cycle, applicability register, AGM/Registrar deliverables, CA/auditor PBC schedules, stakeholder output formats, report design, workflow controls and readiness gates. This is a requirements baseline, not a claim that reports are implemented or legally certified.
