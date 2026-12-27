# ClearBlock — Complete Functionality & Interaction Map

**Status:** architecture-backed functional map; living integration reference  
**Product:** ClearBlock (first deployment configuration: Nirmman Aura HSMS)  
**Architecture:** modular monolith, central application composition root, shared relational database

> **Interpretation rule:** this map separates source/roadmap-evidenced functionality, incomplete or blocked capability, and target interactions/contracts. A box in a target diagram does not claim a separately deployed service or an already implemented event bus.

## 1. Product at a glance

ClearBlock connects **people, homes, work, money, decisions, evidence and assurance** in one society operations system.

- People and homes: society, wings, flats, owners, tenants, co-occupants and committee roles.
- Work: resident requests, office queues, work orders, assets, utilities, vendors and service contracts.
- Money: rate cards, bills, receipts, allocations, advances, deposits, vouchers, budgets, bank evidence and the accounting foundation.
- Decisions: meetings, attendance, quorum inputs, resolutions, assigned actions, approvals and independent closure.
- Evidence: documents, invoices, quotations, delivery records, service reports, audit history and financial-close evidence.
- Assurance: dashboards, attention signals, exception queues, audit observations, reconciliation and controlled year-end readiness.
- Platform: identity, access control, encryption, database migrations, backups, restore, notifications, observability and guarded automation.

## 2. Complete functional landscape

```mermaid
flowchart TB
  subgraph PEOPLE["People and access"]
    SOC["Society / Wings / Flats"]
    PEOPLE2["People / Owners / Tenants / Occupancy"]
    IAM["Identity / OTP / Sessions / Roles / Permissions"]
    PORTAL["Resident Portal"]
    OFFICE["Role-aware Office Workspaces"]
    GATE["Gate / Visitor / Delivery Operations"]
  end
  subgraph WORK["Work and physical operations"]
    REQUEST["Resident Requests / Grievances"]
    TASK["Committee Actions / Personal Work Queues"]
    WO["Work Orders / Assignments / Completion Evidence"]
    ASSET["Assets / Maintenance / Service History"]
    UTILITY["Water / Electricity / Tankers / Meter Evidence"]
    VENDOR["Vendors / Contracts / Obligations"]
    STORES["Shared Stores / Reorder Signals"]
  end
  subgraph MONEY["Money and financial control"]
    BILL["Rate Cards / Billing / Arrears"]
    COLLECT["Payment Recording / Receipts / Allocations / Advances"]
    DEPOSIT["Deposits / Refund Records"]
    VOUCHER["Vouchers / Approvals / Budgets / TDS-GST Flags"]
    BANK["Bank Statement Import / Matching / Review"]
    LEDGER["Double-entry Accounting / Journals / Posting"]
    CLOSE["Financial Close / Audit Evidence Pack"]
  end
  subgraph GOVERN["Governance, documents and assurance"]
    MEETING["Meetings / Agenda / Attendance / Resolutions"]
    COMPLY["Compliance Calendar / Registers / Evidence"]
    DOC["Document Vault / Classification / Versions / Privacy"]
    AUDIT["Audit Trail / Observations / Corrective Actions"]
    INTEL["Society Intelligence / Control Room / Attention Engine"]
    REPORT["MIS / Statements / Exports / Dashboards"]
  end
  subgraph PLATFORM["Shared platform and integration"]
    API["Application Router / Domain Contracts"]
    EVENTS["Committed Facts / Event Contracts"]
    JOBS["Scheduled & Retryable Jobs"]
    READ["Read Models / Projections"]
    DB[("Authoritative Relational Database")]
    BACKUP["Encryption / Backup / Restore / Recovery"]
    MSG["In-app Notices / Acknowledgements / Notification Outbox"]
    AI["Guarded AI / Decision Support"]
  end
  SOC --> PEOPLE2
  PEOPLE2 --> IAM
  IAM --> PORTAL
  IAM --> OFFICE
  IAM --> GATE
  PORTAL --> REQUEST
  OFFICE --> REQUEST
  REQUEST --> WO
  TASK --> WO
  ASSET <--> WO
  UTILITY --> ASSET
  VENDOR <--> WO
  VENDOR --> VOUCHER
  STORES --> ASSET
  BILL --> COLLECT
  COLLECT --> BANK
  VOUCHER --> BANK
  BILL --> LEDGER
  COLLECT --> LEDGER
  VOUCHER --> LEDGER
  BANK --> CLOSE
  LEDGER --> CLOSE
  MEETING --> TASK
  MEETING --> DOC
  COMPLY --> DOC
  REQUEST --> AUDIT
  WO --> AUDIT
  VOUCHER --> AUDIT
  DOC --> AUDIT
  REQUEST --> MSG
  MEETING --> MSG
  COMPLY --> MSG
  API --> EVENTS
  EVENTS --> READ
  JOBS --> MSG
  DB --- API
  DB --- BACKUP
  READ --> INTEL
  READ --> REPORT
  AUDIT --> INTEL
  AI --> READ
  AI -. "human-reviewed suggestions only" .-> OFFICE
```

