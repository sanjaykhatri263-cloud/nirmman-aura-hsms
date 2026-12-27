# ClearBlock Core Capability Register

**Purpose:** one integration-owned map of the complete product. This is a baseline register, not a claim that listed functionality is production-ready. Status is intentionally conservative; a capability becomes VERIFIED only after an end-to-end acceptance test and exact-head CI evidence.

**Status vocabulary**
- **EXISTS — audit depth:** implementation is evidenced in the roadmap or current application, but full acceptance coverage is not yet established.
- **INCOMPLETE:** a partial journey exists or a known gap remains.
- **PLANNED:** roadmap target, not established as implemented.
- **BLOCKED:** work requires a founder, committee, professional, provider or security decision.
- **VERIFIED:** all capability acceptance criteria pass on an exact integrated commit and the release state is explicit.

## Architecture baseline

- Mandatory code decomposition, implementation packages and stitching sequence: [ClearBlock Code Decomposition & Integration Master Plan](clearblock-code-and-integration-master-plan.md).

- Complete user-facing functionality and module interaction diagrams: [ClearBlock Complete Functionality & Interaction Map](clearblock-complete-functionality-map.md).

- Mandatory architecture-first policy: [Multi-AI Engineering Operating Model](MULTI-AI-ENGINEERING-OPERATING-MODEL.md#2a-mandatory-architecture-first-and-integration-led-product-policy).
- Target product/domain/contract design: [Central Architecture & Integration Blueprint](central-architecture-and-integration-blueprint.md).
- Actual current implementation inventory and proposed in-process contracts: [Current-State Module & Integration Map](central-architecture-current-state-map.md).
- The application is presently a modular monolith with a central `src/app.js` composition root, shared SQLite database and route modules. The first integration priority is explicit in-process contracts and tests, not a premature microservice rewrite.
- Main source inspected for the baseline reports schema version 46. PR #219's proposed schema v47 is a separate draft branch and must not be described as main functionality.

## Initial register

| Domain | Capability / user journey | Baseline status | Next integration proof |
|---|---|---|---|
| Society foundation | Society profile, wings and flat register | EXISTS — audit depth | Verify create/edit/import, uniqueness, history and role access end-to-end |
| People & homes | Owner/co-owner/tenant records and occupancy | EXISTS — audit depth | Verify lifecycle, flat linkage, historical ownership and privacy |
| Identity | Passwordless sign-in, sessions and CSRF | EXISTS — audit depth | Security review, rate-limit and session lifecycle tests |
| Access control | Current five roles and action policy | INCOMPLETE | Runtime route inventory, explicit route declarations and negative tests |
| Member portal | Own-flat dashboard, dues, receipts and statements | EXISTS — audit depth | Full member journey and cross-flat IDOR tests |
| Service desk | Member request creation and office queue | EXISTS — audit depth | Append-only timeline, assignment, linked work order, resolution and feedback |
| Work operations | Work orders, assignment, status and completion evidence | EXISTS — audit depth | Request-to-work-order-to-acceptance end-to-end journey |
| Facilities | Asset register, maintenance, utilities and service history | INCOMPLETE | Inventory of asset/utility modules and preventive-maintenance acceptance |
| Billing | Rate cards, monthly bills, bill lines and arrears | EXISTS — audit depth | Reconcile bill totals to member ledger and approved rate/rule evidence |
| Collections | Cleared receipts, allocations, advances and deposits | EXISTS — audit depth | End-to-end member control account and reversal/reconciliation cases |
| Payment journey | Pending checkout and verified settlement | INCOMPLETE / BLOCKED | Synthetic intent flow only until durable event inbox, provider approval and finance controls exist |
| Accounting | Generic double-entry journal, posting, reversal and trial balance | INCOMPLETE — branch candidate | Independent exact-head review, integration to main and policy-neutral report reconciliation |
| Finance controls | Vouchers, approvals, budgets and TDS/GST flags | EXISTS — audit depth | Validate source evidence, role boundaries and approved accounting treatment |
| Bank reconciliation | Statement import, matching, review and provenance | EXISTS — audit depth | Reconcile statement opening/closing totals and trace to source/control accounts |
| Procurement | Vendor, quotation, award, contract, PO and delivery | EXISTS — audit depth | End-to-end procurement-to-invoice-to-settlement reconciliation |
| Documents | Upload, classification, download/export and ownership scoping | EXISTS — audit depth | Adversarial cross-role and former-tenant privacy tests; retention policy remains open |
| Governance | Committee directory, meetings, resolutions and actions | EXISTS — audit depth | Full decision-to-action-to-evidence journey and handover |
| Compliance | Applicability, due dates, evidence and statutory registers | INCOMPLETE / BLOCKED | CA/advocate-approved applicability and source evidence; no statutory certification claim |
| Reporting | Management MIS, financial close and audit exports | INCOMPLETE | Derive financial statements only from posted journals; reconcile every material figure |
| Communications | In-app notices and preferences | EXISTS — audit depth | Consent, access and audit tests; external delivery remains blocked |
| Platform | Backup, restore, observability and recovery | INCOMPLETE | Isolated restore drill, persistent-storage proof, operational runbooks and security review |
| Experience | Mobile-first PWA, bilingual labels and accessibility | INCOMPLETE | Real-device keyboard/screen-reader/responsive acceptance |
| Automation | AI-assisted guidance and controlled workflows | INCOMPLETE | Read-only recommendations first; human approval and audit for every consequential action |

## Evidence baseline and known dependencies

- Product scope and delivered/target command-centre areas: `docs/product-roadmap.md`.
- Route registry is constructed centrally in `src/app.js`; actual registered routes are held in `app.router.routes`. `Router.add()` stores method, regex, handler and options in `src/http.js`.
- Current route test in `tests/app.test.js` checks handler source for any of `requireUser(`, `needFlat(`, `ownDocument(` or `readableDocument(`. This is a useful guard but not a route-specific declaration of the permission required. It must be strengthened without changing runtime authorization policy.
- Current role/action policy lives in `src/auth.js`. Any change to role grants or access scope is a founder approval gate.
- Core accounting candidate and remaining policy decisions are tracked in GitHub issue #215. Do not connect existing payment/billing events to the ledger until transaction mappings and accounting treatment are approved.
- Synthetic payment intent work is tracked in issue #220. No live provider, credentials, durable settlement or receipt creation is authorised by this register.
- Integration operating model and reserved approval gates: `docs/engineering-operating-model.md`.

## Immediate implementation queue

1. **Integration Lead:** produce a runtime route inventory from `app.router.routes`, with method, normalised pattern, public/authenticated status, handler and current guard evidence. Preserve exact route identity; do not infer permissions from UI visibility.
2. **Security/IAM Architect:** define the audit-only declaration vocabulary: `public`, `authenticated`, `permission` (exact `POLICY` action), and `supplemental` (ownership/assignment/document-scope guard). No runtime enforcement changes in this first milestone.
3. **QA Architect:** add a blocking test for missing, duplicate, orphan and unknown declarations after the inventory is complete. Retain handler-level checks as defence in depth.
4. **Product Manager / Service domain:** use [Resident Request Timeline implementation package](implementation-packages/resident-request-timeline.md) as the next resident-operations vertical slice. Current UI shows a four-step state tracker, but the database stores only the latest progress note; it does not yet provide an append-only request event history. Schema work is sequenced after PR #219 because that PR also changes `src/db.js` and `tests/app.test.js`.
5. **Integration Lead:** prioritise resident request timeline and accounting foundation as separate integration candidates; never combine unrelated domains merely to increase PR size.

## Rules for status changes

- EXISTS is not VERIFIED.
- A green test suite is not evidence of professional/legal/statutory approval.
- A synthetic demo is not evidence of persistence or production readiness.
- A feature branch is not integrated capability.
- A merged commit is not a production release.
- Every VERIFIED row must link the exact commit, exact-head CI, review evidence, acceptance test and release state.
