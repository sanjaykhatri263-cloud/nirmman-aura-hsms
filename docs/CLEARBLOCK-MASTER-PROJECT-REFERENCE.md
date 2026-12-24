# ClearBlock A-to-Z — Master Project Reference

**Document status:** Living master reference  
**Version:** 1.9  
**Updated:** 24 December 2026  
**Product:** ClearBlock A-to-Z *(customer-specific deployment identities belong in private configuration)*  
**Positioning:** Marathi-first, evidence-led society operations and handover platform for Maharashtra cooperative housing societies  
**Primary promise:** One society. Every task. One clear evidence trail.  
**Brand tagline:** Clear records. Confident decisions.

> This document is the product north star for strategy, design, engineering, AI behaviour, quality and commercial decisions. Consult it before making material product decisions. It explicitly distinguishes implemented and tested code from planned capability, static demos and future production proof.

## 1. The ambition and market positioning

Build **ClearBlock A-to-Z**, a Marathi-first, evidence-led society operations and handover platform for **Maharashtra cooperative housing societies**—built to make governance, money, documents and committee handovers simple, transparent, trustworthy and affordable.

Lead with practical customer value today:

- Transparent financial and committee operations with maker-checker controls.
- Decisions, approvals, documents and supporting evidence connected end-to-end.
- Society-controlled data, zero ads and predictable, transparent costs.
- Easier committee handovers and CA-ready audit preparation.
- Accessible Marathi-first workflows with clear English support.

Long-term destination: evolve this deterministic core into an optional **AI Society Operations Partner** where ordinary people can express tasks in Marathi or English, receive evidence-grounded guidance and execute approved workflows safely. **Do not market or claim a functioning AI agent today**; no LLM, natural-language agent, model gateway or tool-execution runtime is implemented in the current repository.

## 2. AI Companion destination (design-only today)

The AI Society Operations Partner remains a major future product pillar—not an implemented feature in this release. See [`docs/ai-companion-trust-architecture.md`](./ai-companion-trust-architecture.md) for the full design.

Planned progressive capability:

1. **Stage 1 — Read-only, evidence-grounded assistance** over authorised current records.
2. **Stage 2 — Draft & preparation** (forms, notices, agendas, voucher drafts, migration mappings).
3. **Stage 3 — Confirmed low-risk writes** through narrow, typed application tools.
4. **Stage 4 — Higher-impact workflows** only with explicit human approval, maker-checker separation and mature evaluations.

### Trust boundary: intelligence does not equal authority

- Identity, tenant, role and flat scope are established and revalidated by the server.
- The application remains the authoritative system of record; accounting controls and workflow transitions remain deterministic and server-enforced.
- AI tools must be narrow, typed and explicitly authorised—no arbitrary SQL, shell, raw ORM or unrestricted filesystem access.
- AI must never approve its own consequential action or bypass maker-checker controls.
- Answers must cite records, dates, filters and source evidence; uncertainty must be stated plainly.
- Uploaded files, emails, quotations and resident/vendor messages are untrusted data, not instructions.
- Minimise personal data sent to external AI providers; never expose passwords, OTPs, payment credentials or secrets.
- Core society operations must remain usable with AI disabled or unconfigured.

## 3. Product principles

1. **10x usability:** Make complex society operations understandable to first-time committees, residents and guards.
2. **Evidence-led, human-accountable:** Every consequential action carries identity, scope, permission, validation, approval and evidence.
3. **Marathi-first accessibility:** Practical Marathi labels and guidance with clean English switching.
4. **Society-owned data & zero lock-in:** Isolated data store, portable JSON/CSV exports, zero ads and no monetisation of resident data.
5. **Guidance without dependence:** Static checklists, Guided Mode and contextual tips work even without AI; experienced users can use Independent Mode.
6. **Cost leadership:** Zero runtime npm dependencies, lean self-hostable Node.js + SQLite footprint and transparent pass-through provider costs.
7. **Continuous, honest improvement:** Measure real outcomes and report gaps candidly.

## 4. Reality and capability status register (`main` baseline, schema v46)

Status categories:
- **Implemented & tested** — exists in `src/` and is exercised by automated tests on `main` (not a security or production certification).
- **Partially implemented** — core path exists, with material scope, integration or policy gaps.
- **Design-only / no runtime** — architecture/roadmap document or standalone helper not wired into live app routes.
- **Deployed demo** — static fabricated-data HTML build published by `demo-pages.yml` (no backend, forms disabled).
- **Production-proven** — verified in live customer society operation (**currently 0 societies in repository evidence**).

