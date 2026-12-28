# ClearBlock MIS Source Map V1

**Status:** First-pass static source inventory; not runtime-verified  
**Date:** 28 December 2026  
**Blueprint:** `docs/CLEARBLOCK-WORLD-CLASS-PRODUCT-BLUEPRINT-V1.md`  
**Repository baseline inspected:** `main` at `4967e317e054c7e009a0c522f747a7d337291ef4`

## 1. Purpose and limits

This map connects the 24-report catalogue to the repository's visible route modules, domain modules and likely source registers. It was assembled from static source inspection (route strings, module exports and SQL table references). It does not prove runtime route registration, completeness of a query, correctness of a calculation, permission behavior, report reconciliation or user acceptance.

"Present" below means a related module or route exists. It does not mean the report is complete, reconciled, audited or production-ready. A dedicated report specification and synthetic acceptance tests are still required.

## 2. Route and module inventory

| Domain | Main modules / route families | Relevant source registers (observed) | Assessment |
|---|---|---|---|
| Resident billing and statements | `src/pages/member.js`, `src/pages/admin-money.js`, `src/member-ledger.js`, `src/member-ledger-statements.js`; `/me/statement`, `/admin/member-ledger`, `/admin/member-ledger/flat/:id` | `flats`, `bills`, `payments`, `allocations`, `deposits`, `opening_balance_records` | Related ledgers and statement paths exist; opening evidence completeness and financial treatment need dedicated tests |
| Collections | `src/pages/admin.js`, `src/pages/admin-money.js`; `/admin/collection-performance`, `/admin/billing`, `/admin/payments` | `bills`, `payments`, `allocations`, `flats` | Operational views exist; shared metric definitions and full ageing/recovery report need validation |
| Finance / vouchers / budgets | `src/pages/admin-money.js`; `/admin/finance`, `/admin/vouchers`, `/admin/finance/budget` | `vouchers`, `expense_categories`, `expense_budgets`, `vendors`, `vendor_invoices` | Register workflows exist; no assumption of complete double-entry ledger or statutory statements |
| Bank reconciliation | `src/bank-reconciliation.js`, `src/pages/admin.js`; `/admin/bank-reconciliation` | `bank_statement_periods`, `bank_statement_lines`, `bank_statement_batches`, payment/voucher references | Dedicated workflow exists; independent review findings and exact matching-policy decisions remain |
| Financial close | `src/financial-close.js`; `/admin/financial-close`, task/snapshot/review routes | `financial_close_periods`, `financial_close_tasks`, `financial_close_reviews`, payments, vouchers, budgets, compliance and audit observations | Readiness/task/snapshot/review foundation exists; not a complete accounting close without ledger and reconciliation coverage |
| Deposits / approvals | `src/approvals.js`, `src/pages/admin-money.js` | `deposits`, `approvals`, `users`, `audit_log` | Workflow exists; accounting classification, liability reporting and policy need approval |
| Assets / maintenance | `src/asset-lifecycle.js`, `src/facilities-reliability.js`, `src/pages/admin-operations.js`; `/admin/assets`, `/admin/asset-lifecycle`, `/admin/work-orders`, `/admin/facilities-reliability` | `assets`, `asset_service_events`, `work_orders`, `service_contracts`, `contract_obligations`, `contract_service_visits`, inventory tables | Strong operational foundation; preventive schedule coverage and lifecycle cost reporting require verification |
| Resident service | `src/service-experience.js`, `src/pages/member.js`, `src/service-casebook.js`; `/me/requests`, `/me/action-center`, `/admin/requests`, `/admin/service-experience` | `member_requests`, `member_request_feedback`, `work_orders`, `users`, `audit_log` | Member and office views exist; service KPI definitions and full ageing cohort validation remain |
| Procurement / vendors | `src/procurement.js`, `src/procurement-assurance.js`, `src/po-fulfilment.js`, `src/vendor-intelligence.js`, `src/pages/admin-operations.js` | `procurement_requests`, `procurement_quotes`, `procurement_declarations`, `purchase_orders`, `vendors`, `vendor_invoices`, delivery tables | Decision lineage and fulfilment modules exist; unified vendor performance and invoice-to-work linkage require review |
| Governance / committee actions | `src/governance.js`, `src/committee-accountability.js`, `src/meeting-decision-readiness.js`, `src/pages/admin-operations.js` | `committee_meetings`, `meeting_resolutions`, `committee_actions`, `committee_action_events`, `committee_action_changes` | Decision/action foundation exists; complete meeting-to-resolution-to-delivery MIS needs source reconciliation |
| Compliance | `src/compliance.js`, `src/statutory-library.js`, `src/pages/admin.js`; `/admin/compliance` | `compliance_items`, `documents`, statutory/config data | Calendar and alerts exist; applicability/source verification is not established by presence alone |
| Audit / assurance | `src/audit.js`, `src/assurance.js`, `src/finance-assurance.js`, `src/outcome-assurance.js`, `src/pages/admin.js`; `/admin/audit`, `/admin/assurance` | `audit_log`, `audit_observations` and domain evidence references | Audit-chain and assurance foundations exist; independent audit pack and report reproducibility remain to be proven |
| Documents / custody | `src/documents.js`, `src/pages/admin-docs.js`, `src/pages/member.js` | `documents`, `document_versions`, user/flat ownership references | Versioned document workflows exist; full custody, checksum and ownership-change controls need acceptance evidence |
| Intelligence / AI | `src/society-brain.js`, `src/intelligence.js`, `src/committee-companion.js`, `src/committee-mentor.js` | Domain-specific query snapshots and human workflow records | Deterministic intelligence and static guidance; no generative AI runtime/tool executor/evaluation harness verified |

