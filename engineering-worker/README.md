# ClearBlock Coding Worker — queue monitor and execution foundations

This directory contains the fail-closed task policy, read-only GitHub queue scanner, atomic Git-ref lease prototype, bounded coordinator, default-off publisher boundary and mock-only task execution harness.

## Current runtime

Run with Node.js 22:

```sh
GITHUB_OWNER=sanjaykhatri263-cloud GITHUB_REPO=nirmman-aura-hsms npm run worker:start
```

The worker polls open GitHub Issues and PRs every five minutes by default (configurable with `WORKER_POLL_INTERVAL_MS`), writes structured heartbeat/scan events to stdout, and handles SIGTERM/SIGINT cleanly. For a public repository it can read queue data without a token; the five-minute default stays within the unauthenticated API rate limit. Set `GITHUB_READ_TOKEN` only if authenticated read access is required.

This first long-running runtime is intentionally **read-only**. It reports the next eligible task but does not claim it, invoke a model, write to GitHub, create branches/PRs, or execute repository code.

## Task admission contract

A task is eligible only when it is an open GitHub Issue (not a PR), has a human-applied `worker:ready` label, has no blocker/founder-approval label, declares exactly one allow-listed type (`docs`, `tests`, `ui`, `refactor`, `dependency-patch`) and `risk: routine`, and has at least one concrete acceptance-criteria list item. The gate fails closed. Security, permissions, finance/accounting, destructive or real-data migrations, restore, production deployment, payments, external notifications, paid infrastructure and credential changes remain founder-controlled.

The scanner reads open Issues and PRs, paginates issue results, excludes PR records returned by the Issues API, and fails closed if the issue scan is incomplete. It selects the oldest eligible task only when fewer than two PRs are open.

## Durable atomic lease prototype

`src/git-ref-lease.js` stores one lease on a dedicated Git branch per issue (`clearblock-worker-lease-issue-N`). The lease record contains the worker ID, timestamps and a SHA-256 hash of a random capability token; the raw token is never written to GitHub.

Lease changes create a commit whose parent is the exact lease-branch head that was read, then update the ref with `force: false`. Two competing commits based on the same old head therefore cannot both advance the ref: one wins and the other retries against the new head. The store supports acquire, bounded renew, release, expiry recovery and a current-owner check. It uses a clock-skew grace period and requires a remaining-time margin before a worker may publish.

This is a prototype coordination mechanism, not yet integrated into a write-capable queue controller. Lease branches are retained for auditability; automated cleanup is not implemented. The GitHub App will need narrowly scoped Contents read/write permission for this mechanism. That permission remains a founder approval gate.

## Bounded coordinator and publisher

`src/coordinator.js` reads the complete issue queue and open-PR count, admits only policy-approved routine issues, and reserves at most two independent issue leases. It reduces builder slots to the remaining two-PR capacity, skips tasks already leased by another coordinator, and releases each lease after execution. Every executor receives `assertLeaseCurrent()`; stale leases block execution, and execution/release failures are surfaced.

`src/publisher.js` provides a default-off draft publication boundary. It serializes calls, re-reads queue state, enforces the two-open-PR limit, checks issue eligibility and both task/global publisher leases immediately before an injected publication adapter. It has no built-in GitHub write adapter and returns `disabled` unless explicitly enabled. No live GitHub write is enabled.

## Mock-only execution harness (new)

`src/mock-executor.js` adds a deterministic execution boundary for tests. It maps each allow-listed task type to fixed **symbolic check IDs** (for example `tests:unit`); it does not invoke a shell, process, filesystem, model, Git client or network API. An injected mock runner returns structured results, which are validated for exact order, command identity and exit-code shape. When coordinated, the executor renews its lease before and after checks, with ownership and remaining-time revalidation; it reports failures without creating artifacts or making work publishable.

`test/mock-execution-e2e.test.js` exercises the complete synthetic path: queue admission → issue lease → mock checks → default-disabled publisher → lease release. It proves the adapter is not called and no repository change or PR is produced. This is an orchestration proof, **not** a real test-command runner or AI coding agent.

