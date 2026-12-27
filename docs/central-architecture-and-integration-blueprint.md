# ClearBlock Central Architecture & Integration Blueprint

**Status:** founder-directed working product architecture plan  
**Branch:** `docs/core-delivery-charter`  
**Purpose:** define how ClearBlock is designed as one product, how its modules communicate, and how parallel code generation is converted into a coherent, verified system.

## 1. Governing principle

**Architecture designs the whole; integration makes the whole work; code generation supplies implementation capacity.**

Do not start by asking teams to build isolated features. First define the product's domain boundaries, canonical data, user journeys, shared platform capabilities and module contracts. The Integration Lead turns that design into a dependency-aware assembly plan. Specialist coding work then implements contract-conforming components in parallel wherever dependencies permit.

Code-generation capacity is not the planning constraint. The constraints are architectural clarity, safe task boundaries, shared-file coordination, integration throughput, verification and approval. Therefore:
- Do not limit the number of well-specified implementation tasks merely because several coding agents can work in parallel.
- Do limit conflicting writes, open PRs, simultaneous ownership of shared contracts and unverified integration.
- Generate against approved contracts, not guesses.
- A generated component is a candidate until it passes integration and assurance.
- One canonical product, one source of truth per domain concept, one controlled integration path.

## 2. Product architecture is designed before feature factories start

The Chief Systems Architect owns a complete, versioned architecture pack. The pack is maintained as living repository documentation and updated when decisions change.

### Required architecture artefacts

1. **Product context map:** users, external actors, trust boundaries, system context and capabilities.
2. **Domain map:** bounded contexts, ownership, responsibilities, invariants and forbidden cross-domain writes.
3. **Canonical data model:** entities, identifiers, relationships, lifecycle states, ownership and retention constraints.
4. **User journey catalogue:** resident, committee, manager, accountant, security/staff, vendor and auditor journeys, including exception paths.
5. **Interaction catalogue:** commands, synchronous APIs, domain events, asynchronous work, read models and integration adapters.
6. **Contract catalogue:** API schemas, event envelopes, database ownership, permission requirements, error semantics, idempotency and versioning.
7. **Security architecture:** identity, session, authorization, tenant/flat isolation, audit, privacy, secrets and threat boundaries.
8. **Data architecture:** source of truth, transaction boundaries, migration policy, consistency, reporting lineage, backup and recovery.
9. **Non-functional architecture:** performance, availability, accessibility, localisation, observability, resilience and cost boundaries.
10. **Architecture decision records (ADRs):** decision, context, options, consequences, status, owner and approval requirements.
11. **Dependency graph and release map:** build order, parallel lanes, integration checkpoints and end-to-end acceptance journeys.

A feature is not ready for broad code generation until its architecture pack section identifies its owner, inputs, outputs, dependencies, contracts, invariants, permissions, failure behaviour and acceptance evidence.

## 3. ClearBlock bounded contexts and ownership

The following is the target domain map. It is a design boundary, not a claim that every context already exists as a separate service. Keep the current deployable architecture unless an ADR justifies a change; modular boundaries can be enforced inside the existing application.

| Context | Owns | Must not become |
|---|---|---|
| Society & Governance | society, wings, units, committee, meetings, resolutions, governance records | a second identity or finance ledger |
| Identity & Access | users, sessions, role/action policy, flat membership links, access decisions | a UI-only permission system |
| Member & Occupancy | owner/tenant/co-occupant relationships, occupancy lifecycle and member profile | authority to rewrite historic financial records |
| Billing | rate versions, billing periods, bill calculation and bill lines | receipt settlement or accounting policy engine |
| Collections & Payments | payment intents, settlement evidence, receipts, allocations, advances and reversals | treating checkout/pending as cleared money |
| Accounting | chart/account primitives, journals, posting, reversal, periods and financial statements | silently inventing source-event or tax treatment |
| Treasury & Reconciliation | bank accounts, statement lines, matching, reconciliation and provenance | direct mutation of posted journal history |
| Procurement & Expenses | vendors, quotations, approvals, purchase/work requests, invoices and expense evidence | bypassing approved authority limits |
| Service & Facilities | requests, incidents, assignments, work orders, assets, maintenance and inspections | direct writes into finance-owned records |
| Documents & Compliance | document metadata, versions, scopes, evidence, retention and compliance records | implicit public access or guessed statutory applicability |
| Communications | in-app notices, preferences, delivery records and consent | unapproved external sends |
| Reporting & Audit | projections, dashboards, exports, exception views and traceability | a competing transactional source of truth |
| Platform & Automation | audit infrastructure, jobs, integration adapters, observability and guarded AI assistance | bypassing domain authorization or approval gates |

