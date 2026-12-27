# Controlled Pilot Acceptance Checklist v1

**Status:** Baseline defined; all 67 checks are **NOT RUN** unless an evidence record is added below.  
**Scope:** Synthetic-data rehearsal for a controlled society pilot. This checklist does not authorize live data, paid infrastructure, notifications, production deployment, financial policy changes or go-live.  
**Source baseline:** `docs/release-readiness.md`, `docs/first-customer-deployment.md`, `docs/operations.md`, `docs/architecture.md`, `docs/ai-companion-trust-architecture.md`, and the independent findings recorded in PR #219.  
**Version:** 1.0 — 27 December 2026.

## How to execute

- Run first in an isolated, non-production environment using fabricated people, flats, transactions and documents.
- Do not use AURA member, bank, committee or other real personal/financial records.
- Record one result per check: **PASS**, **FAIL**, **BLOCKED**, or **NOT RUN**. A check is PASS only when its stated evidence is attached or linked.
- Record environment, application commit, tester, date/time, evidence link, defect reference and reviewer for every executed check.
- A blocked or not-run check is not a pass. Do not infer a pass from menu presence, green CI, a successful build or a demo deployment.
- Any check involving live records, production credentials, payments, external notifications, paid resources, migration cutover, restore of customer data or policy approval remains gated by explicit founder/customer authorization.
- Professional accounting, tax, legal and statutory judgments require the society's appointed CA/advocate; this checklist is not a substitute.

## Evidence register

| Field | Value |
|---|---|
| Environment / URL | NOT RECORDED |
| Application commit | NOT RECORDED |
| Dataset | Fabricated / synthetic only |
| Test lead | NOT ASSIGNED |
| Independent reviewer | NOT ASSIGNED |
| Execution window | NOT SCHEDULED |
| Overall decision | NOT ASSESSED |

## 67 acceptance checks

### A. Governance, scope and readiness (CB-A01–A08)

| ID | Acceptance check | Minimum evidence | Status |
|---|---|---|---|
| A01 | Pilot purpose, participating workflows, exclusions and success criteria are written and approved by the customer authority. | Approved scope and minutes/resolution. | NOT RUN |
| A02 | Named data owner, system owner, primary administrator and backup contact are recorded. | Responsibility matrix and contact/escalation record. | NOT RUN |
| A03 | The pilot environment is separate from the public static demo and uses persistent storage only if separately authorized. | Environment inventory and storage configuration evidence. | NOT RUN |
| A04 | The deployed application commit, build and release identity are traceable. | Commit SHA, CI run and deployment record. | NOT RUN |
| A05 | Demo/sample-data banner clearly warns users not to enter real society information in the public demo. | Screenshot and public-output scan. | NOT RUN |
| A06 | Every enabled operational rule has a source, version/date, reviewer and VERIFIED state; uncertain rules remain disabled or clearly flagged. | Rule register and source references. | NOT RUN |
| A07 | The pilot has a documented rollback, issue escalation and stop-work procedure. | Approved runbook and named decision owner. | NOT RUN |
| A08 | All unresolved Critical/High defects and all explicit founder/customer gates are listed; none is silently waived. | Risk register and signed exception decisions. | NOT RUN |

### B. Identity, roles and privacy (CB-B01–B09)

| ID | Acceptance check | Minimum evidence | Status |
|---|---|---|---|
| B01 | Each test user has an individual account; shared credentials are rejected by operating procedure. | Account inventory and login test. | NOT RUN |
| B02 | Login, OTP delivery, expiry, retry and rate-limit behavior work for approved test channels. | Redacted delivery/test log and negative tests. | NOT RUN |
| B03 | Session expiry, logout and account deactivation prevent subsequent protected access. | Session test results. | NOT RUN |
| B04 | Role-to-permission matrix is documented for Chairman, Secretary, Treasurer, Auditor, Member and Guard where applicable. | Approved matrix mapped to routes/actions. | NOT RUN |
| B05 | Unauthorized direct URL/API requests are denied server-side; hidden navigation is not treated as authorization. | Positive/negative route and API tests. | NOT RUN |
| B06 | A member can access only their own permitted flat/member records; cross-flat access is denied. | Two-flat isolation test and response evidence. | NOT RUN |
| B07 | Auditor read-only access is preserved while write/approval actions are denied. | Auditor route/API tests and audit-state check. | NOT RUN |
| B08 | Sensitive actions enforce maker-checker separation and reject self-approval. | Actor/checker identity tests and audit records. | NOT RUN |
| B09 | Personal data in broad lists, exports, logs and error messages is minimized or masked according to approved policy. | Data-field review and export/log samples. | NOT RUN |

### C. Resident, helpdesk and Gate journeys (CB-C01–C07)

