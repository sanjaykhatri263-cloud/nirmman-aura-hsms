# ClearBlock — Code Decomposition & Integration Master Plan

**Status:** mandatory implementation-planning companion to the architecture blueprint  
**Scope:** complete ClearBlock product; initial application remains a modular monolith  
**Owner:** Chief Systems Architect (design) + Chief Integration Architect (assembly)  
**Baseline:** source-backed module map and functionality map on this branch; revalidate against the exact main/PR base before each coding package is released.

## 1. Purpose and operating rule

The functionality map describes **what the product does**. This document describes **what code is needed, where it belongs, what it calls, and how separately built components are stitched into one coherent product**.

No cross-module capability may be fanned out for implementation until its package contains:
1. user outcome and capability-map row;
2. authoritative bounded-context owner and canonical entities/IDs;
3. exact existing source files/routes/tables inspected;
4. contract IDs, schemas and versioning;
5. command/event/job/read-model interaction choice;
6. dependency graph and integration order;
7. permitted file ownership and collision exclusions;
8. transaction, idempotency, retry and failure semantics;
9. permission/privacy/audit requirements;
10. acceptance, consumer/provider, end-to-end, negative and regression tests;
11. migration compatibility and rollback plan;
12. release and approval classification.

The implementation plan is a **build-and-stitch contract**, not permission to merge, change financial policy, alter permissions, migrate real data or deploy.

## 2. Current code topology and composition

The source-backed current-state baseline identifies a Node.js ESM modular monolith:
- `src/app.js`: central application composition root, route registration and request pipeline.
- `src/http.js`: router mechanics and route records.
- `src/auth.js`: sessions, role/action policy and authorization helpers.
- `src/db.js`: shared SQLite schema, migrations and transaction/data helpers.
- Domain modules include `src/billing.js`, `src/payments.js`, `src/bank-reconciliation.js`, `src/financial-close.js`, `src/member-ledger-statements.js`, `src/documents.js`, `src/service-experience.js`, `src/procurement.js`, `src/governance.js`, `src/ownership.js`, `src/gate.js`, `src/notify.js`, `src/audit.js`, `src/asset-lifecycle.js`, `src/facilities-reliability.js`, `src/intelligence.js`, `src/digital-twin.js`, `src/society-brain.js`, `src/scenario-lab.js` and related page modules.
- Tests currently live primarily in `tests/app.test.js` plus focused module test files; inspect package scripts and test layout before assigning test paths.
- Current inspected main schema baseline was v46. PR #219 proposes v47 on its branch; do not assume that migration is in main or choose a successor migration version until that PR is resolved.

**Initial design choice:** keep one deployable application and database. Formalise in-process service interfaces and domain ownership first. Do not create network microservices, broker infrastructure or new paid services without an ADR and explicit need.

## 3. Target code layering

```mermaid
flowchart TB
  UI["Pages / PWA / role workspaces"]
  ROUTE["HTTP routes / request validation"]
  AUTH["Actor context + IAM policy enforcement"]
  APP["Application use cases / orchestration"]
  CONTRACT["Typed in-process domain contracts"]
  DOMAIN["Owning domain services"]
  REPO["Domain repositories / transaction boundary"]
  DB[("SQLite authoritative records")]
  AUDIT["Audit append"]
  OUTBOX["Transactional outbox (only where required)"]
  JOB["Retryable job handlers"]
  READ["Read projections / dashboard queries"]
  ADAPTER["External provider adapters"]
  UI --> ROUTE --> AUTH --> APP --> CONTRACT --> DOMAIN --> REPO --> DB
  DOMAIN --> AUDIT
  DOMAIN --> OUTBOX
  OUTBOX --> JOB
  JOB --> ADAPTER
  DB --> READ --> UI
```

This is a target layering guide, not a claim that all layers already exist. Introduce abstractions incrementally around high-value journeys; avoid a mass rewrite. A route handler must not become a second business-rule owner. A dashboard query must not mutate domain state. A domain must not write another domain's tables directly.

## 4. Domain code ownership and stitch interfaces

