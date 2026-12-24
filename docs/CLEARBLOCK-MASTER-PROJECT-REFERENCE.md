# ClearBlock A-to-Z — Master Project Reference

**Document status:** Living master reference  
**Version:** 1.2  
**Updated:** 24 December 2026  
**Product:** ClearBlock A-to-Z *(Nirmman Aura HSMS is the first-society deployment configuration)*  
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

1. **Security & privacy:** Independent review and merge of stacked hardening PRs (`#178`–`#181`); `scripts/preflight.js` passing on the target host with zero blockers.
2. **Data-boundary policy (`F10`):** Written, implemented decision on tenant/family financial visibility across HTML routes and exports.
3. **Opening-balance & billing-to-bank integrity:** Reconciled opening-balance schedule with zero unexplained variance; end-to-end monthly bill → receipt → voucher → bank-line match test passed and reviewed with the society's CA.
4. **Backup & restore drill:** Encrypted backup uploaded to private off-site S3-compatible storage, retrieved and restored in an isolated environment with integrity verification recorded.
5. **Notification verification:** Approved real-message delivery test for the active channel (and explicit disclosure if SMS/WhatsApp is out of pilot scope).
6. **Role-based UAT (Marathi + English):** Non-technical committee, resident and (if enabled) gate users complete core workflows on phone and desktop.
7. **Rules & legal disclaimers:** `config/rules.json` reviewed by society CA/advocate; clear non-certification disclaimers retained.
8. **Support & rollback readiness:** Named founder support owner, response window, escalation path and verified rollback/restore runbook.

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
- **Commercial model:** Prefer customer-owned hosting or transparent pass-through managed hosting; disclose software, hosting, storage, messaging and gateway fees separately.
- **Execution & safety:**
  - Branch-based changes, reviewable diffs, CI checks and verified deployment SHAs before declaring anything live.
  - Never put real society data, OTPs, credentials or secrets in demos, fixtures, prompts or git.
  - Never claim legal compliance, security certification or audit certification without independent evidence.
  - No paid APIs, paid infrastructure, real customer imports or external notifications without explicit owner approval.

## 11. Multi-AI engineering command centre

- **ChatGPT — Command Centre:** product direction, architecture coordination, task specs, integration decisions, quality gates and milestone tracking.
- **Gemini / Antigravity — Independent Engineering Partner:** repository analysis, adversarial reviews, bounded branch implementations and regression tests (within approved non-paid/authorised entitlements).
- **GitHub — source of truth:** isolated branches, draft/reviewed PRs, attributable commits and exact SHA verification.
- **Automated CI — repeatable verification:** `ci.yml` (secret check, tests, demo build & audit) and `demo-pages.yml` (static sample-data demo). Passing CI proves only the checks executed, never universal security.
- **Render — controlled demo delivery:** verify exact commit and live config after deployment; do not deploy unreviewed changes.
- **Human owner — final authority:** approves merges to `main`, production releases, paid services, real customer data and external communications.

AI-generated code is untrusted until independently reviewed and tested.

## 12. Maintenance & change history

Consult this document before material product decisions; update it whenever validated capabilities, pilot scope, positioning or trust boundaries change. Keep the change history below intact.

- **v1.0 — 24 December 2026:** Established the master vision, with AI Society Operations Partner capability explicitly elevated as a defining product pillar; captured current foundation, product philosophy, delivery ambition and safety commitments.
- **v1.1 — 24 December 2026:** Added the ChatGPT Command Centre + Gemini Independent Engineering Partner operating model, GitHub/CI/Render collaboration controls and human approval boundaries.
- **v1.2 — 24 December 2026:** Added explicit reality and capability status register (single-society SQLite, no LLM runtime today, standalone `accounting-core.js`, open `F10` policy, draft hardening PRs #178–#181, 0 production societies); repositioned around Marathi-first evidence-led operations and handover for 30–200 flat Maharashtra CHS (Pune/PCMC wedge); separated 3–4 week Pilot v1 from 1,530–2,330 h SaaS roadmap with pilot exit gates; added vendor-claim-qualified Mygate/NoBrokerHood/ADDA table; added proposed pilot KPIs and `ADVANCED_NAV` simplification mandate.

---

**The north star:** Set a new benchmark for how cooperative housing societies operate—with clarity, evidence, accountability, Marathi-first accessibility, affordability and honest engineering at the centre.
