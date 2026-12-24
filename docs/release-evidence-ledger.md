# ClearBlock Release Evidence Ledger

**Purpose:** a release is a claim backed by traceable evidence, not a green badge or a percentage.

This ledger is a working template. A row is not complete merely because a test exists. The evidence must identify the exact code revision, the scenario actually executed, its result, and the reviewer.

## Release identity

| Field | Value |
|---|---|
| Product / society configuration | |
| Release candidate | |
| Git commit SHA | |
| Build / CI run URL | |
| Test environment | |
| Evidence captured on (UTC) | |
| Release owner | |
| Independent reviewer | |

## Gate ledger

Use only these statuses:

- **PASS** — the defined acceptance criteria were executed against this exact commit and evidence is attached.
- **FAIL** — a required criterion failed.
- **PARTIAL** — some criteria passed, but coverage or evidence is incomplete.
- **NOT RUN** — no execution evidence exists.
- **BLOCKED** — execution cannot safely proceed.
- **NOT APPLICABLE** — justified in writing and approved by the release owner.

| Gate | Required evidence | Status | Exact commit / run | Evidence link or artifact | Reviewer | Open risk / follow-up |
|---|---|---|---|---|---|---|
| Authentication and session safety | OTP lifecycle, session expiry, CSRF, rate limits, recovery | NOT RUN | | | | |
| Role and relationship privacy | Direct URL, export, attachment, and API authorization tests for each role | NOT RUN | | | | |
| Financial integrity | Billing, allocation, reversals, duplicate submissions, reconciliation, audit trail | NOT RUN | | | | |
| Data migration | Clean import, malformed rows, duplicate rows, rollback, idempotent retry | NOT RUN | | | | |
| Documents and evidence | Upload, review, versioning, download permissions, retention | NOT RUN | | | | |
| Notifications | Provider outage, retry, duplicate prevention, consent and suppression | NOT RUN | | | | |
| Backup and restore | Encrypted backup, integrity verification, restore to fresh environment, reconciliation | NOT RUN | | | | |
| Database recovery | Restart, interrupted operation, WAL/checkpoint recovery, migration repeat | NOT RUN | | | | |
| Marathi and mobile usability | Representative users complete priority journeys on supported phones | NOT RUN | | | | |
| AI Companion trust | Source attribution, permission enforcement, refusal boundaries, human confirmation | NOT RUN | | | | |
| Operations and observability | Health checks, logs, alerting, incident and rollback rehearsal | NOT RUN | | | | |
| Pilot acceptance | Named society acceptance, issue log, training and support readiness | NOT RUN | | | | |

## Scenario evidence record

Create one record per meaningful scenario. Attach sanitized logs, test output, screenshots, or a reproducible test reference. Never attach resident personal data, secrets, OTP values, session cookies, or production financial records.

### Scenario

- Scenario ID:
- Customer journey:
- Preconditions / synthetic data:
- Actor and permission:
- Steps executed:
- Expected result:
- Actual result:
- Failure / recovery behaviour:
- Audit evidence:
- Test file and test name:
- Exact commit SHA:
- CI run URL:
- Reviewer and review date:
- Follow-up issue / owner:

## Release decision

A release recommendation must state:

1. The exact commit being considered.
2. Which mandatory gates passed, failed, remain partial, or were not run.
3. Known critical/high risks and accepted residual risks.
4. Backup and rollback evidence.
5. Pilot acceptance evidence.
6. The named human approver and approval timestamp.

**No-go rules:** a critical security or privacy failure; unresolved financial-integrity defect; unverified backup/restore; a required gate without evidence; unresolved release-blocking policy decision; or a mismatch between the tested SHA and the proposed release SHA.

A successful CI run is evidence for the tests it ran. It is not, by itself, proof of security, legal compliance, accounting correctness, production readiness, or customer acceptance.

## Founder decision record

| Decision | Options considered | Recommendation and rationale | Founder decision | Date | Conditions |
|---|---|---|---|---|---|
| Release authorization | GO / NO-GO / GO WITH EXPLICIT CONDITIONS | | PENDING | | |

## Evidence integrity rules

- Preserve links to immutable commits and workflow runs.
- Do not edit a PASS into existence; rerun after any code change that can affect the gate.
- A changed commit requires evidence for the new commit, even when the diff appears small.
- Keep synthetic simulation evidence separate from real pilot/UAT evidence.
- Record failed tests and near misses; do not delete inconvenient results.
- Never treat a draft PR, merged PR, successful deployment, or green CI as interchangeable states.