**Ownership rule:** the owning context is the only writer of its authoritative records. Other contexts request a state change through an explicit command/API or consume a published event. Shared database access does not grant shared ownership.

## 4. Canonical information and cross-module interaction

### 4.1 Canonical identifiers and relationships

Use stable internal identifiers for society, unit/flat, person, user, membership/occupancy, bill, receipt, payment intent, journal, vendor, work order, asset, document and audit event. Do not use names, phone numbers, flat labels or provider references as primary identity.

Relationships must be explicit and time-aware where history matters:
- A person may have multiple society/flat relationships over time.
- A user account is not the same thing as a person or an occupancy record.
- Historical bills, receipts, documents and audit events retain the relationship/scope evidence needed to interpret them safely.
- Cross-society and cross-flat access is denied by default and tested as a negative case.

### 4.2 Choose the interaction style deliberately

Use the simplest reliable mechanism that preserves ownership and consistency:

- **Synchronous command/API:** when the caller needs an immediate authoritative answer or state transition, such as requesting a service ticket or asking Billing to calculate a draft bill.
- **Domain event:** when another context needs to react to a committed fact, such as `ServiceRequestCreated`, `BillIssued`, `PaymentSettled`, `ReceiptReversed`, `WorkOrderCompleted` or `DocumentAccessRevoked`.
- **Asynchronous job:** for retryable, slow or external work such as report generation, document processing, reminder preparation or provider reconciliation.
- **Read model/projection:** for dashboards and cross-domain reporting. Projections are derived, refreshable views and never become the authoritative transactional record.
- **Adapter/anti-corruption layer:** for external accounting exports, bank feeds, payment providers, messaging services and imports. External formats must not leak into core domain models.

Do not introduce a message broker, microservices or distributed transactions merely for fashion. Start with explicit in-process contracts and a transactional outbox/inbox where required by reliability. Choose infrastructure only through an ADR supported by real scale and operational needs.

### 4.3 Event contract standard

Every event must define:
- immutable event ID and event type/version;
- occurred-at and recorded-at timestamps with timezone semantics;
- society scope and actor/system identity;
- aggregate/entity ID and aggregate version where relevant;
- correlation ID and causation ID;
- minimal payload with schema and data classification;
- producer/consumer ownership and compatibility policy;
- idempotency/deduplication key and retry/dead-letter behaviour;
- privacy-safe logging and retention.

Events describe committed facts, not commands disguised as facts. Consumers must be idempotent. A retry must not create duplicate receipts, journal postings, notifications or work orders.

### 4.4 Critical end-to-end interaction examples

**Resident service request**
1. Identity & Access authenticates the user and resolves the active society/flat relationship.
2. Service & Facilities validates the request and writes the request plus initial timeline/audit entry in one transaction.
3. It publishes `ServiceRequestCreated` after commit.
4. Office queue and resident timeline read models update from the authoritative request.
5. Assignment, status changes, evidence and closure are recorded by the owning context; each transition is auditable.
6. If a work order is required, Service requests its creation through the Work Order contract and stores the returned linked ID. The work order remains owned by Facilities.
7. Resident feedback closes the journey; notifications are in-app unless external delivery is separately approved.

**Maintenance bill to receipt to accounting**
1. Billing calculates and issues a bill using the approved rate version and period.
2. Collections records a payment intent separately from settlement.
3. Only verified settlement evidence can trigger the approved receipt/allocation workflow; pending, failed or mismatched events never create cleared receipts.
4. Accounting consumes only explicitly approved source-event mappings and creates a draft journal for maker-checker. No mapping or posting is inferred by code.
5. Posting is immutable; corrections use controlled reversal.
6. Treasury reconciliation links bank statement evidence to settlement/receipt records without rewriting the source history.
7. Member statement, arrears and management projections reconcile to their owning records and posted journals.
8. Accounting rules, rates, source mappings, opening balances, tax and fund treatment remain approval-gated.

**Expense / procurement to payment**
1. Procurement records request, quotations, approved award and purchase/work order under approved authority rules.
2. Vendor invoice and completion evidence are captured and checked.
3. Finance validates the approved voucher and accounting treatment.
4. Payment/settlement evidence is reconciled; journal posting follows maker-checker and approved mapping.
5. Audit/reporting views trace every amount to source evidence. No approval thresholds are invented.