| Bounded context | Existing code to preserve/inspect | Owns authoritative state | Exposes to other contexts |
|---|---|---|---|
| Platform / composition | `src/app.js`, `src/http.js`, `src/db.js` | route composition, schema version, transaction plumbing, platform job lifecycle | request context, transaction boundary, job registration, health |
| IAM / identity | `src/auth.js`, auth-related routes/tests | users, sessions, role/action policy | actor resolver, action/resource-scope authorization decision |
| Society / occupancy | `src/ownership.js`, society/member routes, related DB tables | society, wing, unit, person/user relationship and occupancy history | stable society/unit/person/membership references |
| Resident experience | member page/routes, `src/service-experience.js` | resident request and feedback lifecycle | request commands, member-safe request projection |
| Facilities / work | `src/asset-lifecycle.js`, `src/facilities-reliability.js`, operations pages | work orders, assets, service events, maintenance records | work-order commands, asset/service history projection |
| Billing | `src/billing.js` | rate version references, bills, bill lines and billing lifecycle | issued bill facts, bill read view |
| Collections | `src/payments.js`, receipt-control modules | cleared payments, receipt numbering, allocations, advances, reversals | receipt facts and allocation view; no pending gateway state conflation |
| Treasury evidence | `src/bank-reconciliation.js`, `src/opening-balance-control.js` | imported statement batches/lines, matches, period review, opening evidence | statement evidence and reviewed reconciliation facts |
| Accounting | `src/member-ledger.js`, `src/financial-close.js`, ledger candidate | journals, accounts, periods and posting lifecycle only after policy decisions | draft/post/reversal commands and ledger projections |
| Procurement | `src/procurement.js`, `src/procurement-assurance.js`, `src/contracts.js`, `src/po-fulfilment.js` | requests, quotations, declarations, POs, deliveries, invoices, vendor contracts | award/delivery/invoice facts; never infer payment |
| Governance | `src/governance.js`, meeting/committee modules | meetings, agenda, attendance, resolutions, actions | approved resolution and action lifecycle facts |
| Documents | `src/documents.js`, `src/data-trust.js` | document versions, classification, relationship scope and verification | scoped document reference and authorised read/download |
| Communications | `src/notify.js`, notice routes | in-app notices, acknowledgement, outbox | notification request and delivery status; external sending remains gated |
| Audit | `src/audit.js` | append-only audit records and verification | audit append/verification API |
| Intelligence / reporting | `src/intelligence.js`, `src/digital-twin.js`, `src/society-brain.js`, `src/scenario-lab.js`, report modules | derived projections only | read-only, source-linked insight and report query |

Ownership table is the proposed authoritative boundary. Before code, reconcile exact table ownership and imports against the current target SHA; do not move tables or rewrite modules merely to match labels.

## 5. Contract registry — initial interfaces

Contracts are versioned JSON-like data shapes plus callable in-process interfaces. Their implementation must include runtime validation at trust boundaries and TypeScript/JSDoc/schema validation appropriate to the existing JS project. Do not introduce a new schema library without a dependency decision.

