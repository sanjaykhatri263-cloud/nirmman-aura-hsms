# ClearBlock self-service growth and quality programme

**Product:** ClearBlock A-to-Z  
**Positioning:** Society Accountability & Operations Platform  
**Promise:** Clear records. Confident decisions.  
**Operating goal:** Online-first sales, self-service onboarding and migration, minimal routine support, and a one-person founder operating model.

This is a product and delivery plan, not a claim that the current release already provides self-service SaaS, zero-touch migration, multi-tenancy or production certification.

> **Scope reconciliation (24 December 2026):** The **1,530–2,330 AI-assisted hour** plan below applies to the **full self-service SaaS programme**, not the **3–4 week founder-assisted Pilot v1** defined in [`docs/CLEARBLOCK-MASTER-PROJECT-REFERENCE.md`](./CLEARBLOCK-MASTER-PROJECT-REFERENCE.md) v1.2. In the current codebase on `main`, `src/migration.js` implements CSV staging/preview/apply/rollback for four registers (`FLATS`, inactive `MEMBERS`, `VENDORS`, `ASSETS`); XLSX intake and historical bills, receipts, deposits and opening-balance migrations remain planned.

## 1. Strategic operating model

Build for a founder-led software business, not a bespoke implementation consultancy.

### Customer journey
1. Discover the product through a clear website, transparent plans, interactive static demo and short role-based walkthroughs.
2. Select a plan and complete a self-service eligibility/setup wizard.
3. Create a private society workspace using an isolated deployment and society-owned data store.
4. Download migration templates or upload supported exports.
5. Run a private staging import; validate, map, preview and reconcile before any live activation.
6. Invite role owners and residents using controlled, rate-limited invitations.
7. Complete guided role-based setup and acceptance checks.
8. Activate only after an authorised society sign-off and a verified backup.
9. Use in-product Mentor, help centre, status page and diagnostics for routine support.
10. Escalate only exceptions to the founder/operator.

### Non-negotiable principles
- No customer data in the public demo, test fixtures, analytics or support screenshots unless specifically authorised and minimised.
- No destructive import into a live workspace. Every import begins as a dry run in staging.
- Every import produces a manifest, validation report, reconciliation report and rollback/restore point.
- Society data ownership and portable export are product features.
- No shared tenant database until isolation is independently designed and tested. The current one-process/one-society architecture is not multi-tenant SaaS.
- Do not promise zero support, zero defects, legal compliance or audit certification.
- Do not require the founder to handle each society's routine setup, training or data cleaning.

## 2. Product architecture decision

### Recommended first commercial architecture: isolated society workspaces
The current app is documented as one Node.js application per society database. Preserve this boundary for the first paid release.

Offer two deployment paths:
- **Customer-hosted / bring-your-own-hosting:** a guided installer or Docker package runs in a society-controlled environment. Customer owns hosting, domain, storage and provider accounts.
- **Optional managed workspace:** a repeatable deployment template provisions one isolated app and database/storage boundary per society, with hosting billed transparently to that customer or included in a costed subscription.

The founder should not subsidise unlimited hosting. Avoid a central shared database or cross-customer admin console until tenant isolation, support access, backups, deletion, monitoring and incident response have been independently reviewed.

### Future platform control plane
A later control plane may manage subscription state, deployment health, version, quotas and support diagnostics. It must not silently grant access to society financial or resident records. Support access must be time-bound, explicitly authorised by the society, scoped, audited and revocable.

## 3. Self-installation experience

Create a guided setup wizard with a progress checklist and a resumable setup state.

1. **Create society identity:** legal name, display name, address, registration metadata, wings/blocks, unit count, financial year and timezone.
2. **Choose deployment:** customer-hosted or managed; show who pays for hosting, storage, messaging and payment gateway charges.
3. **Create recovery material:** generate master key and backup passphrase; provide downloadable one-time recovery instructions; require two independent custodian acknowledgements. Never send secrets to ClearBlock support.
4. **Create first administrator:** verified email/mobile, MFA/OTP controls, named deputy and maker-checker separation.
5. **Configure roles:** plain-language role descriptions, least privilege and role preview.
6. **Configure language and accessibility:** Marathi default for Maharashtra deployment, English switch, text size and optional audio guidance.
7. **Import or start fresh:** downloadable templates and supported source exports.
8. **Validate data:** staging-only, field mapping, duplicate detection, referential integrity and exception resolution.
9. **Review opening position:** flats, people, balances, deposits, vendors, assets, bills, receipts, documents and unresolved items.
10. **Approve activation:** authorised society officers confirm reconciliation and scope.
11. **Invite stakeholders:** staged invitations with delivery status and resend controls.
12. **Run first-week checklist:** backup restore test, role access tests, notification dry run, sample bill/receipt, resident request and Gate journey.