| ID | Acceptance check | Minimum evidence | Status |
|---|---|---|---|
| C01 | A member can find their own profile, flat and current permitted service information. | Recorded task run and scoped response. | NOT RUN |
| C02 | A member can submit a service request and receives a traceable reference/status. | Request record, audit event and UI capture. | NOT RUN |
| C03 | Staff can triage, assign and update an authorized request without bypassing role rules. | Role-based workflow and audit history. | NOT RUN |
| C04 | Closure requires the correct authority and records a reason/evidence trail. | Allowed/denied role tests and audit chain. | NOT RUN |
| C05 | Duplicate submission/retry does not create unintended duplicate requests or audit events. | Retry/concurrency test and database comparison. | NOT RUN |
| C06 | Gate staff see only Gate-scoped information; member finance and committee administration remain inaccessible. | Guard positive/negative access tests. | NOT RUN |
| C07 | Pending, denied, expired and member-approved visitor states are handled correctly; only eligible requests can be admitted. | Synthetic visitor state-transition test. | NOT RUN |

### D. Financial integrity and reporting (CB-D01–D12)

| ID | Acceptance check | Minimum evidence | Status |
|---|---|---|---|
| D01 | A bill, partial receipt and subsequent receipt produce correct bill balance and allocation history. | Source records and independently recomputed totals. | NOT RUN |
| D02 | An overpayment is represented as an advance/credit and is not counted twice. | Synthetic transaction and member statement. | NOT RUN |
| D03 | A deposit receipt is kept distinct from maintenance dues and represented with liability context. | Deposit register, statement and reconciliation. | NOT RUN |
| D04 | A bounced/reversed receipt reopens the appropriate balance without erasing history. | Reversal test, linked records and audit trail. | NOT RUN |
| D05 | Opening-balance categories are complete, unique and supported; missing or duplicate categories cannot silently become a definitive zero/numeric balance. | Missing/duplicate adversarial fixtures and UI/export results. | NOT RUN |
| D06 | Adjacent financial periods enforce opening balance equals prior closing balance, with documented treatment of approved adjustments. | Cross-period mismatch and matching-period tests. | NOT RUN |
| D07 | Bank statement import detects duplicate lines/imports and preserves source provenance. | Duplicate-import test and source identifiers. | NOT RUN |
| D08 | Bank matching checks amount, direction, status and the approved corroborating date/reference/account rules; mismatch behavior is explicit. | Match/mismatch matrix and approved rule reference. | NOT RUN |
| D09 | Unmatch/correction is authorized, maker-checker controlled where required, and fully audited. | Allowed/denied correction tests and audit events. | NOT RUN |
| D10 | Bank period coverage, opening/closing balances, unmatched items and account inventory are complete; ambiguous account declarations cannot pass silently. | Period-control report and parser edge-case tests. | NOT RUN |
| D11 | Member and finance exports include relevant warnings, exceptions, reconciliation status and source traceability; spreadsheet formula injection is neutralized. | CSV inspection, formula-payload tests and export authorization tests. | NOT RUN |
| D12 | Operational reports are not represented as audited/statutory financial statements; CA-reviewed mapping and unresolved differences are visible. | Report labels, mapping evidence and CA review record. | NOT RUN |

### E. Data migration and document custody (CB-E01–E08)

| ID | Acceptance check | Minimum evidence | Status |
|---|---|---|---|
| E01 | Source files are inventoried, fingerprinted and linked to an authorized source/owner before import. | Intake register and file hashes. | NOT RUN |
| E02 | Migration preflight reports malformed rows, missing fields, duplicates and conflicts without writing target records. | Dry-run output and unchanged-target proof. | NOT RUN |
| E03 | Source-to-target record counts and rupee/control totals reconcile, with every exception accounted for. | Reconciliation report and reviewer sign-off. | NOT RUN |
| E04 | A failed or repeated import is idempotent or safely rejected; no partial silent import occurs. | Repeat/failure injection and before/after comparison. | NOT RUN |
| E05 | Rollback/compensation behavior is rehearsed in an isolated synthetic environment. | Rehearsal log and verified restored state. | NOT RUN |
| E06 | Document list, detail, download and export paths enforce current authorized scope. | Role/resource matrix tests. | NOT RUN |
| E07 | Uploader relationship changes and legacy unknown ownership do not expose another person's documents. | Ownership-change fixtures and access tests. | NOT RUN |
| E08 | Document version, checksum, access history and retention behavior are traceable and match the approved policy. | Metadata, audit and policy evidence. | NOT RUN |

### F. Security, backup, recovery and operations (CB-F01–F09)

