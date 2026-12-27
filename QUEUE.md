# ClearBlock Delivery Queue

**Last reconciled:** 27 December 2026 (hosting consolidation milestone)  
**Controller:** [Autonomous Engineering Controller](docs/AUTONOMOUS-ENGINEERING-CONTROLLER.md)  
**Product reference:** [ClearBlock Master Project Reference](docs/CLEARBLOCK-MASTER-PROJECT-REFERENCE.md)  
**Governance:** [Delivery and Merge Governance](docs/delivery-governance-policy.md)

> This is the persistent work ledger, not a claim that every item has been freshly re-tested. Refresh exact branch heads, CI and review evidence before acting.

## Current baseline

- Current main immediately before this ledger reconciliation: `51e59f9d25da18626c43525612de416ee80bafd1` (live branch lookup, 27 Dec 2026).
- Controller document commit: `8858709c3ba073e5d3c2846f357f7d88371bc6c5`.
- Initial queue commit: `960733502bcb792a8e70bb7719ba025689430543`.
- Open PR limit: 2; currently occupied by #193 and #219.
- Canonical public sample-data demo: GitHub Pages at https://sanjaykhatri263-cloud.github.io/nirmman-aura-hsms/.
- The three duplicate Render static demos (`clearblock-interactive-sandbox`, `clearblock-stakeholder-demo`, `nirmman-aura-hsms-demo`) were suspended by user approval on 27 December 2026 and each suspension was verified with Render; services were retained, not deleted.
- The separate paid production web service in `render.yaml` (`nirmman-aura-hsms-live`) remains a proposed configuration only; it is not present as a created service and is not deployed. Activation remains founder-gated.
- No production deployment or real-society data use is authorised.

## Active queue

| ID | Priority | Work item | Status | Dependency / gate |
|---|---|---|---|---|
| CB-001 | P0 | PR #193 chairman-only ERASURE/GRIEVANCE closure | Awaiting formal independent GitHub APPROVE on exact head `bdb23148caf27430efb6effc0b1319383d54c41f`; then founder merge approval | Security/permission gate; no merge before both |
| CB-002 | P0 | PR #219 financial pilot remediation | Draft; independent review REQUEST CHANGES; six findings recorded | Split into narrow slices; founder decisions required for policy-dependent behaviour |
| CB-003 | P0 | PR #208 seed roster privacy replacement | Parked/closed unmerged; reviewed head `b80a586fd048d4997d6c17cec68175ff795f4e3a` | Wait for PR slot; clean branch from current main; fresh scan/CI/review |
| CB-004 | P1 | Establish autonomous engineering control tower and persistent ledger | Controller spec committed; queue now created | Continue operationalising protocol; no background runner claimed |
| CB-005 | P1 | Implement first least-privilege agent/CI orchestration slice | Independent security review: APPROVE WITH CONDITIONS; Stage A remains unimplemented and inactive | Review: `docs/stage-a-independent-security-review-2026-12-27.md`; resolve dispatch/ref, checkout credential, SHA pinning, strict JSON ledger and summary sanitization requirements; current admin settings must be reverified; explicit founder approval before workflow permissions or activation |
| CB-006 | P1 | Complete pilot acceptance checklist (67 checks) | v1.0 checklist and static test/evidence map committed; all 67 checks remain NOT RUN; mapped candidate tests and explicit gaps in `docs/pilot-acceptance-coverage-map-v1.md` | Recheck exact main; run full suite in controlled environment; convert high-risk gaps to tests; synthetic-only execution; no live-data authorization implied |
| CB-007 | P1 | Backup/restore and operational assurance | Not verified for current pilot candidate | Isolated backup retrieval/restore, atomicity and recovery tests |
| CB-008 | P2 | Browser/mobile/accessibility and end-to-end role journeys | Partially documented; current candidate not fully verified | Exact-head browser checks and accessibility evidence |
| CB-009 | P2 | AI Society Companion first safe vertical slice | Trust architecture and static implementation inventory committed; no generative AI runtime/provider/tool executor/evaluation harness established | Deterministic migration/pilot foundations first; define typed read-only query catalogue, server-derived context/policy gateway and synthetic evaluation before provider integration; explicit provider/data/cost approval required |
| CB-010 | P2 | Multi-society SaaS/commercialisation readiness | Roadmap exists; production capability not established | Tenant isolation, deployment model, onboarding, support and commercial validation |
| CB-011 | P2 | Product vision and pilot progress baseline | Recalculation required | Feature-level weighted inventory and versioned acceptance denominator |

