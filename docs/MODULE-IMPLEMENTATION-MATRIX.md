# ClearBlock — Module Implementation Matrix & Architecture Audit

**Baseline audited:** `main` at `4967e31` (28 December 2026)  
**Runtime verified:** Node.js `v22.23.5` (zero runtime dependencies, built-in `node:sqlite`)  
**Automated baseline test run:** `npm test` → **265 passed / 0 failed** (41.98s)  
**Public demo audit:** `scripts/build-demo.js` + `scripts/audit-demo-output.js` → **428 HTML pages, 37,034 local links/assets checked, PASS**  
**Open PRs:** 2/2 occupied (`#193` non-draft, `#219` draft)

> This document is an evidence-based audit against the ClearBlock Master Product Vision. Documented designs, deterministic rules, and static sample-data demos are **never** classified as live production capabilities or generative AI integrations.

## 1. Evidence-Based Classification (A / B / C / D)

### A. Fully implemented and tested (within single-society SQLite scope)
- Passwordless OTP login, hashed sessions, idle expiry, CSRF, same-origin checks, `POLICY` RBAC (`src/auth.js`, `src/app.js`, `tests/auth-*.test.js`, `tests/app.test.js`)
- Hash-chained audit log & verification (`src/audit.js`)
- Encrypted document vault (HMAC subkeys, SHA-256 verification, version history, magic-byte sniffing, PII redaction for Aadhaar/PAN) (`src/documents.js`, `src/fields.js`, `src/textEngines.js`)
- Billing runs (per-flat/per-sqft, GST configurable rule, simple interest), payment receipts with gapless numbering, FIFO allocation, advance credit, maker-checker reversals/refunds (`src/billing.js`, `src/payments.js`, `src/approvals.js`, `tests/ledger.test.js`)
- Flat ownership history register (`src/ownership.js`, `tests/ownership.test.js`)
- Purchase orders, delivery receipt/inspection maker-checker, vendor invoices, contracts & obligation tracking (`src/procurement.js`, `src/po-fulfilment.js`, `src/contracts.js`, `tests/procurement-*.test.js`)
- Utility meter register, tanker delivery ledger, resource-to-cost reconciliation, and invoice measurement maker-checker (`src/utility-*.js`, `tests/utility-*.test.js`)
- ClearBlock Gate v1 operator access, visit approval/admission/exit, append-only history (`src/gate.js`, `tests/gate.test.js`)
- Committee actions with outcome/evidence submission & independent closure verification, owner/date change history (`src/committee-accountability.js`, `src/governance.js`, `tests/committee-accountability.test.js`)
- Production preflight checks & encrypted local backup/restore (`src/preflight.js`, `src/backup.js`, `src/backup-object-store.js`, `tests/preflight.test.js`, `tests/backup*.test.js`)
- Static public sample-data demo generator & safety audit (`scripts/build-demo.js`, `scripts/audit-demo-output.js`)
- Pure validation boundary for double-entry journal drafts (`src/accounting-core.js`, `tests/accounting-core.test.js`) — *note: validator only; not wired to a posted ledger*