| ID | Commands / outputs | Producers → consumers | Contract tests |
|---|---|---|---|
| IAM-01 v1 | `resolveActor(request)`; `authorize(actor, action, resourceScope)` | IAM → every route/use case | missing actor, wrong role, wrong society/unit, stale session, supplemental guard |
| SOC-01 v1 | `getUnitScope(id, at)`; stable relationship refs | Society → member, billing, service, documents, gate | historic tenant/owner, co-occupant, ended occupancy, cross-society |
| SVC-01 v1 | `createRequest`, `assignRequest`, `appendProgress`, `linkWorkOrder`, `resolveRequest`; `RequestEvent` | Service → resident/office UI, work, audit, read model | append-only order, idempotent retry, member/staff visibility, transaction rollback |
| WORK-01 v1 | `createWorkOrder`, `updateWorkOrder`, `recordCompletionEvidence` | Work → service, assets, vendor, read model | linked request identity, actor authority, duplicate command, evidence requirement |
| BILL-01 v1 | `issueBill`; `BillIssued` | Billing → collections, statements, reporting | rule-version provenance, integer paise, immutable issued lines |
| COL-01 v1 | `recordClearedReceipt`, `allocateReceipt`, `reverseReceipt`; `ReceiptRecorded` | Collections → treasury evidence, statements, accounting adapter | only verified cleared money, allocation equality, idempotency, reversal |
| BANK-01 v1 | `importStatement`, `matchLine`, `reviewPeriod`; statement evidence facts | Treasury → finance close, audit, collections | duplicate file/line, one-to-one match, period totals, reviewer separation |
| DOC-01 v1 | `registerDocument`, `authorizeDocumentRead`, `listScopedDocuments` | Documents → every consuming domain | owner/tenant transition, legacy ambiguity fail-closed, list/detail/download/export parity |
| PROC-01 v1 | `requestQuote`, `recordDeclaration`, `awardPO`, `acceptDelivery`, `verifyInvoice` | Procurement → vendors, facilities, finance | actor separation, source evidence, lifecycle order, no implied payment |
| GOV-01 v1 | `recordResolution`, `assignAction`, `submitActionEvidence`, `reviewAction` | Governance → tasks, procurement, compliance, communications | source meeting, assigned owner, independent closure, evidence lineage |
| AUD-01 v1 | `appendAudit`, `verifyAuditChain` | Audit ← every write-owning context | append-only, actor attribution, rollback policy, secret/PII exclusion |
| MSG-01 v1 | `enqueueNotice`, `processOutbox` | Domains → Communications | idempotency, preference/consent, retry, no external send without gate |
| READ-01 v1 | named projection queries with `asOf` and source references | Domains → portal, office, MIS, intelligence | source lineage, permission filtering, freshness and no write path |
| JOB-01 v1 | registered job handler, idempotency key, retry policy | Platform → notification, report, import processing | duplicate delivery, poison task, timeout, observable failure |

Every command contract must state actor, idempotency key (where retryable), aggregate/entity ID, expected version or concurrency strategy, input validation, result/error type, audit action and transaction boundary. Every event must state event ID, event type/version, occurred/recorded times, actor reference, society scope, aggregate ID/version, correlation/causation IDs, schema, and privacy classification.

## 6. How to stitch components together

### 6.1 Synchronous command path

```mermaid
sequenceDiagram
  participant UI as UI
  participant HTTP as Route
  participant IAM as IAM
  participant UC as Use Case
  participant DOM as Owning Domain
  participant DB as DB transaction
  participant AUD as Audit
  UI->>HTTP: command + CSRF
  HTTP->>IAM: resolve actor / authorize scope
  IAM-->>HTTP: allow or deny
  HTTP->>UC: validated command
  UC->>DOM: owning-context operation
  DOM->>DB: begin / validate / write
  DOM->>AUD: append attributed audit
  DOM->>DB: commit
  DB-->>UI: result / safe error
```

The exact transaction order must be reconciled with the existing audit implementation. If audit append is part of the same database transaction, it must roll back with the mutation; if the platform intentionally uses a separate durable mechanism, document and test the failure semantics. Never claim atomicity without a test.

### 6.2 Cross-domain committed fact

```mermaid
sequenceDiagram
  participant A as Owning domain
  participant DB as Database
  participant O as Outbox
  participant C as Consumer
  participant R as Read model
  A->>DB: write authoritative state
  A->>O: append event in same transaction (when outbox adopted)
  DB-->>A: commit
  O-->>C: deliver at least once
  C->>C: deduplicate event ID / enforce version
  C->>R: update derived projection
```

Do not add a general outbox until a use case requires reliable asynchronous cross-domain delivery. Before that, use explicit in-process calls inside clear transaction boundaries. Never send external messages or call payment providers inside a DB transaction.

### 6.3 Read and dashboard path

```mermaid
flowchart LR
  DOMAINS["Domain-owned records"] --> QUERY["Permission-filtered query / projection"]
  QUERY --> VIEW["Resident / Office / Committee / Auditor view"]
  VIEW --> LINK["Source record drill-through"]
  QUERY -. "never writes domain state" .-> VIEW
```

