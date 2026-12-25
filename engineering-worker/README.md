# ClearBlock Coding Worker — policy, queue and lease prototypes

This directory contains read-only task admission and queue scanning plus a prototype durable lease store. It does not invoke a model, execute repository code, create implementation branches, or publish pull requests.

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

Lease changes create a commit whose parent is the exact lease-branch head that was read, then update the ref with `force: false`. GitHub documents that non-force ref updates must be fast-forward updates. Two competing commits based on the same old head therefore cannot both advance the ref: one wins and the other retries against the new head. The store supports acquire, bounded renew, release, expiry recovery and a current-owner check. It uses a clock-skew grace period and requires a remaining-time margin before a worker may publish.

This is a prototype coordination mechanism, not yet integrated into the queue controller. Lease branches are retained for auditability; automated cleanup is not implemented. The worker's GitHub App will need narrowly scoped Contents read/write permission for this mechanism. That permission is not granted to a worker and remains a founder approval gate.

Reference: [GitHub REST API — Git references](https://docs.github.com/en/rest/git/refs) (`force: false` prevents overwriting work with a non-fast-forward update).

## Execution sandbox boundary

Agent-generated code must run in a disposable isolated sandbox, not in the long-running worker process. Render Sandboxes are currently in public beta. Every sandbox must explicitly use `deny-all` or a narrowly scoped HTTPS allowlist; the documented default for a new sandbox is allow-all. The Render API key stays in the worker environment and must never be copied into the sandbox. Sandbox provisioning and usage require separate approval.

References: [Render Sandboxes](https://render.com/docs/sandboxes) and [Sandbox network policies](https://render.com/docs/sandboxes-creating#network-policy).

## Verification

Run from this directory with Node.js 22:

```sh
node --test
```

Tests use deterministic in-memory Git Data API doubles. No live GitHub write, model credential, Render API key, sandbox, paid resource or production data is used.

## Not implemented yet

- Integrating the lease store into a single queue controller and two-PR guard.
- Trusted approver identity verification at label/event level.
- Model-provider adapter, usage/cost limits and deterministic mock end-to-end flow.
- Render Sandbox SDK integration, restricted file transfer and fixed-command test runner.
- Retry/checkpoint orchestration, lease-aware PR publication and stale-worker fencing.
- Two-open-PR enforcement at both claim and publish time in the live controller.
- Independent reviewer handoff, Render worker Blueprint/service and activation.

No worker credentials, GitHub write permissions, paid compute, production deployment or live model calls are part of this prototype.
