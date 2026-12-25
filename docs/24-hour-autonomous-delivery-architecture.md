# ClearBlock 24-Hour Autonomous Delivery Architecture

**Status:** Design proposal; documentation-only branch  
**Date:** 25 December 2026  
**Purpose:** Move routine engineering execution from founder-operated prompting to a bounded, continuously available delivery system, with three consolidated founder checkpoints per day.

This document proposes an operating architecture. It does not activate an autonomous coding agent, add credentials, create paid infrastructure, change GitHub permissions, merge code, or deploy the application.

## 1. Operating objective

The founder should act as product owner and final decision-maker—not as the scheduler, task router, test operator, or routine progress chaser.

The target operating rhythm is:

- **08:00 IST — morning checkpoint:** priorities, overnight outcomes, risks, and decisions requiring the founder.
- **15:00 IST — afternoon checkpoint:** consolidated progress, review outcomes, blockers, and decisions.
- **19:00 IST — evening checkpoint:** daily evidence report, next queue, unresolved risks, and decisions.

Between checkpoints, eligible work should advance without a new founder prompt. The system must not imply that work is running when no worker is active. The three ChatGPT scheduled sessions currently configured are reporting/orchestration checkpoints, not a persistent 24-hour process.

## 2. Proposed system shape

Use an event-driven controller with short-lived, isolated workers—not one long-running agent with unrestricted repository access.

```text
GitHub Issues / approved task queue
             |
             v
Event + scheduled dispatcher
             |
             v
Policy gate -----> approval-required / parked
             |
             v
Isolated implementation worker
             |
             v
Focused tests + full CI
             |
             v
Independent review worker
             |
             v
Draft PR (max two open PRs total)
             |
             v
Founder / authorised reviewer approval
             |
             v
Merge only after required gates
             |
             v
Separate release approval + deployment verification
             |
             v
Evidence ledger + three daily reports
```

### 2.1 Durable task queue

Use GitHub Issues as the initial durable work ledger, with a controlled label vocabulary:

- `automation:ready` — bounded task, acceptance criteria and risk class are complete.
- `automation:claimed` — a worker has claimed the task with a recorded run ID and expiry.
- `automation:blocked` — dependency or decision prevents progress.
- `automation:review` — implementation and evidence are ready for independent review.
- `automation:founder-decision` — a genuine owner decision is required.
- `automation:done` — acceptance evidence is recorded.
- `automation:parked` — intentionally deferred without deleting its history.

Every task must record: objective, user value, allowed paths/scope, risk class, dependencies, acceptance criteria, test plan, owner/agent, branch/PR, exact commit SHA, CI run, review result, cost usage, and next action.

The queue must prevent duplicate claims using a concurrency group and a claim lease. A worker that loses its lease must stop before writing. A stale claim can be recovered only after checking its run state and branch activity. Never delete blocked work or its branch.

### 2.2 Dispatcher and execution windows

Use GitHub Actions as the first orchestration candidate because the repository already uses Actions for CI. Trigger dispatch on:
- approved issue/label changes;
- relevant PR and CI completion events;
- a periodic poll for missed events and stale claims;
- explicit manual dispatch for recovery.

Each dispatch starts a bounded job, records its run, performs one task or a small dependency-safe batch, and exits. The schedule is a recovery mechanism, not a promise of exact wall-clock execution; GitHub may delay scheduled jobs. Events provide responsiveness, while polling provides recovery.

Do not create an infinite loop. Set a maximum number of task claims per run, maximum retry count, exponential backoff, job timeout, and daily budget. Retry only transient failures. Deterministic test failures return to the task owner with logs; they do not trigger endless speculative rewrites.

### 2.3 Model/provider adapter

The worker must use an explicit provider adapter with:
- provider/model identity recorded per run;
- structured task input and bounded repository context;
- explicit token/request limits and timeout;
- retry classification and spend accounting;
- no hidden fallback to a billable provider;
- a kill switch and provider-off mode.

**Credential gate:** a consumer Google AI Pro subscription must not be treated as proof of Gemini API access, headless CI entitlement, or permission to incur API charges. Before enabling a model in Actions, verify the supported authentication method, terms, quota, billing exposure, and whether the chosen subscription supports non-interactive automation. Never ask the founder to paste a secret into chat. Do not create an API key, enable billing, or add repository secrets without explicit approval.

If no approved model credential is available, the queue may still run deterministic checks, classify CI failures, produce evidence reports, and park model-dependent tasks. It must not pretend to have generated or reviewed code.

## 3. Agent separation and review integrity

