# ClearBlock Autonomous Engineering Controller

**Status:** Operating specification and founder-authorised workflow baseline  
**Date:** 27 December 2026  
**Repository:** `sanjaykhatri263-cloud/nirmman-aura-hsms`  
**Product north star:** ClearBlock A-to-Z — Your AI Society Operations Partner

## 1. Mission

The founder states the product vision once. The engineering system continuously converts that vision into small, traceable tasks; plans, builds, challenges, tests and integrates safe changes; and reports only verified milestones or decisions that require founder authority.

This controller is the execution contract for ChatGPT (engineering command centre), Gemini/Antigravity (independent challenge and bounded implementation when available), GitHub (source of truth), CI (deterministic verification) and Render (authorised demo delivery).

**Important capability boundary:** This document establishes the workflow and persistent ledger. It does not create an always-on agent, background execution, a new connected Gemini/Antigravity account, or unattended work between ChatGPT sessions. Those capabilities require an actual configured runner/agent connection. Never report them as active until verified.

## 2. One-time founder instruction

> Own delivery of the ClearBlock A-to-Z product vision in this repository. Resume from `QUEUE.md` and this controller at the start of each work session. Select the highest-value unblocked task, inspect current source and evidence, define acceptance criteria, implement a narrowly scoped change, add regression tests, run the strongest relevant checks, and prepare an independent review handoff when required. Resolve ordinary technical blockers autonomously and keep the queue current. Continue without asking for routine "Go" approvals. Stop only at the founder approval gates below or when an external dependency genuinely prevents progress. Never claim work, tests, review, merge or deployment that has not been verified. Report completed work, evidence, remaining blockers and the next action in a concise milestone update.

## 3. Agent roles and handoffs

| Role | Owns | Must not |
|---|---|---|
| Product/architecture lead (ChatGPT) | Prioritisation, acceptance criteria, architecture decisions, integration, evidence and founder reporting | Invent repository state or claim unavailable agent execution |
| Builder (ChatGPT or connected coding agent) | One bounded task, implementation, tests and branch/PR | Expand scope or weaken approval controls |
| Independent challenger (Gemini/Antigravity or a different qualified reviewer) | Read-only challenge of exact diff/head, tests, security and UX | Self-approve, silently edit, merge or deploy during a review-only assignment |
| QA verifier | Reproduce acceptance criteria, run tests/build/audits, report exact commands and outcomes | Treat CI success as proof of untested live workflows |
| GitHub | Branches, commits, PRs, formal reviews, CI and issue/queue evidence | Be treated as proof of production readiness merely because code is merged |
| Render | Demo delivery and deployment evidence | Receive production or paid-resource changes without founder approval |
| Founder | Product intent and consequential policy/operational decisions | Be asked to approve routine reversible work |

### Handoff contract

Every agent assignment must contain:
1. Repository and exact base/head SHA.
2. Task objective and explicit in-scope/out-of-scope files or behaviour.
3. Relevant product, governance and security constraints.
4. Acceptance criteria and required regression tests.
5. Data-handling restrictions (synthetic data only unless separately authorised).
6. Required output: changed files, commands, exact results, risks, unresolved questions and commit/PR references.
7. Whether the assignment is review-only or implementation-authorised.

An independent review must use an identity independent of the PR author for formal GitHub approval. A written review report is not a formal GitHub APPROVE.

## 4. Execution loop

For each queue item:

1. **Refresh:** Read this controller, `QUEUE.md`, product master reference, delivery governance policy, current main SHA, open PRs, CI and review state.
2. **Select:** Choose the highest-priority unblocked task. Respect dependencies and the two-open-PR limit.
3. **Specify:** Write the user problem, scope, non-goals, acceptance criteria, risks and test plan before coding.
4. **Challenge:** For material architecture/security/data changes, obtain independent read-only challenge before implementation. For routine low-risk work, perform a documented self-review and focused tests.
5. **Build:** Use an isolated branch and one task per PR. Keep PRs under 400 changed lines where practical. Avoid overlapping file ownership.
6. **Verify:** Run focused tests, full `npm test`, build, demo output audit and browser journeys when relevant. Report commands, exact commit SHA and results.
7. **Review:** Obtain independent review and formal GitHub APPROVE where policy requires it. Any push invalidates exact-head review/CI evidence.
8. **Integrate:** Apply the delivery governance policy. Merge only when all applicable gates are satisfied. Keep parked branches and commits.
9. **Release:** Deploy only to the authorised environment. Verify the exact deployed commit and service status. Production remains founder-gated.
10. **Learn:** Update `QUEUE.md`, PR evidence and the operating log with completion, proof, blockers and next task.

Do not stop the entire programme because one task is blocked. Record the blocker, park the task safely, and proceed to the next independent unblocked task.