The wizard must explain each item in simple Marathi first, show why it matters, identify who should complete it, and allow safe save-and-resume.

## 4. Migration factory

### Supported source inputs, phased
- Phase 1: ClearBlock CSV templates and clean XLSX exports.
- Phase 2: structured exports from common society systems, with source-specific mapping profiles.
- Phase 3: documents and PDFs as supporting evidence; OCR extraction remains a suggestion requiring human confirmation.
- Never scrape competitor systems, bypass access controls or ask customers for their old provider passwords.

### Canonical import domains
1. Society structure: wings, floors, units, carpet areas and unit status.
2. People: owners, tenants, family members, staff and role assignments.
3. Opening financial position: member-wise opening balances, advances, deposits and approved arrears.
4. Historical billing: bill number, period, line items, tax basis, due date, adjustments and status.
5. Receipts and reversals: date, amount, mode, reference, allocation and source evidence.
6. Vendors and contracts: identity, scope, dates, renewal, obligations and evidence.
7. Assets and utilities: asset IDs, meters, readings, service history and units.
8. Open work: complaints, work orders, pending approvals and due dates.
9. Governance: meetings, resolutions, actions and supporting documents.
10. Documents: file, type, owner, date, source reference and verification state.

### Import safety pipeline
- Upload to private quarantine, malware/type/size scan and checksum.
- Parse into staging tables only; retain original source file and source row number.
- Map source columns to canonical fields; show unmatched columns and ambiguous values.
- Validate format, duplicates, required fields, dates, amounts, units, flat/vendor references and ownership.
- Detect duplicate people/units without silently merging identities.
- Produce row-level error, warning and accepted reports.
- Preview totals and sample records.
- Reconcile source totals against staged totals: unit counts, opening balances, deposits, billed amounts, receipts and outstanding balances.
- Require maker/checker approval from different authorised people.
- Take verified pre-activation backup.
- Commit atomically by import batch; idempotency prevents duplicate replays.
- Preserve source references and import batch IDs on every imported record.
- Support rollback by batch before subsequent dependent transactions; after activation, use controlled reversal rather than deletion.
- Export an import evidence pack and final reconciliation sign-off.

### Migration acceptance
No silent row drops. No silent zero values. No implicit date or currency conversion. No auto-netting deposits against dues. No inferred legal owner. No auto-approval of historical records. Ambiguous rows remain quarantined until a human resolves them.

## 5. One-person business operating model

### Founder control centre
Build a platform-owner view limited to service metadata:
- customer/workspace status, subscription state, software version and deployment health;
- backup age and restore-test evidence (not backup contents);
- import batch status and validation counts (not raw resident data);
- onboarding stage, invitation delivery status and customer-reported issues;
- service incidents, release notices and support queue;
- cost per workspace, storage/traffic quota and usage alerts.

Default support diagnostics must redact names, phone numbers, emails, flat-level balances, documents, OTPs, tokens and secrets.

### Self-service support ladder
1. Contextual help beside the field.
2. Marathi/English searchable help centre with screenshots and short clips.
3. Guided Mentor that knows the current workflow and points to exact controls.
4. Safe diagnostics and downloadable support bundle with explicit customer review/redaction.
5. Ticket with severity, reproducible steps and consented attachments.
6. Founder intervention only for genuine exceptions.

Add a public status page and a release/change log. Do not promise 24x7 support as a single-person business.

### Automation priorities
- subscription lifecycle and renewal reminders;
- setup and migration checklist progression;
- import validation and reconciliation reports;
- role-based invitations and onboarding nudges;
- backup freshness and restore drill reminders;
- health checks, quota warnings and deployment version alerts;
- ticket classification and duplicate detection;
- knowledge-base suggestions and known-issue matching;
- release notes and in-app upgrade guidance.

## 6. Commercial model and cost discipline

Test transparent annual pricing by unit band, with optional one-time migration assistance and premium professional onboarding. Do not copy competitor feature-count pricing.

