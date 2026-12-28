# ClearBlock Database Foundation Baseline and Finalisation Plan V1

**Reviewed branch:** `feat/service-casebook-audit-timeline`  
**Reviewed commit:** `33fac9130734a71ba2d8aeb75ac5b436b2ad47f7`  
**Source of truth inspected:** `src/db.js`, `src/auth.js`, `src/app.js`  
**Status:** Evidence-based engineering baseline and completion plan. **Not a declaration that the database is final or production-ready.**

## 1. Verified current baseline

- Database engine: Node.js `node:sqlite` / SQLite `DatabaseSync`.
- Current application schema version constant: **46**.
- Database connection enables WAL journaling, foreign keys and a 5-second busy timeout.
- The schema contains **74 distinct table names** across the base schema and tables created during migrations.
- Financial amounts are generally stored as integer paise in the core bill, payment, voucher, bank and related records.
- Transactions use `BEGIN IMMEDIATE`; nested transactions use savepoints.
- The application currently models one society database/configuration at a time. The reviewed schema does not establish a complete tenant/society isolation model through a mandatory `society_id` foreign key on all tenant-owned records.
- Current login roles are CHAIRMAN, SECRETARY, TREASURER, AUDITOR and MEMBER. Gate access is derived from an active gate-operator assignment. No independent vendor, maintenance-staff or external-CA role is established.
- The current schema is an evolving application schema, not an approved final enterprise data model.

## 2. Current table inventory

The following inventory is derived from the current `src/db.js` schema and migration declarations. It is grouped by operational domain; grouping does not itself assert that every cross-domain workflow is complete.

| Domain | Current tables |
|---|---|
| Platform, identity and access | `meta`, `users`, `otp_challenges`, `sessions`, `counters` |
| Society, flats and ownership | `flats`, `flat_ownership` |
| Billing, collections and deposits | `charge_rates`, `bills`, `bill_lines`, `payments`, `allocations`, `interest_postings`, `deposits`, `opening_balance_records`, `approvals` |
| Bank statement and reconciliation | `bank_statement_batches`, `bank_statement_lines`, `bank_statement_periods` |
| Documents and communications | `documents`, `document_versions`, `notices`, `notice_acknowledgements`, `notifications` |
| Resident service | `member_requests`, `member_request_feedback` |
| Expenses and vendors | `vouchers`, `expense_categories`, `expense_budgets`, `vendors` |
| Assets, maintenance and work | `assets`, `asset_service_events`, `work_orders`, `voucher_work_order_links` |
| Governance and committee | `committee_meetings`, `meeting_agenda_items`, `meeting_attendance`, `meeting_resolutions`, `committee_actions`, `committee_action_events`, `committee_action_changes`, `committee_roster`, `committee_roster_user_links`, `committee_onboarding_tasks`, `committee_onboarding_task_events` |
| Audit and assurance | `audit_observations`, `audit_observation_events`, `audit_log` |
| Procurement and contracts | `procurement_requests`, `procurement_quotes`, `procurement_declarations`, `purchase_orders`, `purchase_order_deliveries`, `vendor_invoices`, `service_contracts`, `contract_obligations`, `contract_service_visits`, `purchase_delivery_inventory_links`, `vendor_invoice_voucher_links` |
| Data migration and financial close | `migration_batches`, `financial_close_periods`, `financial_close_tasks`, `financial_close_reviews` |
| Inventory and utilities | `inventory_items`, `inventory_movements`, `utility_meters`, `utility_records`, `utility_invoice_lines` |
| Bye-laws and statutory reference | `bylaw_clause_register`, `bylaw_clause_events` |
| Gate operations | `gate_operators`, `gate_visits`, `gate_visit_events` |
| Compliance | `compliance_items` |

## 3. What is not yet proven or final

The following are explicit completion gaps, not assumptions that can be filled by adding tables alone.