## GitHub Actions queue scan

`.github/workflows/clearblock-queue-scan.yml` runs a read-only scan every 15 minutes and supports manual dispatch. It uses short-lived `GITHUB_TOKEN` permissions limited to read-only repository/issue/PR data. The scheduled workflow becomes active only after merged to the repository's default branch.

`.github/workflows/engineering-worker-tests.yml` runs nine specialist test lanes in parallel: policy, GitHub queue, Git-ref lease, runtime, queue scan, coordinator, publisher, mock executor and mock end-to-end orchestration. These are verification jobs, not AI coding agents.

## Verification

Run the full worker suite with Node.js 22:

```sh
npm run worker:test
```

Or run a focused test file:

```sh
node --test engineering-worker/test/mock-executor.test.js
node --test engineering-worker/test/mock-execution-e2e.test.js
```

Tests use synthetic issues and deterministic in-memory doubles. No live GitHub write, model credential, Render API key, sandbox, paid resource or production/member data is used.

## Isolation and approval boundaries

Agent-generated code must eventually run in a disposable isolated sandbox, not in the long-running worker process. Any sandbox must explicitly use `deny-all` or a narrowly scoped HTTPS allowlist; never rely on an allow-all default. Sandbox provisioning and usage require separate approval. The Render API key must stay in the worker environment and never be copied into a sandbox.

The topology remains: one coordinator, at most two isolated builders, parallel verification, independent review, and one serialized integration publisher. No workers share a working tree or task branch. The PR ceiling remains two.

## Not implemented / not activated

- Real model-provider adapter, usage/cost controls and prompt-injection containment.
- Real fixed-command test runner in an isolated disposable sandbox.
- Render Sandbox SDK integration, restricted file transfer and cleanup.
- Stale-worker fencing across a real isolated execution process and publication lifecycle (the coordinator now exposes token-bound lease renewal to executors).
- Trusted approver identity verification at label/event level.
- Independent reviewer handoff.
- Production GitHub write adapter and narrow write credential.
- Render background-worker service creation, paid compute approval and activation.

The long-running poller is read-only. The coordinator, mock executor and publisher boundary are testable modules but are not wired into a live autonomous service. No Render service has been created or deployed.

## Isolated execution boundary (new, adapter contract only)

`src/sandbox-executor.js` defines the fail-closed boundary for a disposable execution environment. It accepts only a complete injected sandbox adapter, requests `networkPolicy: "deny-all"` with no secrets, uploads bounded text files after rejecting traversal and credential paths, and invokes only the fixed `npm test` argv (never a model-supplied shell command). It checks the task lease before and after execution and always attempts sandbox termination. If cleanup cannot be confirmed after a successful run, the task is treated as failed.

This is **not yet a live sandbox integration**: no Render Sandbox SDK adapter is wired, no Render API key or sandbox resource exists, and there is deliberately no local-process fallback. The worker host executes no task code until a real isolated adapter is supplied and independently reviewed. Tests use a fake adapter only. The adapter contract is a major safety prerequisite, not evidence that untrusted code is already isolated in production.

## Provider-neutral planning boundary (new, mock-only)

`src/task-planner.js` adds a provider adapter contract and deterministic mock provider. It passes only bounded issue fields as JSON data alongside a policy prompt that treats issue text as untrusted input. Provider output is strictly schema-checked, size-limited and path-validated; arbitrary command fields and credential paths are rejected. The result is a proposal only (`applied=false`, `executed=false`, `published=false`). No live model provider, API credential, patch application, shell execution or PR publication is wired.

## Opt-in Gemini planner adapter (new, disabled by default)

`src/gemini-provider.js` adds a provider adapter for Gemini structured JSON planning. It requires explicit `enabled: true`, a caller-supplied API key, and a bounded per-instance call budget (1–20); it has bounded input/output and timeout settings, sends the key only in the request header, and withholds provider response bodies from errors. It has no patch, GitHub, shell, filesystem or execution capabilities. Tests use an injected fake fetch and make no network calls. No API key is configured and the adapter is not activated; API credentials and billing require founder approval.