Separate and disclose:
- software subscription;
- hosting and database/storage;
- domain and email/SMS/WhatsApp charges;
- payment gateway charges;
- optional migration and professional services.

Prefer customer-paid hosting or pass-through managed hosting at first. Do not provision paid infrastructure, messaging or payment integrations without explicit approval and a customer contract. Track contribution margin per society before scaling.

## 7. Delivery roadmap and engineering estimates

Estimates are AI-assisted engineering hours, including tests, integration, documentation and debugging. They exclude external CA/legal/security review time, customer data cleanup and customer decision delays.

| Phase | Deliverables | Estimate |
|---|---|---:|
| 0. Quality baseline | demo invariants, static link audit, regression inventory, release gates | 80–120 h |
| 1. Self-service foundation | setup wizard, society configuration validation, recovery workflow, setup resume | 180–260 h |
| 2. Migration v1 | canonical CSV/XLSX templates, staging import, mapping, validation, dry run, reconciliation, rollback | 300–450 h |
| 3. Adoption engine | role-specific onboarding, contextual Marathi Mentor, knowledge base, self-diagnostics | 180–260 h |
| 4. Founder control centre | workspace health metadata, onboarding queue, support queue, cost/quota visibility | 180–260 h |
| 5. Commercial readiness | subscription entitlements, checkout integration, terms/privacy, email lifecycle, public status/release page | 180–280 h |
| 6. Production assurance | security review, restore drills, accessibility, load, privacy, incident and upgrade rehearsals | 250–400 h |
| 7. Competitive migrations | tested import profiles for priority source systems, migration evidence packs | 180–300 h |
| **Total** | **Credible self-service commercial release** | **1,530–2,330 h** |

The existing app already contains substantial governance, operations, sample-data and backup foundations. These estimates are incremental planning ranges, not a line-by-line estimate from a full technical audit.

## 8. Zero-defect quality programme

“Zero defect” is an aspiration, not a guarantee. Release only when every defined gate passes and known limitations are visible.

### Public demo gates
- fresh isolated temporary database on every build;
- exact sample record counts and relationship assertions;
- no production/customer secrets or real email/phone/address values;
- no broken internal links, missing local assets or inaccessible expected pages;
- all forms visibly non-submitting in the static copy;
- no accidental external form actions or live payment/notification links;
- correct role-specific navigation and route isolation;
- generated timestamps and sample labels are coherent;
- responsive visual review on representative phone, tablet and desktop sizes;
- all tests and sample build run from a clean checkout.

### Migration gates
- fixtures for duplicates, missing links, invalid dates, decimal rounding, negative values, stale records and encoding;
- idempotent repeat import;
- partial failure and rollback;
- maker/checker separation;
- source-to-target reconciliation within exact approved tolerances;
- two-society isolation tests;
- export and deletion/retention tests.

### Production gates
- independent penetration test and access-control review;
- privacy/data retention and incident response review;
- encrypted backup retrieval and isolated restore drill;
- rate limiting, abuse controls and account recovery;
- upgrade/rollback rehearsal;
- operational monitoring and customer-visible incident communication;
- professional review of accounting and applicable society rules.

## 9. Explicit non-goals for the first self-service release
- No shared multi-tenant database before a formal threat model and isolation test suite.
- No AI deciding accounting treatment, legal validity, quorum, vendor awards or payment approval.
- No automatic import commit.
- No hidden founder access to customer records.
- No dependence on paid infrastructure subsidised by the founder.
- No promise of zero support or absolute defect-free software.

## 10. Success metrics

Track these from real opt-in customer journeys:
- time from signup to first successful demo workspace;
- percentage of societies completing setup without human help;
- migration acceptance rate and percentage of rows requiring manual correction;
- time to reconcile opening balances;
- first-week active resident and guard adoption;
- support tickets per 100 flats per month;
- founder minutes spent per new society;
- successful backup restore rate;
- release regression escape rate;
- gross margin per society after hosting and messaging costs.

Initial target hypotheses (to validate, not advertise as achieved):
- 80% of eligible societies complete standard setup without a live call;
- 95%+ of clean template rows accepted on first import;
- zero unexplained difference in approved opening-balance reconciliation;
- routine support below 30 founder minutes per society per month after onboarding;
- every customer can export its records without founder intervention.
