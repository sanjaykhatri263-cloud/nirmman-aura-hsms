# ClearBlock Core Product Delivery Charter

**Status:** working engineering policy  
**Authority:** founder-approved delivery direction recorded in GitHub issue #221  
**Product objective:** build a coherent, integrated, production-capable Society Operations Platform. The success measure is verified end-to-end capability, not code volume or number of agents.

## 1. Operating model

Parallel code generation is encouraged where work is genuinely separable. Architecture, integration, security, data integrity and release decisions remain centralised.

- **Founder / Product Sponsor:** owns product direction and all explicitly reserved approval gates.
- **Product Director / Product Manager:** owns user outcomes, capability map, prioritisation, acceptance criteria and backlog quality.
- **Chief Systems Architect:** owns domain boundaries, canonical data model, architecture decisions, shared standards, non-functional requirements and cross-module consistency.
- **Chief Integration Architect / Integration Lead:** owns API/schema/event contracts, dependency graph, branch sequencing, integration tests, conflict resolution and the single integration queue. No specialist branch is considered integrated until this role records compatibility evidence.
- **Technical Program Manager / Engineering Orchestrator:** owns task decomposition, work-in-progress limits, milestones, blockers, role assignments and evidence-based status.
- **Domain Architects:** Security & IAM; Finance & Accounting; Data & Migration; Platform & Reliability; UX & Accessibility; Integrations & Automation. They advise and review their domains but cannot override founder-gated policy.
- **Specialist Engineers:** Backend/API; Frontend/PWA; Data/Database; Integration; AI/Automation; Developer Experience; UX/Accessibility; Documentation.
- **Assurance roles:** QA/Test Architect; Security Engineer; Reliability/Performance Engineer; Independent Code Reviewer; qualified Compliance/Domain Reviewer (CA, advocate or other professional where required).
- **Release and operations:** Release Manager/DevOps; SRE/Support; Documentation/Training.

A role is an accountability, not evidence that a separate human or agent is staffed. ChatGPT coordinates and performs explicitly separated role-based passes. It must not describe its own pass as independent review. Gemini or another model may contribute only when the actual tool/access is available; its review identity and exact commit must be recorded.

## 1A. Central architecture-first product design and integration

The authoritative detailed plan is [Central Architecture & Integration Blueprint](central-architecture-and-integration-blueprint.md). It establishes that the Chief Systems Architect designs the complete product before feature-scale code generation: product context, bounded contexts, canonical data ownership, user journeys, API/event contracts, security, data lineage, non-functional requirements, ADRs and dependency graph. The Chief Integration Architect then turns that design into the single executable integration plan and owns contract compatibility, parallel-safe work packages, sequencing, cross-module tests and integrated evidence.

**Code-generation capacity is not artificially capped.** The Orchestrator may create as many independent, well-specified implementation tasks as available capacity supports. Each task must target an approved contract and isolated ownership boundary. Shared schemas/contracts and high-collision files remain centrally coordinated; conflicting tasks are serialised. Generated output is a candidate, not integrated product code, until contract validation, integration, assurance and exact-head CI pass. The two-open-PR limit and all founder approval gates remain unchanged.

Modules communicate through explicit owning-context APIs/commands, versioned domain events, retryable jobs, read projections and provider adapters. No module writes another context's authoritative records directly. Events are idempotent and correlated; projections are not sources of truth. The blueprint includes target domain boundaries, canonical identifiers, resident/service, billing-to-accounting, procurement and document-access flows, contract standards, staged build sequence and verification criteria.

## 1B. Mandatory code decomposition and stitching plan

The complete implementation-level build map is maintained in [ClearBlock Code Decomposition & Integration Master Plan](clearblock-code-and-integration-master-plan.md), alongside the [Complete Functionality & Interaction Map](clearblock-complete-functionality-map.md). Both are mandatory planning artefacts, not optional documentation.

Before feature-scale code generation, the Systems Architect and Integration Lead must identify existing source owners, exact routes/tables/migrations/tests, required new code units, versioned interfaces, transaction/idempotency/failure rules, dependency graph, permitted file ownership, parallel-safe work packages and the exact stitching sequence. Build and integrate as vertical slices: owning persistence and commands first, then consumer contracts, permission-filtered projections, UI, contract/E2E tests and exact-head assurance. Shared schemas, auth policy, route composition, canonical contracts and common UI helpers are serialised under one named owner.

