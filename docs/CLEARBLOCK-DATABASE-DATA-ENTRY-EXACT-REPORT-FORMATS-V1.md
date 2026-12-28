# ClearBlock Database, Data Entry & Exact Report Output Contracts V1

**Decision:** A persistent, authoritative society database and controlled data-entry/import facilities are mandatory product requirements. This is not a claim that production storage has been provisioned.
**Prepared:** 28 December 2026

## 1. Decisions

1. ClearBlock must not be a static dashboard or spreadsheet-only MIS. All reports must be generated from maintained, versioned records.
2. One authoritative source of truth per society. Modules share society, FY, member/flat, vendor, asset, transaction, document and audit identities.
3. Data entry is mandatory: guided forms, CSV/XLSX import with preview and validation, document upload, evidence linking, correction workflow and role-specific queues.
4. Every record must retain who entered it, when, source document/reference, status, reviewer where required, and correction/reversal lineage.
5. No silent overwrites or deletion of financial evidence. Correct posted records through controlled adjustment, reversal or superseding version with audit history.
6. Report generation is read-only. A PDF export is not an accounting posting, audit opinion, AGM adoption or statutory filing.
7. Current code baseline: repository implements SQLite, schema version 46, with one process/database per society. Keep this baseline; do not migrate engines without a reviewed plan and explicit approval. Durable hosted storage is not yet proven or provisioned.
8. Production persistence, encrypted backup and tested restore are prerequisites before accepting live member/financial data. Keep public demo synthetic-only until then.
9. Multi-society hosting, if later introduced, requires server-side tenant isolation on every query, file, export and background task. Never trust a client-supplied society ID.

## 2. Canonical database domains

Existing table names below are a source inventory, not a claim that every workflow is complete.

| Domain | Existing core tables / records | Purpose |
|---|---|---|
| Society/master data | meta, flats, flat_ownership, users, committee_roster, committee_roster_user_links, gate_operators | Society profile, wings/flats, ownership history, member identity, committee tenure |
| Billing/member balances | charge_rates, bills, bill_lines, payments, allocations, interest_postings, deposits, opening_balance_records, counters | Versioned demands, receipts, allocations, deposits and opening snapshots |
| Accounting/controls | vouchers, expense_categories, expense_budgets, approvals, financial_close_periods, financial_close_tasks, financial_close_reviews | Expense evidence, budget, approvals and close review |
| Banking | bank_statement_batches, bank_statement_lines, bank_statement_periods | Original imports, statement lines, period balances, matching and review |
| Procurement/vendors | vendors, procurement_requests, procurement_quotes, procurement_declarations, purchase_orders, purchase_order_deliveries, vendor_invoices and link tables | Request-to-quote-to-approval-to-PO-to-delivery-to-invoice |
| Assets/facilities | assets, asset_service_events, work_orders, service_contracts, contract_obligations, contract_service_visits, inventory_items, inventory_movements | Asset identity, maintenance, inventory and contract obligations |
| Utilities | utility_meters, utility_records, utility_invoice_lines | Water/electricity/DG readings, units, deliveries and invoice costs |
| Governance | committee_meetings, meeting_agenda_items, meeting_attendance, meeting_resolutions, committee_actions, action events/changes, bylaw_clause_register, bylaw_clause_events | Meetings, quorum, resolutions, action ownership and bye-law references |
| Resident service | member_requests, member_request_feedback, notices, notice_acknowledgements, gate_visits, gate_visit_events | Requests, progress, feedback, notices and gate records |
| Compliance/audit | compliance_items, audit_observations, audit_observation_events, audit_log | Applicability, due dates, findings, responses and event history |
| Documents/evidence | documents, document_versions, encrypted document vault metadata | Original file, versions, verification, expiry, hash and evidence references |
| Data onboarding | migration_batches | Import batches and migration lineage; extend to row-level staging and rejection records |
| Access/session | otp_challenges, sessions | Authentication/session control; never expose secrets in exports |

### Common record metadata

Every business record must have, where appropriate: immutable ID; society scope; effective date/period; created/updated timestamps; creator and responsible owner; source channel (form, CSV, XLSX, document, system or migration); source reference/document and batch ID; lifecycle and review statuses separately; version/event history; audit event; privacy class and retention category.

Use typed domain tables, foreign keys, constraints and indexes. Do not rely on one generic key/value table as the data model.