A projection must carry source record IDs, as-of time, freshness and calculation definition. Financial numbers must reconcile to their source records and, where financial statements are claimed, to approved posted journals.

## 7. Vertical-slice build plan — code required and stitching sequence

### Slice 0 — integration control plane (no business behaviour change)

**Purpose:** ensure every future code package has a route, contract, dependency and verification map.

- Inspect: `src/app.js`, `src/http.js`, `src/auth.js`, `src/db.js`, all route modules, `tests/app.test.js`.
- Add/complete: route inventory artifact; explicit audit-only route declaration registry; contract registry; shared test fixtures.
- Likely files: `docs/*`, new `src/route-policy-inventory.js` only if architecturally justified, focused tests in a new `tests/route-policy-inventory.test.js` after exact test conventions are inspected.
- Do not change runtime grants or route behaviour in inventory phase.
- Stitch: derive actual registered route identities from the router; compare declarations with actual route set; fail on missing, duplicate, orphan, unknown action or unclassified supplemental scope.
- Acceptance: every runtime route is accounted for; no role grant changed; existing routes and tests behave identically.
- Risk: security-adjacent; permission changes are founder-gated.

### Slice 1 — resident request timeline (first recommended vertical slice after PR #219 disposition)

**Purpose:** turn the existing mutable request progress snapshot into durable, safe history and join it to work orders.

- Existing owner modules: `src/service-experience.js`, member/office request routes/pages, `src/db.js`; work-order lifecycle in the operations domain; audit in `src/audit.js`.
- Proposed new migration table: `member_request_events` with stable event ID, request ID, event type, actor ID/role reference, created time, visibility (MEMBER/OFFICE), safe text payload, optional work-order ID, idempotency key and schema version.
- Event types: REQUEST_CREATED, REQUEST_ASSIGNED, PROGRESS_UPDATED, WORK_ORDER_LINKED, REQUEST_RESOLVED, REQUEST_REOPENED only if current domain rules support it. Do not invent state transitions.
- Add owning-context commands that update the current request snapshot and append event within the same transaction; mutation failure must roll back both. DB-level update/delete guards or equivalent immutable storage enforcement; correction is a new event.
- Add read projections: resident-safe timeline and office timeline; staff/vendor notes must not leak to residents.
- Preserve old request records without fabricated history. Label historical gap; timeline history begins at feature activation.
- Work-order linkage must use existing stable request/work-order IDs; no duplicated lifecycle state.
- Likely files: `src/db.js` (serial schema owner), `src/service-experience.js`, request route/page files, narrowly scoped work-order service file, focused new tests (e.g. `tests/service-request-timeline.test.js`) and route/E2E tests. Exact paths must be confirmed from current source before code.
- Stitch order: migration + repository → transactional command handlers → event read model → office UI → resident UI → cross-module request/work-order acceptance.
- Dependencies: resolve PR #219 first because it edits shared DB and app tests; choose migration version only from the integrated base.
- Acceptance: chronological append-only history; actor/time attribution; idempotent retries; no cross-flat access; resident/office visibility split; rollback on failed event insert; existing requests remain usable; work-order link and resolution status agree.

### Slice 2 — document privacy and evidence contract

- Existing owner: `src/documents.js`, `src/data-trust.js`, `src/auth.js`, document routes, `src/db.js`.
- Integrate PR #219 uploader relationship snapshot only after independent review, schema/read-path compatibility review and migration ordering.
- Complete parity tests across list, detail, preview, download, export, archive, search and any report attachment path.
- Legacy NULL/ambiguous ownership must fail closed or use a reviewed safe fallback; never silently expose.
- Keep extraction suggestion, member confirmation and office verification distinct.
- Stitch: document reference contract first; then consuming domain views use a scoped document API, not direct vault SQL.

### Slice 3 — money evidence and payment settlement