### B. Partially implemented
- **Command Centre dashboards:** Rich role workspaces exist for 4 admin roles (`CHAIRMAN`, `SECRETARY`, `TREASURER`, `AUDITOR`), plus 70+ routes in `src/layout.js` (`Today`, `Society Brain`, `Control Room`, `Intelligence Radar`, `Digital Twin`, `Scenario Lab`). Still needs consolidated executive clarity, navigation decluttering, and dedicated dashboards for `Society Manager`, `Committee Member`, and operational staff roles.
- **Accounting & Finance:** Operational sub-registers (bills, receipts, allocations, deposits, vouchers, TDS summary, budgets) work, and `inspectJournalDraft` validates balanced INR drafts. Missing persistent Chart of Accounts, General Ledger, Journal posting/reversal engine, Trial Balance, Income & Expenditure, Balance Sheet, and Cash Flow statement reconciled to a ledger.
- **Bank reconciliation:** CSV import, period arithmetic, and exact-amount 1-to-1 matching exist (`src/bank-reconciliation.js`). Missing date/UTR/payee corroboration, unmatch/correction workflow, multi-account completeness, and cross-period opening-to-closing continuity.
- **Financial close & opening balances:** 12-point close checklist & SHA-256 snapshot workflow exist (`src/financial-close.js`). `src/member-ledger-statements.js` still prints numeric running balances even when opening-balance categories are missing or duplicated (unknown ≠ zero defect).
- **Historical Data Migration & CSV exports:** Staged vendor/asset/flat/member intake, mapping profiles, row reconciliation, and formula-neutralized error reports exist (`src/migration.js`, `src/migration-core.js`). Confirmed defects found in this audit:
  1. `src/migration.js:69,71` emitted literal `\\r\\n` and `\\uFEFF` in all 5 downloadable CSV templates (fixed on branch `fix/migration-template-csv-escapes`, commit `90b5b72`).
  2. `src/data-imports.js:43-46` (`vendorsCsv`) lacks formula-injection neutralization on exported vendor fields.
  3. `src/pages/common.js:143` only neutralizes first-char `[=+\-@\t\r]`, missing leading whitespace/control chars before formula triggers.
  4. `src/migration-core.js:217,264` residual whitespace-prefix gap addressed on unmerged branch `fix/migration-csv-formula-whitespace`.