## 3. Data-entry and import workbench

Every entry screen has the same structure:

1. Header: module, record purpose, society, FY/as-of date, status, last-saved timestamp.
2. Form: mandatory fields, visible units/currency/date format, master-data lookups, Marathi/English labels, help and field-level errors.
3. Evidence: upload/link invoice, receipt, contract, statement, minutes, photo or certificate; show version, uploader, timestamp, checksum and verification.
4. Controls: source/reference, maker, assigned reviewer, approval state, duplicate warnings and linked records.
5. Actions: Save draft, Submit for review, Approve/Return (authorised independent reviewer only), Print/Export. Posted financial records have no destructive Delete action.

### Entry screen catalogue

| Screen | Minimum data captured | Entry owner | Validation/control |
|---|---|---|---|
| Society profile | Legal name, registration number/date, address, district/Registrar, FY, bye-laws/amendments, auditor, conveyance/handover | Secretary/admin | Evidence and CA/legal applicability review |
| Building/flat master | Wing, flat no., floor, area/unit, occupancy, active dates, share/certificate ref | Admin | Unique wing+flat; source plan/register |
| Ownership/member history | Person, relation, ownership %, effective dates, phone/email, flat link, evidence | Secretary/admin | Duplicate/date-overlap checks; verification before access |
| Committee/office bearer | Person, role, election/appointment date, tenure, authority, resolution ref | Secretary | Match minutes/election evidence |
| Opening balances | Flat/account/category, amount, as-of, prior closing ref, evidence, explanation | Treasurer/import operator | Completeness, duplicates, maker-checker; missing is not zero |
| Charge/rate master | Code, description, basis, rate, effective date, tax flag, approval ref | Treasurer | Versioned; policy approval before use |
| Demand/bill | Flat, period, rate version, lines, due date, adjustment, bill no. | Billing operator/system | Unique flat+period; server recomputes totals |
| Receipt/payment | Receipt no., flat, payer, amount/date/mode, bank ref, purpose, source | Treasurer/operator | Unique receipt; duplicate reference and bank corroboration |
| Receipt allocation | Receipt, bill/account, allocated amount/date, unallocated remainder | Treasurer | Allocation + unallocated equals receipt; same flat/account |
| Deposit/advance | Flat/party, type, amount/date, receipt, source, terms, maturity/refund | Treasurer | CA-approved classification; approval for refund/adjustment |
| Bank account master | Bank, masked alias, type, opening date, restricted signatory details | Treasurer | Verify account evidence; full numbers restricted |
| Bank statement import | Account alias, period, original file, opening/closing, date, description, ref, debit/credit | Treasurer | Hash, mapping, preview, duplicates, row validation, independent review |
| Expense/voucher | Voucher/date, category/account, vendor, amount/tax, purpose, budget, payment ref | Treasurer/operator | Invoice, approval, duplicate invoice check; CA tax decision |
| Budget | FY, category/account, month, amount, assumptions, resolution | Treasurer | Versioned; draft vs committee/AGM approved |
| Vendor master | Legal/trade name, category, contacts, applicable tax IDs, restricted bank details | Admin/procurement | Duplicate and document verification; vendor sees own data |
| Procurement request | Need, scope, asset/location, estimate, budget, requester, urgency | Maintenance/admin | Scope and budget/approval checks |
| Quotes/declarations | Vendor, quote date/amount/scope, validity, comparison, conflict declaration | Procurement | Comparable fields; declaration before approval |
| Purchase order | Vendor, approved scope, lines, rate, tax, delivery, terms, approval refs | Procurement | Approved request/quote; maker-checker |
| Delivery/inspection | PO line, quantity/date, inspection, discrepancy, photo/evidence | Store/maintenance | Ordered vs delivered; independent acceptance where material |
| Vendor invoice | Invoice no./date, vendor, PO/delivery, taxable values/tax/gross, due date, attachment | Treasurer/AP | Duplicate invoice and three-way match; tax policy remains CA decision |
| Asset register | Asset ID, category/location, make/model/serial, install/acquisition, cost source, condition, warranty, AMC | Maintenance/admin | Unique ID and evidence; depreciation policy approval |
| Work order | Request/asset, issue, priority, scope, assignee/vendor, estimate, target, status | Maintenance | Link request/asset; stage evidence and separate completion review |
| Service/PM event | Asset, planned/actual date, type, readings, work, parts, downtime, next due, evidence | Maintenance/vendor | Schedule and repeat-failure checks |
| Utility reading/delivery | Meter/tanker, period/date, readings, units, quantity, supplier, invoice, cost | Facility/admin | Unit normalization, non-overlap, delivery/invoice reconciliation |
| Resident request | Member/flat, category, description, priority, received date, attachment, visibility | Resident/admin | Ownership scope; separate public/internal notes |
| Progress/closure/feedback | Case, member-visible update, owner, resolution, feedback, proof | Assigned officer/resident | Member-safe publishing; closure/review policy |
| Meeting/minutes | Type/date, notice, eligible/present, quorum basis, agenda, resolution/vote, signed minutes | Secretary | Applicable bye-law quorum; preserve versions |
| Committee action | Resolution, action, owner, due date, status, proof, reviewer | Secretary/action owner | Owner/date required; independent closure for critical action |
| Compliance obligation | Law/source/version, applicability, due date, owner, evidence, filing receipt | Secretary/CA | Reviewed applicability; reason for not applicable |
| Audit observation | Auditor ref/text, severity, period, response, owner, due date, proof, auditor remarks | Auditor/Secretary | Preserve auditor wording; management response separate |
| Document/evidence | Type/title/period/scope/source/uploader/expiry/version/tags/confidentiality | Permitted roles | File type/size/security checks, checksum, review and access log |
| Builder handover | Period, assets/contracts/deposits/member/open-job records, source owner, receipt/sign-off | Secretary/committee | Joint inventory, discrepancy log, both-side evidence |
| Statutory filing | Obligation, template version, period, attachments, signatory, date/ref/receipt | Secretary/authorised signatory | CA/legal check; receipt required for Filed status |

