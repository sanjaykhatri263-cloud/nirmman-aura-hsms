# ClearBlock Coding Worker — queue monitor and execution foundations

This directory contains the fail-closed task policy, read-only GitHub queue scanner, atomic Git-ref lease prototype, and a long-running Node.js queue-monitor process.

## Current runtime

Run with Node.js 22:

```sh
GITHUB_OWNER=sanjaykhatri263-cloud GITHUB_REPO=nirmman-aura-hsms npm run worker:start
```

The worker polls open GitHub Issues and PRs every five minutes by default (configurable with `WORKER_POLL_INTERVAL_MS`), writes structured heartbeat/scan events to stdout, and handles SIGTERM/SIGINT cleanly. For a public repository it can read queue data without a token; the five-minute default stays within the unauthenticated API rate limit. Set `GITHUB_READ_TOKEN` only if authenticated read access is required.

This first long-running runtime is intentionally **read-only**. It reports the next eligible task but does not claim it, invoke a model, write to GitHub, create branches/PRs, or execute repository code. This makes the process safe to host before the write-capable execution pipeline and approval controls are complete.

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

## Execution sandbox boundary

Agent-generated code must run in a disposable isolated sandbox, not in the long-running worker process. Render Sandboxes are currently in public beta. Every sandbox must explicitly use `deny-all` or a narrowly scoped HTTPS allowlist; the documented default for a new sandbox is allow-all. The Render API key stays in the worker environment and must never be copied into the sandbox. Sandbox provisioning and usage require separate approval.

## Verification

Run from this directory with Node.js 22:

```sh
node --test
```

Tests use deterministic in-memory Git Data API doubles. No live GitHub write, model credential, Render API key, sandbox, paid resource or production data is used.

## Not implemented yet

- Integrating lease acquisition into a single queue controller and two-PR guard.
- Trusted approver identity verification at label/event level.
- Model-provider adapter, usage/cost limits and deterministic mock end-to-end flow.
- Render Sandbox SDK integration, restricted file transfer and fixed-command test runner.
- Retry/checkpoint orchestration, lease-aware PR publication and stale-worker fencing.
- Independent reviewer handoff.
- Render background-worker service creation, paid compute approval and activation.

## Always-on hosting

`worker` is the correct Render service type for this poll loop: it is a continuously running process that pulls/polls work and does not need inbound HTTP traffic. The process emits a heartbeat/scan log on each poll; Render worker services do not expose an inbound health-check URL.

The runtime is ready for a Render background-worker deployment, but **no Render service has been created or deployed**. Hosting requires choosing and approving a compute plan and recurring cost. The worker also remains read-only until a separate, explicitly approved GitHub write credential and the tested execution pipeline are available.