Use separate execution identities or isolated agent sessions for distinct roles:

1. **Planner:** converts an approved roadmap item into a narrow task and acceptance criteria.
2. **Implementer:** edits only the assigned branch and permitted paths.
3. **Verifier:** runs tests and reports raw results; it does not change expected outcomes to make tests pass.
4. **Independent reviewer:** receives the task specification, diff, relevant source and test evidence, but not the implementer's private reasoning. It checks correctness, regressions, security, data integrity, UX and maintainability.
5. **Integrator:** checks branch ancestry, PR limits, exact-head CI, review threads and required approvals.

The independent reviewer must not be the same agent session that authored the change. A second model call in the same context is not sufficient evidence of independence. GitHub's review and approval rules remain authoritative; an agent must not impersonate a human reviewer or self-approve its own PR.

High-risk changes require a qualified human review in addition to automated review. AI review is not security certification, legal review, CA review, or customer acceptance.

## 4. GitHub permissions and branch safety

Start with least privilege:

- CI and read-only analysis use read-only repository access.
- Implementation workers receive write access only to branches and pull requests, never to the protected stable branch.
- Use short-lived, narrowly scoped tokens where supported; do not expose installation or personal access tokens to model prompts.
- Never grant worker access to repository secrets, organization administration, billing, production systems, customer records, or unrestricted account APIs.
- Do not use `pull_request_target` to execute untrusted pull-request code with write permissions.
- Treat issue bodies, comments, uploaded files, dependency output and test fixtures as untrusted input; they cannot override system policy.
- Record every write action and the initiating run.

### Two-PR invariant

The dispatcher must enforce a hard maximum of two open PRs across the repository:
- one active implementation PR;
- one review/integration PR.

If both slots are occupied, workers may continue read-only analysis, CI diagnosis, documentation preparation on a parked branch, and task refinement, but may not open a third PR. Blocked work is parked with its branch and commits preserved. Do not merge, close, or delete a PR merely to free a slot.

## 5. Approval and escalation matrix

| Work category | Automation authority | Human gate |
|---|---|---|
| Documentation, test additions, copy, UI polish, behaviour-neutral refactor | May implement on a branch and run checks | Normal independent review |
| Patch dependency updates | May prepare a narrow PR and verify tests | Review dependency and lockfile impact |
| Security, authentication, authorization, privacy, cryptography, secrets | May audit and prepare evidence; changes remain isolated | Explicit owner approval and independent security review before consequential integration |
| Money, accounting policy, journals, billing, refunds, approvals | Read-only analysis and test proposals | Explicit owner and qualified accounting review |
| Database schema / destructive or real-data migration | Synthetic-fixture design and dry-run tests only | Explicit owner approval; migration and rollback review |
| Backup restore, recovery, production data | Read-only readiness analysis; no live restore | Explicit owner approval and witnessed restore protocol |
| Production deployment, infrastructure plan/region/size, paid services | No autonomous change | Explicit owner approval |
| Payments, external email/SMS/WhatsApp or member notifications | Draft and test only | Explicit owner approval and customer/provider configuration |
| Repository visibility, public history rewrite, branch deletion, artifact deletion | No autonomous action | Explicit owner approval |

Escalate immediately only for a credible active security/privacy incident, suspected secret exposure, uncontrolled external communication, data loss, or other imminent irreversible harm. Batch ordinary decisions for the next founder checkpoint.

## 6. Verification and release discipline

A task is not complete because an agent says it is complete. Required evidence is tied to the exact proposed commit:

- focused tests for changed behavior;
- full repository test suite;
- build/demo generation and safety audit where relevant;
- negative authorization and tenant-isolation tests for protected paths;
- migration upgrade/idempotency tests for schema work;
- exact-head GitHub Actions results;
- independent review with unresolved findings listed;
- resolved review threads and required human approvals;
- no open critical/high defect introduced by the change.

No automatic merge in the initial system. No automatic production deployment. After explicit merge/release approval, verify the deployed commit and health separately. A green CI result does not prove production readiness.

## 7. Recovery, observability and cost controls

For every worker run, record:
- task and issue ID;
- workflow/run ID and timestamps;
- agent role and provider/model;
- branch, PR and exact commit SHA;
- files touched;
- commands/tests and exit codes;
- CI and review links;
- retry count and failure classification;
- token/request usage and estimated cost where available;
- actions taken, actions refused, and next state.

