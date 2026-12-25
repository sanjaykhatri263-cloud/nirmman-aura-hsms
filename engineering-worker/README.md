# ClearBlock Coding Worker — queue monitor and execution foundations

This directory contains the fail-closed task policy, read-only GitHub queue scanner, atomic Git-ref lease prototype, and a long-running Node.js queue-monitor process.

## Current runtime

Run with Node.js 22:

```sh
GITHUB_OWNER=sanjaykhatri263-cloud GITHUB_REPO=nirmman-aura-hsms npm run worker:start
```

The worker polls open GitHub Issues and PRs every five minutes by default (configurable with `WORKER_POLL_INTERVAL_MS`), writes structured heartbeat/scan events to stdout, and handles SIGTERM/SIGINT cleanly. For a public repository it can read queue data without a token; the five-minute default stays within the unauthenticated API rate limit. Set `GITHUB_READ_TOKEN` only if authenticated read access is required.

This first long-running runtime is intentionally **read-only**. It reports the next eligible task but does not claim it, invoke a model, write to GitHub, create branches/PRs, or execute repository code. This makes the process safe to host before the write-capable execution pipeline and approval controls are complete.

## GitHub Actions queue scan

`.github/workflows/clearblock-queue-scan.yml` runs one read-only scan every 15 minutes and supports manual dispatch. It uses the workflow's short-lived `GITHUB_TOKEN` with only Contents, Issues, and Pull Requests read permissions. It reports the oldest eligible task but cannot claim it, edit files, create branches, or open PRs.

The scheduled workflow runs only after this workflow is present on the repository's default branch. It is therefore prepared on this feature branch but is not yet active on `main`. The long-running poller remains a separate optional hosting path; GitHub Actions is the lower-cost event/schedule-driven route.

`.github/workflows/engineering-worker-tests.yml` runs five specialist test lanes in parallel (policy, queue scanner, lease store, GitHub queue client, and runtime). These are parallel verification jobs, not yet parallel AI coding agents.

## Task admission contract

A task is eligible only when all of these are true:

1. It is an open GitHub Issue, not a pull request.
2. A human has applied `worker:ready`.
3. No blocker / founder-approval label is present.
4. `## Worker classification` contains exactly an allow-listed `type` (`docs`, `tests`, `ui`, `refactor`, `dependency-patch`) and `risk: routine`.
5. `## Acceptance criteria` contains at least one concrete list item.

The model cannot self-assign a classification or override an approval label. Security, permissions, finance/accounting, destructive or real-data migrations, restore, production deployment, payments, external notifications, paid infrastructure and credential changes remain founder-controlled.

The scanner reads open Issues and PRs, paginates issue results, excludes PR records returned by the Issues API, and fails closed if the issue scan is incomplete. It selects the oldest eligible task only when fewer than two PRs are open.

## Durable atomic lease prototype

`src/git-ref-lease.js` stores one lease on a dedicated Git branch per issue (`clearblock-worker-lease-issue-N`). The lease record contains the worker ID, timestamps and a SHA-256 hash of a random capability token; the raw token is never written to GitHub.

Lease changes create a commit whose parent is the exact lease-branch head that was read, then update the ref with `force: false`. Two competing commits based on the same old head therefore cannot both advance the ref: one wins and the other retries against the new head. The store supports acquire, bounded renew, release, expiry recovery and a current-owner check. It uses a clock-skew grace period and requires a remaining-time margin before a worker may publish.

This is a prototype coordination mechanism, not yet integrated into a write-capable queue controller. Lease branches are retained for auditability; automated cleanup is not implemented. The GitHub App will need narrowly scoped Contents read/write permission for this mechanism. That permission remains a founder approval gate.

## Bounded multi-builder coordinator

`src/coordinator.js` adds a mock-driven orchestration boundary. One coordinator cycle reads the complete issue queue and open-PR count, admits only policy-approved routine issues, and reserves at most two independent issue leases. It reduces builder slots to the remaining two-PR capacity, skips tasks already leased by another coordinator, and releases each lease after execution.

The executor is injected; this module does not invoke a model, spawn a process, write repository contents, publish a PR, or provision a sandbox. Each executor receives `assertLeaseCurrent()` and must call it immediately before any external side effect. A stale lease prevents execution; executor and release failures are surfaced in the cycle report rather than reported as success. A serialized publisher and stale-worker fencing are still required before any write-capable adapter is enabled.