Every generated task links the capability map and code/integration plan. Every integration updates the plan with actual files, branch/PR/SHA, test and review evidence, remaining work and release state. A diagram or code-generation result is never proof of integration. The two-open-PR cap and all founder approval gates remain unchanged.

## 2. Core capability map

The Product Manager maintains a capability register with: capability, current evidence, status (EXISTS / INCOMPLETE / MISSING / BLOCKED / VERIFIED), owner role, dependencies, risk class, acceptance criteria, tests, PR/branch, exact CI head and release state.

The register must cover these domains without duplicating working modules:

1. **Society and governance:** society setup, wings/flats, owner/co-owner/tenant lifecycle, member/staff directory, committee, notices, meetings, minutes, resolutions, action owners and handover.
2. **Identity and access:** sign-in, session security, flat-linked identity, role/permission policy, route-level declarations, least privilege, audit history and access reviews.
3. **Resident experience:** dashboard, own-flat dues, bills, statements, receipts, deposits, notices, documents, requests, progress timeline, feedback, profile and installable mobile PWA.
4. **Billing and collections:** rates, billing cycles, bill lines, arrears, ageing, receipts, allocation, advances, deposits, refunds and reconciliation-safe payment intents. Financial rules remain approval-gated.
5. **Accounting and treasury:** generic double-entry ledger, chart-of-account primitives, journals, maker-checker, immutable posting/reversal, periods/locks, member/vendor/bank control accounts, cash/bank books, bank reconciliation, trial balance, income & expenditure, balance-sheet schedules, audit schedules and year-end close. No assumed accounting policy or source-event mappings.
6. **Operations and facilities:** helpdesk, complaints, incidents, work orders, assignments, evidence, independent closure, asset register, warranties, AMC, preventive maintenance, utilities and service history.
7. **Procurement and vendors:** vendor master, declarations/conflicts, quotation comparison, purchase/work requests, approvals, purchase orders, delivery, invoice evidence, vendor balances and audit trail. Do not invent approval limits.
8. **Documents and compliance:** secure upload, classification, versions, access scope, retention, expiry, evidence, compliance applicability, statutory register, audit queries, responses and rectification.
9. **Communications:** in-app notices and preferences. External SMS, WhatsApp, email campaigns and automated external delivery remain disabled until provider, fees, consent and founder approval are recorded.
10. **Management and reporting:** role-specific command centres, operational MIS, exception queues, collections, arrears, budgets, vendor/work-order status, financial reports derived from posted journals, audit exports and traceability.
11. **Platform foundation:** validation, migrations, backup/restore, observability, performance, accessibility, Marathi/English support, CI/CD, environment separation, incident response and recovery.
12. **Integrations and automation:** provider-neutral adapters, idempotent events, reconciliation, controlled import/export, AI assistance and automation with human approval boundaries.

## 3. Standard task contract

Every implementation task must state:

- User outcome and capability-map reference.
- Accountable owner role and contributing specialist roles.
- Current-state files/modules inspected and existing behaviour to preserve.
- Exact in-scope and out-of-scope behaviour.
- API, database, event and permission contracts.
- Files likely to change and shared-file collision risks.
- Dependencies and sequencing.
- Risk class: routine / security-access / finance-accounting / data-migration-restore / external-action / production / paid-infrastructure.
- Acceptance criteria, including negative and abuse cases.
- Unit, integration, end-to-end, regression, accessibility and demo-safety checks as applicable.
- Reviewer role, exact-head CI requirement and release gate.
- Rollback/recovery considerations where state or infrastructure changes.

Incomplete tasks return to Product Management for clarification rather than producing speculative code.

## 4. Architecture and integration gates

Before coding:
1. Inspect current main, relevant module contracts, schema, tests, roadmap and open PRs.
2. Confirm the capability is not already implemented under another name.
3. Record an architecture decision when boundaries, shared data or cross-module behaviour changes.
4. Define contracts and a dependency sequence before parallel work.