- Existing owner modules: `src/billing.js`, `src/payments.js`, `src/bank-reconciliation.js`, `src/member-ledger-statements.js`, `src/financial-close.js`, payment-intent candidate.
- Split payment lifecycle into PENDING_INTENT → provider-verified settlement fact → cleared receipt/allocation. The existing `recordPayment()` path creates a cleared payment/receipt and must not be called for checkout initiation or unverified callbacks.
- Add provider event inbox, unique provider event identity, idempotency, signature/replay validation and atomic settlement-to-receipt handoff only after provider, schema, finance and founder approvals.
- Bank evidence matches source facts; it must not create receipts/journals or determine accounting classification.
- Stitch sequence: bill contract → synthetic intent → provider-neutral verification tests → durable inbox/schema after approval → verified settlement event → receipt command → bank match → approved accounting adapter.
- Live gateway, credentials, money movement, fee treatment, refund/chargeback and production receipts remain blocked until explicit approval.

### Slice 4 — accounting source mapping and financial close

- Existing/candidate owner modules: `src/member-ledger.js`, `src/financial-close.js`, `src/finance-assurance.js`, ledger candidate branch.
- Keep generic journal primitives isolated until independent review and founder/qualified-professional decisions.
- Define source-event-to-journal mapping only after approved chart, fund treatment, opening balances, accrual basis, tax, GST/TDS, interest and receipt/refund policies.
- Implement draft → maker/checker → immutable posting → exact reversal; no direct post bypass.
- Stitch: source event adapters create draft journals; reviewer checks; posted ledger drives financial statements; reconciliation ties back to billing, receipts, vouchers and bank evidence.
- No policy mapping or live financial posting is authorised by this plan.

### Slice 5 — procurement and facilities lifecycle

- Existing owner modules: `src/procurement.js`, `src/procurement-assurance.js`, `src/contracts.js`, `src/po-fulfilment.js`, `src/asset-lifecycle.js`, `src/facilities-reliability.js`, operations pages.
- Define procurement request → quotation/declaration → award → PO → delivery acceptance → invoice verification → voucher → bank evidence as separate states and evidence.
- Define asset/work-order/contract linkage by stable IDs; service visit and utility readings retain original source/evidence.
- Stitch: work-order and procurement commands use each other's contract; neither writes other domain tables; dashboards consume read projections.
- Approval thresholds, conflict policy, vendor selection and accounting/tax classification require source policy and approval.

### Slice 6 — governance to action and compliance evidence

- Existing owner modules: `src/governance.js`, meeting/committee modules, statutory library/bylaw navigator and compliance register.
- Contracts: resolution provenance → action assignment → evidence submission → independent review → closure.
- Statutory applicability, quorum and legal service require approved source and qualified interpretation; software records the source and human decision.
- Stitch: approved resolution emits/returns action references; work/procurement/compliance contexts own their execution records; governance owns resolution/action accountability.

### Slice 7 — unified read models, intelligence and AI

- Existing owner modules: `src/intelligence.js`, `src/digital-twin.js`, `src/society-brain.js`, `src/scenario-lab.js`, report and command-centre modules.
- Create named, permission-filtered projections with source IDs, as-of time, freshness and calculation provenance.
- Every insight links to underlying register/record; incomplete source coverage is shown explicitly.
- AI reads only permission-filtered evidence and proposes drafts or explanations. It never writes domain records, changes permissions, posts journals, sends external messages or triggers payments without a separately approved deterministic tool and human authority.
- Stitch: domain projections → control-room/role workspaces → read-only AI tools; tests prove AI-off fallback and prompt-injection resistance.

### Slice 8 — platform hardening and release readiness

- Inspect and harden migration runner, scheduler, encryption, storage, backups/restore, logging, health endpoints, accessibility and PWA.
- Add operational runbooks, isolated restore evidence, performance baselines, error budgets and incident handling.
- Production config, credentials, paid services, restore of real data and deployment remain explicit approval gates.

## 8. Parallel work packages — unlimited generation, bounded integration

Parallel generation can scale without an artificial task cap. Initial package catalogue (each must be instantiated with exact files and contracts before execution):