Domain arrows indicate business dependencies or data consumers, not permission to write another domain's tables. The integration layer mediates state changes. The database remains authoritative; dashboards and intelligence are derived views.

## 3. Functionality catalogue and maturity

- **Exists — audit depth:** implementation is evidenced, but full end-to-end acceptance is not established.
- **Incomplete:** a partial journey or known gap remains.
- **Blocked:** requires founder, society, provider, security or qualified professional decision.
- **Planned / target:** architecture destination, not a claim of implementation.
- **Verified:** only after exact integrated commit, end-to-end acceptance, exact-head CI and required independent review.

| Functional area | Included functionality | Current baseline / key gap |
|---|---|---|
| Society foundation | Society profile, wings, flat/unit register, society configuration | Exists — audit depth; verify lifecycle, uniqueness and import |
| People & occupancy | Owner/co-owner/tenant relationships, flat links, occupancy history, member records | Exists — audit depth; canonical person/member model needs explicit design |
| Identity & sessions | Passwordless OTP, sessions, CSRF, sign-in/out, session lifecycle | Exists — audit depth; rate-limit and security acceptance remain |
| Authorization | Five current roles, action policy, server-side route guards, object/flat scope | Incomplete; complete route inventory and explicit route-level declarations/negative tests |
| Resident portal | Own-flat dashboard, dues, arrears, advances, deposits, bills, statements, receipts, document upload, notices, requests, personal-data export | Exists — audit depth; full cross-flat IDOR and privacy acceptance |
| Service desk | Request submission, office queue, assignment, progress, resolution, feedback | Exists — audit depth; append-only resident request timeline and complete work-order integration proof needed |
| Work management | Work orders, owners, vendor linkage, status, due dates, service report and completion evidence | Exists — audit depth; end-to-end request-to-work-order-to-independent acceptance proof needed |
| Committee work | Committee action register, owner/date history, personal work queues, task command centre, independent closure review | Exists — audit depth; preserve maker/checker and evidence distinctions |
| Facilities & assets | Asset register, asset lifecycle, preventive maintenance, service history, facilities reliability cockpit | Incomplete; verify inventory, schedules, work linkage and real-device workflow |
| Utilities | Water/tanker and electricity registers, readings/deliveries, invoice measurements, cost views | Partial; source evidence and units matter; no inferred consumption, tariff or fault |
| Billing | Rate cards, billing runs, bill lines, arrears, interest/rule configuration | Exists — audit depth; rates, tax, interest and statutory rules require approved source evidence |
| Collections | Cleared payment recording, receipt numbering, allocation, advance credit, reversals | Exists — audit depth; cleared-payment recording is not a pending gateway state |
| Payment journey | Checkout intent, verified provider settlement, idempotent webhook and receipt handoff | Incomplete / blocked; synthetic intent only until durable inbox, provider and finance controls are approved |
| Deposits | Deposit holding and refund records | Exists — audit depth; accounting classification and liability treatment require approval |
| Finance controls | Vendor vouchers, maker/checker approval, budget views, TDS/GST flags, expense evidence | Exists — audit depth; approval is not proof of payment or tax correctness |
| Bank evidence | Statement CSV intake, fingerprinting, one-to-one receipt/voucher matching, period review | Exists — audit depth; opening/closing balance and complete bank reconciliation proof remain |
| Accounting | Double-entry accounts, journals, maker/checker posting, reversal, trial balance | Incomplete — branch candidate; source-event mapping and accounting policy approval remain |
| Procurement | Requirements, quotes, conflict declarations, award, purchase orders, delivery and invoice lifecycle | Exists — audit depth; verify procurement-to-invoice-to-settlement evidence chain |
| Vendors & contracts | Vendor master, service contracts, obligations, renewal/expiry evidence | Exists — audit depth; not legal contract drafting or legal interpretation |
| Documents & privacy | Upload, extraction suggestions, member confirmation, office verification, versions, access scope, download/export | Exists — audit depth; adversarial former-tenant and ambiguous legacy privacy tests remain; PR #219 is not integrated |
| Governance | Committee directory/onboarding, meetings, agenda, attendance, quorum input, resolutions, actions | Exists — audit depth; statutory quorum/voting rules are never inferred by software |
| Compliance | Calendar, expiring documents, applicability registers, due dates and evidence | Incomplete / blocked; CA/advocate-approved applicability and source references required |
| Communications | In-app notices, acknowledgements, notification outbox and preferences | Exists — audit depth; acknowledgement is not proof of legal service; external delivery is approval-gated |
| Audit & assurance | Hash-chained audit log, observations, management responses, corrective actions, independent closure | Exists — audit depth; not a statutory audit opinion or proof of physical completion |
| Reporting & MIS | Member statements, management MIS, dashboards, CSV exports, control room, financial close pack | Incomplete; financial statements must derive from approved posted journals and reconcile to source |
| Intelligence | Society Intelligence Radar, Society Attention Engine, Facilities Reliability, exception drill-through | Exists as read-derived assistance; data coverage is not proof of completeness; no autonomous action |
| Gate operations | Guard/visitor identity, OTP, visit categories, resident approval, admission/exit event history | Exists — audit depth; not yet offline-capable |
| Platform operations | Node application, shared database, migrations, encryption, scheduler, health/ops, encrypted backup and restore | Incomplete; isolated restore, persistent storage, operational and recovery acceptance required |
| Experience | Mobile-first PWA, bilingual/Marathi-first labels, accessible responsive screens | Incomplete; real-device keyboard, screen-reader and accessibility acceptance needed |
| Automation / AI | Read-derived recommendations, guided workflows, scenario analysis and decision support | Incomplete; read-only first; consequential action always needs human authority and audit |

