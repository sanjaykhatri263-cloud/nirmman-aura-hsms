# ClearBlock — Current Capability Assessment

**Assessment date:** 27 December 2026  
**Source baseline:** repository default branch `main` as inspected on this date  
**Purpose:** Convert the global benchmark into a truthful, evidence-linked product backlog.  
**Important:** This is a source inspection, not a live deployment review, independent security audit, usability study or completed test run.


**Accounting source-event specification:** [Accounting Source-to-Journal Specification](clearblock-accounting-source-event-mapping.md) maps existing source records to candidate journal event families and lists the CA/society decisions and approval gates still required. It is a design document, not an approved posting policy.


**New benchmark specifications:** [Synthetic Payment-to-Bank Lifecycle Acceptance Pack](clearblock-payment-to-bank-synthetic-acceptance-pack.md) defines the end-to-end payment acceptance tests without live provider activation. [World-Class Dashboard, MIS and Reporting Benchmark](clearblock-dashboard-mis-reporting-benchmark.md) establishes role-based dashboards, reporting and evidence-lineage targets. These are specifications, not claims of implemented or tested functionality.

[Stakeholder Dashboard Experience Blueprint](clearblock-stakeholder-dashboard-experience-blueprint.md) sets the role-by-role dashboard contract, including the dedicated Security/Gate cockpit and future operational personas. On `strategy/global-product-benchmark` (not yet merged to `main`), the administrative overview now has distinct KPI sets and drill-down cards for Chairperson, Secretary, Treasurer and Auditor, with role-specific headings; the Gate desk also has a visual hierarchy refinement. The existing Gate workflow remains first-generation, and the resident dashboard remains flat-scoped. These branch changes have passed source syntax checks only; the full automated test suite and browser visual review have not been run.

## 1. Executive finding

ClearBlock has meaningful working society-management foundations: resident self-service, member statements and receipts, service requests, gate approvals, work orders, vendor/procurement workflows, governance records, audit history, backup controls and bank-statement matching.

However, the current repository does **not** yet demonstrate a complete global community-management platform. In particular:

1. The accounting foundation is not yet a full general ledger. The repository's own accounting decision document says that chart of accounts, journal persistence/posting, trial balance, tax/accounting policy, opening balances and period locks remain future layers.
2. The main payment journey is an office-recorded payment workflow. The inspected `recordPayment` function writes a payment as `CLEARED`; the inspected payment route accepts a mode/reference/date from an authorised office user. This is not proof of a live payment gateway, provider callback verification, settlement ingestion or automated bank-to-payment lifecycle.
3. Gate operations are useful but intentionally first-generation: resident approval, admit/exit and event history exist; QR visitor passes, offline synchronisation, hardware integrations and emergency muster are explicitly not implemented.
4. The interface has a design system, responsive foundations, theme/language controls, role-aware navigation, a search affordance and a mobile dock. But the admin navigation contains many destinations. No independent task-time, accessibility, low-end-device or resident usability results were found in this source review.
5. The current accounting foundation is explicitly INR-only. The inspected app is Marathi/English-oriented and first configured for a Maharashtra co-operative housing society; global currencies, languages, time zones and legal-entity packs are not demonstrated as delivered capabilities.

## 2. Evidence-backed capability map

Statuses below describe what source inspection can establish, not whether a feature is production-ready.

