# ClearBlock Coding Worker — prototype policy module

This directory is the first implementation slice for issue #207. It is deliberately limited to the fail-closed task eligibility policy and repository PR-capacity guard. It does not poll GitHub, claim tasks, invoke a model, execute repository code, create branches or publish pull requests.

## Task admission contract

A task is eligible only when all of these are true:

1. It is an open GitHub Issue, not a pull request.
2. A human has applied `worker:ready`.
3. No blocker / founder-approval label is present.
4. `## Worker classification` contains exactly an allow-listed `type` (`docs`, `tests`, `ui`, `refactor`, `dependency-patch`) and `risk: routine`.
5. `## Acceptance criteria` contains at least one concrete list item.

The model cannot self-assign a classification or override an approval label. Security, permissions, finance/accounting, destructive or real-data migrations, restore, production deployment, payments, external notifications, paid infrastructure and credential changes are excluded by explicit blocker labels and remain founder-controlled.

Before claiming a task or creating a PR, the controller must independently count open repository PRs. Work is paused at two open PRs. This helper implements the count boundary but does not yet perform the GitHub query.

## Verification

Run from this directory with Node.js 22:

```sh
node --test
```

No runtime dependencies or credentials are required.