## 4. How modules communicate

### 4.1 Real communication model

Today the application is a **modular monolith**:
1. A browser/PWA request enters the central HTTP router and application composition root.
2. The shared request pipeline resolves session/actor context, applies security controls and routes to a page/handler.
3. The handler calls domain modules and shared database helpers.
4. A domain mutation is committed to the authoritative database and recorded in the audit trail.
5. Pages and read-derived views query the relevant domain data.
6. Scheduled or retryable work runs through platform scheduler/job facilities.

The target is not an immediate microservice rewrite. First make current in-process boundaries explicit and testable. Add durable event/outbox patterns only where needed for reliable cross-module work.

### 4.2 Interaction types

| Interaction | Use it when | Example |
|---|---|---|
| Command / in-process API | Caller requests an authoritative state change | Office assigns a resident request; Billing issues a bill |
| Domain event / committed fact | Other contexts react to a completed transition | Bill issued; receipt recorded; work order completed |
| Async job | Work is slow, retryable or external | Report generation, document processing, reminder preparation |
| Read model / projection | A screen combines information from multiple domains | Control Room, Society Intelligence, member dashboard |
| External adapter | Provider-specific formats must be isolated | Bank CSV, payment gateway, email/SMS/WhatsApp provider |
| Audit record | A material action must be attributable and reviewable | Approval, assignment, document export, resolution |

Events are **target contracts**, not a claim that a production message broker/event bus already exists. A committed fact must never be published before its transaction commits. Consumers must be idempotent. A retry must not duplicate a receipt, journal, notice or work order.

## 5. Cross-module journey maps

### A. Resident request to verified work completion

```mermaid
flowchart LR
  R["Resident"] --> IAM["Identity / flat scope"]
  IAM --> SVC["Service request"]
  SVC --> EVT["Request event + audit"]
  EVT --> Q["Office queue"]
  Q --> ASSIGN["Assignment / progress"]
  ASSIGN --> WO["Linked work order"]
  WO --> EVID["Service outcome + evidence"]
  EVID --> REVIEW["Authorised closure / independent check where required"]
  REVIEW --> PORTAL["Member-safe timeline"]
  PORTAL --> FB["Resident feedback"]
  SVC --> DOC["Scoped evidence documents"]
  WO --> ASSET["Asset/service history"]
  SVC --> READ["Operational read models"]
```

