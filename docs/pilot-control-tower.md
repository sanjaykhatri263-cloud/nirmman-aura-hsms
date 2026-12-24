# ClearBlock Pilot Control Tower — scorecard and execution plan

**Status:** Proposed operating instrument; not a claim of pilot readiness or customer acceptance.  
**Applies to:** ClearBlock A-to-Z, first-society configuration Nirmman Aura HSMS.  
**Planning horizon:** A focused 3–4 week pilot-preparation window, subject to founder decisions, access to a willing society, and engineering capacity.

## 1. Why this scorecard exists

The full product vision and the first paid/pilot-worthy customer outcome are different goals. Do not use one percentage for both.

The Control Tower must answer five questions:

1. What customer outcome are we trying to prove?
2. What is implemented, and what has been independently verified?
3. Which release gates are still open?
4. What evidence proves the society can safely use the workflow?
5. What, if anything, requires a founder decision?

## 2. Three separate progress measures

### A. Full-vision maturity

The current working estimate is **33%**. It is a provisional weighted product-maturity estimate, not a measured delivery metric. It must be recalculated only when working, tested and verified capability materially changes.

### B. Pilot readiness

Do not publish a numeric percentage until the pilot scope, mandatory gates, and evidence inventory have been baselined against an exact commit. Thereafter calculate:

**Pilot readiness = (weighted points earned for evidence-backed criteria / total applicable weighted points) × 100**

Rules:
- A criterion earns points only when its acceptance test is executed and evidence is linked to the exact candidate SHA.
- Planned, documented, coded-but-untested, or demo-only capability earns zero verified points.
- BLOCKED, FAIL, NOT RUN and unsupported NOT APPLICABLE criteria earn zero.
- A mandatory no-go gate overrides the percentage. A high score can never cancel a critical security, privacy, financial-integrity, backup/restore or policy blocker.
- Report both the percentage and the mandatory-gate state. Never display a percentage alone.

### C. Customer outcome

Track actual pilot evidence separately: time saved, tasks completed, errors caught, evidence retrieved, user confidence and support burden. Do not invent a customer benefit before measuring it.

## 3. Pilot v1: narrow customer promise

Prove that a small housing society can complete a controlled monthly operating cycle with clearer records and less manual chasing.

**Candidate pilot journeys (subject to scope confirmation):**
1. Committee/office handover: capture responsibilities, key records, open issues and evidence.
2. Monthly billing-to-bank: generate/review bills, record payments, inspect outstanding balances and reconcile a controlled statement.
3. Evidence and audit preparation: find the source document, approval, transaction and audit trail for a sample of selected activities.
4. Committee review: produce a clear exception list and action register with owner, due date and evidence.

Do not make AI-agent functionality, automated WhatsApp/SMS campaigns, payment-gateway collection, full statutory accounting, or multi-society SaaS prerequisites for this narrow pilot unless a real pilot customer proves they are essential. Do not market them as live capabilities.

## 4. Mandatory pilot gates

A pilot cannot be called ready merely because the app starts or CI is green.

| Gate | Minimum acceptance evidence | Current known position |
|---|---|---|
| Security baseline | Security stack reviewed as one integrated tree; exact-SHA CI; authentication/session and authorization tests | Draft PR stack #178–#181; individual latest-head CI runs green; integrated release review still open |
| Financial correctness | Billing, allocation, duplicate prevention, reversals, reconciliation and audit-trail scenarios pass against the candidate | Existing tested workflows; integrated pilot scenario evidence still required |
| F10 privacy policy | Founder-approved, society-validated access policy; server-side enforcement and direct-route/export tests | **BLOCKED — policy decision pending** |
| Data safety | Encrypted backup verified and successful restore into a fresh isolated environment; reconciliation evidence | Existing backup code; live-host restore drill not evidenced |
| Migration safety | Representative synthetic import, validation, rollback and repeatability demonstrated | Limited CSV migration exists; historical financial migration gaps remain |
| Usability | Representative committee/office users complete priority journeys on supported phones without assistance for critical steps | Prior browser checks exist; real representative-user UAT not evidenced |
| Operational readiness | Named support owner, incident route, recovery instructions, monitoring and rollback rehearsal | Not yet evidenced for a live pilot |
| Customer acceptance | Named pilot sponsor, agreed scope, training, issue log and written acceptance criteria | No production society acceptance evidence recorded |

**No-go:** F10 unresolved; critical/high security or privacy finding; unresolved financial-integrity defect; failed restore; tested SHA differs from candidate SHA; or missing customer consent/scope. A founder may narrow the pilot to avoid a non-essential feature, but cannot waive a critical safety gate by changing the score.

## 5. Suggested 3–4 week execution sequence