## Detailed blockers and acceptance conditions

### CB-001 — PR #193
- PR: https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/pull/193
- Branch: `fix/service-request-resolution-permission`
- Reviewed head: `bdb23148caf27430efb6effc0b1319383d54c41f`
- Recorded exact-head CI: push `52078988779`, PR `52078994186`, both success.
- Independent technical review reported no Critical/High/Medium defects.
- Missing gate: a different GitHub account must submit formal APPROVE on the exact current head. Recheck current head and CI first. Then seek founder merge approval.
- Follow-up, not a merge blocker unless reclassified: add Secretary/Gate denial regression tests; consider duplicate concurrent resolution/audit behaviour.

### CB-002 — PR #219
- PR: https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/pull/219
- Branch: `pilot/three-day-bank-to-statement-acceptance`
- Reviewed head: `018a93644f05e1640fb86725e5e81bf141feacc3`
- Recorded exact-head CI: push `52072065858`, PR `52072070066`, both success.
- Independent review: REQUEST CHANGES. High: annual-close cross-period continuity; opening-balance integrity and incomplete statement CSV. Medium: bank match corroboration/unmatch; account inventory parser; migration CSV formula injection. Low: contradictory test title.
- Five founder/design questions are recorded in the PR description. Do not invent accounting, privacy or permission policy to unblock code.
- Keep draft; 29 files / 1,462 changed lines in reviewed snapshot exceeds 400-line target. Split narrowly.

### CB-003 — PR #208 privacy replacement
- Original PR: https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/pull/208
- Reviewed head: `b80a586fd048d4997d6c17cec68175ff795f4e3a`
- Independent review conditionally approved the privacy fix; current main still has the legacy roster seed exposure.
- When a PR slot opens, create a clean replacement from current main, include only the reviewed fix, run fresh privacy scan and CI, obtain fresh independent formal approval, then founder approval to merge. Prefer squash merge. Preserve the parked branch.

## Queue operating rules

- Pick the highest-priority ready task. A blocked task does not stop unrelated safe work.
- Keep at most two open PRs. Do not create a third.
- No substantial direct pushes to main; docs-only operational ledger updates are permitted when safe.
- Preserve parked branches and commits. No force-push or history rewrite.
- Routine reversible work may proceed autonomously under the delivery policy.
- Security/privacy, financial/accounting, migration/restore, real data, production, payments, external notifications, paid infrastructure, credentials and billing remain founder-gated.
- Each completed task must record exact commit/PR, exact-head CI, independent review state, acceptance evidence and deployment status separately.
- A merge is not a deployment; a demo deployment is not production readiness.

## Change log

