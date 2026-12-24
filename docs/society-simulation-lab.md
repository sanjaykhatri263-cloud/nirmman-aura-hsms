# ClearBlock Society Simulation Lab
**Status:** Proposed engineering capability; design only. No simulation runner or scenario DSL is implemented by this document.

## Why build this

A society-management product is not trustworthy merely because its pages load or its unit tests pass. Real societies are messy: people change roles, payments arrive twice, receipts are reversed, vendors submit incomplete evidence, committee members leave, records disagree, and a document may be missing when an auditor asks for it.

The Society Simulation Lab is a repeatable, low-cost way to test those realities before a pilot society depends on the product. It should become a distinctive quality capability for ClearBlock: test the society as a living operation, not just the software as a collection of screens.

**Design principle:** one simulated society, many realistic days, zero real resident data and zero external side effects.

## What it is — and is not

The Lab is a deterministic test harness that creates disposable, fabricated society data and runs named scenarios through the same application services and permission checks used by real workflows.

It is:
- A test environment, not a customer-facing feature.
- Offline-first and runnable in CI without paid APIs.
- Reproducible: every run records its scenario version and random seed.
- Evidence-producing: each assertion links to the action and resulting state it checks.
- Safe by default: isolated temporary storage, fake contacts, dry-run notifications and no production credentials.

It is not:
- A substitute for legal/accounting review, security testing, accessibility testing or society UAT.
- A fake AI demo. The current product has no LLM/agent runtime; AI scenarios remain deferred until a real, permission-aware runtime exists.
- A production load test or proof of multi-tenant readiness.

## Proposed architecture

1. **Scenario catalogue** — versioned JSON or JavaScript scenario definitions with actors, preconditions, actions, expected outcomes and risk tags.
2. **Synthetic society factory** — creates a disposable society with fabricated flats, residents, roles, vendors, opening balances, bills, receipts and documents. Use clearly fictional names and reserved/example contact values.
3. **Isolated runtime** — starts the application against a fresh temporary database and temporary document/backup directories. Never points at the developer's or pilot's live data directory.
4. **Actor driver** — invokes application services or HTTP routes as a named actor, using real authentication and server-side authorisation paths. Avoid test-only shortcuts that bypass the control being tested.
5. **Fault injector** — introduces controlled conditions such as duplicate submissions, missing evidence, stale sessions, interrupted writes, unavailable notification adapters and concurrent readers.
6. **Invariant checker** — checks financial, privacy, audit, workflow and recovery rules after every critical action.
7. **Evidence reporter** — emits a human-readable summary plus machine-readable JSON: scenario ID/version, seed, commit SHA, environment, steps, assertions, failures and duration. Never include secrets or real personal data.

Prefer the repository's existing zero-runtime-dependency approach. Do not introduce a paid service or a new runtime dependency merely to create the first useful version.

## First scenario pack

| Scenario | Simulated story | Critical assertions |
|---|---|---|
| S01 — Committee handover | Secretary changes; old bearer loses access; new bearer receives only approved role | Revocation is immediate; role changes are audited; old session cannot retain privileged access |
| S02 — Monthly billing | Rate card and flat areas are incomplete; billing is attempted, corrected and rerun | Missing inputs cannot silently become zero; reruns do not create duplicate bills; totals reconcile |
| S03 — Payment and reversal | Payment is submitted twice, then a legitimate payment is reversed through maker-checker | Idempotency/duplicate protection; no gap or reuse in receipt numbering; reversal requires a second authorised officer; ledger remains balanced |
| S04 — Tenant and family privacy | Owner, co-owner, tenant and family users attempt dashboard, statement, receipt and export access | Every route and export enforces the approved per-user entitlement; direct URLs cannot bypass it; no cross-flat disclosure |
| S05 — Vendor procurement | Competing quotes, incomplete documents, approval and invoice are recorded | Approval authority is respected; evidence is retained; missing mandatory evidence blocks the relevant transition |
| S06 — Audit evidence request | Auditor requests a transaction trail and supporting documents | Records are traceable to source evidence; audit history is tamper-evident; exports are complete and scoped |
| S07 — Operational failure | Notification provider fails; process restarts during a recoverable operation; backup is restored into a clean location | Core work is not falsely marked delivered; retries are safe; backup verification and restore are demonstrable |
| S08 — Resident request lifecycle | Resident submits request; office assigns, updates, resolves and reopens it | Ownership, status history, resident visibility and timestamps remain coherent |