- **i18n / Language support:** Lightweight `data-en` / `data-mr` toggle covers navigation, header, and mentor sections (`src/layout.js`, `public/app.js`). Body content on most pages remains hardcoded English; Hindi is not implemented.
- **Privacy & seed data:** `scripts/seed.js:26-42` still contains hardcoded real Marathi committee names (CB-003, parked PR #208).
- **Notifications:** Outbox with idempotency keys, `console`/`memory`/`resend`/`webhook` providers, and `NOTIFY_DRY_RUN` (`src/notify.js`). Live SMS/DLT & WhatsApp integrations are unconfigured/unverified.
- **Backup & Recovery:** Encrypted local archive & mocked S3 upload tests pass. Real off-site retrieval + isolated restore rehearsal with measured RPO/RTO is **NOT RUN**.
- **Committee Governance, AGM & Bye-law Navigator:** Agenda, attendance, quorum threshold, resolution book, action tracker, and bye-law register exist. Statutory applicability & notice/quorum rules remain unverified by advocate/CA.
- **Asset & Inventory:** Registers, service events, warranties, AMC, stock movements exist; lacks barcode/QR, depreciation ledger, and physical verification workflow.

### C. Documented but not implemented
- **Generative AI Society Assistant / Companion:** Trust architecture (`docs/ai-companion-trust-architecture.md`) and static inventory (`docs/ai-companion-implementation-inventory-v1.md`) exist. Zero LLM/provider SDK, gateway, typed tool executor, prompt-injection harness, or Marathi/English AI evaluation exists.
- **Multi-society SaaS tenancy & onboarding:** Roadmap/docs describe isolation; `src/db.js` has zero `society_id`/`tenant_id` columns (single SQLite file per process).
- **Subscription plans, entitlements & billing:** Documented in roadmap (`docs/self-service-commercialisation-roadmap.md`); no runtime plan/entitlement enforcement.
- **Production Render live service (`nirmman-aura-hsms-live`):** Declared in `render.yaml`, not created or deployed (founder-gated).
- **Stage A least-privilege autonomous runner:** Design & independent security review exist (`docs/stage-a-independent-security-review-2026-12-27.md`); unimplemented and inactive.
- **Google Drive optional document backend:** Architecture doc only (`docs/storage-architecture-google-drive.md`).
- **Pilot acceptance checklist (67 checks):** `docs/pilot-acceptance-checklist-v1.md` and static coverage map exist; all 67 checks remain **NOT RUN**.

### D. Missing
- **15-role extensible permission model:** Currently 5 DB roles (`CHAIRMAN`, `SECRETARY`, `TREASURER`, `AUDITOR`, `MEMBER`) + dynamic `GATE` flag. Missing `Society Manager`, `Committee Member`, `Tenant` (separate permissions), `Maintenance Staff`, `Security Staff`, `Vendor`, `CA`, `External Auditor`, `Builder`, `Platform Admin`, delegation/temporary access, and object/building-level restrictions.
- **Complete Double-Entry Accounting Engine:** Persistent Chart of Accounts, Account Groups, General Ledger, Journal posting/reversals, Cash Book, Bank Book, Contra entries, Reserve/Sinking/Major Repair fund accounting, Trial Balance, I&E Statement, Balance Sheet, Cash Flow.
- **Resident Self-Service Amenity Booking, NOC workflow & Move-in/Move-out permissions.**
- **Hindi localization** and centralized i18n dictionary.
- **PDF & Excel native exports** (currently printable HTML + CSV only).
- **Browser/device automated E2E suite (Playwright/mobile responsiveness/accessibility audits)** in CI.
- **Full-history backup streaming** (currently buffers files into memory).
- **Offline-capable Gate v2 / QR passes / parcel custody / staff patrol.**
- **Real Predictive Maintenance / anomaly ML** (current signals are deterministic SQL/threshold rules).

---

## 2. Feature-by-Feature Implementation Matrix

| Module | Existing status | Evidence | Missing work | Priority |
|---|---|---|---|---|
| A. Society Command Centre | **Partial (B)** | `src/pages/admin.js`, `src/guided-operations.js`, `src/control-room.js`, `src/society-brain.js` | Consolidate 70+ nav links; add Manager/Committee/Staff dashboards; link every KPI cleanly | P1 |
| B. Society Master Data | **Partial (B)** | `src/db.js` (`flats`, `flat_ownership`), `src/ownership.js`, `config/society.json` | Parking allocations, vehicle register, common areas/amenities master, builder/unsold flat tracking, document verification links | P1 |
| C. Resident & Member Mgmt | **Partial (B)** | `src/pages/admin.js`, `src/pages/member.js`, `src/db.js` (`users`) | Family members, move-in/move-out workflow, tenant KYC/police-verification tracking, ownership transfer workflow, comm preferences | P1 |
| D. Maintenance Billing & Collections | **Working (A)** *(core single-society)* | `src/billing.js`, `src/payments.js`, `src/approvals.js`, `tests/ledger.test.js` | Quarterly/annual billing, credit notes, parking/water dynamic charge rules, CA-verified GST/interest sign-off (`config/rules.json`) | P0 (CA gate) |
| E. Complete Accounting & Finance | **Partial (B)** | `src/accounting-core.js` (draft validator only), `src/pages/admin-money.js`, `src/tax.js` | Persistent CoA, GL, double-entry journal posting/reversal, Cash/Bank books, Fund accounting, Trial Balance, I&E, Balance Sheet, Cash Flow | P0 (founder/CA gate) |
| F. Bank Reconciliation | **Partial (B)** | `src/bank-reconciliation.js`, `tests/bank-period-control.test.js` | Date/UTR/payee corroboration, unmatch/correction flow, cross-period continuity, strict account inventory grammar | P0 (PR #219 split) |
| G. Procurement & Vendor Mgmt | **Working (A)** | `src/procurement.js`, `src/po-fulfilment.js`, `src/contracts.js`, `tests/procurement-*.test.js` | Vendor KYC vault links, vendor portal, contract renewal automation, automated invoice-to-PO-to-voucher workflow | P1 |
| H. Assets & Inventory | **Partial (B)** | `src/asset-lifecycle.js`, `src/inventory.js`, `tests/asset-lifecycle.test.js` | Depreciation config/ledger, physical verification workflow, QR/asset tagging, spare-to-asset linking | P2 |
| I. Maintenance & Work Orders | **Working (A)** | `src/pages/admin-operations.js`, `src/facilities-reliability.js`, `src/utility-*.js` | Before/after photo attachments, SLA escalation alerts, technician mobile view, recurring PM auto-generation | P1 |
| J. Resident Service Desk | **Partial (B)** | `src/pages/member.js`, `src/pages/admin.js`, `src/service-experience.js`, PR #193 | NOC requests, move-in/out requests, amenity bookings, threaded conversation history, SLA timers, unique human refs | P0 (PR #193) / P1 |
| K. Governance & Committee Mgmt | **Working (A)** | `src/governance.js`, `src/committee-*.js`, `src/meeting-decision-readiness.js` | Official PDF minute-book export, formal notice dispatch tracking, delegation expiry, advocate review of quorum/proxy rules | P1 |
| L. Compliance & Statutory Mgmt | **Partial (B)** | `src/compliance.js`, `src/bylaw-navigator.js`, `src/statutory-library.js`, `config/rules.json` | Configurable applicability matrix, escalation alerts, CA/advocate sign-off tracking for Income-tax Act 2025 / GST / MCS Act | P0 (CA/advocate gate) |
| M. Document Vault & Evidence | **Working (A)** | `src/documents.js`, `src/fields.js`, `src/textEngines.js`, `tests/documents.test.js` | Full-text search, folders/tags, retention purge automation, measured Marathi OCR accuracy, optional Google Drive backend | P1 |
| N. Annual Report & Audit Pack | **Partial (B)** | `src/financial-close.js`, `src/assurance.js`, `src/opening-balance-control.js` | Fix unknown/duplicate opening display (`member-ledger-statements.js`), PDF/Excel exports, full GL-backed audit statements | P0 (PR #219 / CA gate) |
| O. Communication & Notifications | **Partial (B)** | `src/notify.js`, `src/pages/admin-docs.js` | Live DLT SMS gateway, WhatsApp Business API, quiet hours, opt-out/consent tracking, spend caps, delivery webhooks | P1 (provider gate) |
| P. Society Intelligence & AI | **Doc-only (C)** *(deterministic rules exist)* | `src/society-brain.js`, `src/intelligence.js`, `docs/ai-companion-*.md` | Provider-independent LLM gateway, typed read-only tool executor, server-derived scope gateway, synthetic eval harness | P2 (founder/cost gate) |
| Q. Gate / Security Ops | **Working (A)** | `src/gate.js`, `tests/gate.test.js` | Offline sync, QR passes, parcel custody, staff attendance, patrol checkpoints, resident push chimes | P2 |
| R. Data Migration & Imports | **Partial (B)** | `src/migration.js`, `src/migration-core.js`, `src/data-imports.js` | Fix CSV template escapes (`90b5b72`), formula protection in `data-imports.js` & `common.js`, financial opening/ledger importers | P0 |
| S. Multi-Tenant SaaS & Commercial | **Doc-only (C)** | `docs/self-service-commercialisation-roadmap.md` | Tenant isolation (`society_id` or DB-per-tenant provisioning), Postgres evaluation, onboarding wizard, entitlements | P2 (arch gate) |
| T. Backup, Recovery & Ops | **Partial (B)** | `src/backup.js`, `src/backup-object-store.js`, `src/preflight.js`, `render.yaml` | Streaming vault backup, real S3 retrieval + isolated restore drill with RPO/RTO, monitoring/alerts, Docker build test | P0 (ops/infra gate) |

---

## 3. Architecture Assessment (10 Critical Risk Domains)

1. **Multi-tenancy (High Risk for SaaS):** Zero `society_id` columns anywhere in `src/db.js`. Current design is strictly one process = one SQLite file = one society. For thousands of societies, evaluate PostgreSQL with Row-Level Security (RLS) or an automated DB-per-tenant orchestrator with connection pooling and encrypted vault prefixes.
2. **Database Reliability (Medium-High Risk):** Built-in synchronous `node:sqlite` (`SCHEMA_VERSION = 46`) keeps money math simple and race-free inside a single process, but blocks multi-instance horizontal scaling, HA failover, and cross-process migrations. `render.yaml` specifies a single 5 GB persistent disk.
3. **Permissions & Access Control (Medium-High Risk):** Strong default-deny server checks (`255` `requireUser` calls, frozen `POLICY`), plus route coverage assertion in `tests/app.test.js`. However, only 5 DB roles + `GATE` exist; `main` still lacks PR #193's Chairman-only closure for ERASURE/GRIEVANCE; branch protection on GitHub `main` is disabled (`protected: false`).
4. **Accounting Integrity (High Risk):** Operational registers are internally consistent (allocation equations checked), and `accounting-core.js` validates balanced journal drafts, but there is no persisted double-entry General Ledger. `member-ledger-statements.js` computes numeric running balances even when opening-balance categories are missing or duplicated.
5. **Financial Year Closing (High Risk):** `financial-close.js` enforces a 12-point checklist and SHA-256 snapshot, yet does **not** lock ledger postings or validate cross-period bank opening-to-closing continuity (confirmed defect in PR #219 diagnostic review).
6. **Data Imports & CSV Safety (Medium Risk):** Strong preview/apply/rollback pipeline for master registers, but: (a) literal `\\r\\n`/`\\uFEFF` broke all 5 migration template downloads (`src/migration.js:69,71` — fixed on `fix/migration-template-csv-escapes`), (b) `src/data-imports.js:43-46` exports vendor data with zero formula-injection neutralization, (c) `src/pages/common.js:143` misses leading whitespace/control chars before formula triggers, (d) `src/migration-core.js:217,264` misses leading whitespace prefixes.
7. **Auditability (Strong Foundation):** SHA-256 hash-chained `audit_log` with chain verification, maker-checker on voucher/reversal/refund/inspection/close, and action timelines. Minor gap: PR #193 review noted reading request status inside the transaction before writing audit events.
8. **AI Integration (Gap):** Purely deterministic SQL/rule modules today (`society-brain.js`, `intelligence.js`). Trust architecture is well-written, but no model adapter, tool policy gateway, or prompt-injection evaluation harness exists yet.
9. **Backup & Restoration (High Operational Risk):** Encryption (`scrypt` + `AES-256-GCM`) and local unit tests are strong; remote S3 upload is only tested against mocks. **No live off-site retrieval + isolated restore rehearsal has been proven**, and backup buffers files in memory.
10. **Production Readiness & Privacy (High Risk):** `scripts/seed.js:26-42` still embeds hardcoded Marathi committee names (CB-003). `config/rules.json` explicitly flags GST (`CONTESTED`), TDS (`UNVERIFIED` for Income-tax Act 2025), and Interest/AGM (`PARTLY VERIFIED`). Production Render service is uncreated. All 67 pilot acceptance checks remain `NOT RUN`.

---

## 4. Top 20 Product Gaps (Ranked by Value, Risk, Dependency)

| Rank | Gap | Primary Risk / Impact | Dependency / Gate |
|---|---|---|---|
| 1 | Remove hardcoded real committee names from `scripts/seed.js` (CB-003 / PR #208) | Privacy exposure in repository & seeds | PR slot + founder review |
| 2 | Restrict ERASURE/GRIEVANCE closure to Chairman (PR #193) | Unauthorized privacy/grievance closure | Independent APPROVE + founder merge |
| 3 | Fix broken migration CSV template downloads (`\\r\\n` / `\\uFEFF`) | Broken onboarding UX for every society | Safe fix ready (`90b5b72`) |
| 4 | Fail-closed opening-balance display/CSV when categories are missing or duplicate | Misleading member/society balances | Financial review (split from PR #219) |
| 5 | Annual-close cross-period bank continuity check & strict account inventory | Unreconciled year-end carryover | Financial review (split from PR #219) |
| 6 | Spreadsheet formula-injection hardening in `data-imports.js`, `common.js`, `migration-core.js` | CSV export exploitation in Excel/Sheets | Branch ready for `migration-core.js`; extend safely |
| 7 | Double-entry Chart of Accounts, General Ledger & Journal posting/reversal engine | Cannot produce statutory financial statements | CA review + founder decision |
| 8 | Live off-site encrypted backup retrieval & isolated restore drill (measured RPO/RTO) | Unproven disaster recovery | Approved S3 bucket/credentials |
| 9 | CA & Advocate verification of `config/rules.json` (GST, TDS 2025, interest, AGM, DPDP) | Legal/tax calculation liability | Professional sign-off |
| 10 | Bank reconciliation corroboration (date/UTR/account) & audited unmatch flow | False-positive amount-only matches | Split from PR #219 |
| 11 | GitHub branch protection & Stage A runner hardening | Unprotected `main` branch (`protected: false`) | Admin session + founder approval |
| 12 | Consolidate 70+ admin nav items into coherent, scannable IA + Manager/Staff/Tenant views | High cognitive load for non-technical users | UX design & safe incremental refactor |
| 13 | Centralized i18n dictionary across English, Marathi & Hindi (replace scattered `data-mr`) | Incomplete Marathi UX & zero Hindi support | None (safe incremental work) |
| 14 | Resident service desk expansion (NOC, move-in/out, amenity booking, threaded replies) | Incomplete resident self-service | Incremental schema/feature slices |
| 15 | Execute the 67 pilot acceptance checks + Playwright mobile/desktop E2E & a11y suite | Zero verified UAT/browser evidence on current head | Controlled synthetic environment |
| 16 | Live SMS (DLT) & WhatsApp Business notification gateway with consent & quiet hours | Mobile OTP login & reminders non-operational | Provider/DLT/cost approval |
| 17 | Multi-tenant SaaS database strategy (PostgreSQL RLS vs DB-per-tenant) & onboarding wizard | Blocks scaling beyond single-society pilot | Architecture & infra approval |
| 18 | Provider-independent AI Companion Slice 1 (read-only typed tool gateway + synthetic evals) | Core product differentiator not yet live | Trust gateway + cost/data approval |
| 19 | PDF & Excel native export generator with report provenance headers/signatures | Audit/AGM packs rely on browser print + CSV | Zero-dep design or approved package |
| 20 | Subscription plans, tenant entitlements & usage metering framework | Required for commercial SaaS launch | Commercial/pricing decision |

---

## 5. Required Project Management Documents Status (Section 19)

| # | Required Document | Current Status in Repo |
|---|---|---|
| 1 | `PRODUCT-ROADMAP.md` | Exists as `docs/product-roadmap.md` |
| 2 | `PRODUCT-REQUIREMENTS.md` | Covered partially by `docs/CLEARBLOCK-MASTER-PROJECT-REFERENCE.md` |
| 3 | `SYSTEM-ARCHITECTURE.md` | Exists as `docs/architecture.md` |
| 4 | `DATABASE-ARCHITECTURE.md` | **Missing** (schema lives in `src/db.js`, summary in `docs/architecture.md`) |
| 5 | `ROLE-PERMISSION-MATRIX.md` | **Missing** (policy lives in `src/auth.js` `POLICY`) |
| 6 | `MODULE-IMPLEMENTATION-MATRIX.md` | **Created in this audit** (`docs/MODULE-IMPLEMENTATION-MATRIX.md`) |
| 7 | `API-DOCUMENTATION.md` | **Missing** (routes spread across 50+ `src/*.js` modules) |
| 8 | `DATA-DICTIONARY.md` | **Missing** (template CSVs exist under `templates/first-customer/`) |
| 9 | `SECURITY-AND-PRIVACY.md` | Covered partially by `docs/stage-a-independent-security-review-2026-12-27.md` & `docs/regulations.md` |
| 10 | `TESTING-STRATEGY.md` | Covered partially by `docs/pilot-acceptance-checklist-v1.md` & `docs/pilot-acceptance-coverage-map-v1.md` |
| 11 | `DEPLOYMENT-RUNBOOK.md` | Exists as `docs/operations.md` & `docs/first-customer-deployment.md` |
| 12 | `BACKUP-AND-RESTORE-RUNBOOK.md` | Covered partially inside `docs/operations.md` & `README.md` |
| 13 | `RELEASE-NOTES.md` | **Missing** (status tracked in `docs/release-readiness.md` & `QUEUE.md`) |
| 14 | `QUEUE.md` | Exists at root `QUEUE.md` |
| 15 | `KNOWN-LIMITATIONS.md` | Covered partially in `docs/release-readiness.md` & `README.md` |