- 2026-12-27: Added the autonomous engineering controller and persistent queue. This is documentation and process setup only; it does not activate a background agent or modify application behaviour.
- 2026-12-27: Added `docs/least-privilege-runner-design.md` after inspecting the current workflows, package scripts and repository tree. Read-only design only; no workflow, script, permission, secret, setting, provider, schedule or deployment was changed. The initial ChatGPT GitHub branch-protection read returned 403, so state was unknown to that connection at the time. The subsequent independent read-only review of baseline `f4ec399e893f67ba9369c3d4bfbae33ceb0892b9` reported HTTP 404 for classic branch protection, no rulesets and one collaborator (owner only); these are baseline observations and must be reverified in an authorized admin session before changes.
- 2026-12-27: Added `docs/pilot-acceptance-checklist-v1.md`, defining 67 atomic checks across governance, identity/privacy, resident/helpdesk/Gate, finance, migration/documents, security/recovery/operations, usability/accessibility and AI trust. All checks are explicitly NOT RUN; this is a checklist baseline, not pilot acceptance or go-live approval.
- 2026-12-27: Added `docs/pilot-acceptance-coverage-map-v1.md` after inspecting existing test files and test titles. This is a static candidate-coverage map only; it does not claim tests were run or acceptance checks passed. Financial continuity, bank matching, exports, real restore, browser/UAT, professional review and AI evaluation remain explicit evidence gaps.
- 2026-12-27: Rechecked exact-head CI for `5d1d86cbbf539ab450a95d3d4149ec82cd30f755`; run `52094637132` completed SUCCESS. The `test` job passed all steps, including `npm test`, sample-data demo build and public-output audit. This does not change the 67 acceptance checks from NOT RUN; automated CI is not equivalent to pilot acceptance.
- 2026-12-27: Reconciled queue on commit `e633e76210e0f18273ae5dbb6bdfa8d3f463f1a5`; its exact-head CI run `52094797630` and Pages workflow `52094797554` both completed SUCCESS.
- 2026-12-27: Added `docs/ai-companion-implementation-inventory-v1.md` after inspecting the repository tree, application wiring, package scripts, deterministic intelligence modules and committee guidance. Existing Society Brain/intelligence features are rule-based; committee companion/mentor are human/static workflows. A generative AI runtime, provider gateway, tool executor and AI evaluation harness are not established by the inspected implementation. No provider, secret, permission, deployment or app behaviour was changed.
- 2026-12-27: Recorded the independent Stage A security review as APPROVE WITH CONDITIONS in `docs/stage-a-independent-security-review-2026-12-27.md` and reconciled the runner design. The review's repository settings observations apply to baseline `f4ec399e893f67ba9369c3d4bfbae33ceb0892b9`; current administration settings remain unverified by this connection. No workflows, settings, permissions, collaborators, secrets or deployments were changed.
- 2026-12-27: Verified exact-main CI for `59e29cf1a155dcb2ace569e6418ce1436b32babc`; run `52095139753` completed SUCCESS. The run covered the documentation-only queue baseline correction. This does not constitute Stage A activation or pilot acceptance.\n

- 2026-12-27: Added diagnostic-only annual bank-period continuity regression coverage on branch `test/annual-bank-period-continuity-regression`. Latest exact head `6e9159adef767082aaf73d865b2d724203b0b1f3`; CI run `52095836229` completed FAILURE with 279 passed / 1 failed. The sole failure is the intended defect probe: a next-period opening balance that differs from the prior closing balance returns `PASS` instead of expected `EXCEPTION`; the matching-period positive case passes. The parser patch in the same diagnostic branch accepts indented/multiple/case-insensitive `Accounts:` declarations and normalizes whitespace; its new parser tests passed in that run. This branch inherits PR #219's 29-file feature history (93 commits ahead / 19 behind main at check), so it is not PR-ready and must not be merged as-is. No annual-close financial implementation was changed; no PR was opened because #193 and #219 occupy both slots. Rebuild any extracted parser/test slice on a clean base after PR #219 is split or integrated.
- 2026-12-27: Rechecked PR #193 and #219. PR #193 remains open/non-draft at head `bdb23148caf27430efb6effc0b1319383d54c41f`; the only recorded review is an author-account COMMENTED assessment from an older head, so no formal independent APPROVE exists. PR #219 remains open/draft at head `018a93644f05e1640fb86725e5e81bf141feacc3`, with no formal GitHub reviews recorded; its independent REQUEST CHANGES report and five founder/design questions remain controlling. No merge or deployment authorized.

