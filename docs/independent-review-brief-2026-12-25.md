# ClearBlock independent security/privacy review brief

**Prepared:** 25 December 2026  
**Repository:** `sanjaykhatri263-cloud/nirmman-aura-hsms`  
**Purpose:** give an independent reviewer a bounded, reproducible review target for two outstanding pre-pilot security/privacy corrections.

This brief is a review aid, not an independent review, approval, security certification or merge authorization. The repository owner/author cannot supply the required independent formal approval.

## Required review order

1. **PR #208 — privacy seed correction** (first).
2. **PR #193 — request-resolution authorization** (second).

Do not merge either PR based only on this brief or on green CI. Review the exact PR head, verify the current base, record findings in GitHub, and submit a formal GitHub review with an explicit `APPROVE` or `REQUEST_CHANGES` verdict. If the base or head changes, repeat the relevant checks on the new exact head.

## PR #208 — remove embedded personal committee roster from seed

- PR: https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/pull/208
- Branch: `security/remove-hardcoded-committee-roster`
- Original review head: `6a11ea2e5a011c73d367ec605ccbb1b32e0fe442` (reviewed; verdict `REQUEST_CHANGES`).
- Current corrected head: `b80a586fd048d4997d6c17cec68175ff795f4e3a`.
- Base: `main` at `4225fa38f318d971758560f4e6a1af5516e295ae`
- Original-head CI: [run 51762340645](https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/actions/runs/51762340645) — success.
- Corrected-head CI: [PR run 51807812672](https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/actions/runs/51807812672) and [push run 51807805143](https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/actions/runs/51807805143) — both completed successfully on `b80a586fd048d4997d6c17cec68175ff795f4e3a`.
- Independent review of the original head found three real names repeated in the test regex and a fragile 30-second demo-seed timeout; verdict was `REQUEST_CHANGES`. Corrections removed the names, changed the timeout to 60 seconds, and removed an unused seed variable.
- State: open, draft, unmerged. The corrected head still requires a fresh independent formal review; none is currently recorded.

### Changed files and scope

- `scripts/seed.js`: removes the embedded 15-person committee roster, its automatic first-seed inserts, its roster-import audit event and misleading seed metadata; removes the obsolete `--no-source-roster` flag.
- `scripts/build-demo.js`: no longer passes the obsolete flag.
- `tests/seed-privacy.test.js`: static source guard plus an isolated integration test that executes the real seed script against a temporary SQLite database using a generated synthetic key and synthetic chairman identity; asserts no roster rows, no roster-import audit event and truthful seed metadata; closes and removes the temporary database.

### Independent adversarial checklist

1. Search the entire changed diff and relevant generated output for embedded committee names, roster literals, source screenshots/transcriptions or other personal committee data. Confirm the three literals identified in the original review are absent from the corrected test and inspect the new static guard.
2. Confirm first-time seed no longer creates committee-roster rows or a roster-import event, and that the seed audit payload does not claim a roster import.
3. Inspect the isolated integration test end to end: it must execute the real seed script, use a temporary directory and synthetic identity/key, assert database state and audit metadata, close the DB and remove the directory even on failure.
4. Verify the normal authorised committee-roster entry/review workflow remains available; this change must not silently disable the feature for authorised users.
5. Build the public sample-data demo from this exact head and inspect the generated pages/assets for any personal roster remnants.
6. Check that the change does not weaken seed idempotency, chairman setup, demo account creation or unrelated initialisation behavior.
7. Check the exact-head CI and current-base comparison. Do not rely on a CI run from a different SHA.
8. Report any privacy residue, inaccurate source claim, incomplete cleanup, test blind spot or behavior regression with file/line evidence.

### Required reviewer output

- Exact reviewed head and base SHAs.
- Whether each checklist item passed, failed or was not applicable.
- Concrete file/line findings with severity and remediation.
- Explicit verdict: `APPROVED` or `REQUEST_CHANGES`.
- Confirmation that no production data was accessed or changed during review.

## PR #193 — restrict member-request resolution permission

- PR: https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/pull/193
- Branch: `fix/service-request-resolution-permission`
- Exact review head: `137047cbb7cac67cff763ac079edb1cebeb77687`
- Base: `main` at `4225fa38f318d971758560f4e6a1af5516e295ae`
- Exact-head CI: [run 51571665083](https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/actions/runs/51571665083) — success.
- State: open, non-draft, unmerged. The only recorded review is `COMMENTED` by the PR author; no independent formal approval is recorded.

### Changed files and scope

- `src/pages/admin.js`: hides the “Mark resolved” action unless the user has the relevant assignment/management permission; changes the POST handler from `admin.view` to `maintenance.manage`.
- `tests/app.test.js`: verifies an auditor can still read the service desk but cannot see or invoke resolution; denied attempts leave the request OPEN and create no resolution audit event. Existing authorised-chairman resolution coverage remains.

### Independent adversarial checklist

1. Verify the UI control and POST handler enforce the same permission; hiding a button alone is not authorization.
2. Verify the service desk remains readable to users with `admin.view` but without `maintenance.manage`.
3. Verify a read-only auditor receives HTTP 403 for a direct resolution POST, even with a valid CSRF token.
4. Verify denied attempts do not alter request status, resolution timestamps, progress data or audit history.
5. Verify an authorised user with `maintenance.manage` can still resolve a valid open request and that the action is audited.
6. Check other request lifecycle operations retain their intended permissions; do not widen access through shared helper or route changes.
7. Review the exact route, permission mapping and regression test against the current base. Check exact-head CI, not a prior run.
8. Check for duplicate or superseding implementations in other open integration branches before recommending merge. Coordinate integration order; do not merge overlapping permission changes independently.

### Required reviewer output

- Exact reviewed head and base SHAs.
- Permission matrix for read, assign/manage and resolve operations.
- Direct-POST denial and authorised-path test results.
- Concrete file/line findings with severity and remediation.
- Explicit verdict: `APPROVED` or `REQUEST_CHANGES`.

## Current integration and release boundaries

- Current `main` at preparation time: `4225fa38f318d971758560f4e6a1af5516e295ae`.
- The pilot branch contains later synthetic-only work; it does not make either PR merged or approved.
- Both PRs are based on the same recorded main SHA. Revalidate current main and each PR head before any merge decision.
- Maximum two open PRs remains in force. Do not open a third PR to package this brief.
- No direct push to main, merge, production deployment, live member/bank data, external notification or payment is authorized by this document.
- A green CI run is necessary but not sufficient. Formal independent review and exact-base integration checks remain mandatory.
