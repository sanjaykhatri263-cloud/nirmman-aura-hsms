# Engineering Task / Pull Request Contract

Copy this template into an issue or implementation brief. A task is ready for coding only when the required fields are specific enough to test.

## Architecture and integration contract
- **Functionality-map capability and acceptance outcome:**
- **Code/integration master-plan section:**
- **Existing source owners (exact modules/routes/tables/tests inspected):**
- **New/changed code units (service/command/query/repository/migration/UI/job/adapter):**
- **Authoritative table/state owner; forbidden cross-domain writes:**
- **Producer/consumer interface shapes, versions and error contract:**
- **Transaction boundary, idempotency, retry, concurrency and failure semantics:**
- **Dependency DAG / stitch sequence:**
- **Permitted file list / named shared-file owner / collision exclusions:**
- **Read-model provenance and permission-filtering requirements:**
- **Migration version source, compatibility and rollback/forward-recovery plan:**
- **Product architecture / ADR reference:**
- **Bounded context and authoritative data owner:**
- **API / event contract IDs and versions:**
- **Canonical entities and identifiers used:**
- **Upstream dependencies / downstream consumers:**
- **Interaction type:** command/API / domain event / async job / read projection / external adapter
- **Integration sequence and parallel-safe boundary:**
- **Contract tests / consumer-provider compatibility:**

## Outcome
- **Capability-map domain:**
- **User / operator outcome:**
- **Why now:**
- **Success measure:**

## Ownership
- **Accountable role:**
- **Contributing specialist roles:**
- **Integration Lead:**
- **QA owner:**
- **Security reviewer (if applicable):**
- **Independent exact-head reviewer:**
- **Release owner:**

## Current-state inspection
- **Existing modules/routes/tables inspected:**
- **Existing user journeys that must remain unchanged:**
- **Existing issue/PR/branch dependencies:**
- **Evidence that this capability is not already implemented:**

## Scope
- **In scope:**
- **Explicitly out of scope:**
- **Files expected to change:**
- **High-collision/shared files:**
- **API / schema / event contracts:**
- **Permission declarations and server-side checks:**

## Risk and approvals
- **Risk class:** routine / security-access / finance-accounting / data-migration-restore / external-action / production / paid-infrastructure
- **Synthetic or real data:** synthetic only unless explicitly approved
- **Founder approval required:** yes / no — explain
- **Professional review required:** yes / no — explain
- **External provider, credential, permission scope or recurring cost:** none unless separately approved

## Acceptance criteria
Write observable, binary outcomes. Include:
- Main success journey.
- Invalid, unauthorised and boundary cases.
- Duplicate, retry, concurrency and failure cases where relevant.
- Data integrity, audit and rollback expectations.
- Mobile, keyboard, accessibility and language checks for UI work.
- Generated-demo safety and privacy checks where applicable.

## Verification plan
- **Focused test command(s):**
- **Full test suite:**
- **Integration / end-to-end tests:**
- **Security / privacy tests:**
- **Accessibility / responsive checks:**
- **Exact-head CI required:** yes
- **Evidence links and exact SHA:**

## Integration plan
- **Dependencies and order:**
- **Canonical source of truth:**
- **Migration compatibility / rollback:**
- **Cross-module contract checks:**
- **Conflict / rebase strategy:**
- **Open PR capacity check:** must remain at or below two open PRs

## Completion record
- **Implemented commit / branch / PR:**
- **Exact final SHA:**
- **CI result on exact SHA:**
- **Review verdict and reviewer identity:**
- **Known limitations / unresolved decisions:**
- **Release state:** not merged / merged-not-deployed / demo / approved pilot / production
- **Deployed commit and health evidence (only if authorised):**