| Product area | What source evidence shows | Honest status | What remains to prove or build |
|---|---|---|---|
| Resident experience | Member pages support home/account, statement, receipts, documents, notices, requests and gate alerts. Own-flat record checks are present in page handlers. | BUILT; test cases present | Live resident usability, accessibility audit, support for other languages and resident journey time measurements |
| Committee workspace | Role-specific landing/workspaces and role-aware navigation exist for current roles. | BUILT; test cases present | Granular operational roles, scalable permissions and user testing across real committee responsibilities |
| UI foundation | CSS design tokens, responsive/mobile-first rules, focus-visible styling, theme/language/simple-view controls, navigation search and mobile dock exist. | BUILT; not usability-validated | Screen-by-screen visual review, task completion benchmarks, WCAG audit, low-end Android and poor-network testing |
| Billing and receipts | Billing, member allocations, numbered receipts, advances, deposits and controlled reversals exist in source and tests. | BUILT; test cases present | Independent accounting-policy validation and reconciliation against a complete ledger |
| Accounting / general ledger | Side-effect-free INR journal-draft validator exists. Accounting decision explicitly says full chart of accounts, journal persistence/posting, trial balance, policy mappings, opening balances and period locks are not implemented. | PARTIAL FOUNDATION | Complete controlled double-entry ledger, reviewed mappings, transactional posting, reversal, period close, trial balance and CA-reviewed schedules |
| Payment integration | Office route records a payment after user entry; `recordPayment` writes status `CLEARED` and allocates maintenance credits. | MANUAL RECORDING BUILT | Provider-neutral checkout, verified callbacks, idempotency, provider settlement ingestion, refunds/chargebacks and bank settlement reconciliation; explicit approval before live gateway |
| Bank reconciliation | CSV import, duplicate fingerprints, exact one-to-one payment/voucher matching, statement-period balance checks and independent review are implemented. Tests cover import, matching and duplicate upload. | BUILT; test cases present | Bank-account inventory, continuous period coverage and source completeness across every real account; end-to-end linkage to a complete GL |
| Gate / access | Individual gate operator role, flat alert/approval, admit/exit, event history and configured notification outbox path exist. | FIRST WORKING RELEASE | QR/pre-approved guests, recurring staff, parcel custody, offline queue/sync, device integrations, emergency muster and operational pilot |
| Maintenance / service | Member service requests, work orders, vendor linkage, due dates, closure notes and task queues exist. | BUILT; test cases present | SLA configuration, resident satisfaction/feedback, full field-worker mobile flow, preventive schedule and measured resolution times |
| Procurement / vendors | Vendor, quotation, approval, purchase-order fulfilment, invoice checks and contract-related workflows have source/test coverage. | BUILT IN PARTS; test cases present | End-to-end operational pilot, vendor portal, broader integration and workload/usability validation |
| Governance | Meeting/agenda/quorum/vote records, resolutions and follow-up actions are present in source/tests. | BUILT; test cases present | Jurisdiction-specific legal review and broader election/meeting rules for other legal forms |
| Audit / evidence | Audit log, hash-chain verification, audit observation and evidence workflows are present. | BUILT; test cases present | Independent security review, tamper-evidence assurance, auditor usability and professional validation of statutory exports |
| Compliance | Applicability/reference library and configurable records exist. Product docs correctly warn that legal applicability requires professional review. | PARTIAL / SOURCE-DEPENDENT | Verified jurisdiction packs with official source, effective date, legal entity type, reviewer and change monitoring |
| Privacy / resilience | Role-scoped access, document access checks, backups and audit events exist in source. | PARTIAL; not independently audited | Threat modelling, penetration test, recovery-time objectives, restore drills, retention/erasure governance and global privacy mapping |
| Global readiness | Accounting validator accepts INR only; current product copy and workflows are Maharashtra/India-oriented. | NOT GLOBAL-READY | Multi-currency accounting, language/time-zone framework, legal-entity configuration and country/state rule packs |
| AI | Repository includes companion/intelligence modules and a trust boundary in master reference. | PARTIAL / FEATURE-SPECIFIC | Evidence-grounded evaluation set, clear availability states, permission tests and safe action controls for every AI workflow |

### Source files inspected

- `src/pages/member.js` — member self-service and flat-scoped record access.
- `src/layout.js`, `public/app.css`, `public/app.js` — shared shell, design foundation, navigation and client enhancements.
- `src/payments.js`, `src/pages/admin-money.js` — payment recording, allocation and receipt path.
- `src/accounting-core.js`, `docs/accounting-foundation-decision.md` — journal validation and explicit accounting boundaries.
- `src/bank-reconciliation.js`, `tests/app.test.js` — statement import, matching and period review.
- `src/gate.js`, `docs/clearblock-gate.md`, `tests/gate.test.js` — gate flow and stated limitations.
- `src/pages/admin-operations.js`, `src/procurement.js`, `src/governance.js` — service, procurement and governance workflows.
- `tests/accounting-core.test.js`, `tests/ledger.test.js`, `tests/app.test.js` — test cases present in repository. Their presence is not proof they passed on this assessment commit.

## 3. Three highest-priority product gaps

### P0 — Complete the accounting engine before calling ClearBlock a world-class finance platform

**User impact:** Treasurers and auditors need one dependable set of books, not disconnected billing, receipts, vouchers and bank matches.

Required delivery sequence:
1. Define the chart-of-accounts structure and account controls without choosing society-specific accounting treatment by assumption.
2. Prepare source-to-journal mappings for billing, receipts, deposits, vendor invoices, bank charges, interest and reversals.
3. Obtain the required accounting policy decisions and CA review before adopting account classifications or posting treatment.
4. Implement atomic journal posting, balanced-entry constraints, idempotency, immutable posted records and reversal-only corrections.
5. Produce trial balance and reports that reconcile to source registers.
6. Add financial-period close/reopen with independent authority and evidence.
7. Rehearse on synthetic data; require explicit approval before any live opening-balance or member/bank migration.