| Package | Deliverable | Parallel-safe boundary | Integration owner / dependency |
|---|---|---|---|
| ARCH-01 | Domain ownership and contract registry | docs only | Systems + Integration Architect |
| QA-ROUTE-01 | Route inventory fixtures and audit-only tests | new test/docs files only; no auth/runtime edits | IAM + QA; reconcile #193/#217 |
| SVC-UI-MEMBER-01 | Resident timeline display component | member UI files only after read contract agreed | Service Integration Lead |
| SVC-UI-OFFICE-01 | Office timeline display component | office UI files only after read contract agreed | Service Integration Lead |
| SVC-TEST-01 | Event ordering/visibility/idempotency test cases | new focused test file; no shared DB edits | QA; migration schema finalised first |
| SVC-DB-01 | Append-only event migration and repository | `src/db.js` and service persistence only | Serial; after #219 disposition |
| DOC-PRIV-01 | Document access-path parity matrix/tests | isolated tests and docs | Security/IAM; before privacy merge |
| PAY-SIM-01 | Synthetic payment intent contract tests/UI | synthetic-only isolated files | Payments architect; no provider credentials |
| FIN-LEDGER-QA-01 | Ledger invariant and reconciliation test review | ledger branch/test files only | Independent finance reviewer; policy stays blocked |
| PROC-READ-01 | Procurement lifecycle read-only dashboard | new read-only view/test files | Procurement contract owner |
| GOV-READ-01 | Resolution-to-action accountability view | new read-only view/test files | Governance contract owner |
| I18N-A11Y-01 | Marathi/English copy and accessibility audit | locale/copy/test files only | UX/accessibility architect |
| OPS-RESTORE-01 | Restore drill design and synthetic fixture | docs/test harness only | Platform architect; no production restore |

A package may be split into any number of smaller independent subtasks. Each receives a branch/worktree or isolated PR candidate. **Do not fan out shared schema, `src/app.js`, `src/auth.js`, shared route declarations, canonical IDs or common page helpers without an explicit single owner and integration slot.**

## 9. Stitching and merge train

1. **Baseline freeze:** record exact base SHA, current PR list, migrations, test command and source inventory.
2. **Contract freeze:** version contract schemas and publish consumer/provider examples.
3. **Foundation integration:** IAM/SOC/DOC/AUD contracts and route inventory tests; preserve current runtime behaviour unless separately approved.
4. **Vertical slice integration:** backend persistence first, then commands, projections, UI and E2E tests; each slice remains usable at every integrated checkpoint.
5. **Consumer-first compatibility:** add backward-compatible provider contracts; migrate consumers; only later remove obsolete paths with a separate decision.
6. **Migration train:** one migration owner at a time; monotonically ordered version chosen from current integrated base; migration test, rollback/forward-recovery evidence and old-data fixtures.
7. **PR train:** maintain maximum two open PRs (one implementation, one review/integration); park branch commits without deletion if slots full; no third PR.
8. **Exact-head assurance:** focused tests, full suite, contract/E2E/security/accessibility checks, independent exact-SHA review and exact-head CI.
9. **Release gate:** label branch/PR/merged/demo/pilot/production accurately. Founder approval before production deployment and other reserved gates.
10. **Post-integration update:** capability register, contract registry, diagrams, runbooks and issue queue updated with exact evidence.

## 10. Shared-file ownership / collision register

| Shared surface | Default owner | Other contributors may |
|---|---|---|
| `src/db.js` and migration sequence | Data architect / one assigned migration engineer | Submit schema proposal/tests in isolated files; no concurrent edits |
| `src/auth.js`, role/action policy | Security/IAM architect | Add non-runtime audit tests/docs; no grant edits |
| `src/app.js`, `src/http.js`, route composition | Integration Lead | Propose route specs/tests; no concurrent composition edits |
| Shared page helpers / navigation | UX architecture + Integration Lead | Build isolated feature components if import contracts are fixed |
| Canonical IDs and event schemas | Systems + Integration Architect | Consume versioned contract; propose changes through ADR |
| Financial source mappings and posting | Finance domain architect + qualified reviewer | Write policy-neutral tests/docs; no policy assumption |
| External adapters / credentials | Integration Lead + founder gate | Mock-only adapter work until approval |

## 11. Definition of integrated functionality