### Bulk import workflow

1. Download versioned template with exact columns, types, allowed values and sample rows.
2. Upload CSV/XLSX and source documents; hash original and create batch ID.
3. Map columns and preview normalised values without writing to live registers.
4. Validate required fields, dates/amounts, foreign keys, duplicates, period overlap, row totals and evidence.
5. Separate accepted, rejected, warning and duplicate rows with row number and reason.
6. Require operator confirmation and independent approval for financial/master data.
7. Commit accepted rows transactionally/idempotently.
8. Produce import receipt: batch ID, source hash, counts, actor, reviewer, timestamp and record IDs.
9. Preserve original and rejected rows; corrections create a linked new batch.
10. Importing a spreadsheet never certifies bank or opening balances.

## 4. Fixed report shell

Unless a prescribed statutory template overrides order, every report uses these sections:

1. Cover/header: legal society name, registration no., report ID/name, FY/as-of and period, version, generated timestamp, confidentiality and status.
2. Purpose/basis: reader, accounting/operational basis, legal/template reference, definition version and exclusions.
3. Executive summary: key metrics, trends, critical exceptions and owners.
4. Data coverage: source registers, included/excluded records, refresh time, missing sources and data quality.
5. Detailed schedules: stable row IDs, dates, descriptions, account/category, permitted flat/vendor/asset refs, amount/quantity/unit, status and source.
6. Reconciliation: control totals, tie-outs, differences, exceptions and blockers.
7. Actions/approvals: owner, due date, preparer, reviewer, approval status and evidence.
8. Notes/definitions: formulas, units, rounding, cutoff, assumptions and limitations.
9. Annexure/source index: document IDs, versions, checksums and record/page references.
10. Sign-off: prepared, reviewed, authorised; auditor sign-off only if actually supplied.

Footer on every page: society, report ID, FY/as-of, version, generated timestamp, page number, confidentiality and “Generated from ClearBlock; not an audit opinion unless signed by appointed auditor.”

### Status labels

- AUDITED only with signed appointed-auditor report linked to exact statement version.
- FILED only with portal/Registrar acknowledgement.
- ADOPTED only with AGM resolution/minutes.
- INDEPENDENTLY REVIEWED only with reviewer identity/date/evidence.
- RECONCILED only when defined controls pass for stated scope; not equivalent to audited.
- PROVISIONAL, INCOMPLETE, UNRECONCILED and BLOCKED must show reasons/owners.
- NOT APPLICABLE requires applicability decision and reviewer evidence.

## 5. Exact MIS report column contracts