Rules: one authoritative request ID; append-only request history; work order has its own owner and lifecycle; member-safe content is separate from staff/vendor notes; work completion is not resident satisfaction; no automatic external messages without approval.

### B. Bill to verified receipt to accounting evidence

```mermaid
flowchart LR
  RATE["Approved rate/rule version"] --> BILL["Billing calculation"]
  BILL --> ISSUED["Issued bill + bill lines"]
  ISSUED --> MEMBER["Member statement / dues"]
  MEMBER --> INTENT["Payment intent (pending)"]
  INTENT --> PROVIDER["Approved provider adapter"]
  PROVIDER --> VERIFY["Signature / amount / order / currency / replay verification"]
  VERIFY --> SETTLED["Verified settlement fact"]
  SETTLED --> RECEIPT["Receipt + allocation transaction"]
  RECEIPT --> BANK["Bank statement evidence / match"]
  RECEIPT --> JOURNAL["Approved source mapping → draft journal"]
  JOURNAL --> CHECK["Maker / checker"]
  CHECK --> POST["Immutable posting / reversal path"]
  POST --> CLOSE["Financial close / statements"]
```

Hard controls: checkout start is not settlement; unverified callbacks cannot create receipts; existing cleared-payment recording must not be reused as a pending intent; bank matching does not itself post journals; source-event mapping, rates, tax, interest, fund treatment and opening balances require explicit approval.

### C. Procurement to expense evidence and settlement

```mermaid
flowchart LR
  NEED["Requirement / budget ceiling"] --> QUOTE["Vendor quotations"]
  QUOTE --> COI["Conflict declarations"]
  COI --> AWARD["Independent award decision"]
  AWARD --> PO["Purchase order"]
  PO --> DELIVERY["Delivery / acceptance evidence"]
  DELIVERY --> INVOICE["Vendor invoice verification"]
  INVOICE --> VOUCHER["Voucher maker"]
  VOUCHER --> APPROVAL["Independent approval"]
  APPROVAL --> BANK["Bank debit evidence"]
  BANK --> ACCOUNT["Approved accounting mapping / journal"]
  PO --> CONTRACT["Vendor contract / obligation"]
  DELIVERY --> ASSET["Asset / work-order evidence"]
  ACCOUNT --> AUDIT["Audit / financial close"]
```

Rules: quotation is not award; award is not delivery; delivery is not invoice verification; approved voucher is not proof of payment; bank match is not accounting approval. No approval limit or tax treatment is invented.

### D. Meeting decision to accountable action

```mermaid
flowchart LR
  MEETING["Meeting / agenda / attendance"] --> QUORUM["Recorded quorum source + attendance"]
  QUORUM --> RES["Resolution / recorded vote"]
  RES --> ACTION["Assigned committee action"]
  ACTION --> WORK["Owner / target date / progress"]
  WORK --> SUBMIT["Outcome + evidence submitted"]
  SUBMIT --> REVIEW["Different authorised reviewer"]
  REVIEW -->|verify| CLOSED["Verified closure record"]
  REVIEW -->|return| WORK
  CLOSED --> BRIEF["Committee briefing / accountability view"]
  RES --> AUDIT["Audit history"]
```

Rules: configured quorum is a recorded input, not a legal conclusion; closure requires evidence; submitter cannot verify own work; dashboards do not replace inspection or statutory governance.

### E. Document upload to safe use

```mermaid
flowchart LR
  UP["Upload"] --> CLASS["Document type / classification"]
  CLASS --> EXTRACT["Text extraction suggestion"]
  EXTRACT --> CONFIRM["Member confirmation"]
  CONFIRM --> VERIFY["Office verification"]
  VERIFY --> SCOPE["Owner / flat / relationship scope"]
  SCOPE --> IAM["Server-side access decision"]
  IAM --> VIEW["List / detail / download / export"]
  VIEW --> AUDIT["Audited access"]
  SCOPE --> RETAIN["Retention / lifecycle policy"]
```

Rules: extraction is a suggestion, not verified truth; relationship history is preserved; ambiguous legacy ownership fails closed; all access paths—not only detail—must enforce the same scope.

