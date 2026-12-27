# ClearBlock Current-State Module & Integration Map

**Baseline inspected:** repository `main` at the current documented baseline; source inspection includes `src/app.js`, `src/db.js`, `src/auth.js`, `src/payments.js`, `src/billing.js`, `src/documents.js`, `src/notify.js`, `src/audit.js`, `src/bank-reconciliation.js`, `src/financial-close.js`, `src/service-experience.js`, `src/procurement.js`, `src/governance.js`, `src/ownership.js` and `src/gate.js`.

**Important:** this is an evidence-based architecture inventory, not a claim that all listed modules have complete or verified workflows. Current implementation is a modular monolith with a shared SQLite database and central HTTP composition. The target bounded contexts in the Central Architecture Blueprint are logical ownership boundaries; they are not a recommendation to split the application into microservices.

## 1. Actual runtime composition

- `src/app.js` is the composition root. It opens/migrates the database, creates the shared context object (`config`, `db`, society/rules, keys, vault and notifier), registers route modules and applies the common request pipeline.
- `src/http.js` supplies routing, request parsing, response helpers, security headers and static serving.
- `src/auth.js` supplies OTP sign-in, sessions, CSRF token material and the frozen `POLICY` role/action map.
- Route modules receive a request context and commonly call shared database helpers directly. There is not yet a universal domain-service/API contract layer separating all contexts.
- `src/db.js` is the SQLite access/migration/transaction layer. The inspected `main` source reports schema version 46. Do not confuse this with the separate PR #219 branch's proposed schema v47.
- `src/audit.js` writes and verifies a hash-chained audit log.
- `src/notify.js` records notification outbox rows with idempotency and delegates to configured providers. Provider configuration and external delivery remain approval-gated.

## 2. Existing modules grouped by target bounded context

| Target context | Existing source modules / routes | Primary records evidenced in schema or source | Integration responsibility / current caveat |
|---|---|---|---|
| Platform & HTTP | `src/app.js`, `src/http.js`, `src/config.js`, `src/server.js`, `src/scheduler.js`, `src/ops.js` | runtime config, jobs, meta | Central request composition and lifecycle. Keep shared pipeline stable; route registration is high-collision. |
| Identity & Access | `src/auth.js`, `src/pages/public.js`, `src/committee-identity.js` | users, sessions, otp_challenges, gate_operators | `POLICY` is current role/action source. Route-by-route declaration inventory remains incomplete; no access expansion without founder approval. |
| Society, People & Occupancy | `src/pages/admin.js`, `src/ownership.js`, `src/committee-directory.js`, `src/committee-onboarding.js`, `src/committee-accountability.js` | flats, flat_ownership, users, committee_roster, committee_onboarding_tasks/events | Separate person/account/occupancy semantics and preserve history. Current schema has user-to-flat link and historical ownership rows; a canonical person/member model requires an ADR. |
| Billing | `src/billing.js`, `src/pages/admin-money.js` | charge_rates, bills, bill_lines, interest_postings | Billing owns bill calculation/issue. Rates, GST, interest and due-date policy must not be inferred or changed by generated code. |
| Collections & Receipts | `src/payments.js`, `src/receipt-control.js`, `src/cash-receipt-intelligence.js` | payments, allocations, deposits, counters | Current `recordPayment` is a cleared-payment/receipt path, not a gateway-pending state. Never call it merely on checkout initiation or unverified provider callback. |
| Bank & Treasury Evidence | `src/bank-reconciliation.js`, `src/opening-balance-control.js`, `src/member-ledger-statements.js` | bank_statement_batches/lines/periods, opening_balance_records | Reconciliation links statement evidence to existing receipts/vouchers; it is not a general ledger and must not auto-create financial transactions. |
| Accounting & Financial Close | `src/financial-close.js`, `src/finance-assurance.js`, `src/member-ledger.js`, ledger candidate branch tracked separately | financial_close_periods/tasks/reviews, vouchers, bills/payments source records | Existing financial close and operational controls are not equivalent to a complete double-entry ledger. Ledger candidate remains separately reviewed; source-event mappings/accounting treatment are gated. |
| Documents & Data Trust | `src/documents.js`, `src/data-trust.js`, `src/migration.js`, `src/data-imports.js` | documents, document_versions, migration_batches | Document ownership/privacy and migration staging are sensitive. PR #219 contains a proposed uploader-relation snapshot/schema v47; not main until reviewed/merged. |
| Communications | `src/notify.js`, notice routes in `src/pages/admin-docs.js` and member routes | notifications, notices, notice_acknowledgements | In-app notices and outbox exist. External sends require explicit approval, provider/consent/fee review and safe idempotency. |
| Resident Service & Facilities | `src/service-experience.js`, `src/pages/member.js`, `src/pages/admin-operations.js`, `src/asset-lifecycle.js`, `src/facilities-reliability.js` | member_requests, member_request_feedback, work_orders, assets, asset_service_events | A resident request, its timeline and any linked work order should have clear ownership and stable IDs. Avoid duplicating request/work-order state across modules. |
| Procurement & Vendors | `src/procurement.js`, `src/procurement-assurance.js`, `src/contracts.js`, `src/po-fulfilment.js`, `src/vendor-intelligence.js` | vendors, procurement_requests/quotes/declarations, purchase_orders/deliveries, vendor_invoices, service_contracts | Quote/award/PO/delivery/invoice records form a connected lifecycle; no invented authority limits and no implied payment from award/delivery. |
| Governance & Compliance | `src/governance.js`, `src/statutory-library.js`, `src/bylaw-navigator.js`, `src/committee-briefing.js`, `src/meeting-decision-readiness.js` | committee_meetings, agenda, attendance, resolutions, actions, compliance_items, bylaw_clause_register/events | Meeting resolution should be traceable to assigned actions and evidence. Statutory applicability remains a qualified-review question. |
| Gate / Visitor Operations | `src/gate.js` | gate_operators, gate_visits, gate_visit_events | Separate visitor lifecycle and guard role; current app computes GATE role from active operator record. No assumption of offline or external notification capability. |
| Intelligence & Decision Support | `src/intelligence.js`, `src/digital-twin.js`, `src/society-brain.js`, `src/scenario-lab.js`, `src/decision-dossiers.js`, `src/decision-scenario-studio.js`, assurance modules | read-derived views across domain tables | Treat as projections/decision support. These modules must not become alternate sources of truth or perform unauthorised consequential actions. |