The coordinator's initial hard ceiling is two builders. Parallel test lanes do not themselves constitute multiple AI agents. The tests use synthetic issues and an in-memory lease double only.

## Serialized draft-publisher boundary

`src/publisher.js` provides a default-off draft publication boundary. It serializes calls within one Node.js process, re-reads the open issue queue and PR count inside the critical section, refuses publication at the fixed two-open-PR ceiling, checks that the issue remains open and routine-eligible, validates the task branch prefix (`clearblock/worker/issue-N/`), and checks the lease as the final awaited guard before calling an injected adapter. It accepts only a confirmed open, unmerged draft PR result.

The publisher has no built-in GitHub write adapter and returns `disabled` unless explicitly constructed with `enabled: true`. Founder-approval tasks are blocked because no trusted approver identity/authorization source is configured. It takes a durable global publisher lease on a reserved synthetic lease key (the maximum safe integer, outside the range of real GitHub issue numbers) and rechecks that lease immediately before the write; a process-local mutex also prevents in-process overlap. The durable lease uses the existing Git-ref lease store and therefore still requires separately approved GitHub Contents read/write permission. This boundary is not wired into the coordinator and does not enable any live GitHub writes.

## Execution sandbox boundary

Agent-generated code must run in a disposable isolated sandbox, not in the long-running worker process. Render Sandboxes are currently in public beta. Every sandbox must explicitly use `deny-all` or a narrowly scoped HTTPS allowlist; the documented default for a new sandbox is allow-all. The Render API key stays in the worker environment and must never be copied into the sandbox. Sandbox provisioning and usage require separate approval.

## Verification

Run from this directory with Node.js 22:

```sh
node --test
```

Tests use deterministic in-memory Git Data API doubles. No live GitHub write, model credential, Render API key, sandbox, paid resource or production data is used.

## Parallel worker topology (planned)

ClearBlock should scale through bounded specialist workers, not by allowing several agents to push to the same branch.

- **Coordinator (single authority):** scans the queue, applies the policy gate, checks open-PR capacity, and assigns task IDs.
- **Builder lanes (parallel):** documentation, tests, UI, and behaviour-neutral refactors. Each task gets its own branch and issue lease; workers never share a working tree or task branch.
- **Verification lane (parallel):** runs focused tests and static checks against each isolated candidate branch.
- **Review lane (independent):** reviews the candidate diff and evidence; it cannot approve its own changes.
- **Integration/publisher (serialized):** the only lane allowed to open/update PRs. It rechecks the two-open-PR limit immediately before publishing and refuses stale leases.

Parallelism is bounded by available independent eligible issues, not a fixed worker count. The initial target is at most two concurrent builders plus one verification lane; increase only after lease contention, runner usage, and PR throughput are measured. One integration publisher prevents two builders from racing the global PR limit. If no independent tasks exist, workers stay idle rather than inventing work.

This topology is a design target, not an enabled autonomous coding system. The current queue monitor is read-only. GitHub write permissions, a model-provider credential/budget, and isolated execution remain separate founder approval gates. Until those gates are approved and the coordinator is tested, Actions jobs must not modify repository contents or publish PRs.

## Not implemented yet

- Integrating the coordinator with the production GitHub queue and lease client behind approved credentials.
- Implementing bounded specialist builder lanes and a single serialized PR publisher.
- Trusted approver identity verification at label/event level.
- Model-provider adapter, usage/cost limits and deterministic mock end-to-end flow.
- Render Sandbox SDK integration, restricted file transfer and fixed-command test runner.
- Retry/checkpoint orchestration, lease-aware PR publication and stale-worker fencing.
- Independent reviewer handoff.
- Render background-worker service creation, paid compute approval and activation.

## Always-on hosting

`worker` is the correct Render service type for this poll loop: it is a continuously running process that pulls/polls work and does not need inbound HTTP traffic. The process emits a heartbeat/scan log on each poll; Render worker services do not expose an inbound health-check URL.

The runtime is ready for a Render background-worker deployment, but **no Render service has been created or deployed**. Hosting requires choosing and approving a compute plan and recurring cost. The worker also remains read-only until a separate, explicitly approved GitHub write credential and the tested execution pipeline are available.