### F. Asset / utility reliability

```mermaid
flowchart LR
  ASSET["Asset register"] --> SCHEDULE["Maintenance schedule / service history"]
  UTILITY["Water / tanker / electricity evidence"] --> MEASURE["Verified invoice quantities / readings"]
  VENDOR["Vendor contract / obligation"] --> SERVICE["Service visits / obligations"]
  WO["Work orders"] --> SERVICE
  STORES["Stores / reorder signals"] --> WORK["Human-reviewed maintenance planning"]
  SCHEDULE --> RADAR["Facilities reliability cockpit"]
  MEASURE --> RADAR
  SERVICE --> RADAR
  RADAR --> QUEUE["Attention signals + source-register links"]
```

Rules: attention signals are prompts, not diagnoses; no invented meter values, tariff, consumption, wastage, leakage or vendor fault; no automatic procurement, work order, payment or financial mutation.

## 6. Shared cross-cutting services

| Shared service | Called by | Responsibility / guardrail |
|---|---|---|
| Identity & Access (IAM-01 target) | Every protected route and domain operation | Resolve trusted actor, action, society/flat/object scope; deny by default |
| Society & Occupancy (SOC-01 target) | Member, billing, service, documents, gate | Stable IDs and time-aware relationships; no name/phone primary keys |
| Audit (AUD-01 target) | Every material write-owning context | Append-only attribution, hash-chain verification, privacy-safe metadata |
| Documents (DOC-01 target) | All domains needing evidence | Scoped document references; no raw vault bypass; audited export |
| Communications (MSG-01 target) | Governance, service, compliance, office | In-app/outbox first; idempotency, consent and provider gates; external sends approval-gated |
| Platform jobs | Reports, reminders, processing, recovery checks | Retry-safe execution, observable failures and bounded work |
| Read-model layer | Dashboards, MIS, intelligence, personal workspaces | Derived views only; never a competing source of truth |
| Configuration / policy registry | Billing, compliance, permissions, society setup | Versioned, sourced, reviewed; generated code cannot invent rules |

## 7. Contract map: ownership and consumers

These IDs are proposed in-process contracts to formalise. They are not claims that these names already exist as exported APIs or persisted events.

| Contract | Authoritative owner | Consumers | Key invariant |
|---|---|---|---|
| IAM-01 | Identity & Access | All modules | Server-side actor/action/resource-scope authorization |
| SOC-01 | Society & Occupancy | Member, billing, service, documents, gate | Stable, history-aware society/person/unit/membership IDs |
| BILL-01 | Billing | Member statements, collections, reporting | Issued bill facts are immutable and tied to approved rule version |
| COL-01 | Collections | Bank evidence, member statements, accounting | Only verified cleared funds create receipt/allocation facts |
| BANK-01 | Treasury evidence | Collections, financial close, audit | Source statement fingerprints; one-to-one match; independent review |
| SVC-01 | Service & Facilities | Resident portal, office, assets | Append-only request history; authorised transitions; linked work-order identity |
| PROC-01 | Procurement | Vendors, finance, facilities | Award, delivery and invoice evidence remain distinct |
| DOC-01 | Documents | All domains | Scoped document reference; no raw cross-domain vault access |
| GOV-01 | Governance | Procurement, compliance, operations | Resolution-to-action provenance and accountable transitions |
| AUD-01 | Audit | All write-owning domains | Append-only, attributed, no secrets/unnecessary PII |
| MSG-01 | Communications | All domains | Idempotent outbox; consent/provider/approval controls |

## 8. Product-level data and interaction rules

1. One authoritative writer per domain concept. Other domains use commands/contracts or consume committed facts.
2. Use stable IDs, not names, phone numbers, flat labels or external provider IDs as primary identity.
3. Preserve historical relationships and source evidence needed to interpret past transactions and document access.
4. Every cross-domain operation states its transaction boundary, idempotency key, concurrency rule, retry semantics and failure behaviour.
5. Keep money in integer paise and preserve currency explicitly.
6. Never convert pending, failed or mismatched payment evidence into a cleared receipt.
7. Never infer accounting treatment, rate, tax, statutory applicability, quorum, legal service or physical completion.
8. Keep staff-only, vendor, commercial and member-visible information as separate projections.
9. Audit material state changes and access to sensitive evidence; do not log secrets or unnecessary personal data.
10. Read models and AI recommendations are derived and explainable; they cannot write authoritative state or execute consequential actions without approved human control.
11. Prefer additive migrations and explicit rollback/compatibility evidence. Real-member data, destructive changes and restore remain approval-gated.
12. No external communication, live payment, production deployment, paid infrastructure or permission expansion without existing explicit approval.

