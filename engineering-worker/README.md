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

## Isolated sandbox adapter contract (new, not activated)

`src/sandbox-contract.js` defines a strict orchestration boundary for a future disposable sandbox adapter. It accepts only tasks already admitted by the routine-task policy and passes only fixed symbolic check IDs; it never accepts model-authored shell commands. The adapter must prove both `networkPolicy: deny-all` and `filesystemMode: ephemeral`, and must return a short-lived workspace descriptor. The boundary checks lease ownership before workspace creation, after creation, and after checks, and always attempts workspace destruction once a valid workspace has been returned. Cleanup failure is surfaced as a task failure.

Resource limits are bounded (default: 10-minute wall clock, 2 GiB memory, 4 GiB disk). The create request contains no credentials. Results are validated for exact command identity and order. The returned result is explicitly non-publishable and does not represent a repository change.

The new `sandbox-contract` CI lane tests deny-all enforcement, fixed command IDs, lease loss, malformed results, ineligible-task rejection and cleanup on success/failure. All tests use an in-memory synthetic adapter. **No real sandbox, process runner, model provider, network access, GitHub write or paid infrastructure is implemented or activated.** A production adapter still needs independent security review and founder approval before provisioning or use.


## Model proposal contract (new, mock-tested; no live provider)

`src/model-contract.js` defines an injected provider interface for a future model adapter. It passes issue content as explicitly untrusted task data, limits request/output tokens, bounds file count and bytes, validates strict response shapes, rejects path traversal and protected society/security/backup paths, and restricts proposed paths by task type. The result is a proposal only: it does not write files, execute commands, change the repository or become publishable. The module makes no network calls and reads no credentials.

`test/model-contract.test.js` covers untrusted issue text, ineligible tasks, path traversal, protected files, task-type path boundaries, duplicate paths, token-budget violations and output-size limits. Tests use an injected synthetic provider. **No live model provider, API credential or paid model usage is configured.** This is a contract, not prompt-injection-proofing; a real provider adapter still requires independent review, sandboxed execution and explicit founder approval for credentials/spend.