## 3. MIS catalogue mapping

| MIS ID | Report | Existing source candidates | Main gap / verification needed | Priority |
|---|---|---|---|---|
| MIS-01 | Executive society health | Society Brain, intelligence, service experience, facilities reliability, financial close, audit/assurance | Canonical cross-domain KPI contracts, shared period/filter context, source drill-through and freshness | P1 |
| MIS-02 | Demand and billing | Billing, rate card, bills, flats | Versioned demand metric, adjustments, billed-flat coverage and period tests | P1 |
| MIS-03 | Collection performance | Collection performance, payments, allocations, bills | Reconcile numerator/denominator, advances/reversals and common ageing logic | P1 |
| MIS-04 | Arrears and recovery | Member ledger, bills, payments, member statements | Ageing as-of date, follow-up events, privacy-safe aggregation and source reconciliation | P1 |
| MIS-05 | Member ledger / statement | Member ledger statements, opening balance controls, bills, allocations, payments, deposits | Fail-closed presentation/export on incomplete or duplicate opening categories; reconcile every line | P0 |
| MIS-06 | Bank reconciliation | Bank reconciliation and financial close | Remediate PR #219 findings: continuity, opening integrity, match corroboration, correction audit and parser completeness | P0 |
| MIS-07 | Income and expenditure | Vouchers, expense categories, budgets, vendor invoices | Account mapping, period cutoff, accrual/cash basis and approved accounting definitions | P0 |
| MIS-08 | Cash/bank/fund position | Bank periods/lines, vouchers, payments, deposits | Reconciled account inventory, approved fund classification and source completeness | P0 |
| MIS-09 | Deposits and liabilities | Deposits, approvals, member ledger | Founder/CA-approved classification and lifecycle reconciliation; no inferred liability treatment | P0 |
| MIS-10 | Vendor and procurement | Procurement, purchase orders, deliveries, vendor invoices | Unified lineage, conflict/approval coverage and invoice/PO/work-order matching | P1 |
| MIS-11 | Work-order operations | Work orders, service casebook, facilities reliability | Consistent priority/ageing/status metrics, evidence completion and independent review status | P1 |
| MIS-12 | Asset lifecycle | Asset lifecycle, assets, asset service events | Asset criticality, lifecycle cost and source quality/condition metrics | P1 |
| MIS-13 | Preventive maintenance | Service contracts, contract visits/obligations, asset lifecycle | Confirm scheduled PM model, due generation, missed maintenance and recurrence measures | P2 |
| MIS-14 | Resident request / grievance | Member requests, service experience, feedback, audit log | Cohort-based SLA/ageing definitions, privacy separation and escalation logic | P1 |
| MIS-15 | Staff and service performance | Assigned requests, work orders, committee actions | Fair workload/context definitions; avoid rankings without normalized scope and review | P2 |
| MIS-16 | Compliance calendar | Compliance items, statutory library, documents | Applicability review, source/version, responsible officer, evidence and independent sign-off | P1 |
| MIS-17 | Governance and decisions | Meetings, resolutions, committee actions, accountability | Quorum/authority evidence, decision-to-delivery link and overdue action roll-up | P1 |
| MIS-18 | Audit and assurance | Audit observations, audit log, assurance modules | Finding severity/age/response/closure model, sample evidence and reviewer separation | P1 |
| MIS-19 | Document custody | Documents, document versions, ownership and access logic | Checksum/version history, relationship-change tests, retention and audit exports | P1 |
| MIS-20 | Annual society report | Financial close, member ledger, vouchers, bank reconciliation, asset/service/governance/compliance reports | No unified year pack; publish only supported statements and explicit caveats | P0 |
| MIS-21 | Water and utility cost | Utility register, utility invoice assurance, utility reconciliation, utility cost intelligence | Month-wise source-to-voucher reconciliation, volume/unit normalization and exception status | P1 |
| MIS-22 | Budget and forecast | Expense budgets, financial close, decision scenario studio | Budget approval/version, commitment basis and forecast assumptions | P2 |
| MIS-23 | Resident experience | Member request feedback, service experience, notices | Privacy-safe aggregation, response bias and transparent survey coverage | P2 |
| MIS-24 | Data quality and migration | Migration core, data trust, preflight, opening balance controls | Unified quality scorecard across source imports and live registers | P1 |