1. **Canonical data dictionary:** all columns, types, nullability, units, allowed values, defaults, ownership, retention, sensitivity and validation rules must be documented and reviewed.
2. **Entity relationship and lifecycle map:** authoritative parent/child links, record ownership, deletion/retention behaviour, effective dates and correction/reversal pathways need a complete review.
3. **Tenant isolation:** if ClearBlock is to serve multiple societies in one shared deployment/database, a society/tenant identity and enforceable isolation strategy must be designed across every tenant-owned row and every query. Do not retrofit casually.
4. **Identity and permissions:** role, flat relationship, committee appointment, gate assignment and future stakeholder identities need one reviewed access matrix. New roles and schema/auth changes are security-sensitive.
5. **Accounting architecture:** the current schema includes bills, receipts, allocations, vouchers, deposits, opening balances, bank records and close workflows. This is not proof of an approved double-entry general ledger, chart of accounts, trial balance or statutory accounting treatment.
6. **Financial integrity:** opening-balance completeness, cross-period carry-forward, reversal/correction, duplicate import, bank match corroboration, maker-checker and audit evidence need independent validation.
7. **Evidence and file storage:** source provenance, checksum/version, access, retention, backup, restore and external storage durability must be proven for every evidence type.
8. **Migration governance:** schema evolution needs a version-by-version migration inventory, upgrade tests from supported prior versions, rollback/forward-recovery strategy and data-integrity checks.
9. **Reporting contracts:** every dashboard KPI and MIS/CA schedule needs an explicit source query, cutoff rule, status treatment, reconciliation rule, drill-down and owner.
10. **Production operations:** persistent storage, backup schedule, restore drills, monitoring, secrets, incident response, access review and deployment topology are not established by this SQLite schema alone.

## 4. Required design artefacts before calling the database final

- Data dictionary for every table and column.
- ER diagram and lifecycle diagrams for member, flat, bill, receipt, allocation, deposit, voucher, bank line, work order, procurement, governance action, evidence and compliance records.
- Stakeholder-to-record ownership matrix.
- Role/permission/action matrix, including read, create, update, submit, review, approve, export and delete/retention actions.
- Accounting design approved by the founder and reviewed by a qualified accounting professional before accounting rules are changed.
- Tenant isolation and deployment architecture decision.
- File/evidence storage and retention design.
- Migration catalogue and supported upgrade matrix.
- Dashboard/MIS/CA report source contracts.
- Backup/restore and disaster-recovery test plan.

## 5. Recommended implementation sequence

| Stage | Deliverable | Gate |
|---|---|---|
| DB-0 | Extract full live schema, indexes, foreign keys, triggers and migration history into a versioned inventory | Read-only engineering work |
| DB-1 | Complete data dictionary and ER/lifecycle map; identify orphaned, duplicated and weakly constrained relationships | Independent technical review |
| DB-2 | Approve tenant isolation, identity model and stakeholder permission matrix | **Founder approval + security review** |
| DB-3 | Approve accounting/ledger architecture, opening balances, deposits, tax and statutory treatment | **Founder approval + qualified accounting review** |
| DB-4 | Implement only approved schema changes with forward migration, rollback/recovery plan and synthetic fixtures | **Explicit approval before consequential migration** |
| DB-5 | Validate source-to-dashboard and source-to-report reconciliations | Independent report review |
| DB-6 | Prove durable storage, backup, restore, access controls and operational monitoring | **Founder approval before production use** |

## 6. Dashboard integration contract

A dashboard is complete only when each displayed number or exception has:
- a named source table/query and defined reporting cutoff;
- clear treatment of pending, provisional, disputed, rejected and reconciled records;
- a drill-down to the underlying source records and permitted evidence;
- a responsible stakeholder and a valid next action;
- permission checks on both the dashboard and its drill-down;
- tests for correct totals and cross-role privacy.

The common dashboard sections are: **My Work, Decisions Needed, Exceptions/Risks, Performance, Recent Activity, Drill-down and Reports.** Each role receives only the sections and actions authorised by the approved permission matrix. Dashboards must not duplicate financial totals into separately maintained tables.

## 7. Immediate next engineering slice

Proceed with a read-only schema extractor/test that inventories:
- tables and columns (including declared type, nullability, default and primary-key status);
- indexes and uniqueness constraints;
- foreign-key relationships;
- triggers;
- SQLite pragma/user version;
- schema migration/version logic.

Store the generated inventory as a review artefact and add a drift test so future schema changes require the inventory to be updated. This is a documentation/test control; it must not change production data, accounting rules, permissions or schema.

## 8. Completion definition

The database may be called **design-final** only after the required design artefacts are reviewed and the founder approves the tenant, access and accounting decisions. It may be called **production-ready** only after approved migrations, security review, durable storage, backup/restore proof, reconciled reports and operational controls have passed.

Until then, use the accurate status: **schema version 46 — implemented and evolving; database architecture not finalised; production readiness not proven.**