## 9. Implementation order and parallel work lanes

| Stage | Integration objective | Parallel-safe work packages | Serial / central ownership |
|---|---|---|---|
| 0. Baseline | Runtime route and module inventory; contract registry | Docs, read-only inventories, independent reviews, test design | Source-of-truth decisions and shared route registry |
| 1. Trust foundation | IAM, society/occupancy, audit, document privacy | Independent negative-test fixtures, UI read-only work, documentation | Auth policy, shared DB, shared route declarations, canonical IDs |
| 2. Resident operations | Request timeline, work orders, asset/service links | Resident timeline UI, office timeline UI, isolated contract tests | Request event schema, shared DB migration and write transactions |
| 3. Money evidence | Billing, collection, receipt, bank evidence and payment intent | Synthetic UI, provider-neutral validation tests, read-only reports | Payment settlement, receipt path, money invariants and DB uniqueness |
| 4. Accounting | Ledger lifecycle and source mapping | Ledger tests, reconciliation reports, independent review | Accounting policy, source mappings, account configuration and posting |
| 5. Procurement | Quote/award/PO/delivery/invoice/voucher chain | Vendor screens, document fixtures, read-only control views | Authority thresholds, accounting classification and approval rules |
| 6. Governance & compliance | Resolution/action/evidence and applicability | Meeting UI, evidence views, acceptance tests | Statutory interpretations, quorum/legal rules and permissions |
| 7. Intelligence & reporting | Cross-module projections and MIS | Independent read models, dashboards, accessibility tests | KPI definitions, financial source lineage and shared projections |
| 8. Platform hardening | Recovery, observability, accessibility, integrations | Load/restore test design, docs, adapter mocks | Production settings, credentials, real data, paid services and deployment |

Parallel task count is not artificially capped. Each task needs a contract, accountable owner, isolated branch/workspace, permitted-file list, dependencies and acceptance evidence. Shared schema, security policy, route composition and high-collision files are centrally owned or serialised. Repository policy still limits open PRs to two.

## 10. Known integration gaps shaping next work

1. **Route authorization inventory:** complete route-by-route action and supplemental object-scope declaration coverage; no runtime permission expansion as part of an audit-only step.
2. **Resident request timeline:** current request status/progress data must become a complete append-only event history with member-safe projection and transactional writes. Sequence schema work after the existing PR #219 disposition because it overlaps database/test files.
3. **Document privacy candidate:** PR #219 proposes schema v47 uploader-relationship snapshot and finance statement pilot; it remains a draft candidate until independent review and integration.
4. **Accounting foundation:** ledger primitives remain a separate candidate; no source-event mapping or policy treatment is inferred.
5. **Payment settlement:** pending intent, verified provider event, durable deduplication/inbox and cleared receipt creation must remain distinct.
6. **Facilities and utilities:** improve evidence quality and full register linkage before predictive claims or automatic actions.
7. **Financial reporting:** operational assurance views are not complete double-entry statements or certified financial reports.
8. **Platform and experience:** restore drill, persistent-storage verification, real-device accessibility and operational readiness evidence remain necessary.

## 11. Evidence and governance boundary

Source/roadmap baseline references:
- README.md — product summary, user-facing features, runtime and deployment boundaries.
- docs/architecture.md — actual application composition and source-module responsibilities.
- docs/product-roadmap.md — delivered command-centre, procurement, governance, utility, intelligence and accountability workflows.
- docs/core-capability-register.md — conservative capability status and next integration proofs.
- docs/central-architecture-current-state-map.md — source-backed module inventory, actual flows and proposed contract IDs.
- docs/central-architecture-and-integration-blueprint.md — mandatory architecture-first and integration-led operating model.

**This map is not a security certification, statutory compliance opinion, CA/advocate sign-off, production-readiness claim or proof that every target contract is implemented.** Exact-head CI, independent review, acceptance evidence and release state remain the criteria for capability verification.