Money is stored in integer paise and displayed INR with two decimals and Indian grouping. Store dates ISO YYYY-MM-DD and display DD-MMM-YYYY; timezone Asia/Kolkata. FY is explicit. Percentages show numerator/denominator and period. Missing is “Not recorded” or “Not available”, never zero.

| ID / report | Exact detail columns | Summary/visuals | Export |
|---|---|---|---|
| MIS-01 Executive health | Domain, KPI, current, prior, change, target, status, freshness, exception owner, drill link | Finance/service/asset/compliance cards; 12-month trend; top exceptions | Dashboard, 2-page board PDF, XLSX |
| MIS-02 Demand/billing | Bill ID, flat, FY/month, charge code, description, qty/basis, rate version, taxable value, tax, adjustment, gross, due, status | Billed amount/flats, voids, adjustments, monthly trend | XLSX/CSV + PDF |
| MIS-03 Collections | Receipt ID/date, flat, payer, mode, bank ref, gross, allocated, unallocated, reversal, cleared status, bill refs | Demand, cleared receipts, allocation, unallocated, collection %, monthly trend | XLSX/CSV + PDF |
| MIS-04 Arrears | Flat/member restricted, opening due, demand, receipt, adjustment, closing due, ageing, dispute, last follow-up, owner, legal stage | Overdue total/flats, ageing stack, recovery trend | Restricted XLSX + aggregate PDF |
| MIS-05 Member ledger | Date, transaction ID/type, bill/receipt/voucher ref, description, debit, credit, running balance, allocation, source | Opening, demand, receipts, adjustment, closing | Own PDF/CSV; auditor XLSX |
| MIS-06 Bank reconciliation | Account alias, period, opening, credits, debits, calculated closing, bank closing, difference, matched/unmatched, stale items, reviewer | Reconciled accounts, difference, unmatched count/value | XLSX/CSV + review PDF |
| MIS-07 Income/expenditure | Account code/name, month, current actual, prior actual, approved budget, variance amount/%, voucher count, source status | Income, expenditure, surplus/deficit only on approved basis; category trend | Form-mapped PDF + XLSX |
| MIS-08 Cash/bank/funds | Account/fund code, opening, receipts, payments, transfers, closing book, bank balance, restriction, reconciliation, classification authority | Book cash, reconciled bank, restricted/unrestricted only if approved | XLSX + PDF |
| MIS-09 Deposits/liabilities | Record ID, flat/party, category, opening, received, adjusted, refunded, closing, maturity, restriction, receipt, classification status | Category balances, maturing, pending refund, unreconciled | Restricted XLSX + PDF |
| MIS-10 Procurement | Request, scope, requester, budget, quotes/vendor, comparison, declaration, approval, PO, delivery, invoice, variance, reviewer | Open requests, commitment, late delivery, invoice mismatch | XLSX/CSV + PDF |
| MIS-11 Work orders | WO ID, request, asset, location, priority, opened, owner/vendor, target, stage, age, cost ref restricted, completion proof, independent review | Open/overdue/completed, ageing, downtime, repeat jobs | Dashboard + XLSX/PDF |
| MIS-12 Asset lifecycle | Asset ID, category, location, serial, install/acquisition, cost basis, condition, warranty, AMC, last service, next due, downtime, disposal | Count/condition, critical assets, expiry and lifecycle trend | XLSX + PDF |
| MIS-13 Preventive maintenance | Asset, PM task, frequency, due, assignee/vendor, completed, checklist, readings, evidence, delay, next due | Due/overdue/completed, PM compliance, repeat service | Worklist + XLSX/PDF |
| MIS-14 Resident requests | Case ID, category, received, flat/member restricted, priority, assigned, first response, updates, linked WO, resolved, closure review, feedback | Volume, ageing, response/resolution, returned reviews, aggregate feedback | Privacy-safe PDF + restricted XLSX |
| MIS-15 Staff/service workload | Role/team, owner, assigned, new, open, overdue, completed, response time, rework/returned review, period | Workload distribution and ageing; no punitive raw-count ranking | Restricted XLSX + PDF |
| MIS-16 Compliance | Obligation ID, law/source/version, applicability, due-date rule, due date, owner, evidence, submitted date, receipt, status, reviewer | Due soon, overdue, not assessed, filed with receipt | XLSX + calendar PDF |
| MIS-17 Governance | Meeting/date, notice, eligible/present, quorum basis/result, agenda, resolution ID/text, vote, owner, due, status, evidence | Meetings, resolutions, overdue actions, election/tenure | AGM PDF + XLSX |
| MIS-18 Audit assurance | Finding ID, auditor ref, period, original finding, severity, amount if supplied, response, owner, due, evidence, auditor remark, closure | Open by severity/age, repeat and overdue | Dossier PDF + restricted XLSX |
| MIS-19 Document custody | Document ID/type/title, period, owner, version, upload/review, expiry, checksum, confidentiality, retention, access history | Missing/expired/unverified, expiry and evidence completeness | CSV/XLSX + PDF |
| MIS-20 Annual society report | Profile, governance, audited highlights, service/assets/utilities, compliance, audit, budget, works, risks, member summary, annexure | One-page summary, trends, audited vs provisional labels | Designed PDF + accessible HTML |
| MIS-21 Water/utilities | Meter/tanker, supplier, date/period, opening/closing, quantity/unit, rate, invoice, tax, total, voucher, delivery proof, variance | Monthly volume/cost; per-flat cost only with defined denominator | XLSX + trend PDF |
| MIS-22 Budget/forecast | Account/category, month, approved budget, actual, PO commitment, forecast, variance, assumption, approval/version | Budget vs actual, committed spend, forecast variance | XLSX + board PDF |
| MIS-23 Resident experience | Period/cohort, category, response/resolution, feedback count, score distribution, themes, sample size, privacy threshold | Aggregate satisfaction and trends; suppress small cohorts | Dashboard + privacy-safe PDF |
| MIS-24 Data quality | Entity/table, record ID, rule, issue, severity, source, detected, owner, remediation, reviewer, resolved | Missing/duplicate/unmapped, reconciliation exceptions and trend | XLSX/CSV + PDF |

