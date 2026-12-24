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


## 4. Test-coverage cross-check for F10

A targeted review of `tests/app.test.js` on the cumulative security branch found a useful tenant-privacy integration test (the test named `tenant document access and personal export respect the flat relationship boundary`). It verifies tenant document isolation, personal export omits bills/payments/deposits, and the tenant action-centre route returns HTTP 200. However, the action-centre assertion checks only the status and absence of a document-verification message; it does **not** assert that financial figures, bill summaries, payment details or receipt links are absent.

The same test does not exercise the tenant directly against:
- `GET /me` (dashboard financial summary),
- `GET /me/statement` (bills, payments, deposits and opening balances),
- `GET /me/receipts/:id` (receipt and payment detail),
- direct URL access after a relationship change or grant revocation.

The existing test is meaningful evidence for document privacy and restricted JSON export. It is not evidence that all financial routes enforce a consistent entitlement policy. This makes the F10 finding more precise: **the current automated coverage does not close the identified same-flat financial visibility gap**.

### Required route-level matrix after policy approval

For each role/relationship (verified owner, verified co-owner, tenant, family/delegate, committee roles and auditor), test dashboard, action centre, statement, receipt, JSON export, document download and any future AI read tool. Include direct URL access, forged/other-flat IDs, expired/revoked grants, inactive users, and relationship changes. Assert both HTTP result and response body: no protected amounts, bill identifiers, payment references, deposit details or receipt metadata may leak when access is not granted.

Until the founder-approved policy and society validation exist, the expected result for disputed categories must remain **BLOCKED — policy decision required** rather than encoding a guessed business rule in tests.

## 5. Remaining review work before merge

1. A second independent reviewer examines the complete cumulative diff and its threat model, especially OTP lifecycle, PDF parser limits, subprocess handling, document visibility, migration idempotency and backup/recovery interactions.
2. Review exact route-level authorisation and tests for each role and relationship, including direct URL access and export/download paths.
3. Run the full suite and demo safety audit on the exact cumulative candidate after any further change.
4. Verify backup/restore in a fresh isolated environment; CI is not a substitute.
5. Resolve F10 through founder decision and pilot-society/professional review.
6. Record all findings and dispositions against the exact candidate SHA in the Release Evidence Ledger.

## 6. Review disposition

No implementation or access-policy change is made by this review. The candidate remains draft/no-merge/no-deploy pending F10 policy, full independent review and operational restore evidence.
