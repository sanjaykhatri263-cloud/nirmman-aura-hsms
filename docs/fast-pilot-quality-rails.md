# Fast pilot, unchanged correctness bar

Status: proposed engineering execution plan on draft PR #202. This document records work to do; it does not claim the rails or pilot features are implemented.

## Delivery principle

Cut breadth, cosmetics and nice-to-haves. Do not cut authentication, permissions, privacy, financial correctness, auditability, backup/restore or accessibility fundamentals. Target the agreed 66 pilot steps at world-grade acceptance; defer the agreed 33; retain one explicit committee decision. The current register still says 67 pilot / 22 defer / 1 decision / 10 scope_review, so no automatic reclassification is authorised by this plan. Reconcile the ten scope-review items and obtain the owner's scope decision before changing the register.

## Build the rails before pilot features

| Rail | Required outcome | Current evidence / gap | Exit evidence |
|---|---|---|---|
| External-rule acceptance | Each pilot step has a measurable test sourced from a bye-law/statutory clause, signed CA rule, approved financial scenario or committee-approved demo script. | The 100 legacy criteria remain TBD; external source pack and signatories are not yet recorded. | Rule ID/source, expected result, test fixture, owner and signed review recorded per applicable rule. |
| Expert sign-off | One-page CA/advocate checklist per rule: source clause, interpretation, expected outcome, yes/no decision, reviewer, date and conditions. | No completed CA/advocate sign-offs are evidenced in this repository. | Signed checklist converted to immutable acceptance fixture; disagreements remain blocked, not guessed. |
| Permission rail | A route inventory and regression suite prove anonymous denial, role/capability allow and deny, object-level boundaries and CSRF/origin controls. | Global private-by-default boundary exists in `src/app.js`; a complete route-permission matrix and dedicated regression suite are not yet evidenced. | Every sensitive route/action mapped to an explicit capability and tested for allow/deny across relevant roles. |
| Finance rail | Property-based invariants cover bills, receipts, deposits, reversals, refunds, allocation, rounding and ledger balance. Mutation tests demonstrate that sign/rounding defects are caught. | Existing tests run with Node's built-in test runner; no fast-check/Stryker harness is evidenced. | Deterministic seeded property suite, meaningful mutation score/kill report, CA-approved examples and exact-SHA CI. Tools remain dev-only. |
| CI feedback | Run affected tests on each push; run full suite before merge; split long jobs safely; preserve demo safety checks. | Current workflow has one sequential test job and runs `npm test`; `tests/app.test.js` is approximately 124 KB and contains a shared-state HTTP journey. | Parallel jobs for isolated test groups, serial handling for shared-state journeys, test selection documented, full suite and demo audit required before merge. |
| Browser journeys | Two Playwright journeys cover critical resident tasks in English and Marathi, including denial/error states and mobile viewport basics. | No Playwright dependency or browser journey is evidenced in the current package manifest. | Browser tests run in CI on synthetic data; language assertions and screenshots/artifacts contain no personal data. Playwright is dev-only. |
| Engineering rulebook | Every agent reads `AGENTS.md`; shared-file ownership and money, route, migration, language and privacy rules are explicit. | `AGENTS.md` is added on this draft governance branch; it is not yet on main. | Independent review, merge approval and proof the file is visible on the approved base branch. |
| Human pilot loop | Short daily observation with secretary and one guard; run old register in parallel; reconcile every rupee before cutover. | No named participants, schedule, approved script or reconciliation baseline is evidenced. | Committee-approved script, named participants, issue log, signed daily reconciliation and explicit cutover decision. |

## Sequence and controls

1. Reconcile scope and dependency inventory. Confirm the 66/33/1 target against permanent step IDs; do not treat the existing 67/22/1/10 provisional register as the final allocation.
2. Establish external acceptance oracles. Collect source clauses, CA decisions, ten finance scenarios and committee scripts; create one-page sign-off sheets before implementation work.
3. Harden the test pipeline. Split the large test suite without changing assertions; add affected-test execution and parallelise only independent suites. Keep the existing full suite and demo safety audit mandatory.
4. Establish permission and finance rails. Build the route-capability matrix first. Add property-based tests and mutation testing as development-only dependencies; no money-core implementation until the invariants and expected rounding are signed off.
5. Establish the two browser journeys. Use synthetic accounts and data; English and Marathi; test a critical resident journey and a permission-denied journey at mobile and desktop sizes.
6. Begin narrow pilot slices. One primary step per PR, target under 400 changed lines, feature flag unfinished behaviour, exact-head CI and independent review. Keep migration/shared-file work serial.
7. Start supervised parallel operations early. Use a committee-approved old-register comparison and daily rupee-level reconciliation. No production data import or cutover without explicit approval.

## Test suite split: safe method

The current `tests/app.test.js` is about 124 KB and documents a shared-state HTTP integration journey. Do not mechanically split it by line count. First inventory test cases and shared setup; extract only independent, feature-cohesive tests into focused files; retain shared lifecycle tests as serial; compare test names/counts and coverage before/after; run the full suite on the exact resulting SHA. Any changed or dropped assertion is a blocker.

## Proposed development-only tools

- `fast-check`: property-based generation for money and ledger invariants.
- `Stryker`: mutation testing for critical arithmetic, comparisons and rounding boundaries.
- `Playwright`: browser journeys in English and Marathi.
- Keep all three out of production/runtime dependencies. Pin versions and review lockfile/licensing/security before adoption.

## One-page expert review template

For each rule record: (1) permanent step and rule ID; (2) exact source clause/scenario and version/date; (3) proposed interpretation; (4) inputs and expected outputs; (5) prohibited outcomes/edge cases; (6) yes/no decision; (7) reviewer name/qualification, date and signature; (8) conditions or unresolved questions. A “no” or conditional answer blocks the dependent implementation until resolved. The reviewer does not need to review code to approve the rule oracle.

## Release rule

A pilot step is complete only when its externally grounded acceptance tests pass on the exact merged SHA, required independent review is recorded, relevant expert/committee sign-off exists, accessibility and language checks pass where applicable, and no unresolved security/privacy/finance/restore gate remains. A green CI badge alone is never sufficient.
