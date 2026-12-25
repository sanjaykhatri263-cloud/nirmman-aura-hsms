# ClearBlock delivery queue

Last reconciled: 2026-12-25  
Status: Proposed queue on PR #202; becomes the operating source of truth only after approved merge. This file does not authorise a merge, deployment, restore, data migration, payment, or access to real member data.

## Operating rules

- Maximum two active implementation PRs. The repository inherited a larger open-PR backlog; no new PR or implementation stream is to be opened until the backlog is reconciled.
- Preserve useful branches. A parked or closed PR is not permission to delete its branch or discard commits.
- One primary roadmap step per implementation PR. Do not guess a roadmap step mapping; use `TBD` until acceptance criteria and dependencies are confirmed.
- Every step needs an exact PR/head SHA, passing required checks on that exact SHA, review evidence, and acceptance evidence before it can be marked done.
- Security, permissions, privacy, money/accounting, migrations, restore, production deployment, payments and real-member-data changes require independent review and explicit human approval.
- If a step is blocked, record the blocker and move to the next unblocked, low-risk task. Never work around an approval gate.
- Keep PRs small (target under 400 changed lines); split larger changes.
- Every PR that changes delivery state must update this queue or link the evidence that updates it.
- Agents use synthetic data only, least privilege, attributable identities and no self-approval.

## Current repository WIP state