A user journey is integrated only when:
- each state transition is owned by exactly one domain;
- each cross-domain call follows the versioned contract;
- authorization is enforced server-side at every entry and object boundary;
- transaction and failure behaviour are tested;
- retries cannot duplicate side effects;
- audit and document evidence are traceable;
- all role views show consistent, permission-filtered projections;
- accessibility and language acceptance is completed where relevant;
- independent review and exact-head CI evidence exist;
- capability status and release state point to the exact integrated SHA.

## 12. Explicit non-goals and approval gates

This plan does not authorise:
- production deployment, live provider/payment or money movement;
- real-member/bank data import, migration, deletion or restore;
- changes to roles, permissions, authentication scope or external account access;
- accounting/rate/interest/tax/GST/TDS/fund/opening-balance policy;
- external notifications;
- paid infrastructure, new credentials or recurring costs;
- microservice split, message broker or database replacement;
- statutory/legal/compliance conclusions without qualified review.

## 13. Companion references

- [Complete Functionality & Interaction Map](clearblock-complete-functionality-map.md)
- [Central Architecture & Integration Blueprint](central-architecture-and-integration-blueprint.md)
- [Current-State Module & Integration Map](central-architecture-current-state-map.md)
- [Core Capability Register](core-capability-register.md)
- [Mandatory Multi-AI Engineering Operating Model](MULTI-AI-ENGINEERING-OPERATING-MODEL.md)
- [Core Product Delivery Charter](engineering-operating-model.md)
- [Engineering Task Contract](templates/engineering-task-contract.md)


## 14. Live integration audit delta — 27 December 2026

This section records a source-backed finding discovered while revalidating the current integration candidate. It is an author-side integration audit, not an independent review or finance/legal sign-off.

### PR #219 — bank statement period coverage is not enforced by annual close