## 3. Actual high-value integration paths

### A. Identity to every protected action
`HTTP request → app.js router → loadSession/auth.js → route-level requireUser/can checks → owning handler → db transaction → audit append → response`.

Architecture gap: a route-wide explicit declaration catalogue is not yet complete. Handler checks exist, but an auditable route-to-policy declaration layer and blocking coverage test are still required. Do not change role grants while building the inventory.

### B. Billing to member statement
`charge_rates → billing.js bill calculation → bills/bill_lines → payments.js cleared receipt → allocations → member-ledger-statements.js projection/export`.

The statement is a derived view over source records. It must reconcile bill paid amounts with allocations, and receipt amounts with allocations plus unallocated advance. Opening balances and deposits are separately controlled; missing opening categories remain unknown, not zero.

### C. Receipt to bank evidence
`payments / vouchers → bank-reconciliation.js statement import → fingerprinted bank_statement_lines → human exact match → statement-period calculation and independent review`.

Matching must not create a receipt, voucher, journal or money movement. A reviewed period must resist later mutation. Bank evidence is not proof of accounting classification.

### D. Resident request to office action
`member route → member_requests → service-experience office/resident views → assignment/status/evidence → optional linked work_order → feedback`.

Integration target: one authoritative request ID, append-only event/timeline history, explicit work-order linkage, actor/time provenance and independent closure where required. Current schema contains request and work-order tables; verify the exact lifecycle and linkage before implementing replacements.

### E. Procurement to vendor settlement evidence
`procurement_requests → quotations/declarations → purchase_orders → deliveries → vendor_invoices / vouchers → bank statement match`.

Each transition must preserve approval actor, source evidence and relationship IDs. PO award is not delivery; invoice verification is not payment; bank match is not accounting approval.

### F. Documents to access decisions
`upload → documents/document_versions → classification/ownership scope → server-side authorization → read/download/export → audit`.