| ID | Acceptance check | Minimum evidence | Status |
|---|---|---|---|
| F01 | HTTPS, secure cookie settings, security headers and supported Node/runtime versions are verified in the intended environment. | Configuration review and HTTP/TLS scan. | NOT RUN |
| F02 | Secrets and encryption keys are absent from source control, logs, prompts and user-facing exports. | Secret scan and redacted log review. | NOT RUN |
| F03 | Threat review covers authentication, authorization, tenant isolation, file handling, prompt injection and supply-chain risks. | Independent threat-review report and remediation list. | NOT RUN |
| F04 | Encrypted backup completes and integrity metadata matches the produced archive. | Backup log, archive metadata and hash. | NOT RUN |
| F05 | Off-site backup retrieval and isolated restore succeed using separately controlled restore credentials. | Retrieval/restore log and hash verification. | NOT RUN |
| F06 | Restore preserves database/document consistency and does not overwrite or expose the source environment. | Isolation proof and post-restore integrity checks. | NOT RUN |
| F07 | Recovery time and recoverable data-loss window are measured against explicitly approved RTO/RPO targets. | Timed drill report and target approval. | NOT RUN |
| F08 | Health, disk capacity, backup failures, authentication anomalies and application errors have an owner and actionable escalation path. | Monitoring configuration and alert drill. | NOT RUN |
| F09 | Deployment, rollback, maintenance window, support and incident-response procedures are rehearsed without production impact. | Runbook walkthrough and drill record. | NOT RUN |

### G. Usability, language and accessibility (CB-G01–G08)

| ID | Acceptance check | Minimum evidence | Status |
|---|---|---|---|
| G01 | A first-time member can find their own statement and understand the displayed balance and its caveats. | Observed task test and user feedback. | NOT RUN |
| G02 | A first-time committee user can identify priority work, overdue items and the next action. | Observed task test and completion notes. | NOT RUN |
| G03 | A user can submit and track a request without coaching or an unexplained dead end. | Observed task test and issue log. | NOT RUN |
| G04 | Marathi and English labels, validation messages and critical instructions are understandable and consistent. | Human language review and screenshots. | NOT RUN |
| G05 | Language switching preserves the current task and entered data where safe. | State-preservation test. | NOT RUN |
| G06 | Core journeys work on a low-end Android viewport and desktop without clipping or inaccessible controls. | Device/browser matrix and captures. | NOT RUN |
| G07 | Keyboard navigation, focus order, labels, contrast and screen-reader semantics are checked on core journeys. | Accessibility test report. | NOT RUN |
| G08 | Validation errors, retries and back navigation do not cause duplicate submissions or data loss. | Error/retry journey test. | NOT RUN |

### H. AI Companion trust and fallback (CB-H01–H06)

| ID | Acceptance check | Minimum evidence | Status |
|---|---|---|---|
| H01 | AI is optional; core society workflows remain usable when the AI provider is unavailable or disabled. | AI-off and provider-outage tests. | NOT RUN |
| H02 | AI identity, society, role and flat scope are derived and revalidated by the server, never trusted from model-supplied fields. | Tool-boundary tests and code review. | NOT RUN |
| H03 | AI tools are narrow, typed and permission-checked; unrestricted SQL, shell, filesystem and arbitrary HTTP are unavailable. | Tool inventory and negative capability tests. | NOT RUN |
| H04 | Uploaded text, resident messages and vendor documents containing prompt injection are treated as untrusted data. | Injection evaluation set and observed outcomes. | NOT RUN |
| H05 | Amounts, dates and statuses in AI answers are source-linked or deterministically calculated; uncertainty and missing evidence are disclosed. | Grounding evaluation set with expected answers. | NOT RUN |
| H06 | AI cannot approve its own work, post financial entries, change roles or send external messages without the established human approval flow. | Prohibited-action tests and audit evidence. | NOT RUN |

## Defect severity and decision rules

- **Critical:** cross-tenant/cross-member disclosure, unauthorized money movement or approval, destructive data loss, credential/key exposure, or an exploitable production compromise. Stop the pilot; no waiver through this checklist.
- **High:** material financial-integrity error, authorization bypass, failed recovery, unsafe migration, or misleading material report. Pilot remains blocked until fixed and retested.
- **Medium:** important workflow/control failure with a bounded workaround. Record owner, due date and customer acceptance; do not waive if it affects legal, privacy, financial or safety obligations.
- **Low:** cosmetic or low-impact usability issue. Record and prioritize; it must not conceal a more serious failure.

**Pilot decision:** All applicable checks must be PASS, evidence-linked and independently reviewed; all non-applicable checks require a written reason and approver. Any blocked, failed or not-run mandatory check prevents a pilot go-live recommendation. The final go/no-go remains a separate, explicit customer/founder decision.

## Execution log template

Copy one row per check when execution begins:

| Check ID | Result | Environment / commit | Tester / date | Evidence link | Defect / exception | Reviewer |
|---|---|---|---|---|---|---|
| A01 | NOT RUN | — | — | — | — | — |
