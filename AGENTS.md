# ClearBlock engineering conventions

Read this file at the start of every engineering session. It is the repository-wide baseline; a step-specific issue may add constraints but may not weaken the safety rules below.

## Product and scope

- Build the Nirmman Aura pilot first. Defer breadth, cosmetic polish, chimes/sparkle effects, AI agents, integrations and app-store packaging unless a reviewed scope decision brings them back.
- Never trade correctness for speed in authentication, authorisation, privacy, financial calculations, auditability, backup/restore or accessibility fundamentals.
- Prefer one primary roadmap step per PR, under 400 changed lines where practical. Keep branches short-lived; avoid repeated refresh/rebase churn. Do not create a new implementation PR while the inherited backlog exceeds the agreed WIP limit.
- Use feature flags for unfinished user-visible behaviour. Do not expose half-built routes or data.

## Repository architecture

- Runtime is Node.js ESM (Node >=22.13) with zero runtime dependencies. Do not add a production dependency without an explicit architecture and security review.
- HTTP composition and the global request-security boundary live in `src/app.js`; the shared router and HTTP primitives live in `src/http.js`.
- Route modules are registered centrally by `createApp`. Keep a feature's handlers in its existing focused route module under `src/` or `src/pages/`; do not add unrelated business logic to `src/app.js`.
- Database schema, migrations and low-level SQLite helpers live in `src/db.js`. This is a shared, high-risk file: serialize work on it; never have multiple agents or parallel PRs editing migrations/schema at the same time.
- Authentication and permission primitives live in `src/auth.js`. Routes are private by default; only deliberately public routes may opt into the router's `public` option. Every sensitive action must also enforce the relevant role/capability in its handler. Hiding a link is not authorisation.
- Keep audit events in the established audit layer. Do not log passwords, OTPs, session/CSRF tokens, personal form values or secrets.

## Money and accounting

- Represent all new monetary values as integer paise. Parse rupee input once at the boundary (the existing `parseRupees` helper returns paise); format only at presentation/export boundaries.
- Never use binary floating-point arithmetic for money, rates, balances, tax, interest, fees, reversals or allocations. Do not round intermediate values silently.
- Preserve the existing schema's documented units when reading legacy columns. Any unit conversion or schema change requires an explicit migration, reconciliation plan and independent finance review; do not reinterpret historical values.
- Ledger postings must balance; reversals must reference and exactly offset the original posting; receipts, deposits and refunds must not be double-counted. Define invariants from an approved CA/committee rule before implementation.
- Treat the ten approved financial scenarios (once supplied and signed off) as immutable acceptance fixtures. Never invent CA rules, rates, rounding policies or bye-law interpretations.

## Language and accessibility

- User-facing English and Marathi copy must come from one reviewed message catalogue, not scattered inline strings. Until that catalogue exists, do not add new Marathi copy ad hoc; record the required message key and have the catalogue created/reviewed as a separate bounded task.
- Preserve semantic HTML, keyboard operation, visible focus, labels, error associations, contrast and responsive layouts. Accessibility is a release requirement, not cosmetic polish.
- Test user journeys in both English and Marathi whenever the affected experience is localised.

## Data, migrations and privacy

- Use synthetic fixtures in automated tests, demos and agent work. Never copy production/member data into a branch, prompt, issue, screenshot or CI artifact.
- Migrations must be forward-only, idempotent where applicable, backed by explicit preconditions/postconditions and tested against both fresh and representative prior-version databases.
- Never infer historical ownership, role, consent or upload-time permissions from a person's current profile. Unknown historical facts remain unknown and must fail closed.
- Backups must be integrity-checked; restore work must be rehearsed on disposable storage matching the deployment layout. Never experiment on production data.
- Do not edit secrets, customer configuration, deployment settings or real data without the required human approval.

## Tests and delivery evidence

- Write acceptance tests from an external rule or approved script before implementation: cited bye-law/statutory clause, signed CA decision, one of the ten approved finance scenarios, or committee-approved demo/UAT script. Record the source and expected result.
- Tests written only by the implementation agent are not independent evidence. For security, privacy, permissions, finance, migration and restore, require a separate reviewer and evidence-linked checklist/sign-off.
- Run the narrow affected tests on each push and the full suite before merge. Required checks must pass on the exact proposed/merged SHA. A green run on an earlier SHA is stale evidence.
- Add property-based tests for money invariants and mutation testing for critical arithmetic as development-only tools; they must not enter runtime dependencies.
- Add route-permission regression tests and Playwright journeys for the critical resident flows in English and Marathi before treating those rails as complete.
- Split oversized test files along stable feature boundaries without changing test meaning or weakening assertions. Keep tests deterministic and parallel-safe; shared stateful end-to-end journeys must remain serial or be isolated.
- Never mark a roadmap step complete from code presence or CI alone. Require merged code, exact-SHA CI, acceptance evidence, required independent review and any human sign-off.

## Agent coordination and protected areas

- One coding agent at a time may work on migrations, `src/db.js`, shared auth/permission primitives, or other shared financial invariants. Other agents may review read-only or work on isolated, non-overlapping tasks.
- Do not change route access defaults, money units, ledger semantics, migration history, privacy fallbacks, backup/restore behaviour or production configuration as incidental refactors.
- If a source rule, permission, accounting treatment or acceptance oracle is missing, stop that slice, record the question and continue only with an independently safe task. Do not fill gaps with guesses.
- No production deployment, live migration/restore, payment, external notification, paid infrastructure, repository history rewrite or access to real member data without explicit owner approval.