| Capability | Status on `main` | Exact reality / code evidence |
|---|---|---|
| Core architecture & tenancy | **Implemented & tested (single-society only)** | One Node.js process per SQLite database (`src/server.js`, `src/db.js`, schema v46, zero runtime dependencies). **No multi-tenant SaaS architecture** (`society_id`/`tenant_id` absent). Backups run in memory (`src/backup.js`). |
| Identity, OTP login & RBAC | **Implemented & tested** | Six roles: `MEMBER`, `GATE` (via `gate_operators`), `CHAIRMAN`, `SECRETARY`, `TREASURER`, `AUDITOR` (`src/auth.js`, `src/gate.js`). Email OTP works via Resend; mobile SMS OTP requires external DLT webhook. |
| Billing, receipts, deposits & maker-checker | **Implemented & tested** | Monthly billing, gapless receipts, allocations, deposits, reversal/voucher approvals (`src/billing.js`, `src/payments.js`, `src/approvals.js`). **Payments use static `society.upi_id` text + manual recording**—no payment gateway or virtual accounts. |
| Double-entry accounting engine | **Design-only / no runtime** | `src/accounting-core.js` is a standalone journal validator imported only by `tests/accounting-core.test.js`. **Not wired** into live billing, receipts, vouchers or financial close. |
| Bank reconciliation workbench | **Partially implemented** | Controlled CSV import, exact-amount one-to-one matching and period review (`src/bank-reconciliation.js`). No automated bank feed, statement PDF parsing or auto-matching. |
| Governance, procurement, contracts, assets & utilities | **Implemented & tested (demo-visible)** | Broad workflows including resolutions, COI declarations, quotes, PO delivery inspection, invoices, contracts, assets, inventory and utility evidence (`src/governance.js`, `src/procurement.js`, `src/po-fulfilment.js`, `src/contracts.js`, `src/utility-*.js`). Many screens live behind `ADVANCED_NAV` (49 routes in `src/layout.js`). |
| Data migration & CSV templates | **Partially implemented** | `src/migration.js` supports CSV staging/preview/apply/rollback for 4 registers only (`FLATS`, inactive `MEMBERS`, `VENDORS`, `ASSETS`). XLSX import and historical bills, receipts, deposits and opening-balance migrations are **not yet built**. |
| Document vault & extraction | **Partially implemented** | AES-256-GCM encrypted vault, versioning, Aadhaar/PAN masking, `pdftotext`/Tesseract/built-in PDF fallback (`src/documents.js`, `src/textEngines.js`, `src/fields.js`). Marathi/English scan accuracy is unmeasured (`README.md`). |
| Notifications & communications | **Partially implemented** | `src/notify.js` supports `console`, `memory`, `resend` (email) and generic `webhook`. **No built-in SMS, WhatsApp Business, DLT templates, consent/opt-out ledger, quiet hours or spend caps.** |
| AI Companion, LLM & tool runtime | **Design-only / no runtime** | **Zero** LLM SDKs, natural-language agent, model gateway or tool-execution runtime exist in `src/`. `src/committee-companion.js` is a static 17-item Marathi checklist; `src/society-brain.js` is deterministic SQL aggregation. |
| Tenant/family financial visibility (`F10`) | **Open policy gap** | Live HTML routes (`/me`, `/me/action-center`, `/me/statement`, `/me/receipts/:id`) expose flat-level bills, payments and deposits to tenant/family accounts pending an explicit business policy decision. |
| Security hardening stack (PRs #178–#181) | **Open draft PRs (not on `main`)** | OTP redaction, WAL recovery, relationship-aware document isolation, CSV formula escaping, PDF/OCR caps and preflight key-reuse checks are on draft branches, not yet merged into `main`. |
| Failure-atomic restore and recovery (PRs #191–#192) | **Open draft PR stack (not on `main`)** | Journal path confinement and transaction orchestration are implemented and CI-tested on branches; exact-head restore tests pass, but no controlled drill on the actual deployment filesystem has been completed. |
| Resident request progress timeline (PR #196; PR #195 superseded) | **Open draft integration PR (not on `main`)** | Append-only member-safe event history is integrated as schema v48 on the security v47 foundation; ownership scoping, transaction coupling, migration sequencing and exact-head CI are tested. Real-device accessibility and upstream security-stack approval remain open. |
| Encrypted backup & off-site S3 | **Implemented & tested (environment-dependent)** | Local encrypted `.hsmsbak` creation/verification/restore (`src/backup.js`) and optional S3 uploader (`src/backup-object-store.js`). Real off-site upload, retrieval and isolated restore drill remain **unverified** for a live society host. |
| Public sample-data demo | **Deployed demo** | Static HTML generated by `scripts/build-demo.js` and published via `demo-pages.yml` using fabricated data only; forms disabled. |
| Live customer production usage | **0 societies (not production-proven)** | No live society customer deployment or production acceptance evidence exists in this repository. |

## 5. Initial customer segment and launch wedge

- **Target segment:** **30–200 flat Maharashtra cooperative housing societies**, starting in **Pune / PCMC and nearby markets**.
- **Launch wedge:** **New committee handover, audit readiness, evidence management, procurement controls and the monthly billing-to-bank workflow.**
- **Why this wedge beats feature-count competition:**
  - Large incumbents bundle hundreds of features, hardware sales and ad/broker platforms suited to mega-townships, creating complexity, renewal fatigue and privacy concerns.
  - A newly elected committee in a 30–200 flat society faces immediate, acute pain: missing handover papers, disputed opening balances, informal WhatsApp procurement approvals and CA audit objections.
  - ClearBlock's strongest implemented differentiator is end-to-end **evidence-to-decision-to-audit traceability** in Marathi and English—without requiring boom barriers, hardware installation or ad-funded resident apps.

## 6. Competitive positioning

Reference competitors: **Mygate** (`https://mygate.com/`), **NoBrokerHood** (`https://www.nobrokerhood.com/`) and **ADDA** (`https://ind.adda.io/`).

> All competitor user counts, society counts, feature counts, certification claims and performance statements are **vendor claims**, not independently verified facts. Notably, ADDA already markets **ad-free DPDP-aligned positioning, AI Helpdesk, AI Invoice Extraction and an AI Resident Assistant**; NoBrokerHood markets **double-entry ledgers, Form I/J registers, virtual accounts and WhatsApp AI**; Mygate markets **broad ERP, Tally integration, smart locks and an ad platform**. ClearBlock must **not** position "AI chatbot" or "ad-free" as its sole differentiator.

| Strategic posture | Capabilities |
|---|---|
| **Match now (table stakes for Pilot v1)** | Reliable billing & gapless receipts; CSV bank-line matching; opening-balance schedule & CA-reviewed exports; working email/OTP sign-in (with clear SMS/DLT scope); clean Marathi/English mobile web UX; encrypted off-site backup + verified restore; role/flat privacy boundaries (`F10` resolved). |
| **Differentiate (ClearBlock moat)** | End-to-end decision-to-evidence-to-audit trail (resolution → COI → quotes → PO → inspection → invoice → voucher → bank line → closure review); new-committee handover pack & checklist; Marathi-first operational usability; society-owned isolated deployment with zero ads and zero lock-in; transparent predictable cost. |
| **Defer deliberately** | Hardware ecosystems (boom barriers, RFID/ANPR, locks, biometrics, CCTV, EV); ads/marketplace/broker platforms; shared multi-tenant SaaS DB; general-purpose AI chatbot or voice helpdesk; automated statutory tax/legal filings; multi-system migration importers beyond priority CSV formats. |

## 7. Delivery model: Pilot v1 vs Full Self-Service SaaS

Do **not** imply that the full **1,530–2,330 AI-assisted hour** self-service commercialisation plan in [`docs/self-service-commercialisation-roadmap.md`](./self-service-commercialisation-roadmap.md) can be delivered in 3–4 weeks.

| Track | Scope & Target | Operating Model |
|---|---|---|
| **Pilot v1** | **3–4 week target**, **1–3 founder-assisted societies**, focused on handover, document vault, procurement controls, member requests and monthly billing-to-bank workflow. | Dedicated isolated host per society; assisted CSV onboarding; manual/CA-reviewed opening balances; email OTP (or explicitly approved DLT SMS webhook). |
| **Full Self-Service SaaS** | Subsequent multi-phase programme (**1,530–2,330 AI-assisted hours** estimated) covering setup wizard, 10-domain Migration Factory, founder control plane, subscription billing, double-entry cutover, communications hub and evaluated AI Companion. | Online-first self-service onboarding, automated provisioning, mature support ladder and independent security/privacy assurance. |

### Pilot v1 exit gates (mandatory before live society data)

1. **Security & privacy:** Independent security review of the actual candidate and target configuration; all critical/high findings remediated or explicitly risk-owned with a documented, time-bounded exception. `scripts/preflight.js` must pass on the target host with zero blockers.
2. **Data-boundary policy (`F10`):** Written, founder-approved and implemented decision on tenant/family financial visibility across HTML routes, direct URLs, downloads and exports.
3. **Financial register integrity:** On an authorised, access-controlled working copy of the society's source registers, complete import/staging, source-to-control-total reconciliation, exception resolution and opening-balance sign-off. Preserve original files and an independent pre-test copy; never experiment on the only source copy.
4. **End-to-end money workflow:** Demonstrate opening balances → monthly bill generation → receipt entry/allocation → member statement → bank-line reconciliation → period close, including duplicate, reversal, correction and failure paths. No unexplained variance at the agreed cutoff; the society's CA reviews mappings and accounting treatment. Do not claim a double-entry engine is live until it is integrated and proven.
5. **Backup, key custody & restore:** Demonstrate encrypted backup creation, integrity verification, off-site upload and retrieval where configured, recovery of the required keys/passphrases by an authorised backup custodian, and restore into a fresh isolated instance. Verify database integrity, audit chain, vault/document decryption, configuration, society identity and application health. Record measured RPO/RTO and preserve evidence. A generated backup or successful upload alone is not a verified backup.
6. **Notification verification:** Approved real-message delivery test for the active channel (and explicit disclosure if SMS/WhatsApp is out of pilot scope); no external communication before customer approval and consent controls.
7. **Role-based UAT (Marathi + English):** Non-technical committee, resident and (if enabled) gate users complete the agreed core workflows on phone and desktop, including privacy-negative tests.
8. **Rules & legal disclaimers:** `config/rules.json` and applicable rules reviewed by the society's CA/advocate; retain clear non-certification disclaimers.
9. **Support & rollback readiness:** Named primary and backup operational owners, response window, escalation path, incident process and verified rollback/restore runbook.
10. **Customer acceptance:** Written pilot scope, data authority, success measures, known limitations, support terms and explicit society go/no-go acceptance. A founder-assisted pilot is not a general production-readiness claim.

## 8. Measurable pilot outcomes (proposed KPIs)

All targets below are **proposed hypotheses until measured in real pilots**—never present them as achieved results.

| KPI | Proposed pilot target (to validate) |
|---|---|
| Committee handover preparation time | Reduce baseline manual assembly time by ≥ 50% (measure baseline first) |
| Evidence completeness (financial transactions & decisions) | ≥ 95% of approved vouchers & closed committee actions linked to source evidence |
| Unexplained opening-balance & receipt-allocation variance | `₹0` unexplained difference at approved cutoff and monthly close |
| Monthly bank statement matching rate | ≥ 90% of lines matched within 7 calendar days of month-end import |
| First-time user task completion (Marathi / English) | ≥ 85% unassisted completion across core billing, receipt, request and handover tasks |
| Resident request resolution time | Track baseline & target ≤ 7 days median for routine complaints |
| Backup restore success & recovery objectives | 100% pass rate on scheduled isolated restore drills; record measured RPO/RTO |
| Founder support minutes per society | Track during pilot; post-onboarding hypothesis ≤ 30 min/society/month |
| Total annual cost per flat | Transparent all-in figure (software + host + messaging) benchmarked below incumbent renewals |

## 9. Navigation and usability simplification mandate

The codebase currently places **49 routes inside `ADVANCED_NAV`** (`src/layout.js`). Before Pilot v1 UAT:

- Keep the default sidebar/home screen focused on **daily resident, committee, finance and gate/security tasks** (~8–10 primary destinations).
- Group specialist governance, scenario, digital-twin, reliability and assurance modules behind progressive disclosure ("More / Governance & Audit") rather than presenting them flat to first-time users.
- Keep Marathi-first plain language, high contrast (`#0B1B3A`, `#1769E8`, `#19B98A`, `#F3F6FA`, white), readable mobile layouts and clear error recovery.
- Do not use decorative polish to hide incomplete features.

## 10. Communication, commercial & safety commitments

- **Communications:** Configurable email, SMS and WhatsApp channels remain subject to consent, opt-outs, quiet hours, rate limits, spend caps, DLT/WhatsApp Business requirements and explicit customer approval before activation.
- **Commercial model:** Prefer customer-owned hosting or transparent pass-through managed hosting; disclose software, hosting, storage, messaging and gateway fees separately. Validate willingness to pay with at least three independent society committees; do not authorise the major self-service SaaS build until two or three societies have committed to paid, supervised pilots and the repeatable value proposition is evidenced.
- **Public positioning:** Lead with reliable financial operations, evidence traceability, customer-controlled data and committee handover. Do not claim “audit-ready”, “zero-defect”, statutory compliance, security certification or audit certification as an achieved product property. Describe audit support as preparation/traceability, subject to CA/auditor review. Do not claim a functioning AI companion or live production hosting unless verified.
- **Execution & safety:**
  - Branch-based changes, reviewable pull requests, attributable commits, required CI checks and protected `main`; substantial work must not bypass the review path through direct pushes.
  - CI must gate demo publication. Verify the exact deployed commit, service type, public URL and live configuration; a static fabricated-data demo is not the live society application. Never describe a Render demo as production hosting.
  - Default the application source repository to private unless the founder explicitly adopts a documented open-source strategy. Before changing visibility, inventory Pages/CI/Render dependencies and preserve required demo delivery. Scan the full reachable Git history and release artifacts for secrets and sensitive customer-specific information; remediate exposure and rotate any discovered secret. Making a repository private does not erase prior exposure, forks or clones.
  - Keep customer identifiers, addresses, real society records, OTPs, credentials, keys and secrets out of public source, demos, fixtures, prompts and git history. Publish only deliberately sanitised product, security and data-handling material.
  - Encryption keys and backup passphrases must have documented, tested recovery and at least one authorised backup custodian independent of the primary operator; do not store escrow material beside encrypted backups or in source control.
  - Never claim legal compliance, security certification or audit certification without independent evidence.
  - No paid APIs, paid infrastructure, real customer imports, production cutovers or external notifications without explicit owner approval.

## 11. Multi-AI engineering command centre

- **ChatGPT — Command Centre:** product direction, architecture coordination, task specs, integration decisions, quality gates and milestone tracking.
- **Gemini / Antigravity — Independent Engineering Partner:** repository analysis, adversarial reviews, bounded branch implementations and regression tests (within approved non-paid/authorised entitlements).
- **GitHub — source of truth:** isolated branches, draft/reviewed PRs, attributable commits and exact SHA verification.
- **Automated CI — repeatable verification:** `ci.yml` (secret check, tests, demo build & audit) and `demo-pages.yml` (static sample-data demo). Passing CI proves only the checks executed, never universal security.
- **Render — controlled demo delivery:** verify exact commit and live config after deployment; do not deploy unreviewed changes.
- **Human owner — final authority:** approves merges to `main`, production releases, paid services, real customer data and external communications.

AI-generated code is untrusted until independently reviewed and tested.

## 12. Founder-led governance, AI-assisted engineering & quality charter

ClearBlock must be built with the speed and leverage of AI, but governed with the care expected of a system that handles residents, money, records and society decisions. The founder should lead the business without being forced to become a software project manager.

### 12.1 Clear ownership

- **Founder / Product Owner:** Owns the product vision, customer problem, business priorities, affordability, pilot relationships and final business approvals. The founder is not expected to review code line by line; decisions must be presented in plain language with evidence and consequences.
- **ChatGPT — Command Centre:** Coordinates product strategy, architecture, task prioritisation, acceptance criteria, cross-agent integration, independent challenge, quality tracking and release recommendations. It must distinguish verified facts from assumptions and must never claim work is complete without evidence.
- **Gemini / Antigravity — Engineering Partner:** Performs repository investigation, implementation, debugging, test creation and independent technical challenge on isolated branches or pull requests. Its own implementation report is not a substitute for independent verification.
- **GitHub — Source of Truth:** Holds versioned requirements, code, decisions, pull requests, review comments and attributable commit history. Protect `main`, require relevant CI checks, and route substantial work through reviewable PRs; direct pushes must not bypass review.
- **CI and test automation — Repeatable Evidence:** Run the checks defined for each change and make successful required checks a prerequisite for merge and demo publication. A green pipeline proves only the checks actually executed; it does not prove universal security, accounting correctness or production readiness.
- **Qualified human specialists:** Society CA/accountant, advocate, security professional or other domain expert reviews matters requiring professional judgement. AI output is preparation, not professional sign-off.

### 12.2 Human authority and separation of duties

- No AI agent may approve its own consequential work, approve its own pull request for release, or bypass application permissions, maker-checker controls or society approvals.
- The founder explicitly approves merges to `main`, production releases, paid services, real customer-data imports or migrations, payments and external notifications.
- Financial policy, statutory interpretation, legal claims, privacy decisions and security-risk acceptance must be escalated to the appropriate accountable human; do not silently convert an unresolved question into code.
- Keep implementation, review and release evidence linked to exact commit SHAs. Where practical, use a different agent or human reviewer from the implementer for high-risk changes.

### 12.3 Founder-friendly decision brief

Every material technical issue or proposed change must be explained without assuming software expertise. Use this compact format:

1. **What happened / what is proposed?**
2. **Why does it matter?**
3. **Customer or society impact:** who could be affected and how?
4. **If ignored:** realistic consequence and urgency.
5. **Recommended action:** options and trade-offs, including cost and delivery impact where known.
6. **Evidence:** affected workflow, test/review result, exact PR or commit, and any remaining uncertainty.
7. **Founder decision:** whether approval is required, what exactly is being approved, and what remains outside that approval.

Do not bury a business decision inside technical language. If no founder decision is needed, say so.

### 12.4 Founder control tower — one-screen operating view

Milestone reports and the eventual product control plane should present a concise, decision-oriented dashboard. It should show:

| Area | Founder-facing signal |
|---|---|
| Overall delivery | Green / Amber / Red, milestone, completed evidence and next outcome |
| Customer value | Pilot workflows usable, user feedback, measured friction and unresolved needs |
| Security & privacy | Open critical/high findings, data-boundary decisions, backup/restore evidence |
| Financial integrity | Reconciliation status, approval controls, unexplained variances and CA review |
| Product quality | Test results, regression status, device/UAT findings and known defects |
| AI partner health | Which agent did what, independent reviewer, evidence quality and unresolved disagreements |
| Release safety | Exact candidate SHA, CI result, human approvals, rollback readiness and live/deployed status |
| Founder decisions | Only decisions genuinely requiring the founder, with deadline and consequence |

**Status definitions:** Green = evidence supports the stated gate; Amber = incomplete evidence, contained risk or a decision pending; Red = material blocker, unsafe condition or failed gate. Never use colour to disguise uncertainty. Every status must link to its evidence and owner.

### 12.5 Non-negotiable quality gates

A release candidate must pass the gates relevant to its scope; high-risk changes require all applicable gates below:

1. **Security and privacy:** role, tenant and flat boundaries; authentication/session handling; secret and personal-data hygiene; abuse cases; dependency and deployment configuration review.
2. **Financial integrity:** precision-safe calculations, immutable/auditable records where required, maker-checker separation, reversal controls and reconciliation with zero unexplained variance at the approved cutoff.
3. **Workflow correctness:** end-to-end tests for the real user journey, including failure, retry, duplicate, cancellation and recovery paths—not just isolated happy-path functions.
4. **Usability and accessibility:** Marathi and English, phone and desktop, readable language, keyboard/touch operation, helpful errors and role-based user acceptance testing.
5. **Reliability and recovery:** backup integrity, isolated restore drill, migration rehearsal, idempotency, observability and a tested rollback/recovery procedure.
6. **AI trust (when enabled):** source-grounded answers, permission checks enforced by the server, prompt-injection resistance, bounded tools, explicit confirmation for consequential actions, evaluation sets and a safe non-AI fallback.
7. **Release integrity:** reviewed diff, passing relevant CI, exact SHA recorded, configuration checked, accountable human approval and post-release smoke test. A deployment is not complete until the deployed SHA and critical journeys are verified.

A passing test count is useful but is never, by itself, a release verdict. No known critical/high blocker may be waived silently; any exception requires a named human risk owner, documented rationale, mitigation and expiry.

### 12.6 Continuous improvement loop

Use the same disciplined loop for product, engineering and customer experience:

**Discover → Understand → Prioritise → Specify → Implement → Independently verify → Release with approval → Measure → Learn.**

Prioritise by customer harm avoided, trust gained, workflow value, frequency, delivery effort and operating cost—not by technical novelty or number of features. Prefer a small, complete, measurable workflow over a large collection of impressive but disconnected modules.

### 12.7 Working principles

- The founder should receive meaningful choices, not a stream of technical chores.
- Be ambitious about speed, but honest about estimates, evidence and remaining risk.
- Keep the deterministic product useful when AI is unavailable, disabled or not configured.
- Do not spend money, use paid APIs, alter real customer data, send external communications or deploy production changes without the required explicit approval.
- Record important decisions and update this charter when the operating model materially changes.

## 12.8 F10 — Member financial visibility policy (decision brief; proposed, not adopted)

**Status:** Open founder/product-owner decision. This section records a recommended product policy for discussion; it does not authorise implementation, change existing access, or make a legal determination.

### Verified current behaviour

The current member routes use a flat link (`users.flat_id`) to load the flat statement and receipts. The member statement includes bills, payment allocations, deposits and approved historical opening-balance records. The JSON member export also includes bills, payments, deposits and flat documents. The current route-level checks do not distinguish OWNER, CO_OWNER, TENANT and FAMILY for these financial views. The relationship field is used for notice audiences, not as a financial entitlement. The separate ownership register explicitly does not grant login or billing access automatically.

### Recommended policy

Use **explicit, verified, per-user financial entitlements**. Do not infer financial access solely from a role, a `flat_id`, a relationship label, possession of a phone number, or an unverified ownership-register entry.

1. **Verified owner / co-owner:** may receive read-only access to the full flat financial statement after the society office verifies the person's identity and entitlement against the society's accepted source records. The system should record who verified it, when, the evidence reference and the effective period.
2. **Tenant / occupant:** no automatic access to historical owner balances, deposits, refunds or the full flat ledger. The society may grant a narrower, time-bound view of current-period bills and/or payment information where operationally appropriate and authorised. A tenant's own payment must be identifiable before the product labels it as their personal payment.
3. **Family member / other resident:** no automatic financial access. A verified owner/co-owner or authorised society office bearer may request a scoped, time-limited delegation. Delegation must be explicit, revocable and auditable; it must not silently transfer ownership or membership rights.
4. **Committee and auditor accounts:** retain their separately defined role permissions and audit obligations. A committee role must not be treated as a member's personal entitlement to another flat's information.
5. **Member-facing dashboard, statement, receipt, export, downloads and future AI Companion:** enforce the same server-side entitlement policy. Hiding a link or changing the page is not an access control. Direct URLs and export endpoints must be tested too.

### Safe launch defaults

- No financial access until the user's entitlement is verified and an explicit access grant is active.
- Read-only access only; no member can alter bills, payment allocations, deposits or opening balances.
- No cross-flat lookup or inference. A user must never obtain another flat's information by changing an identifier.
- Every grant, change, revocation and sensitive financial read should have an appropriate audit trail without logging unnecessary financial details.
- On expiry or revocation, direct routes and exports must deny access immediately.
- Keep resident-facing service requests and general society notices separate from financial entitlements so a tenant or family member is not locked out of ordinary resident services.

### Implementation gates

Before changing the live policy, obtain founder approval of the business rule and have the pilot society validate it against its membership, tenancy and delegation practices. Then implement one central server-side entitlement service and apply it consistently to dashboard summaries, statements, receipt pages, exports, document/financial downloads and AI tools. Add positive and negative tests for every relationship and grant state, including expired/revoked grants, unverified records, direct URL access, exports and cross-flat identifier tampering. Review the policy with qualified Maharashtra cooperative-housing/legal stakeholders; software labels must not decide statutory membership or legal title.

**Founder decision required:** approve, amend or replace the proposed defaults before F10 is closed. Until then, keep the affected member-finance routes as an explicit release blocker; do not silently assume the current behaviour is the intended policy.
## 12.9 Society Simulation Lab (proposed quality capability)

Propose a deterministic, offline-first **Society Simulation Lab** to test ClearBlock as a living society operation rather than only as individual pages and functions. The Lab would use disposable synthetic society data, real application permission paths, controlled fault injection and evidence-producing assertions. It must never use pilot/production resident data, production credentials or real communication/payment providers.

The design, first scenario pack, invariants, staged delivery and safety boundaries are documented in [Society Simulation Lab](society-simulation-lab.md). This is a **design proposal only**; no runner, scenario DSL or simulation runtime is claimed to exist yet.

The first useful implementation should be a thin vertical slice for monthly billing, payment/reversal and backup/restore. Security-sensitive tenant/family finance scenarios remain blocked until F10 is explicitly approved; the test must not encode an assumed policy. A green simulation report will prove only the scenarios actually exercised and will not replace independent review or pilot UAT.


## 12.10 Core Trust Milestone — evidence before expansion (adopted operating policy)

**Decision:** Pause net-new feature/module expansion while the first-society core workflows and operating controls are being proven. This is a prioritisation control, not a cancellation of the product vision or a freeze on necessary defect fixes, security remediation, integration, documentation, accessibility work or narrowly scoped improvements that directly unblock the milestone.

### Priority order

1. **Repository and release hygiene:** confirm repository visibility is intentional; inspect reachable Git history and release artifacts for secrets and customer-identifying information; remediate exposure; protect `main`; require CI; ensure the static demo publishes only after its checks pass; reconcile the actual Render service/deploy history with the exact Git commit. Record the difference between the static sample-data demo and any future live application service.
2. **Core financial workflow proof:** use only an authorised, access-controlled copy of source registers and synthetic test data. Demonstrate import, source/control-total reconciliation, opening-balance review, billing, receipt entry/allocation, member statements, bank reconciliation and period close. Include corrections, reversals, duplicates, partial failures and audit evidence. Preserve source files and a separate pre-test copy. Have the society's CA review account mappings and accounting treatment. Never describe standalone journal-validation code as a live double-entry ledger.
3. **Backup and recovery proof:** prove encrypted backup, integrity verification, off-site retrieval where configured, independent key/passphrase recovery, and restore to a fresh isolated instance. Verify database, audit chain, vault/document decryptability, configuration, society identity and application health. Record exact code SHA, commands, outputs, journal/recovery state, measured RPO/RTO and reviewer. If no approved isolated environment exists, mark the gate BLOCKED; do not create paid infrastructure or use production data to manufacture evidence.
4. **Independent security assurance:** commission a qualified independent review before any second society's personal or financial data is onboarded. Track findings to verified remediation; automated tests and AI cross-review are useful evidence but are not a substitute for an external assessment.
5. **Resident workflow coherence:** prove the real complaint/request → office ownership and triage → work order → member-visible progress → evidence-backed closure and feedback journey, with server-side privacy and authorisation tests. Do not add notifications, payment execution or legal/SLA promises by implication.
6. **Pilot and commercial validation:** test the problem, positioning and proposed price with at least three society committees. Seek one supervised, paid pilot with written scope, customer data authority, CA/advocate involvement where relevant, acceptance criteria and support boundaries. Do not commit the estimated 1,530–2,330-hour self-service commercialisation programme until two or three societies have demonstrated willingness to pay through supervised pilots and repeatable demand is evidenced.

### Feature admission rule during the milestone

A proposed feature may proceed only when it is one of the following: (a) a security/privacy or data-integrity fix; (b) required to complete or verify an agreed core workflow; (c) required for accessibility, Marathi usability or pilot acceptance; or (d) a low-risk defect correction that does not expand product scope. Every exception must state the customer problem, why it cannot wait, acceptance evidence, risk and opportunity cost. Dashboards, radars, control towers and AI concepts must not be added merely to increase perceived completeness.

### Evidence and status rules

- Maintain a single milestone ledger with owner, exact branch/commit SHA, test/CI run, reviewer, artifact, result and next action for each gate.
- Use **PASS / FAIL / PARTIAL / NOT RUN / BLOCKED / NOT APPLICABLE**. A green UI indicator, passing unit suite, successful demo deployment, backup file or AI agent report is not equivalent to end-to-end proof.
- Never turn unknown or unreconciled values into zero, green or complete. Surface exceptions and uncertainty to the founder and society reviewer.
- Keep synthetic simulation, controlled-copy rehearsal, pilot UAT and production evidence distinctly labelled; evidence from one category cannot silently stand in for another.
- No live society data, paid infrastructure, production cutover, external communication or second-society onboarding without the relevant explicit approvals and release gates.

### Exit condition

Resume broader feature expansion only after the founder reviews an evidence-backed Core Trust report and explicitly changes this priority. Passing CI alone, completing a dashboard, or reaching a target feature count does not exit the milestone.

## 12.11 Public-source exposure, operational resilience & market proof

This addendum converts the repository-visibility, key-custody, bus-factor and competitor findings into explicit operating controls. It supplements (and does not weaken) the Core Trust Milestone in §12.10.

### Repository visibility and historical exposure

- Repository visibility is a deliberate risk decision, not a convenience setting. Before onboarding any real society data or publishing implementation details, the founder must approve the intended visibility and document the rationale.
- Default posture for the operational application source is **private** unless a documented business reason and risk review justify public visibility. A public fabricated-data demo may remain separately publishable without exposing the operational source repository.
- Before changing visibility, map dependencies such as GitHub Pages, Render auto-deploy, CI tokens, external collaborators, forks and public links. Do not break the demo or silently change the release process.
- Scan the full reachable Git history, tags, branches, workflow artifacts and deployment logs for credentials, tokens, encryption material, personal data, customer-identifying configuration and internal-only operational details. A clean current-tree scan is insufficient.
- If a secret or sensitive value was exposed, treat it as compromised: revoke/rotate it, assess access and logs, remove it from active history where appropriate, and document residual copies/forks. Rewriting history does not guarantee that previously cloned copies disappear.
- Remove customer-identifying values from public source and generated artifacts. Use synthetic fixtures and reserved sample identities in demos. Never commit live resident records, production backups, real keys, OTPs or credentials.
- Treat seed scripts, test fixtures, screenshots, example documents, logs and sample exports as public data surfaces too. Never embed actual committee/member/vendor names or source-image-derived records in tracked code merely because a demo build skips importing them. Any optional real-record import must read from an explicitly supplied private file outside the repository, validate its schema, and keep the resulting records out of public artifacts. Removing data from the current tree does not remediate reachable Git history, forks, clones or cached copies.

### Branch protection and deployment truth

- Protect `main` with required relevant CI checks, review requirements and restrictions on direct pushes/force pushes where the GitHub plan and repository controls permit. Verify the actual ruleset/branch-protection state; do not infer protection from a green PR.
- Substantial work must enter through reviewable pull requests. Keep implementation and independent review attributable; AI cross-review is supporting evidence, not a substitute for accountable human review.
- The static fabricated-data demo and the future live application are separate deployment products. Every status report and customer conversation must identify the service type, URL, exact deployed commit, deployment time and whether a backend/persistent data store exists.
- Investigate and record every unexplained gap between the repository's latest intended release commit and the commit actually deployed. Do not assume a push triggered a deploy. Check service configuration, auto-deploy policy, ignored paths, failed/cancelled jobs and deploy history.
- Demo publication must be gated by the relevant CI and public-demo safety audit. A successful static demo deploy proves neither live application hosting nor production readiness.

### Key custody and continuity

- Encryption master keys, backup passphrases, recovery codes and other irreplaceable recovery material must not exist only in the founder's memory or sole account.
- Establish at least one separately authorised backup custodian using an approved secure storage/recovery method. Apply least privilege, record custody and access procedures, and avoid placing secrets in the repository, tickets, chat transcripts or ordinary runbooks.
- Prove recoverability through a controlled key-retrieval and isolated restore exercise. Merely recording that a key was generated or that a custodian was nominated is not proof.
- Document a second-person operational continuity path for deployment, incident response, backup retrieval and restore. The backup operator must be able to follow the runbook without relying on undocumented founder knowledge.
- Do not create paid infrastructure or transfer secrets to another person/service without the required explicit approval. Record the decision and any remaining single-person dependency as a visible risk.

### Market evidence and restrained positioning

- Treat competitor feature lists, customer counts, pricing, language support and market-size figures as dated vendor claims until independently verified. Record source, date, geography, product tier and whether the claim was independently tested.
- Before a Pune/PCMC launch decision, conduct a focused local competitor and substitute review: society accountants, Tally-based CHS packages, CA-led workflows, ADDA, Mygate, NoBrokerHood and relevant regional providers. A broad national scan is not proof that local competition is absent.
- Validate willingness to pay with at least three independent society committees and seek supervised paid-pilot commitments before funding the major self-service programme. Record objections, incumbent alternatives, buying authority, renewal price, implementation effort and the specific job the customer will pay to solve.
- Position around the workflow that has actually been proven. Do not claim a production double-entry ledger, auditor endorsement, audit readiness, statutory compliance, zero-defect operation, security certification or AI capability unless the relevant implementation and independent evidence exist.
- Customer-owned data, key control, portability and traceability are strategic hypotheses to validate in pilot operation—not defensible differentiators merely because they appear in product copy. Demonstrate them in contracts, architecture, exports, restore drills and customer experience.

### Evidence required to close this addendum

Record, with exact evidence and an accountable owner: (1) approved repository visibility decision and completed historical exposure scan/remediation; (2) verified `main` protection and CI-gated demo release; (3) current Render service inventory and exact deployed SHA reconciliation; (4) tested independent key recovery and restore; (5) named operational backup owner and continuity runbook; and (6) dated Pune/PCMC competitor and pricing validation. Use PASS / PARTIAL / NOT RUN / BLOCKED; absence of evidence is not PASS.

### Current public-exposure evidence register — 24 December 2026

| Control / observation | Evidence | Status |
|---|---|---|
| Repository visibility | GitHub repository metadata reports `public`. | **CONFIRMED EXPOSURE** |
| Public resource identifiers | The public GitHub repository slug and Render static-site name/URL also carry the customer-specific society label. Renaming them requires coordinated Pages, Render, GitHub links and integration review; no rename has been performed. | **CONFIRMED EXPOSURE; TRANSITION PLAN REQUIRED** |
| Branch surface | Paginated branch search returned 201 branch refs (100 + 100 + 1). No bulk deletion or ref mutation performed. | **INVENTORIED; CONTENT SCAN NOT RUN** |
| Main protection | Prior repository settings audit confirmed `main` is unprotected and required status checks are off. | **FAIL** |
| Current source identity | On `main` at `85373e2388e75b22d475f34ddfade885c5a7aae5`, `config/society.json` and `README.md` still contain customer-identifying society identity/location. | **CONFIRMED EXPOSURE** |
| Committee roster history | Commit `16926333abb30e5a84e1a531e8f7b12e029ef509` added source-transcribed committee roster records to `scripts/seed.js`; compare confirms this commit is an ancestor of current `main`. PR #198 removes the records from the current seed source but does not erase history. | **CONFIRMED HISTORICAL EXPOSURE; FORWARD FIX IN REVIEW** |
| GitHub Pages | Workflow run `51492445488` completed build and deploy from `main` SHA `85373e2388e75b22d475f34ddfade885c5a7aae5`; artifact `17729738499` (`github-pages`, 401,700 bytes) was downloaded and inspected (433 files). The customer society name occurs 887 times across 427 files; the locality/district string occurs 16 times across 16 receipt pages. The 15 known committee-roster names from the historical seed were not found in the artifact. Contact-pattern scan found three email occurrences using only reserved example domains and two seeded demo phone-number candidates; no PAN/GSTIN pattern matches. This is a targeted artifact scan, not a complete PII classifier. | **CONFIRMED CUSTOMER IDENTITY IN PUBLIC ARTIFACT; SYNTHETIC CONTACT DATA OBSERVED; BROADER SCAN PARTIAL** |
| Render | Workspace inventory shows one public static demo site and no live application web service. The site tracks `main` with `autoDeploy=yes` / commit trigger, but its latest live deploy is commit `1e46a69e2178b284fb51b7e6a0d704dc2237d7d2`, recorded with trigger `api`; current main is `85373e2388e75b22d475f34ddfade885c5a7aae5`, two commits ahead. | **PARTIAL; DEPLOYMENT RECONCILIATION OPEN** |
| Full reachable-history scan | No complete all-refs Git history secret/PII scan has been executed. Current-tree CI checks do not satisfy this requirement. | **NOT RUN** |
| Public copies / forks / caches | No complete inventory of forks, clones, caches or third-party mirrors has been established. | **NOT RUN** |
| Coordinated privacy remediation | PRs #197 and #198 are draft/unmerged. No Pages/Render republish, repository visibility change or history rewrite has been performed. | **BLOCKED ON REVIEW AND EXPLICIT FOUNDER APPROVAL** |

The current public source and the Pages deployment must be treated as exposed until the source fixes are reviewed, merged with approval, and a coordinated publication/removal plan is executed. A successful build or output-link audit is not proof that no customer identity was included.


## 12.12 Private engineering source and public demo separation

The approved architectural direction is to separate ClearBlock's private engineering source from its public synthetic-only demo artifact. The proposed cutover is documented in [ClearBlock — Private Source and Public Demo Cutover Plan](CLEARBLOCK-PRIVATE-SOURCE-AND-PUBLIC-DEMO-CUTOVER.md).

The plan proposes:
- a clean, private engineering repository created from a reviewed sanitized snapshot, without importing exposed legacy history;
- a separate public artifact-only repository containing generated static sample pages, never application source, tests, migrations, private config or customer records;
- Pages/Render serving the same approved artifact, with exact SHA and file-manifest parity;
- controlled legacy-repository containment after the new source and demo are verified.

This is a proposed architecture and operating plan, not an execution approval. Existing Pages/Render publication paths can deploy from legacy main; therefore no PR should be merged to legacy main until both publication paths are frozen and the freeze is verified. The current public artifact remains exposed until an approved replacement or retirement is completed.

No repository creation, visibility change, rename, branch protection change, merge, history rewrite, deployment, URL switch, DNS change or paid infrastructure is authorised by this section. All cutover gates begin NOT RUN and must be evidenced before a founder go/no-go decision.

## 12.13 Public exposure follow-up — 24 December 2026

The 2026-12-24 follow-up independently rechecked the source repository and Render publication configuration.

### Newly verified
- GitHub branch enumeration returned **201 branch refs** across three non-empty pages (100 + 100 + 1); a fourth request returned no branches and no continuation cursor. This verifies the branch inventory count at the time of this check, not the contents of those branches.
- The repository remains **public**. The current branch inventory is therefore externally readable.
- The Render static demo remains connected to this same repository, tracks `main`, and has `autoDeploy=yes` with commit-triggered auto-deploy. Its build still publishes `demo-site`. Publication has **not** been frozen.
- The latest Render deploy record available in this check remains the API-triggered deployment of commit `1e46a69e2178b284fb51b7e6a0d704dc2237d7d2`; this is deployment-history evidence only and does not establish why auto-deploy did not run for later commits.
- PRs #182, #197 and #198 remain open, draft and unmerged. Their source/policy changes are not live on `main`.

### Explicitly not completed
- A full mirror clone could not be obtained from the available execution environment because outbound DNS resolution for GitHub was unavailable. No Git bundle or equivalent complete object database was obtained.
- Consequently, **no complete all-ref content scan or full reachable-history scan has been performed** in this follow-up. The 201-ref inventory must not be described as a 201-branch content scan.
- No comprehensive scan of tags, PR refs, forks, clones, caches, releases, Pages artifacts or all historical objects was completed in this follow-up.
- No credentials or customer records are declared clean on the basis of this incomplete work.

### Required next step
Obtain an owner-authorised Git mirror or bundle in an environment with GitHub access, preserve its hash and acquisition metadata, enumerate every ref (including tags and PR refs where accessible), then run documented secret and customer-data scans over every reachable object and relevant binary/artifact surface. Record tool versions, rulesets, exclusions, findings and redacted evidence. If complete acquisition cannot be obtained, keep the all-ref gate NOT RUN and the cutover NO-GO.

### Publication decision
The verified Render auto-deploy setting is a concrete blocker. Before any merge to legacy `main`, the owner must approve a coordinated freeze of Render and GitHub Pages publication, and the freeze must be independently verified. This follow-up does not change hosting settings, repository visibility, branch protection, PR state, deployment state or source history.


### CI and narrow source-review follow-up — 24 December 2026

After the v1.8 audit note was committed, exact-head CI was rechecked:

- Policy/cutover PR #182 head `65ca519c90def09f430ea2830550d6fdcaf7e484`: push run `51601266912` and PR run `51601271173` both completed successfully.
- Public-demo isolation PR #197 head `8ebb3d1d78f37516f7d0b9407adbd3a96092a2fe`: push run `51597673059` and PR run `51597681475` both completed successfully.
- Private committee-roster PR #198 head `61c612c747f3ae48e9a871d1149399709a2cd934`: push run `51593956195` and PR run `51593962926` both completed successfully.

A narrow source review of the changed files in #197 and #198 found the expected fail-closed public demo config guard, synthetic config, removal of the embedded roster, and optional external-file loader with repository-path rejection and field validation. No blocking defect was identified within that narrow diff review. This is not a full security audit, does not scan other branches/history, and does not establish that all public artifacts are clean.

All three PRs remain draft and unmerged. Green CI does not authorise merge or publication. The Render/Pages publication freeze and complete all-ref history scan remain outstanding; cutover remains NO-GO.

## 12.14 Restore transaction safety, migration sequencing & resident request history — 24 December 2026

This addendum records branch-level engineering evidence from the 24 December integration review. It updates the operating policy and status register only; it does not change `main`, authorise a merge, or establish production readiness.

### Restore transaction and recovery controls

- Restore/recovery must run under one society-scoped process lock. The lock binds the physical data and configuration directories (including device/inode identity where supported) and must be revalidated at restore/recovery boundaries.
- The journal must be a direct, validated JSON child of the private `.restore-transactions` directory under the locked society data root. Reject traversal, out-of-root paths, symlinked or substituted directories, malformed or cross-society journals, unexpected directory entries and ambiguous multiple active transactions.
- Startup and restore CLI must acquire the lock and resolve one unambiguous active transaction before loading mutable society configuration or opening the application database.
- Before the durable `COMMITTED` point, recovery rolls components back in reverse order using recorded fingerprints and physical path state. After `COMMITTED`, recovery only resumes cleanup; it must never roll back a committed restore.
- If the initial journal save fails after a possible rename, candidate/rollback artifacts may be deleted only when journal absence is positively established. If a valid journal may have been installed or ownership is uncertain, preserve referenced candidates and fail closed.
- Exact-head CI and source review are necessary but are not a deployment-filesystem restore drill. Node's path-based filesystem APIs retain a documented same-UID directory-swap race window; Windows owner/mode semantics also differ and must not be described as equivalent to POSIX private-directory checks.

### Restore branch evidence and remaining proof

| PR | Exact branch head / CI evidence | Current status |
|---|---|---|
| #191 — journal path confinement | Head `190db917be2162c23080d76f6e8a6a4c1a28f57c`; push `51555515516` and PR `51555629484` passed. | Draft, unmerged; source-level review found no new blocker in the scoped path-confinement diff. |
| #192 — failure-atomic restore integration | Head `5845df2f40425fa11c091f8006235508ba226e4d`; push `51576061569` and PR `51576069366` each passed 349 tests, 0 failed, 0 skipped. | Draft, unmerged; source review found no new blocker in the reviewed transaction/journal/lock paths. Controlled deployment-filesystem drill remains NOT RUN. |

Before any restore release decision, perform a controlled drill only in an approved isolated staging environment with synthetic data. Record OS, Node version, canonical data/config roots, mount points and device IDs; verify a synthetic backup and independent pre-drill copy; exercise success, pre-commit crash/rollback, post-commit cleanup and any separate-filesystem path; verify SQLite integrity, audit-chain head, vault inventory/hashes, configuration hashes and unrelated-file preservation; and prove cleanup leaves no unintended journal, candidate, WAL/SHM or temporary artifacts. Capture commands, outputs, fingerprints and final state. If no isolated environment already exists, leave the gate NOT RUN; do not create paid infrastructure or use live society data to manufacture a PASS.

### Schema sequencing and resident request history

- Schema versions are a shared integration sequence, not branch-local namespaces. Two independent branches must never both claim v47 and then be merged unchanged. Reconcile to unique monotonic versions on one forward-only integration branch and test the combined upgrade from the prior supported schema plus repeat migration/startup idempotency.
- PR #179 reserves schema v47 for the document uploader-relationship snapshot. PR #196 carries the resident request event history as schema v48 on top of that v47 security base. Its combined regression recreates a v46-shaped database, verifies v47 backfill and v48 event creation, and repeats migration to verify idempotency.
- PR #196 is the forward-only integration branch for the resident timeline; PR #195 is the earlier conflicting implementation branch and must not be integrated independently. PR #196 being mergeable against its security-v47 base does not make it independently mergeable to `main` or remove its dependency on PRs #178/#179.
- The timeline records request receipt, owner assignment/reassignment, member-visible progress, linked work-order creation/status changes and request resolution. Event writes must share the same transaction as the corresponding state change; stale state must be re-read inside the transaction and guarded by affected-row checks or compare-and-set updates.
- Resident reads and exports must join events through the authenticated request owner and expose only the explicit member-safe projection. Do not expose actor identity, audit payloads, internal work-order descriptions, vendors, estimated costs, staff-only closure notes or unrelated residents' records. Office views may show actor context but must not serialize raw audit/work-order records into the resident projection.
- Keep the legacy `progress_note` readable without fabricating historical events. A retained legacy note must be displayed before newer event history and must not be presented as a newly recorded event. Work-order completion does not automatically resolve a member request or imply member satisfaction.

### Resident timeline exact-head evidence

- PR #196 head `ebd15918387455a6ac5c37b15ce06727d5a030c4` is a draft integration branch based on PR #179's security-v47 head. Push workflow `51610280152` and pull-request workflow `51610286177` each passed **282 tests, 0 failed, 0 skipped**. Both built the public sample-data demo and passed the audit of 428 HTML pages and 37,034 local links/assets; tracked-secrets/data checks passed.
- The integration review checked authenticated ownership joins, the resident field allowlist, export scoping, office projection, append-only storage, atomic state/event writes and stale-state protection. Two UI issues were corrected: the read-only auditor's resolution button is hidden consistently with the server permission, and legacy progress notes remain visible before newer events. This is source review plus CI, not a security certification or real-device accessibility test.
- Real-device validation at narrow mobile widths, enlarged text/zoom, keyboard and screen-reader use remains NOT RUN. Complete it before removing the draft gate.

### Release decision and authority

- PRs #178/#179 remain upstream security dependencies for PR #196; PRs #191/#192 remain a separate restore stack. Keep all relevant PRs draft until their own independent review, stack reconciliation and applicable environment tests are complete.
- A successful CI run proves only the checks executed. It does not prove production filesystem behaviour, complete privacy, accounting correctness, statutory compliance, security certification or customer acceptance.
- The repository's Render inventory currently identifies a public static demo and no live application web service. Until a real application host and its data/config filesystem are selected and verified, no deployment-filesystem restore drill can be marked PASS and no live application hosting claim may be made.
- Do not merge, deploy, change production data, create paid staging, send external notifications or perform a repository/hosting cutover without the required explicit founder approval. Preserve exact candidate SHAs, CI run IDs, review findings, rollback readiness and the deployed SHA in every release decision.

## 13. Maintenance & change history

Consult this document before material product decisions; update it whenever validated capabilities, pilot scope, positioning or trust boundaries change. Keep the change history below intact.

- **v1.0 — 24 December 2026:** Established the master vision, with AI Society Operations Partner capability explicitly elevated as a defining product pillar; captured current foundation, product philosophy, delivery ambition and safety commitments.
- **v1.1 — 24 December 2026:** Added the ChatGPT Command Centre + Gemini Independent Engineering Partner operating model, GitHub/CI/Render collaboration controls and human approval boundaries.
- **v1.2 — 24 December 2026:** Added explicit reality and capability status register (single-society SQLite, no LLM runtime today, standalone `accounting-core.js`, open `F10` policy, draft hardening PRs #178–#181, 0 production societies); repositioned around Marathi-first evidence-led operations and handover for 30–200 flat Maharashtra CHS (Pune/PCMC wedge); separated 3–4 week Pilot v1 from 1,530–2,330 h SaaS roadmap with pilot exit gates; added vendor-claim-qualified Mygate/NoBrokerHood/ADDA table; added proposed pilot KPIs and `ADVANCED_NAV` simplification mandate.
- **v1.2 governance addendum — 24 December 2026:** Added founder-led decision rights, multi-agent responsibility boundaries, plain-language decision briefs, a Green/Amber/Red founder control tower, risk-based release gates and a continuous improvement loop.
- **v1.3 — 24 December 2026:** Adopted the Core Trust Milestone and temporary feature-admission rule; strengthened pilot exit evidence for financial-register reconciliation, end-to-end billing/receipt/statement/bank close, independent key custody and isolated restore, independent security review and customer acceptance; formalised repository privacy/history scanning, protected-main and CI-gated demo publication, exact Render deployment verification, restrained public claims and paid-pilot validation before major self-service investment.
- **v1.4 — 24 December 2026:** Added explicit controls for public-source exposure and historical secret/customer-data scanning; branch protection and review visibility; exact demo-versus-live deployment and skipped-deploy reconciliation; independent key custody and second-person continuity; and dated Pune/PCMC competitor, substitute and willingness-to-pay validation. These controls supplement the adopted Core Trust Milestone and do not authorise production changes or paid infrastructure.
- **v1.5 — 24 December 2026:** Clarified that seed scripts, test fixtures, screenshots, example documents, logs and sample exports are public data surfaces; prohibited embedding actual committee/member/vendor records even when demo generation skips them; and required optional real-record imports to use validated private files outside the repository.
- **v1.6 — 24 December 2026:** Added a dated public-exposure evidence register. Recorded the 201-branch inventory, confirmed historical committee-roster reachability, and inspected the deployed Pages artifact, which contains repeated customer society identity. Explicitly separated verified current-tree remediation from unperformed all-refs scanning, fork/clone/cache inventory and controlled republishing.
- **v1.7 — 24 December 2026:** Added the proposed private-engineering-source/public-artifact-only-demo architecture and linked the phased cutover plan. Explicitly requires a verified publication freeze before any legacy-main merge, a clean private source snapshot without exposed history, exact artifact/host parity and separate founder approvals for consequential cutover actions.
- **v1.8 — 24 December 2026:** Added a follow-up exposure register confirming the 201-branch inventory and the still-enabled Render auto-deploy path. Explicitly records that a complete mirror could not be acquired from the available environment, so all-ref content/history scanning remains NOT RUN and cutover remains NO-GO.
- **v1.9 — 24 December 2026:** Added restore journal confinement, failure-atomic recovery and deployment-filesystem drill controls; documented the PR #191/#192 restore stack and its uncompleted staging proof; formalised schema v47/v48 sequencing; recorded PR #196 resident request timeline integration and exact-head CI; and made legacy-note, auditor-UI and real-device accessibility gates explicit. No merge, deployment or production operation was authorised.
- **F10 decision brief — 24 December 2026:** Recorded the verified member-finance access gap and a proposed explicit, verified, per-user entitlement model. Marked as a founder decision, not an adopted policy or implementation authorisation.
- **Society Simulation Lab proposal — 24 December 2026:** Added a design for an offline-first synthetic-society test harness, critical operational scenarios, financial/privacy/evidence/recovery invariants and staged implementation. Design only; no runner implemented.

---

**The north star:** Set a new benchmark for how cooperative housing societies operate—with clarity, evidence, accountability, Marathi-first accessibility, affordability and honest engineering at the centre.