This is a proposed sequence, not a delivery promise.

### Week 1 — Stabilise and decide
- Reconcile #178–#181 into a single reviewable integration candidate without force-updating or overwriting branch work.
- Run independent review and full CI against the integrated candidate.
- Bring F10 options to the founder in a short decision brief; validate with the pilot society and qualified Maharashtra CHS/legal input.
- Freeze the pilot journeys and explicitly exclude non-essential features.

**Exit evidence:** exact candidate SHA; integrated review findings; F10 decision or a documented safe scope boundary; agreed pilot journeys.

### Week 2 — Prove the core journeys
- Execute synthetic end-to-end billing/payment/reversal/reconciliation scenarios.
- Exercise duplicate, invalid, interrupted and retry paths.
- Verify backup integrity and restore into a fresh isolated environment.
- Validate direct URLs, exports and attachments for each relevant role/relationship.

**Exit evidence:** reproducible scenario records, sanitized logs, restore report, permission matrix and defect list.

### Week 3 — Prove human usability
- Conduct moderated task sessions with representative committee/office users using synthetic or explicitly authorised pilot data.
- Test Marathi-first comprehension, phone usability, task completion, error recovery and support needs.
- Fix only high-value blockers; rerun affected tests on the new exact SHA.

**Exit evidence:** task-level UAT results, issue severity and disposition, updated evidence ledger.

### Week 4 — Controlled pilot decision
- Train the named users and rehearse support, backup, recovery and rollback.
- Confirm data ownership, access, retention, export and exit arrangements.
- Review all mandatory gates and customer acceptance criteria.
- Prepare a GO / NO-GO recommendation for explicit founder approval.

**Exit evidence:** completed release ledger, customer acceptance record, support plan and explicit human release decision.

## 6. Customer outcome measures

Capture a baseline before the pilot, then compare the same tasks during the pilot. Initial targets below are **proposed hypotheses**, not established facts or commitments.

| Measure | How to measure | Initial hypothesis to test |
|---|---|---|
| Time to retrieve evidence | Timed sample requests for bills, approvals, receipts and documents | 50% lower median retrieval time |
| Monthly close effort | Staff/committee minutes spent collecting and checking monthly records | 30% lower effort |
| Traceability | Sampled transactions with linked source, approval and audit evidence | At least 95% complete for in-scope records |
| Rework | Duplicate, corrected or manually re-entered records in sampled workflows | Reduce from measured baseline |
| Task independence | Priority tasks completed by users without staff intervention | At least 80% after training |
| User confidence | Short pre/post task confidence rating | Improvement without concealing unresolved issues |
| Support load | Help requests per user and time to resolve | Establish baseline; no arbitrary reduction target |

Report sample size, period, exclusions and missing data. Do not claim causation from a small pilot.

## 7. Founder Control Tower — one-screen layout

| Panel | What it must show |
|---|---|
| Vision maturity | Current estimate, methodology and last evidence-backed change |
| Pilot readiness | Evidence-backed score, mandatory gate status and exact candidate SHA |
| Customer outcomes | Baseline vs pilot results, sample size and confidence limits |
| Security & privacy | Open findings, F10 decision, permission-test evidence |
| Financial integrity | Reconciliation exceptions, reversals, duplicate controls and audit evidence |
| Reliability | Backup/restore result, recovery drill, monitoring and rollback |
| Delivery | Next customer-valued outcome, owner, due date and blocker |
| Founder decisions | Only decisions requiring founder authority, with options and consequences |

Use Green only when evidence supports the gate; Amber for incomplete or contained risk; Red for a material blocker or failed gate. Missing evidence is not Green.

## 8. Current baseline — 24 December 2026

- Full-vision maturity: **33% provisional** (existing estimate; not independently recalculated in this document).
- Pilot readiness: **NOT YET SCORED**; mandatory gates have not been baselined as a complete evidence set.
- Production societies: **0 evidenced** in the repository record.
- AI Companion: design-only; no LLM or tool-execution runtime.
- Security PRs #178–#181: open draft stack; individual latest-head CI runs have succeeded, but integrated review and F10 remain open.
- Release Evidence Ledger: created as a reusable template; it is not a completed release assessment.
- Simulation Lab: design proposal only; no executable simulation runner.

## 9. Operating discipline

- Every status change links to a commit, test run, scenario, UAT record or decision.
- Every score change explains what new evidence earned it.
- A code merge does not automatically increase customer outcome or pilot readiness.
- A static demo is not a live service; synthetic test data is not pilot evidence.
- Record defects and near misses. Do not hide them to protect a dashboard colour.
- The founder approves consequential policy, merge and release decisions. Engineering agents may recommend but may not self-authorise.