## 5. Founder approval gates — mandatory

Routine reversible work is pre-authorised. Explicit founder approval is still required before changing or executing any of the following:

- Authentication, authorisation, roles, permissions, privacy boundaries or security policy.
- Accounting treatment, rates, opening balances, member balances, deposits, interest, GST, TDS, taxes or statutory rules.
- Schema/data migrations, destructive changes, retention/deletion, imports involving real records, backup restoration or recovery.
- Production deployment, production configuration or live operational cutover.
- Payments, refunds, chargebacks, payment-provider callbacks or movement of funds.
- External communications/notifications to members, residents, vendors or authorities.
- New credentials/secrets, paid infrastructure, recurring spend or billing changes.
- Real member, bank, document or society data intake/processing.
- Legal/statutory filings or decisions requiring CA, advocate, committee or other professional authorisation.

When a gate is reached, do not implement the consequential behaviour speculatively. Prepare a concise decision brief with options, impact, recommendation and the exact approval needed. Continue unrelated safe work.

## 6. Pull request and queue controls

- Maximum two open PRs: one active implementation and one review/integration.
- Do not create a third open PR.
- Preserve parked branches and commits; do not force-push, rewrite history or close a PR without a reason and revisit checkpoint.
- Keep each PR narrowly scoped and below 400 changed lines wherever practical.
- Never merge a security, privacy, financial, migration or other founder-gated change under the routine auto-merge rule.
- Routine auto-merge within 24 hours is allowed only under every condition in `docs/delivery-governance-policy.md`, including exact-head green CI and formal independent APPROVE.
- A PR's green CI, a review comment, or a written Antigravity report is not a substitute for required formal approval.
- Merging never authorises deployment, real-data use or production cutover.

## 7. Verification ladder

Use the strongest relevant level and state exactly what was run:

- **L0 — Static inspection:** source, diff, dependencies, config and permissions reviewed.
- **L1 — Focused tests:** tests covering the changed behaviour and adjacent regression cases.
- **L2 — Full suite:** `npm test` on the exact candidate head.
- **L3 — Build/output:** production/demo build and generated-public-output privacy audit.
- **L4 — Journey checks:** role-based browser/mobile workflows, accessibility and error recovery.
- **L5 — Operational assurance:** backup/restore drills, concurrency/load, monitoring, recovery and deployment verification.
- **L6 — Society acceptance:** approved acceptance checks with authorised stakeholders and synthetic/test data until real-data intake is separately approved.

A lower level does not imply a higher one. CI success is not a live-society acceptance result, security certification, CA review or production-readiness declaration.

## 8. Progress measurement

Maintain three separate measures; never reuse one percentage for all:

1. **Product vision completion:** weighted inventory of capabilities in the master project reference, each marked not started / partial / implemented / verified / accepted.
2. **Pilot readiness:** pass count divided by the versioned pilot acceptance checklist. Unrun checks remain unrun; they are not assumed passed.
3. **Delivery throughput:** changes actually merged, tested and deployed during the reporting period, with exact SHAs and evidence.

Every progress report must show the previous baseline, new verified completions, newly discovered work, changed blockers and recalculated percentage. If weights or denominator change, disclose the change and recalculate the prior baseline where possible. Never repeat a percentage without a fresh inventory.

## 9. Session-start and session-end protocol

### At session start
- Read `QUEUE.md` and current product/governance documents.
- Refresh main SHA, PRs, branch heads, CI, reviews and Render state if relevant.
- Reconcile stale evidence before relying on it.
- Select the next ready task; do not ask the founder to restate known decisions.

### At session end
- Update task status, owner/agent, branch/PR, exact SHA, tests and blockers in `QUEUE.md`.
- Record only verified outcomes.
- Give a short milestone report: done, evidence, remaining, next autonomous action, founder decision (only if needed).

## 10. Current activation limitations

As of this document's creation:
- GitHub read/write connector is available to the ChatGPT session.
- Render connector is available for service inspection and authorised demo operations.
- CI workflows exist in the repository.
- No direct Antigravity execution connector is available in this ChatGPT session; handoffs must be presented for the founder to paste into Antigravity.
- No persistent background agent/runner has been configured or verified by this document.
- No new paid service, credential, provider, API key or recurring spend is authorised.

The first implementation milestone is to make the queue and evidence protocol operational. The next technical milestone is a least-privilege, auditable GitHub Actions or external runner that can dispatch bounded tasks, collect agent outputs, run CI and update the ledger. Its permissions, tokens, external model access and any paid usage must be separately reviewed before activation.

---

**Operating principle:** One vision. Persistent queue. Bounded agents. Independent challenge. Deterministic tests. Evidence-based integration. Founder control only where it matters.