Priority definitions: P0 = financial correctness or reporting integrity dependency; P1 = core committee/operational MIS; P2 = advanced analytics after foundations.

## 4. Cross-cutting findings

### 4.1 Reporting layer
The repository has many useful domain modules and route-level dashboards. The static inventory does not identify a single canonical semantic/metric registry shared across those screens. This is the first architectural gap to validate.

### 4.2 Financial completeness
The presence of `accounting-core.js` with balanced journal-draft validation is not proof of a complete general ledger, posting engine, chart of accounts, subledger integration or statutory statement pipeline. Keep financial reporting labels conservative until these are designed, implemented and reviewed.

### 4.3 Auditability
`audit.js` exposes append and chain-verification functions; domain assurance modules provide additional controls. Hash-chain integrity alone does not establish source truth, authorization correctness, complete capture, retention compliance or independent audit.

### 4.4 Drill-through
Several dashboard routes and register pages exist. Each report still needs a tested relationship from aggregate → detail → source record → evidence, with authorization enforced at each step.

### 4.5 Data-quality semantics
Reports need a common status model for incomplete, duplicate, stale, unreconciled and unreviewed data. A warning alongside a definitive-looking numeric result is not sufficient where source completeness is a prerequisite.

### 4.6 Role and privacy
The route inventory shows role-oriented pages and member-specific routes, but a route list cannot prove field-level privacy. Each MIS must have positive and negative role tests, including direct URL/API access and export access.

## 5. Implementation progress and next slices

### Completed on the blueprint branch

**Canonical MIS catalogue:** `src/report-registry.js` now contains all 24 report definitions, stable IDs, domain, priority, intended audiences, candidate source modules/registers, drill-through candidates, data classification and control notes. Its lifecycle explicitly states `CATALOGUED_NOT_IMPLEMENTED`; formulas and reconciliation/completeness gates remain unfilled until each report is specified. It is immutable and read-only.

**Automated verification:** `tests/report-registry.test.js` validates the 24 IDs, metadata, source-module existence, immutability and catalogue summary. Full GitHub Actions CI passed at `7dfeb73909477c3d16512e338fe6abb902643afd` (270 tests, 0 failures; sample-data demo build and demo audit passed).

### Next implementation slices

1. **MIS-05 statement integrity:** finish independent remediation/tests for missing/duplicate opening evidence in HTML and CSV; do not change accounting treatment.
3. **MIS-06 bank reconciliation quality:** resolve PR #219's independent findings and founder policy decisions before implementation/merge.
4. **MIS-02/03 collection report reconciliation:** independently recompute synthetic demand, receipts, allocations, advance and reversal cases.
5. **MIS-11/14 service operations:** connect casebook, work orders and resident-visible progress into one validated operational report.
6. **MIS-01 executive health:** build only after the above metrics have source contracts and reliable drill-through.

No new PR is opened by this source map. Existing PR limit and approval gates remain in force.

## 6. Static source inventory appendix

Main source modules reviewed:
- `src/pages/admin.js`, `src/pages/admin-money.js`, `src/pages/admin-operations.js`, `src/pages/member.js`
- `src/accounting-core.js`, `src/financial-close.js`, `src/bank-reconciliation.js`, `src/member-ledger-statements.js`
- `src/asset-lifecycle.js`, `src/facilities-reliability.js`, `src/service-experience.js`
- `src/compliance.js`, `src/audit.js`, `src/procurement.js`

This list is a sampling, not the complete source tree. Table names in this map are source references observed in SQL or domain modules, not a schema validation report. Dynamic SQL, imported helper functions and runtime wiring may reveal additional sources or alter conclusions.

---
**Safety:** Read-only architecture documentation. No application code, schema, permissions, accounting rules, real data, deployment, external provider or paid infrastructure changed.