During coding:
1. Use isolated branches and small vertical slices.
2. Avoid parallel edits to high-collision files such as `src/app.js`, `src/db.js`, auth policy, shared route registries and shared page helpers.
3. Keep money in integer paise; use transactional writes and idempotent source references.
4. Preserve server-side authorization; hiding a UI control is not authorization.
5. Keep demo data synthetic and generated output safety-checked.
6. Do not silently replace existing flows or create a second source of truth.

Before integration:
1. Integration Lead checks API/schema/event compatibility, permission boundaries, migration order, duplicate behaviour and failure recovery.
2. Run focused tests and the full repository suite.
3. Verify exact-head CI after the final commit; stale CI is not evidence for a newer SHA.
4. QA checks end-to-end journeys, negative cases, regression and accessibility.
5. Security review checks authn/authz, privacy, secrets, upload handling and trust boundaries.
6. Independent reviewer reviews the exact final head. The author cannot count their own review as independent.

## 5. Work-in-progress and release policy

- Maximum **two open PRs**: one active implementation PR and one review/integration PR. Do not open a third while both slots are occupied.
- Keep branches and commits when work is parked; do not force-push, rewrite history or delete branches.
- No substantial direct push to `main`.
- Do not merge consequential work without independent exact-head review, exact-head CI and explicit founder approval where required.
- Release Manager assembles provenance, test/review evidence, environment, rollback reference and post-deploy checks.
- Production deployment always requires explicit founder approval, even when CI is green or Render auto-deploy is enabled.
- Public demos remain static/synthetic/read-only and are never a substitute for a production environment.

## 6. Reserved founder approval gates

Routine docs, tests, copy/UI polish, behaviour-neutral refactors, patch dependency updates and synthetic-data implementation may proceed autonomously.

Explicit founder approval remains required before:
- Changing roles, permissions, access scope, authentication policy or external account permissions.
- Changing accounting rules, rates, opening balances, fund treatment, GST/TDS/tax/interest, receipt or refund treatment, or financial mappings.
- Destructive migrations, real-member/bank data migrations, restore, retention/deletion policy changes or production data writes.
- Live payment gateways, money movement, refunds, chargebacks or receipt creation from provider events.
- External notifications or communications.
- Production deployment or changing a production service.
- New credentials, expanded token scopes, paid infrastructure, billing or recurring spend.

Qualified CA/advocate review is required where statutory, tax, accounting or legal treatment is involved. Do not imply professional approval without evidence.

## 7. Priority sequence

1. **Architecture and integration control:** capability register, domain boundaries, task contract, route/permission audit and shared API/data contracts.
2. **Trusted identity and master data:** society/flat/member lifecycle, role safety, audit, document ownership/privacy and controlled master registers.
3. **Resident and office journeys:** requests, timelines, facilities, work orders, assets, notices, governance and compliance evidence.
4. **Money workflows:** billing, receipts, allocations, advances, arrears, payment intent lifecycle and bank evidence reconciliation.
5. **Accounting foundation:** policy-neutral double-entry ledger and reports derived from posted journals; only later add approved mappings and real opening balances.
6. **Procurement and operational controls:** vendors, quotations, approvals, contracts, delivery, utility evidence and expense control.
7. **Management and hardening:** command centre, audit schedules, year-end close, performance, accessibility, backups/restore drills, security and operational readiness.
8. **Integrations and automation:** add only where contracts, consent, idempotency, security and approvals are established.

This sequence is dependency-aware, not a reason to block safe independent work in parallel.

## 8. Completion definition and metrics

A capability is **VERIFIED** only when its acceptance criteria pass on an exact commit, its integration contract is satisfied, relevant negative/regression tests pass, and the release state is accurately labelled.

Track:
- Capability coverage by EXISTS / INCOMPLETE / MISSING / BLOCKED / VERIFIED.
- Lead time from accepted task to integrated change.
- Integration rework and cross-module regression rate.
- PR age and work-in-progress occupancy.
- Exact-head CI and review coverage.
- Security/privacy defects and escaped defects.
- Unresolved high-risk decisions.
- End-to-end user journeys completed without manual workaround.
- Deployment frequency, rollback rate and operational recovery evidence.

Do not report generated code volume, agent count or speculative completion percentages as product progress.