Access must fail closed when legacy ownership context is ambiguous. PR #219 proposes a snapshot of uploader relationship at upload time; it is not yet integrated into main.

## 4. Integration contracts to formalise next

The existing app is a modular monolith; first establish typed, testable in-process contracts rather than adding infrastructure prematurely.

| Contract ID | Producer / owner | Consumer(s) | Initial contract shape | Required invariants |
|---|---|---|---|---|
| IAM-01 | Identity & Access | all route modules | `resolveActor(request)`, `authorize(actor, action, resourceScope)` | server-owned actor; explicit action; society/flat/object scope; deny by default |
| SOC-01 | Society & Occupancy | member, billing, service, documents, gate | stable society/unit/person/user/membership IDs | history-aware occupancy; no name/phone primary keys; historical scope preserved |
| BILL-01 | Billing | member statements, collections, reports | `BillIssued` fact with bill ID, flat ID, period, totals, source rate version | immutable issued bill facts; approved rule version; integer paise |
| COL-01 | Collections | bank evidence, member statements, accounting candidate | `ReceiptRecorded` / `ReceiptReversed` with receipt ID and source reference | only verified cleared payment; allocation invariant; idempotent source identity |
| BANK-01 | Treasury evidence | collections, finance close, audit | `StatementLineImported`, `StatementLineMatched`, `StatementPeriodReviewed` | immutable source fingerprint; one-to-one match; independent reviewer; no auto-posting |
| SVC-01 | Service & Facilities | resident portal, office queue, facilities | `RequestCreated`, `RequestAssigned`, `RequestUpdated`, `RequestClosed`, linked work-order ID | append-only timeline; authorised transitions; evidence and actor provenance |
| PROC-01 | Procurement | vendors, finance, facilities | `PurchaseOrderAwarded`, `DeliveryAccepted`, `VendorInvoiceVerified` | approved award; declared conflicts; evidence; no inferred payment |
| DOC-01 | Documents | all contexts | `DocumentReference` + scoped read capability | no raw cross-module vault access; upload-time scope; audited export; fail closed |
| GOV-01 | Governance | procurement, compliance, office operations | `ResolutionApproved`, `CommitteeActionAssigned`, `CommitteeActionClosed` | source meeting/resolution reference; accountable owner; evidence; authorised transition |
| AUD-01 | Audit | all write-owning contexts | `appendAudit(actor, action, entity, entityId, metadata)` | append-only/hash-chain verification; no secrets or unnecessary PII |
| MSG-01 | Communications | all contexts | `NotificationRequested` to outbox with idempotency key | consent/provider gating; retry safe; no external send without approval |

These are proposed contract IDs/shapes for implementation and test design, not existing exported APIs or events. The Integration Lead must reconcile each against source before treating it as implemented.

## 5. Immediate speed-up plan

1. **Architecture Lead:** freeze this current-state map as the initial baseline; correct it when source inspection finds discrepancies.
2. **Integration Lead:** formalise IAM-01, SVC-01 and DOC-01 first, because access boundaries, request workflow and document privacy cut across the resident/office experience.
3. **QA:** build contract tests around the current in-process functions and route/database boundaries; do not wait for microservice abstractions.
4. **Backend + UI:** implement the resident request timeline as a vertical slice only after the request/work-order ownership and event history are explicit.
5. **Finance domain:** keep the policy-neutral ledger work separate; do not connect source events until approved mappings and independent review exist.
6. **Orchestrator:** prepare parallel task packs for UI, test fixtures, documentation and independent module work. Serialise changes to `src/app.js`, `src/db.js`, `src/auth.js` and shared route registries.

## 6. Evidence and limits

- The route composition and request pipeline above are evidenced in `src/app.js`.
- Schema tables and migration API are evidenced in `src/db.js`; current inspected main schema version is 46.
- Current action/role policy and session lifecycle are evidenced in `src/auth.js`.
- Billing/payment/statement ownership is evidenced in `src/billing.js`, `src/payments.js` and `src/member-ledger-statements.js`.
- Bank reconciliation and independent period review are evidenced in `src/bank-reconciliation.js`.
- PR #219 is a separate draft candidate and is not proof that its changes are integrated into main.
- This inventory does not certify security, accounting policy, statutory compliance, professional review or production readiness.
