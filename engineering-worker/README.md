# ClearBlock Coding Worker — prototype policy module

This directory contains the first read-only implementation slices for issue #207: fail-closed task eligibility, repository PR-capacity enforcement, and a GitHub Issues/PR scanner. It does not claim tasks, invoke a model, execute repository code, create branches or publish pull requests.

## Task admission contract

A task is eligible only when all of these are true:

1. It is an open GitHub Issue, not a pull request.
2. A human has applied `worker:ready`.
3. No blocker / founder-approval label is present.
4. `## Worker classification` contains exactly an allow-listed `type` (`docs`, `tests`, `ui`, `refactor`, `dependency-patch`) and `risk: routine`.
5. `## Acceptance criteria` contains at least one concrete list item.

The model cannot self-assign a classification or override an approval label. Security, permissions, finance/accounting, destructive or real-data migrations, restore, production deployment, payments, external notifications, paid infrastructure and credential changes are excluded by explicit blocker labels and remain founder-controlled.

Before claiming a task or creating a PR, the controller must independently count open repository PRs. Work is paused at two open PRs. The read-only scanner queries open Issues and open PRs, paginates issue results, excludes PR records returned by the Issues API, and fails closed if the issue scan is incomplete. It selects the oldest eligible task only when fewer than two PRs are open.

## Verification

Run from this directory with Node.js 22:

```sh
node --test
```

The scanner accepts an optional token for rate-limit headroom, but its tests use mocked fetch responses and no live credentials. No runtime dependencies are required.