**Acceptance evidence:** one-paisa balanced journals; duplicate source cannot post twice; posted journal cannot be edited/deleted; reversals retain lineage; trial balance balances; bank/member/vendor control accounts reconcile; period close blocks unauthorised changes.

**Approval boundary:** account classifications, mappings, opening balances, tax/fund/interest treatment and accounting rules require explicit founder approval and qualified CA review.

### P0 — Build a real payment lifecycle, not just a payment-entry screen

**User impact:** Residents need to pay confidently; treasurers need certainty that a payment, receipt, provider settlement and bank credit are the same transaction.

Required delivery sequence:
1. Keep checkout intent separate from receipt/payment posting.
2. Define provider-neutral payment-intent states and immutable amount/currency/order/account snapshot.
3. Verify signed callbacks, replay protection, exact merchant/order/amount/currency/provider/account matching and idempotency.
4. Separate provider success from settlement into the society bank account.
5. Add settlement-file ingestion, fee/refund/chargeback handling and exception queues.
6. Match settlement to bank statement and only then show the full lifecycle as reconciled.
7. Run provider sandbox and synthetic bank tests before any live gateway.

**Acceptance evidence:** repeated callback produces one payment; invalid signature produces no receipt; wrong amount/order/account produces no receipt; provider success without settlement remains visibly unsettled; refunds and chargebacks preserve the original trail; bank mismatch remains an exception.

**Approval boundary:** live gateway activation, provider selection, merchant fees, credentials, real receipts, refunds and money movement require explicit approval. Do not enable live payments as part of this documentation task.

### P1 — Make the product visibly simpler while expanding capability

**User impact:** A long list of tools is not a good user experience. Residents, guards, treasurers and committee members should see the next task, not a catalogue of modules.

Required delivery sequence:
1. Run five task tests for each primary role: resident, guard, treasurer, secretary/chairperson and auditor.
2. Measure task completion, time, taps/clicks, errors, help needed and accessibility barriers.
3. Replace module-first entry with role-based “Today / My next steps / Waiting for me / Recent activity” home views.
4. Keep advanced tools searchable and grouped; do not expose every tool in the first navigation view.
5. Test at narrow mobile widths, low-end Android, keyboard-only and screen-reader use.
6. Set release gates for accessibility and task completion; retain before/after evidence.

**Acceptance evidence:** at least 80% of first-time test participants complete each common task without facilitator intervention; no critical accessibility blocker in the agreed audit scope; resident common tasks usually take three or fewer deliberate navigation steps after sign-in. These are proposed targets and must be validated with participants.

## 4. Next 3 engineering increments

| Order | Increment | Safe scope | Completion evidence |
|---|---|---|---|
| 1 | Accounting gap specification | Map source records to proposed journal events; enumerate unresolved accounting policy choices; no posting rules or schema changes | CA-review question pack, mapping matrix, synthetic examples and explicit unresolved-decision list |
| 2 | Payment lifecycle acceptance pack | Document state machine and synthetic callback/settlement cases; no live provider or credential work | Tests cover replay, signature, amount/order mismatch, duplicate event, unsettled payment, refund and settlement mismatch |
| 3 | Role-based usability audit | Create task scripts and inspect current screens; no production data or external participant notifications | Measured friction log for five roles, accessibility findings and top UI changes |

## 5. What we will not claim yet

- Not a complete double-entry accounting product.
- Not globally localised or legally configured for every jurisdiction.
- Not a live integrated payment gateway unless a provider integration is actually approved, implemented and verified.
- Not an offline gate system.
- Not independently security-certified or accessibility-certified.
- Not “audit-ready” in the sense of audited, certified or guaranteed compliant.
- Not globally competitive based on feature counts or source inspection alone.

## 6. Governance for the work

Continue on the existing benchmark branch while the two permitted PR slots are occupied. Do not create a third PR. Keep the benchmark branch separate from the bank-statement pilot and permission-review PRs.

Routine documentation, tests and behaviour-neutral work may proceed. Stop for explicit approval before production deployment, real data migration/writes, live payment activation, external notifications, paid infrastructure, credentials, permission expansion, accounting policy changes, destructive migrations or restore.

**Decision:** the next meaningful product investment is financial trust: finish the accounting foundation and design the full payment-to-bank lifecycle, while measuring and simplifying the actual user experience. More dashboards and feature labels are not the priority.