The S04 expected result must be driven by the founder-approved F10 policy. Until that policy is approved, the scenario should report **BLOCKED — policy decision required**, not encode a guessed entitlement rule.

## Non-negotiable invariants

### Financial integrity
- No duplicate bill or payment from a retried request.
- Receipt identifiers are never silently reused.
- Reversals preserve the original record and require the configured second authorisation.
- Bill, payment, deposit and opening-balance totals reconcile to their source records.
- A failed or partial operation is visible and recoverable; it is never reported as successful.

### Privacy and authority
- Every sensitive read and write is authorised on the server, not merely hidden in the interface.
- A user cannot gain another flat's information by changing a URL, ID or export parameter.
- Role revocation, grant expiry and session invalidation have defined, tested behaviour.
- Tests use fabricated identities and do not log OTPs, secrets or unnecessary financial detail.

### Evidence and governance
- Material changes identify actor, action, time and relevant source/reference.
- Approval and maker-checker rules cannot be bypassed by retry, direct route or alternate UI.
- Missing evidence is shown as missing; the system does not manufacture a complete-looking record.
- Restore tests verify usable records and documents, not merely that a backup file exists.

### Recovery
- A restart, failed notification, busy database checkpoint or interrupted operation has a defined safe outcome.
- Retrying a recovery step is safe and idempotent.
- A test passes only when the post-recovery state is checked, not merely when the process exits without error.

## Delivery sequence

**Stage 0 — Define contracts (no runtime change):** agree scenario format, isolation rules, report schema and first three high-risk scenarios. Keep F10 blocked pending the founder decision.

**Stage 1 — Thin vertical slice:** build the synthetic society factory and runner for S02 billing, S03 payment/reversal and one backup/restore journey. Run in a temporary directory; prove that it cannot see the normal data directory.

**Stage 2 — Security and governance pack:** add S01 and S04 only after the role/entitlement rules are explicit. Add S05/S06 evidence and maker-checker assertions.

**Stage 3 — Fault and recovery pack:** add controlled interruption, retry, notification failure, WAL/checkpoint and restore scenarios. Keep timing thresholds generous and deterministic to avoid flaky CI.

**Stage 4 — AI Companion trust pack (future):** only after a real AI runtime exists. Use a fake model adapter for deterministic tests, but exercise the real permission/evidence/tool boundary. Assert that the assistant refuses unsupported answers, cites authorised society records, never crosses flat/society boundaries, and requires human confirmation for consequential actions. A fake model test is not proof of production model behaviour.

## Release gate and reporting

The Lab should publish a concise CI artifact with:
- Overall result: PASS / FAIL / BLOCKED.
- Scenario pass/fail counts and skipped/blocked reasons.
- Critical invariant failures prominently identified.
- Exact commit SHA and scenario-pack version.
- Reproduction command and seed for every failure.

Suggested initial gate:
- All enabled critical scenarios pass.
- No unresolved critical/high privacy or financial-integrity failures.
- No scenario silently skipped because an external provider is unavailable.
- A restore scenario proves the restored application can read its records and documents.
- Human pilot UAT remains a separate required gate.

A green simulation report is evidence for the tested scenarios only. It is not a blanket security certification or a substitute for independent review.

## Measures of value

Track:
- Critical journeys covered by repeatable scenarios.
- Escaped defects found during pilot versus before pilot.
- Mean time to reproduce and diagnose a regression.
- Duplicate/permission/recovery defects prevented by CI.
- Percentage of critical scenarios with reproducible evidence artifacts.

Do not inflate the product completion percentage merely because the Lab is documented or a runner exists. Credit progress only when scenarios execute against real application paths, assertions pass, and the evidence is reviewed.

## Safety boundaries

- Never load production or pilot resident data into the Lab.
- Never send real SMS, email, WhatsApp messages, payment instructions or vendor communications.
- Never use production secrets or real provider credentials.
- Never run destructive or load-intensive tests against a live service.
- Do not merge or deploy a runner solely because its own tests pass; review its isolation boundaries independently.
- Keep the Lab optional for local development but mandatory in CI for the critical scenarios once stable.

**North-star outcome:** before ClearBlock asks a committee to trust it, ClearBlock should be able to show how it behaves when the society is not having a perfect day.
