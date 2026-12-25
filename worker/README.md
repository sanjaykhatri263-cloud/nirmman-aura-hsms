# ClearBlock Coding Worker — observe-only foundation

This is the first persistent-process foundation. It polls the public GitHub Issues queue and logs issues carrying both `worker:ready` and `worker:approved`. It does **not** claim work, change GitHub, clone repositories, call a model, execute code, create branches or PRs, or deploy.

## Runtime

- Node.js 22.13+; zero runtime dependencies.
- Future Render service type: Background Worker; entry point: `node worker/index.js`.
- Default repository: `sanjaykhatri263-cloud/nirmman-aura-hsms`.
- Default polling: five minutes; minimum one minute for unauthenticated public GitHub API rate limits.
- Optional `GITHUB_TOKEN` is read from the environment only and never logged or written to disk.

## Queue contract

A candidate is an open, unlocked GitHub Issue (not a pull request) with both labels: `worker:ready` and `worker:approved`. These labels are queue metadata, not sufficient authorisation for future execution. Before execution, the worker must verify the trusted approver, enforce the safe-task allowlist and founder gates, and use an atomic claim/lease. GitHub labels alone are not a safe distributed lock.

## Safety boundary

Only `WORKER_MODE=observe` is accepted. `WORKER_EXECUTION_ENABLED=true` is rejected at startup. Logs contain issue number and URL only; issue bodies and titles are not logged. GitHub access is GET-only. SIGTERM/SIGINT abort the current poll and stop the loop cleanly.

## Not implemented

1. Atomic lease and stale-claim recovery.
2. Trusted-approver verification and safe-task policy.
3. Model-provider adapter, usage limits and cost controls.
4. Isolated sandbox, checkout and network/secret restrictions.
5. Test/repair/retry orchestration.
6. Two-open-PR enforcement and draft PR creation.
7. Independent reviewer handoff and founder approval workflow.
8. Render provisioning, secrets and activation.

These are explicit follow-on milestones. Do not add model credentials, GitHub write permissions, paid compute or production deployment in this foundation.

## Test

Run `node --test tests/coding-worker.test.js`; repository CI includes this test in `npm test`.