- Open PRs at last inventory: 21 (PR #193 was closed as superseded after its exact permission fix was confirmed in #196).
- Target limit: 2 open implementation PRs.
- Current condition: inherited backlog exceeds target. Freeze new PR creation. Do not mass-close PRs just to change the count; park work with its branch and evidence preserved.
- Active implementation slots: **not assigned yet**. First complete dependency reconciliation and independent review. This is an explicit backlog-control state, not a claim that the existing PRs are complete.
- PR #202 is the governance/queue carrier and remains a draft. Its own CI must pass on the final queue commit before it is review-ready.

## Fast-pilot quality rails — adopted as proposed delivery doctrine

- Cut breadth and cosmetics, never correctness. Authentication/permissions, privacy, financial maths, auditability, backup/restore and accessibility fundamentals remain mandatory.
- Target 66 pilot steps at world-grade acceptance, 33 deferred and one committee decision. This is the target to reconcile, not permission to relabel the current register: it still contains 67 pilot / 22 defer / 1 decision / 10 scope_review.
- Draft rulebook added as `AGENTS.md` on this branch. It is not on main until this PR is independently reviewed and approved.
- Detailed rails and gaps are recorded in `docs/fast-pilot-quality-rails.md`: external acceptance oracles, CA/advocate sign-off sheets, route-permission tests, finance property/mutation tests, parallel-safe CI, two Playwright journeys (English/Marathi), and early old-register reconciliation.
- No evidence yet that the new test rails are implemented. Current CI is a single sequential job running `npm test`; `tests/app.test.js` is approximately 124 KB and includes a shared-state journey. Do not split it mechanically or parallelise stateful tests.
- Current package has zero runtime dependencies and uses Node's built-in test runner. fast-check, Stryker and Playwright are proposed development-only tools; adoption requires pinned versions, lockfile/security review and CI evidence.
- External source pack, signed CA/advocate decisions, ten approved financial scenarios, committee demo script, named daily pilot participants and reconciliation baseline remain outstanding.
- Keep migrations, `src/db.js`, shared auth/permissions and shared finance invariants single-agent/serial. No overlapping agents or parallel PRs may edit these shared areas.

## Priority queue

| Priority | Work item | Status | PR / exact head | Dependencies and blocker | Next safe action |
|---:|---|---|---|---|---|
| 1 | Security foundation and remediation | review_required | [#178](https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/pull/178) `11e9add89147ee6946a44df611aedeac01776e03`; [#179](https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/pull/179) `af91be9c3c98e637e037ab33a6a1f898d68c7c18` | Stacked base/remediation pair; security-sensitive. Historical exact-head CI passed on both, but independent security review and approved integration are still required. A concrete OTP scrub bypass exists in #179: its broad `NOT LIKE '%intentionally not retained%'` predicate can skip a body containing both a code and that phrase. #180 adds the exact-match regression/fix; #181 combines it with durable WAL pending/verified markers and retry-after-busy tests. This fix is blocked by the #180 ancestry divergence. | Obtain independent review; reconcile base and document findings. No merge until approval. |
| 2 | Resident request timeline integration | blocked | [#196](https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/pull/196) `e86711c6b56afdbbceb1734f93354b3926e39d3f` | Current PR description records exact-head `e86711c6b56afdbbceb1734f93354b3926e39d3f` with push and PR CI success (282 passed, 0 failed, 0 skipped). Reconfirm live branch SHA before integration; PR #179/#200 privacy and OTP fixes still require independent review. | Reconcile newer base-side changes in a security-reviewed branch; rerun exact-head CI. |
| 3 | Delivery controls and roadmap register | review_required | [#202](https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/pull/202) | Governance docs, validator and CI drift gate. New queue and reconciliation notes require a fresh exact-head run. | Verify push and PR CI on final head; then independent docs review. |
| 4 | Public demo configuration isolation | review_required_parked | [#197](https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/pull/197) `8ebb3d1d78f37516f7d0b9407adbd3a96092a2fe` | Historical exact-head CI passed. Current-build fix does not erase previously published artifact, history, forks, clones or caches. | Independent privacy review and complete exposure assessment; no history rewrite or visibility change without approval. |
| 5 | Private committee roster import | review_required_parked | [#198](https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/pull/198) `61c612c747f3ae48e9a871d1149399709a2cd934` | Historical exact-head CI passed. Current-source removal does not erase historical public Git objects or copies. | Independent privacy review and reachable-history/fork/cache assessment. |
| 6 | Security phase-2 corrections | blocked_diverged | [#180](https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/pull/180) `8d36794a5d75217ad0e46cbf8246e0eed3e67541` | 1 ahead / 18 behind current #179 head; merge base `5a5c9711e31576b42c1fc54b47894fb61261c823`; GitHub says not mergeable. #181 and #183 descend from it. | Independent security review and controlled ancestry reconciliation; no automatic rebase/cherry-pick. |
| 7 | OTP WAL recovery follow-up | blocked_by_180 | [#181](https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/pull/181) `88ece6279a80559bc54b454b42e740b31cf59e11` | Current compare against #179: 4 ahead / 18 behind, same merge base `5a5c9711e31576b42c1fc54b47894fb61261c823`. Includes exact-match OTP scrub and durable WAL pending/verified retry markers with restart assertions, but also carries the stale v47 uploader-relation backfill from #180. Its checkpoint helper checks `busy = 0` but does not retain #179's explicit log/checkpointed completeness assertion. Do not wholesale cherry-pick; reconcile OTP/WAL logic while preserving #179/#200 fail-closed NULL snapshots and stronger checkpoint verification. | Hold until #180 is reconciled; rerun exact-head CI after any change. |
| 8 | Restore master-key preflight | blocked_by_180 | [#183](https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/pull/183) `f4e7d93499295fd8f15aba872530d6183a47fcb7` | Descends from #181/#180. Historical exact-head CI passed; ancestry blocker inherited. | Hold until security chain is reconciled and independently reviewed. |
| 9 | Restore design and engine stack | parked_release_gate | [#184–#192](https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/pulls) | #184 design document; #185–#192 build process lock, journal, cutover, orchestration, confinement and integration. Descends from #183. Historical exact-head CI passed on reviewed heads; ancestry blocker inherited. In-place restore is not the preferred pilot route. | Keep branches intact. Prefer fresh-volume restore rehearsal on a disposable environment; no production restore. |
| 10 | Installable PWA | blocked_on_196 | [#199](https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/pull/199) `0ccc135ec634d8ba7c18c699e22f45282209fbda` | 32 ahead / 7 behind current #196 integration head; overlaps app shell and CSS/JS. Historical exact-head CI passed. | Reconcile after #196; add PNG/touch icons and perform Android/iOS device, accessibility and lifecycle tests. No install link yet. |
| 11 | Visual experience | parked_overlap | [#189](https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/pull/189) `0c1ecc0b7691e16fdd586b7929d2e8b6fc399a4d` | CSS/JS overlap with #199 and #196. Historical exact-head PR check passed. | Review together with PWA after security integration; do not merge independently. |
| 12 | Master reference documentation | parked_document_review | [#182](https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/pull/182) `94b0b21cadf794b08572e46e5c3d6f21f73b97bd` | 12-document bundle; product-roadmap file overlaps #13. Historical exact-head PR check passed. | Reconcile single source of truth and remove stale/contradictory claims before merge. |
| 13 | Drive storage architecture proposal | parked_architecture_decision | [#13](https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/pull/13) `3299213e38b6d249592b8da35afa3a3f6690782f` | 3 ahead / 167 behind main; not mergeable. Hosting/storage architecture remains undecided. | Preserve unique design material; wait for explicit hosting decision and conflict-aware docs review. |

## Other open work

- PR #193: closed as superseded by #196 after exact diff confirmation; branch and commit history remain intact.
- PR #195: previously closed as superseded by #196.
- PR #200: merged into the PR #179 security branch only; not a merge to main.
- PR #202 itself: draft governance PR. The PR description is the live pointer for exact-head CI evidence; every queue-changing commit requires fresh push and pull-request checks before review.
- All other open PRs not listed above remain backlog/parked until their purpose, dependency, exact-head checks and reviewer are confirmed. Do not infer completion from an old green run.

## Evidence and release gates

- Exact-head CI is necessary but not sufficient for security, privacy, finance, migration, restore or release acceptance.
- Independent reviewer must not be the PR author and must record findings and dispositions.
- Restore acceptance requires a disposable environment matching deployment filesystem/config layout, verified backup integrity, database integrity, audit chain, vault hashes, restart/recovery checks and documented operator procedure.
- Pilot restore preference: restore to a fresh volume, verify row counts and hashes, then cut over during an approved maintenance window.
- No production deploy, app-store submission, payment execution, real-member-data migration, external notification, repository visibility change, Git-history rewrite or paid infrastructure action without explicit approval.
- A roadmap step is complete only after approved merge, exact merged-SHA checks, acceptance evidence and required human sign-off. CI success on an unmerged branch is not completion.

## Next action

Keep the backlog frozen. Complete independent security review of #178/#179 and controlled reconciliation of #196's base. Before any OTP/WAL integration, explicitly remove the inherited #180/#181 legacy uploader-relation backfill and preserve the #179/#200 fail-closed NULL snapshot policy; integrate exact-match cleanup, durable WAL retry markers and full checkpoint-completion checks as one reviewed change. Do not begin PWA or restore integration until their upstream dependencies are resolved. Verify the final #202 CI after this queue file is committed, then request independent review; do not merge automatically. Exact-head CI evidence must be refreshed after every subsequent queue edit.

## H0-02 — open-PR backlog parking record (2026-12-25)

The inherited open-PR inventory was reconciled to the two-PR WIP limit. PR #202 (delivery governance) and PR #178 (security foundation) remain open as the two candidate workstreams. The following PR conversations were closed as parked; their head branches and commits were preserved, and each PR received a parking comment explaining its reopen conditions:

- #199 PWA; #198 private committee roster; #197 demo configuration isolation; #196 resident request timeline.
- #192, #191, #190, #188, #187, #186, #185, #184 restore design/engine stack.
- #183 restore master-key preflight; #181 OTP WAL recovery; #180 security phase-2 corrections; #179 security remediation.
- #189 visual experience; #182 master reference documentation; #13 Drive/storage architecture proposal.

Parking is administrative backlog control, not code rejection, acceptance, merge, or deletion. Reopen only after dependencies, externally grounded acceptance criteria, exact-head CI, and required independent review are ready. In particular, #179's OTP scrub bypass remains a known unresolved security issue; #180/#181's stale historical uploader-relation backfill and #181 checkpoint completeness concerns remain blockers. The restore chain remains subject to disposable-environment rehearsal and explicit restore approval.

Post-action live GitHub inventory: 2 open PRs (#202 and #178). No PR was merged; no branch was deleted; no production or real-member data was touched. No tests were run because this was an administrative PR-state change.