- PR: [#219 — synthetic bank-to-member statement pilot](https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/pull/219)
- Branch: `pilot/three-day-bank-to-statement-acceptance`
- Audited head: `6ef4901ab8ae9a9553c59a0bf036452aeee1ef0d`
- Base: `main` at `4225fa38f318d971758560f4e6a1af5516e295ae`
- Exact-head CI: push run `51922083241` and PR run `51932954330` completed successfully; an additional push run `51948865618` is recorded as successful on the same SHA.
- Formal submitted reviews: none at the time of this audit. PR remains draft and unmerged.

**Observed implementation gap:** in `src/financial-close.js`, `controls()` counts financial-year statement lines and unmatched lines, then marks BANK_MATCHING PASS whenever there is at least one line and no unmatched line. The annual-close snapshot gate consumes that status. It does not itself establish that each line is covered by a `bank_statement_periods` row for the same account, that every relevant period has an independent reviewer, or that each period's opening + credits − debits equals its recorded closing balance.

**Specification conflict:** `docs/pilot-readiness-pack.md` says the bank reconciliation close requires complete imported-line period coverage, zero unmatched lines and independent review of every relevant period. The code-level annual-close control does not currently prove all of those conditions. A green CI run does not close this control gap.

**Required implementation and regression sequence before review-ready status:**
1. Define the exact period/account coverage query using the existing statement-line and statement-period schema; handle inclusive date boundaries and overlapping periods without double-counting.
2. Mark BANK_MATCHING EXCEPTION when any in-period line is uncovered, any relevant period is unreviewed or self-reviewed, any period balance equation fails, or any line remains unmatched.
3. Keep these failure reasons separately counted and visible in the control detail so a zero-unmatched count cannot mask missing period evidence.
4. Add synthetic regressions for no period, partial coverage, wrong-account coverage, boundary dates, overlapping periods, unreviewed period, maker reviewing own period, unbalanced period, fully covered/reviewed balanced periods, and unmatched lines.
5. Ensure annual-close snapshot preparation fails closed for every incomplete case; verify exports cannot label an incomplete snapshot ready.
6. Re-run focused tests and the full suite on the new exact head, then obtain an independent review of the corrected exact SHA.

**Integration disposition:** keep PR #219 draft and unmerged until the gate is corrected and independently reviewed. This correction enforces the pilot's already-written evidence requirement; it must not invent accounting classifications, alter bank balances, post journals, create receipts or change financial policy. Any expansion into those areas remains under the existing founder/qualified-professional approval gates.

### Current integration constraints

- The two open PR slots remain occupied by #193 and #219 (2/2); do not open a third PR.
- Resolve #219's bank-close gate and independent review before selecting a migration successor or starting another shared `src/db.js` migration.
- Keep shared schema, `src/app.js`, `src/auth.js` and `tests/app.test.js` single-owner/serial.
- Antigravity has been assigned a read-only review of #219 followed by #193, and a separate challenge of this implementation plan. Assignment is not evidence of execution; record reviewer identity, exact SHA and findings only when an actual review response is received.

## 27 Dec 2026 — source-verified financial-close blocker (PR #219)

Read-only inspection of the exact PR #219 head `6ef4901ab8ae9a9553c59a0bf036452aeee1ef0d` confirms a specific control mismatch:

- In `src/financial-close.js` (blob `dc4b00e048e4a15fb99c8f3a96d03ee2cfedda61`), `controls(db, period)` counts all `bank_statement_lines` whose `transaction_on` falls within the financial-year dates, and counts unmatched rows over the same date range.
- The `BANK_MATCHING` checklist status is currently derived as `unmatched ? 'EXCEPTION' : bankRows ? 'PASS' : 'NOT_STARTED'`.
- This query does not join or otherwise prove that every in-period row belongs to a recorded `bank_statement_periods` record, that every required account has continuous coverage, or that each relevant period has a distinct independent reviewer and a verified closing-balance match.
- `src/bank-reconciliation.js` (blob `f73ad3e81ce8145c14c9e38b2a7fdd8748f807ba`) exposes `bankPeriodSnapshot(db, periodId)`, which calculates an individual period's closing balance and `balanced` flag. That function alone does not establish complete financial-year coverage.

**Consequence:** a financial-year checklist can report `BANK_MATCHING = PASS` from the absence of unmatched rows even where the records do not demonstrate complete statement-period coverage and independently reviewed period closes. This is a false-positive close-gate risk. The current source evidence supports keeping PR #219 draft and blocking any claim that its financial-year bank control is complete.

### Required correction and regression sequence

1. Define the expected account set and the period-coverage rule for the selected financial year. Do not infer missing accounts or periods from transaction rows.
2. For each expected account, prove that statement periods cover the required financial-year interval without gaps or overlaps; define how opening/closing boundary dates are represented.
3. Require each period to have at least one statement line where appropriate, a balanced calculated-vs-recorded closing balance, and an independent reviewer distinct from the maker. Explicitly handle zero-activity periods with source evidence rather than treating them as missing or silently passing.
4. Aggregate period results into the financial-year checklist. Missing coverage, unbalanced period, missing reviewer, maker=self-review, overlapping periods, duplicate periods, and unexplained account gaps must be EXCEPTION or NOT_STARTED—not PASS.
5. Add tests for: no period records but no unmatched lines; a single partial period; a date gap; overlapping periods; two expected accounts with one omitted; balanced but unreviewed period; maker attempts self-review; zero-activity documented period; and fully covered independently reviewed periods.
6. Re-run the full suite and sample-data demo build on the exact revised PR head. Record the exact SHA and Actions run. Then obtain independent review of the changed source and tests.

**Boundaries:** no accounting-policy or statutory interpretation is implied by this technical control. Do not change account scope, reporting period, opening balances, rates, fund treatment, permissions, or real records without the relevant explicit approval. Do not merge or deploy on the basis of this plan.


## Stakeholder output and import standards

The canonical role-wise output catalogue, statutory output baseline, versioned migration template families, and bank-statement upload workflow are defined in [Stakeholder Output & Data Import Standard](./clearblock-stakeholder-output-and-import-standard.md). This is a product baseline for implementation planning; prescribed statutory formats and applicability require current CA/legal validation against the society's registered bye-laws and applicable law. Current pilot bank import is CSV UTF-8 only with exact headers `date,description,reference,debit,credit`; see the standard for limitations and the staged upload/review sequence.