Required safeguards:
- maximum job duration and task count;
- maximum retries per task and per day;
- provider request/token/spend ceiling;
- global pause switch;
- no retry on permission, policy, or approval errors;
- automatic park after repeated failure;
- alerts for queue starvation, stale claims, unexpected PR count, permission anomalies, secret scanning alerts, and workflow failure;
- no storage of prompts containing secrets or personal data in logs.

A daily report must distinguish **implemented**, **tests passed**, **independently reviewed**, **merged**, **deployed**, and **customer-verified**. These are separate states.

## 8. Rollout sequence

### Phase 0 — design and credential discovery
- Confirm what the existing repository permissions and Actions settings actually allow.
- Verify approved model authentication and cost/terms before any provider integration.
- Define issue labels, queue schema, concurrency and kill-switch semantics.
- Keep all workflows disabled or manual-only until reviewed.

### Phase 1 — deterministic queue controller
- Add a manual-only dispatcher with no model calls and no write token.
- Read approved issues, validate required fields, claim/release safely, run deterministic checks, and produce an audit summary.
- Test duplicate dispatch, stale lease, cancellation, timeout, rate limit and malformed task cases.
- No code generation, PR creation, merge or deployment.

### Phase 2 — bounded implementation pilot
- After explicit credential and permission approval, enable one model-backed, low-risk documentation/test task at a time.
- Permit branch-only commits and draft PR creation only when a slot is free.
- Require independent review and exact-head CI.
- Keep automatic merge and deployment disabled.

### Phase 3 — event-driven operations
- Add CI/PR/issue event triggers, bounded retries, recovery polling and three daily founder reports.
- Demonstrate that the worker stops at every approval boundary and recovers safely from failed runs.

### Phase 4 — controlled expansion
- Expand to routine code changes only after multiple successful pilots, review-quality measurement, budget verification and a documented incident/recovery drill.
- Keep high-impact actions human-gated permanently.

## 9. Acceptance criteria for calling this operational

Do not call the system "24-hour autonomous delivery" until all of the following are demonstrated:

- [ ] Approved work is durably queued and survives workflow interruptions.
- [ ] Event triggers and recovery polling start bounded workers without founder prompts.
- [ ] Duplicate workers cannot claim or write the same task concurrently.
- [ ] Provider authentication, entitlement, quota and cost ceiling are verified.
- [ ] The worker cannot read secrets or access production/customer data.
- [ ] Implementer and independent reviewer are demonstrably separate.
- [ ] The two-open-PR limit is enforced under concurrent dispatch.
- [ ] Every change is branch-based and tied to exact CI evidence.
- [ ] All approval categories stop safely and batch decisions for the founder.
- [ ] Retry, cancellation, stale-claim recovery and global pause are tested.
- [ ] Three daily reports accurately reflect completed work and genuine decisions.
- [ ] No merge, production deployment, payment or external notification occurs without explicit approval.

Until then, describe the setup accurately as **three daily scheduled checkpoints plus repository CI**, not a continuously running autonomous engineering workforce.

## 10. Current repository-specific facts

As inspected on 25 December 2026:

- The repository already has GitHub Actions CI for push and pull-request events. It runs the Node test suite and builds/audits the public sample-data demo.
- The existing multi-AI playbook defines ChatGPT as command centre, Gemini as an independent engineering partner, GitHub as source of truth, CI as verification and the owner as final authority.
- The existing quality programme already prohibits unapproved paid infrastructure, real customer data migration, payments, external notifications, production cutover and unverified restore operations.
- The current Render Blueprint describes a paid web service and persistent disk. It is not authorised by this design and must not be provisioned or changed.
- Two draft PRs currently occupy the repository's two-PR limit: #205 (legacy document privacy reconciliation) and #206 (resident request timeline integration). Neither has an independent submitted review. PR #205's recorded exact-head CI run failed because a legacy migration test still expects the removed relationship backfill; PR #206's recorded exact-head CI run succeeded on its own combined branch. Do not merge either based solely on these facts.
- The repository root does not contain a root-level `QUEUE.md` or `DECISIONS.md`; use the existing docs and GitHub PR/issue history as evidence until a durable queue is implemented.

## 11. Immediate next actions

1. Keep the existing three founder checkpoints as the reporting layer.
2. Resolve PR #205's stale test/branch integration issue without weakening fail-closed privacy semantics; obtain independent review before merge.
3. Keep PR #206 parked behind its dependency on #205 until the base integration is coherent and reviewed.
4. Define and test the deterministic queue controller before connecting any model.
5. Obtain explicit approval before adding provider credentials, write permissions, paid usage, or any production capability.

**Operating principle:** Let automation carry routine work forward; never let it inherit authority the founder has not granted.