## 6. Exact CA workbook format

Filename: ClearBlock_CA_Audit_Pack_SocietyCode_FY_vNN.xlsx.

Tabs in order:
00_ReadMe_Control; 01_Society_Applicability; 02_Trial_Balance; 03_Balance_Sheet_Map; 04_Income_Expenditure; 05_Receipts_Payments; 06_Bank_Reconciliation; 07_Member_Control; 08_Deposits_Liabilities; 09_Debtors_Creditors; 10_Fixed_Assets_Stock; 11_Investments_Property; 12_Voucher_Samples; 13_Procurement_Contracts; 14_Statutory_Compliance; 15_Governance_Minutes; 16_Audit_Findings_Rectification; 17_Subsequent_Events; 18_Opening_Closing_Bridge; 19_Exceptions; 20_Source_Manifest.

Every tab starts with society, FY, cutoff, source timestamp, status, row count, preparer and reviewer. Every detail row has stable record ID, source ID, evidence reference and reconciliation status. No hidden rows/columns may contain data omitted from the visible report.

## 7. Validation and correction policy

- Required fields, allowed values, types, foreign keys and uniqueness enforced server-side and in DB constraints.
- Money stored in integer paise; dates ISO; display India-friendly.
- Imports staged; invalid rows rejected before commit.
- Detect duplicate member identifiers, flat/period bills, receipts/references, vendor invoices, bank fingerprints and overlapping periods.
- Reconcile counts and amounts before/after import.
- Maker-checker for opening balances, bank reconciliation, journals, deposit refunds/adjustments, bill voids/reversals, invoice approval, annual close and statutory filing.
- Maker cannot approve own critical item. Auditor findings and signed files immutable; management response separate.
- Corrections retain old/new values, reason, actor, timestamp, evidence and approval; use reversal/adjustment rather than overwrite.
- Every report stores cutoff and exact source IDs; rerun after source change creates new version.
- Encrypted off-instance backups, monitoring and restore tests; restore is separately approved.
- Retention, privacy, deletion and export follow approved policy; no silent permanent deletion.

## 8. Infrastructure readiness before live data

Require durable storage independent of ephemeral app filesystem; encrypted backup and tested restore; route/export permissions; secrets outside source control; secure transport; upload security and encrypted evidence storage; versioned migrations and recovery plan; monitoring/incident response; privacy/legal review. A static demo with ephemeral storage is not a production system of record. If durable free hosting cannot be demonstrated, public demo stays synthetic-only. Database-engine/hosting changes require a separate architecture decision.