**Document access**
1. Documents owns metadata, classification, version and upload-time relationship/scope evidence.
2. Identity & Access evaluates current authorization plus document-specific ownership and privacy constraints.
3. A changed occupancy relationship does not silently widen historical document access.
4. Download/export is audited; ambiguous legacy access fails closed pending an approved resolution.

## 5. API and contract design rules

Every cross-context contract must specify:
- stable operation/event name and version;
- caller and owning context;
- request/response or event schema with required/optional fields;
- authentication and authorization action plus object/society scope;
- validation and domain invariants;
- transaction boundary and consistency expectation;
- idempotency, concurrency and duplicate handling;
- error codes and retryability;
- audit fields and sensitive-data handling;
- observability/correlation fields;
- compatibility and deprecation policy;
- contract tests and consumer expectations.

Prefer explicit domain-level operations over direct access to another module's tables. Never expose internal database structure as an accidental API. Additive schema evolution is preferred; breaking changes require a migration/compatibility plan and a coordinated rollout. Contract changes are reviewed by the owning architect and Integration Lead before code generation begins.

## 6. Integration is a first-class engineering discipline

The Chief Integration Architect owns the **single integration plan** and continuously maintains:
- module/dependency graph;
- contract registry and version status;
- integration sequence and parallel work lanes;
- shared-file and schema collision map;
- branch/PR queue and integration capacity;
- contract, component, integration and end-to-end test matrix;
- known incompatibilities, blockers and recovery plan;
- exact integrated commit and release evidence.

For each candidate component, Integration Engineering checks:
1. It implements the agreed contract, not a private interpretation.
2. It respects source-of-truth and domain ownership.
3. It composes with current main and other accepted components.
4. It handles invalid input, authorization failure, retries, duplicates, concurrency and partial failure.
5. It emits/consumes events with the agreed semantics.
6. It includes migration, rollback and compatibility evidence if applicable.
7. It passes contract and cross-module tests on the exact candidate head.

A component that fails integration is returned with a concrete contract mismatch and acceptance test. Do not patch around mismatches with hidden coupling or duplicate sources of truth.

## 7. Scalable code-generation operating model

The architecture and task contracts are the interface to code-generation capacity.

### Work decomposition
- Product Management decomposes capabilities into outcome-based epics and vertical slices.
- Systems Architecture defines the target design and reusable contracts.
- Integration Architecture identifies dependency order and parallel-safe work packages.
- The Orchestrator can issue as many independent, well-specified code-generation tasks as available capacity supports.
- Each task has one accountable owner, isolated branch/worktree, explicit file ownership, contract version and acceptance tests.
- Tasks that touch the same high-collision files or shared schema/contract are serialised or coordinated by the Integration Lead.

### Standard generated-work package
Every package contains: capability ID; user outcome; architecture/ADR references; context owner; contract IDs/versions; dependencies; permitted files; forbidden changes; security/risk classification; synthetic/real data rule; acceptance criteria; tests; integration instructions; and completion evidence required.

### Parallelism rules
- Parallelise independent modules and test/documentation work aggressively.
- Generate adapters, UI, services, validators, migrations and tests from the same approved contract.
- Keep canonical contract/schema changes centrally owned.
- Do not let generated code create new business rules, role grants, accounting mappings, rates, tax treatment or external actions.
- Do not merge unreviewed generated output directly into the integrated product.
- Keep the repository's two-open-PR limit and founder approval gates; use parked branches/commits and the integration queue rather than multiplying PRs.

The phrase **unlimited code generation** means no artificial cap on the number of safe, independent implementation tasks. It does not mean unlimited repository writes, permissions, concurrent shared-file edits, merges, production actions or unverified changes.

## 8. Build sequence and integration checkpoints

| Stage | Architecture/integration outcome | Build lanes | Exit evidence |
|---|---|---|---|
| 0. Discover | Current-state map, capability gaps, runtime/dependency inventory | audit, tests, documentation | Baseline linked to real code and tests |
| 1. Foundations | Identity, society/flat/member canonical model, permissions, audit, document privacy | master data, IAM, document tests | Cross-society/flat negative tests and lifecycle proofs |
| 2. Resident operations | Requests, timelines, assignment, work orders, assets, notices | resident UI, office UI, service APIs, facilities | Complete resident-to-office journey |
| 3. Money movement evidence | Billing, payment intent, settlement verification, receipts, allocation, reconciliation contracts | billing, collection, bank evidence | No pending-as-cleared; duplicate/retry/concurrency tests |
| 4. Accounting | Policy-neutral ledger, journals, posting/reversal, trial balance | ledger, controls, reconciliation tests | Independent review and exact-head CI; mappings remain gated |
| 5. Procurement & controls | Vendor, quotation, approval, invoice, expense and evidence links | procurement, vendor, finance UI | End-to-end traceability with approved rules |
| 6. Reporting & governance | Operational MIS, governance actions, audit schedules and financial projections | dashboards, exports, audit | Figures trace to canonical records and posted journals |
| 7. Hardening & integrations | performance, recovery, accessibility, localisation, external adapters and automation | platform, QA, adapters | Failure/recovery evidence and explicit approvals |