- 2026-12-27: Independent read-only review received for diagnostic branch `test/annual-bank-period-continuity-regression`, exact head `6e9159adef767082aaf73d865b2d724203b0b1f3`; verdict **REQUEST CHANGES**. Reviewer independently confirmed the continuity mismatch fixture is valid and exposes a real defect: `assessBankYearCoverage()` returns PASS when the next period opens at 250 while the prior period closes at 150. Focused test result: 14 passed / 1 failed; exact-head CI `52095836229` failed for this expected regression. Parser patch is an improvement, but review found case-variant duplicate account names are not deduplicated and free-text declaration parsing can silently omit or misinterpret entries (including the current hint's trailing prose). Additional tests needed for empty declarations, CRLF and case-variant duplicates; define a strict grammar or replace free-text parsing with structured inventory. Reviewer also identified an unresolved scope question about continuity from the prior financial year. The review was read-only and is not formal GitHub approval.
- Disposition: retain this branch as diagnostic evidence only; it inherits PR #219 history and is not PR-ready. Do not merge, cherry-pick the parser patch blindly, or implement annual-close financial behavior without a scoped design and founder approval. When a PR slot becomes available, first isolate parser/grammar behavior on a clean current-main branch; keep annual continuity implementation and tests together, define same-account isolation and prior-year boundary behavior, then obtain independent review and exact-head green CI. Both open PR slots remain occupied by #193 and #219 at this checkpoint.

- 2026-12-27: Consolidated public demo identity. README now identifies GitHub Pages as the sole public sample-data demo and distinguishes the uncreated paid production Render configuration from demo hosting. All three duplicate Render static demos were suspended and verified after user approval; they were not deleted. Queue hosting status reconciled. Documentation-only; no application code, PR state, production service, secrets, data or billing changed.

- 2026-12-27: Received a further read-only technical review of PR #193 at unchanged exact head `bdb23148caf27430efb6effc0b1319383d54c41f`. Report verdict: **APPROVE WITH CONDITIONS**. It reports exact-head CI runs `52078988779` and `52078994186` SUCCESS, and a detached-worktree run of `tests/app.test.js` with 68/68 passing. Additional HTTP probes covered the 6-role × 4-request-kind authorization matrix, valid CSRF, unauthenticated requests, already-closed requests, concurrent duplicate closure, GATE assignment rejection, Secretary triage scope, and the linked active/completed work-order guard. Reported behavior matched expectations; no Critical/High/Medium defects identified. Low follow-up: move request status read into the transaction and append resolution audit only when the guarded UPDATE changes exactly one row; add explicit Secretary/GATE regression tests. Informational policy question: Secretary/Treasurer can still read and triage ERASURE/GRIEVANCE requests although only Chairman can close them. The report states the connected GitHub identity is the PR author (`sanjaykhatri263-cloud`), so despite extensive technical evidence it is **not an independent formal GitHub approval**. PR #193 remains open and unmerged; exact-head independent formal APPROVE from a different GitHub identity and explicit founder merge approval are still required. Base is 20 documentation-only commits behind current main at `c487855ce795410baa1a428c88ea629f52129703`; application/test files are reported unchanged across that drift. Keep the low-risk hardening and scope question as follow-up work, not as grounds to bypass the approval gates. No code, PR state, settings or deployment changed during this review reconciliation.

- 2026-12-27: Reconciled live PR and branch state after the latest PR #193 technical report. PR #193 remains OPEN, non-draft, exact head `bdb23148caf27430efb6effc0b1319383d54c41f`; formal review list still contains only one author-account COMMENTED review (no independent APPROVE). Exact-head push CI `52078988779` and PR CI `52078994186` are SUCCESS. Current compare against main `80ea0046cf288f8379c7ee7f0c9923037e71b6f8`: 8 commits ahead / 23 behind, merge base `f4b743347a7f7d6f50f44a4974d1f4004975378f`; GitHub reports mergeable false. The PR's application diff remains limited to `src/pages/admin.js` and `tests/app.test.js`, but base reconciliation is required before any merge attempt. No merge or branch mutation performed.
- 2026-12-27: Rechecked PR #219 exact head `018a93644f05e1640fb86725e5e81bf141feacc3`: remains OPEN/DRAFT, 87 commits ahead / 24 behind main, 29 files and 1,462 changed lines; no formal GitHub reviews recorded. Push CI `52095454173` and earlier PR/push runs `52072070066` / `52072065858` report SUCCESS on the reviewed head. A further author-side source audit found a financial-statement presentation/export defect: incomplete or duplicate opening-balance snapshots still yield numeric running balances in HTML and CSV, despite warnings that missing categories are unknown. Keep draft; independent review must include fail-closed presentation/export tests for missing, duplicate and complete unique category snapshots. This is a display/export integrity issue; do not infer or alter accounting treatment. Five founder policy/design decisions and earlier REQUEST CHANGES findings remain unresolved.
- 2026-12-27: Read-only GitHub branch metadata for current `main` (`80ea0046cf288f8379c7ee7f0c9923037e71b6f8`) reports `protected: false` and protection disabled. No branch-protection or ruleset settings were changed. Treat enforcement as absent until an authorized admin review confirms otherwise; any change to branch rules/permissions remains founder-gated. Current-main push CI `52098623760` completed SUCCESS; GitHub Pages workflow `52098623769` was still in progress at last check.


- 2026-12-27 (evening) — Live revalidation against GitHub:
  - `main` before this documentation-only ledger update: `51e59f9d25da18626c43525612de416ee80bafd1`; GitHub reports branch protection disabled (`protected: false`). Do not change branch rules or permissions without founder approval.
  - Root `QUEUE.md` exists on main (blob `8a010537fea5c9027715a9a8e7a0ef1e759a695d`); earlier 404/absent reports are stale and superseded. `docs/product-roadmap.md` also exists. This remains the persistent queue; no competing ledger created.
  - Open PRs remain exactly 2/2: #193 at `bdb23148caf27430efb6effc0b1319383d54c41f` and #219 at `018a93644f05e1640fb86725e5e81bf141feacc3`. Both are diverged/non-mergeable per current PR metadata; do not rebase or merge automatically.
  - #193 exact-head push CI `52078988779` and PR CI `52078994186` SUCCESS; only submitted review remains owner-account COMMENTED (not independent APPROVE); no inline review threads returned. CB-001 remains blocked on a different GitHub identity's formal APPROVE on exact head and founder merge approval.
  - #219 exact-head push CI `52095454173` and PR CI `52072070066` SUCCESS; no formal reviews and no inline review threads returned. Existing independent REQUEST CHANGES findings remain controlling: annual-close cross-period continuity, incomplete/duplicate opening-balance statement presentation and export completeness, plus bank-match corroboration and other review items. Keep draft. Do not invent accounting/presentation policy; founder/CA decisions and narrow reviewed slices are still required.
  - Current-main push CI runs `52121373129`, `52098731451` and `52098731455` all completed SUCCESS on `51e59f9d25da18626c43525612de416ee80bafd1`. GitHub Status public history shows no open Actions incident; the Dec 22 code-scanning/quality-run incident was resolved at 16:43 UTC.
  - Stage A remains unimplemented/inactive. Its independent review is APPROVE WITH CONDITIONS, not formal GitHub approval or founder activation. Conditions include main-only dispatch, exact SHA checkout, persist-credentials false, full-SHA action pins, strict JSON ledger validation and sanitized summaries; security/access and workflow-permission changes remain founder-gated.
  - Next ready safe work: continue read-only evidence mapping and prepare narrow isolated tests/docs for #219's non-policy parser/CSV safety issues only after confirming exact current source and base. Keep accounting rules, member balances, migrations, permissions and Stage A activation gated. The 67 pilot acceptance checks remain NOT RUN.
  - No merge, deployment, restore, real-member data, payment, external notification, credential or paid infrastructure change in this run.