# Security PR Stack — preliminary integrated review

**Review date:** 24 December 2026  
**Repository:** `sanjaykhatri263-cloud/nirmman-aura-hsms`  
**Scope:** Cumulative security branch represented by PR #181.  
**Status:** Preliminary evidence review — **not** a security certification, final independent approval, merge recommendation, or release authorisation.

## 1. Exact candidate examined

- Cumulative branch: `security/phase-2-wal-recovery`
- Candidate commit: `88ece6279a80559bc54b454b42e740b31cf59e11`
- PR: [#181 — Close OTP WAL recovery gap](https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/pull/181)
- PR base: `security/phase-2-review-corrections` (PR #180)
- Comparison against `main` (`85373e2388e75b22d475f34ddfade885c5a7aae5`): **70 commits ahead, 0 behind**, 18 changed paths.
- Exact-head GitHub Actions pull-request run: [run #1906](https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/actions/runs/51521377100) — completed successfully.
- The cumulative branch contains the earlier #178 → #179 → #180 work in its ancestry. The successful #181 exact-head run is therefore stronger integrated-tree evidence than considering the individual PR runs alone.

The branch remains an open draft PR. No changes are merged to `main`.

## 2. What the evidence supports

The cumulative diff against `main` includes:
- OTP cleanup and WAL recovery changes in `src/db.js`.
- PDF/OCR extraction and subprocess resource bounds in `src/textEngines.js`.
- Document visibility and member export changes in `src/pages/member.js` and `src/documents.js`.
- Preflight checks, notification handling and migration hardening.
- Regression coverage in application, preflight and security test files.

CI success establishes that the configured automated workflow passed for this exact branch head. It does not establish live-host restore success, legal compliance, accounting correctness, or absence of all security defects.

## 3. Confirmed residual issue: F10 remains open

A source inspection of `src/pages/member.js` at the candidate branch confirms:

- `dashboard(r)` calls `needFlat(r)` and then `statementFor(db, flat.id, today)` without an OWNER/CO_OWNER relationship check.
- `actionCenter(r)` also calls `statementFor(db, flat.id, ...)` without that relationship check.
- `statementPage(r)` calls `needFlat(r)` and `statementFor(db, flat.id, today)` without that relationship check.
- `receiptRoute(r)` selects a payment by receipt ID and the user's flat ID, but does not check the user's relationship to the flat.
- `exportData(r)` now conditionally includes bills, payments and deposits only when `currentRelation(r)` is OWNER or CO_OWNER. This is a narrower export rule, but does not resolve the dashboard, action-centre, statement and receipt paths.

**Interpretation:** flat scoping appears to prevent access to another flat through these queries, but the same-flat financial visibility policy for TENANT/FAMILY users remains inconsistent across routes. This is not a finding of cross-flat access. It is a same-flat least-privilege/privacy gap.

**Disposition:** keep F10 as a release blocker. Do not assume the export restriction solves it. Agree an explicit, society-validated entitlement policy, then enforce it server-side consistently across HTML pages, receipts, exports, downloads and future AI tools. Add direct-route tests for each role/relationship and verify immediate revocation.

## 4. Remaining review work before merge

The following work is still required; it is not claimed complete by this preliminary review:

1. A second independent reviewer examines the complete cumulative diff and its threat model, especially OTP lifecycle, PDF parser limits, subprocess handling, document visibility, migration idempotency and backup/recovery interactions.
2. Review exact route-level authorization and tests for each role and relationship, including direct URL access and export/download paths.
3. Run the full suite and demo safety audit on the exact cumulative candidate after any further change.
4. Verify backup/restore in a fresh isolated environment; CI is not a substitute.
5. Resolve F10 through founder decision and pilot-society/professional review.
6. Record all findings and dispositions against the exact candidate SHA in the Release Evidence Ledger.

## 5. Decision

**Recommendation: retain PR #181 as draft; do not merge or deploy yet.**

Reason: the cumulative branch has useful integrated CI evidence and a clean mainline comparison, but F10 is still a confirmed residual privacy gap and the full independent review and operational recovery evidence are incomplete.

No production data, paid services, customer notifications or deployment were used for this review.