Stages can overlap only where their contracts and dependencies are stable. A stage exit is based on evidence, not calendar completion or code volume.

## 9. Verification pyramid and product-level acceptance

For each context and cross-context journey, maintain:
1. Static/schema/contract validation.
2. Unit tests for domain invariants.
3. Component tests for API/UI/database boundaries.
4. Consumer/provider contract tests.
5. Integration tests for transaction and event flows.
6. End-to-end tests across real module boundaries using synthetic fixtures.
7. Negative security/privacy tests, including IDOR and cross-society/flat isolation.
8. Regression, accessibility, localisation and responsive checks.
9. Failure injection for retries, duplicates, timeouts and partial outages where relevant.
10. Exact-head CI, independent review and release evidence.

A capability is VERIFIED only when the user journey works across its owning modules, data is consistent, permissions are enforced server-side, audit lineage is present, failure cases are safe and release state is accurately labelled.

## 10. Governance and reserved approvals

This blueprint authorises architecture design, ADRs, contract definitions, documentation, synthetic-data implementation, routine tests and safe GitHub development.

It does not change existing founder approval gates. Explicit approval is still required for:
- permission, role, authentication or access-scope expansion;
- accounting rules, rates, opening balances, fund/tax/GST/TDS/interest treatment or source-event mappings;
- destructive migrations, real-member/bank data migration, restore or production data writes;
- live payment providers, money movement, refunds, chargebacks or receipt creation from provider events;
- external notifications or communications;
- production deployment or production service changes;
- new credentials/scopes, paid infrastructure, billing or recurring spend.

Qualified CA/advocate review remains necessary where accounting, tax, legal or statutory interpretation is involved. No review, test, certification or deployment may be claimed without evidence.

## 11. Architecture and integration artefact checklist

Maintain these as the living architecture pack:
- [ ] Product context and actor map
- [ ] Bounded-context map and ownership matrix
- [ ] Canonical entity/data dictionary and lifecycle diagrams
- [ ] Resident, committee, manager, finance, vendor and auditor journey catalogue
- [ ] API and event contract registry
- [ ] Permission/action and trust-boundary matrix
- [ ] Data lineage, audit and privacy classification map
- [ ] Dependency graph and parallel-work map
- [ ] ADR index with approval state
- [ ] Contract and end-to-end test matrix
- [ ] Integration queue and exact-head evidence
- [ ] Release/rollback and operational readiness checklist

The Systems Architect owns completeness and consistency. The Integration Lead owns implementability, compatibility and assembly. Product Management owns user outcomes. QA/Security/independent reviewers own their assurance evidence. Founder-gated decisions remain with the founder.

## 12. Success measures

Measure:
- percentage of capabilities with approved contracts;
- percentage of generated tasks that pass contract validation first time;
- integration lead time and rework rate;
- cross-module regression rate;
- end-to-end journeys verified;
- canonical-source and audit-lineage coverage;
- exact-head CI and independent review coverage;
- unresolved architectural conflicts and high-risk decisions;
- escaped defects and recovery performance.

Do not measure success by lines of code, agent count or number of branches. The target is one coherent ClearBlock product whose modules exchange information through explicit, tested and governed contracts.


## 11. Complete functionality visualisation

The complete capability catalogue, maturity labels, user-journey maps, shared-service contracts and cross-module interaction diagrams are maintained in the [ClearBlock Complete Functionality & Interaction Map](clearblock-complete-functionality-map.md). This is the companion functional view to this architecture blueprint; keep both aligned as contracts and source capabilities evolve.


## 12. Mandatory code decomposition and stitching

The executable code decomposition, source-file ownership, contract registry, dependency sequence, parallel work packages and stitching/merge train are maintained in the [ClearBlock Code Decomposition & Integration Master Plan](clearblock-code-and-integration-master-plan.md). Feature-scale implementation must reference this plan and update it with exact code and integration evidence.