## 9. Delivery sequence and acceptance

**D0:** data dictionary; map each MIS/PBC field to current source or approved gap.
**D1:** master data, ownership verification, evidence/document entry, import staging, row rejections and provenance.
**D2:** requests, assets, work orders, PM, utilities, vendors, procurement, meetings, compliance and audit-observation entry.
**D3:** accounting policy/COA approval, opening balances, receipts/allocations, vouchers, bank reconciliation, deposits/liabilities and trial balance. Founder/CA gates apply; no production financial writes before approval.
**D4:** canonical metric contracts, server-side report queries, period freeze, readiness gates and exports for all 24 MIS/28 PBC.
**D5:** AGM/statutory templates, auditor evidence room, signed/approved versions, member-safe publication and archive.

Acceptance tests: each form has server validation, role/CSRF and audit event; each import is previewable/idempotent/traceable with row errors; financial inputs use paise and approval controls; report totals tie to detail/source records; report versions regenerate from frozen snapshots; UI and exports enforce same access scope; missing data never becomes zero/green; audited/filed/adopted require external evidence; restore test recovers database and evidence files together; synthetic demo exposes no real member data.

**This specification approves the product requirement for a maintained database and data-entry capability. It does not approve production migration, accounting-policy changes, live-data import, paid infrastructure or production deployment.**


## 10. Stakeholder-owned data creation and role-specific decision dashboards

**Product decision:** ClearBlock is a multi-stakeholder operational system, not an admin-only data-entry portal. Each stakeholder creates, submits, updates or verifies the records arising from their own responsibilities through their own authenticated login. Shared records feed a common society data model; dashboards and reports present only the information and actions appropriate to each stakeholder's authority.

### 10.1 Stakeholder interaction model

| Stakeholder | Creates / updates through own workflow | Decision-ready dashboard / outputs |
|---|---|---|
| Resident/member | Own profile correction requests, ownership/occupancy evidence, maintenance/service requests, feedback, notice acknowledgements, permitted payment references and document submissions | Own bills/receipts/ledger where authorised, request progress, notices, meeting/AGM papers, society-level published reports, polls/feedback and pending actions |
| Committee member | Assigned actions, review comments, site/meeting observations, evidence, approvals within delegated authority, progress updates | Assigned portfolio, overdue actions, open risks, meeting resolutions, service exceptions, finance summaries according to role |
| Chairman/President | Decisions and approvals within valid delegation, meeting outcomes, escalations and oversight notes | Society health, high-priority exceptions, governance, finance and compliance summaries, approvals awaiting decision, unresolved risks |
| Secretary | Member/flat/committee records, notices, meetings, minutes, resolutions, compliance calendar, statutory filing evidence and correspondence | Governance calendar, member/committee master-data exceptions, notices/acknowledgements, statutory deadlines, audit actions and AGM pack readiness |
| Treasurer | Bills, receipts, allocations, vouchers, budgets, bank statement imports, reconciliations and financial close inputs within approved accounting policy | Collections, arrears (restricted), bank reconciliation, income/expenditure, cash/funds, deposits/liabilities, budget variance, close readiness and CA schedules |
| Society manager/admin | Operational records, resident service triage, assignments, vendor/asset records, work orders, utility readings, procurement workflow and document indexing | Service desk, workload, work-order ageing, asset reliability, utility consumption, vendor/procurement status and data-quality exceptions |
| Maintenance/facility staff | Inspections, readings, work-order stages, PM visits, delivery/repair evidence and member-safe progress updates | Assigned jobs, today's priorities, asset alerts, overdue PM, pending inspections and completion evidence |
| Security/gate operator | Gate visits, visitor/contractor entries, incidents and shift handover records within access scope | Live shift queue, expected visitors, unresolved incidents and handover tasks; no access to finance/member ledgers |
| Vendor/contractor | Own company/contact details, quotations, declarations, delivery updates, invoices, service visit reports and assigned job evidence | Own requests/POs, job assignments, delivery/invoice status, clarification requests and permitted feedback; no competitor or society-wide confidential data |
| Chartered Accountant/auditor | Audit requests, sampling references, review notes, observations, signed reports and audit completion evidence | Read-only period-scoped ledgers/schedules, source-document room, reconciliations, exceptions, PBC tracker and audit trail; no silent alteration of management books |
| Statutory authority / Registrar (where a supported authorised portal or hand-off exists) | Acknowledgements, notices, orders or filing receipts supplied by authorised society users; direct portal integration only after approval | Exact filing pack, status, acknowledgement and evidence; no assumed direct integration |
| Builder / handover party (time-bound, if enabled) | Handover inventory, source registers, asset/contract/deposit records, outstanding work and signed discrepancy responses | Assigned handover checklist, submitted items, accepted/returned items and unresolved discrepancies only |

Roles are capabilities, not merely job-title labels. A person may hold more than one role only through explicitly granted, time-bounded authority. A stakeholder must never gain access merely because they can see a dashboard link.

### 10.2 Interaction-to-dashboard data flow

1. Authenticate the stakeholder and resolve society, active role, delegated scope and record ownership on the server.
2. Present a role-specific home dashboard with pending tasks, decisions, exceptions, deadlines and freshness indicators.
3. Let the stakeholder create or update records only through permitted forms, uploads, imports or workflow actions.
4. Validate on the server; link the record to its source, society, relevant member/flat/vendor/asset/period and evidence.
5. Save as draft/submitted/under-review/approved/returned/posted as appropriate. Keep lifecycle status distinct from approval status.
6. Route the item to the next authorised owner/reviewer; maker-checker applies to defined critical actions.
7. Recompute affected dashboards and reports from the authoritative records; show last refreshed time and any incomplete source dependencies.
8. Notify only through an approved notification channel and only after the separate external-notification gate is satisfied.
9. Preserve the event trail and make correction/reversal history visible to authorised reviewers.
10. Provide drill-down from each KPI to the underlying permitted records and evidence; never show an untraceable headline total.

### 10.3 Dashboard design contract

Every role dashboard must follow a consistent decision layout:

- **My work:** tasks assigned to me, submissions returned, approvals awaiting me and due dates.
- **Decisions needed:** items requiring this role's authority, with impact, evidence completeness, options and approval history.
- **Exceptions and risks:** overdue, unreconciled, missing-evidence, duplicate, disputed and blocked items, each with owner and next action.
- **Performance and trends:** only metrics relevant to the role, with period, denominator, comparison basis and source freshness.
- **Recent activity:** relevant changes and approvals with actor, timestamp and source.
- **Drill-down:** open the underlying record, permitted attachments, linked workflows and audit events.
- **Reports:** download or view only outputs permitted to the role and data scope.

Cards must distinguish zero from missing, provisional from approved, and reconciled from audited. Every chart states its period and unit. Every exception has an accountable owner or is explicitly marked unassigned. Do not use a single generic dashboard with hidden buttons as a substitute for role-aware information architecture.

### 10.4 Decision rights and separation of duties

- Residents can submit and view their own information and society-published information; they cannot edit official ledgers, other residents' records or committee decisions.
- Vendors can submit their own commercial/service records; they cannot approve their own quotation, invoice, delivery acceptance or payment.
- Operators can prepare records; designated reviewers approve critical records. The same person cannot maker-checker their own critical transaction.
- Committee approvals must be tied to the actual resolution/delegation and applicable limits; a dashboard click alone is not legal authority.
- Treasurer prepares financial records and reconciliations; independent reviewer checks defined controls. Accounting classifications and posting rules require approved policy.
- Auditors receive scoped read-only evidence access and can record audit observations; they do not rewrite management records.
- System administrators manage technical configuration, not business approvals. Technical privilege does not imply financial authority.
- All access checks are server-side, deny by default, tested for cross-society and cross-member leakage, and applied consistently to screens, APIs, exports, attachments and background jobs.

### 10.5 Stakeholder acceptance criteria

A role-based workflow is complete only when: (a) the stakeholder can authenticate and see only authorised society/records; (b) the permitted input form or task action is available and validates server-side; (c) the submission is attributable and evidence-linked; (d) the next owner/reviewer receives a traceable work item; (e) the dashboard reflects the saved state without inventing missing data; (f) KPI drill-down ties to source records; (g) exports enforce the same scope; and (h) automated tests prove both allowed access and denied access for representative roles.

**Implementation status:** This section defines the target interaction and dashboard contract. It must not be represented as proof that every stakeholder login, portal, permission matrix, notification, or dashboard is already implemented. Build and verify role-by-role against the acceptance criteria. Keep the public demo synthetic-only until production security and durable persistence gates pass.
