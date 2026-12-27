# Implementation Package: Append-only Resident Request Timeline

**Capability:** Resident and office service journey  
**Priority:** Next resident-operations vertical slice after the current PR integration queue is reviewed  
**Status:** Architecture-ready; implementation held to avoid collision with open PR #219  
**Owners:** Service & Facilities domain; Integration Lead; QA/Test Architect

## 1. User outcome

A resident can see a trustworthy, chronological history of what happened to their request. Office staff can see the same authoritative history with the appropriate internal details. The existing request tracker, service desk, assignment, progress update, linked work-order and feedback journeys continue to work.

## 2. Current-state evidence

- `member_requests` currently stores one mutable `progress_note`, `updated_at`, `assignee_user_id`, `status` and `resolved_at`.
- The member portal already renders a four-step tracker from the latest state in `src/pages/member.js`; it is not a complete event history.
- Office actions are implemented in `src/pages/admin.js`: request creation is in `src/pages/member.js`; assignment, progress and resolution each update current state and append audit entries.
- Progress updates overwrite the previous `progress_note`. The audit event records note length, not the actual historical note. A full timeline cannot be reconstructed reliably from current state.
- Work orders already reference `member_requests.id` through `work_orders.member_request_id`; work-order creation and status changes are separately audited.
- The current main schema version inspected is 46. PR #219 has a separate draft change that proposes schema v47 and also edits shared `src/db.js` and `tests/app.test.js`. Do not branch a competing schema migration until #219 is reviewed and its merge/park decision is known.

## 3. Proposed contract

**Authoritative owner:** Service & Facilities (member request lifecycle). Work Orders remain owned by Facilities Operations and are linked by stable request ID.

Proposed in-process contract:
- `appendRequestEvent(db, { requestId, eventType, visibility, actorUserId, note, workOrderId, createdAt })`
- `listRequestTimeline(db, requestId, { audience })`

Proposed event types:
- `REQUEST_CREATED`
- `REQUEST_ASSIGNED`
- `PROGRESS_UPDATED`
- `WORK_ORDER_LINKED`
- `REQUEST_RESOLVED`

Visibility:
- `MEMBER`: safe resident-facing event and note.
- `OFFICE`: internal operational event; never returned by resident query.
- Assignment names/IDs should not be exposed to residents unless a separate product decision explicitly defines that behaviour.
- Never place Aadhaar, PAN, bank/card details, OTPs, secrets or unnecessary personal data in timeline notes.

Proposed additive table (final DDL to be reviewed against the then-current schema head):
- `id` primary key;
- `request_id` foreign key to `member_requests`;
- `event_type` constrained to the enumerated values;
- `visibility` constrained to `MEMBER` / `OFFICE`;
- `actor_user_id` nullable only for a clearly identified system event;
- `note` bounded text, nullable for events without a note;
- `work_order_id` optional foreign key;
- `created_at` timestamp.
- index by `request_id, created_at, id`.
- update/delete triggers reject mutation; correction is a new event, not editing history.

## 4. Transaction rules

Each state transition and its timeline event must be written in the same database transaction:
- Request submission + REQUEST_CREATED.
- Assignment change + REQUEST_ASSIGNED (record old/new assignment internally, not resident-visible by default).
- Progress update + PROGRESS_UPDATED (store the member-visible note as an immutable event; retain the current progress_note as a compatibility snapshot during rollout).
- Work-order link + WORK_ORDER_LINKED (only once per actual link; no duplicate event on retry).
- Resolution + REQUEST_RESOLVED.

A failed event write must roll back the state transition. A repeated request or duplicate work-order link must not create duplicate timeline entries. Existing server-side permissions remain authoritative.

## 5. Legacy record treatment

Do not invent historical progress notes or events. Existing requests may have an old current-state snapshot but lack a reconstructable event history. Do not silently present that snapshot as a complete timeline. Mark the detailed history as available from the feature activation date for legacy requests, while continuing to show their current status and latest existing note with a clear legacy label. New requests receive complete history from creation.

No destructive migration or real-member data rewrite is needed. The migration is additive only. Schema version must be chosen after PR #219's final disposition (expected next version only if v47 is integrated; never assume).

## 6. Acceptance criteria

1. New member request writes both request and creation event atomically.
2. Member can see only events for their own request and only MEMBER-visible events.
3. Office can see the full timeline subject to current office permissions.
4. Assignment, progress, work-order link and resolution append events in the same transaction as their state changes.
5. Previous events cannot be updated or deleted through application SQL; database triggers reject direct mutation.
6. A failed event insert leaves the request state unchanged.
7. Cross-member request IDs return the same not-found behaviour as current routes.
8. Member timeline output never reveals internal-only event notes or staff-only metadata.
9. Existing request tracker, assignment, work-order lifecycle, resolution and feedback flows remain regression-safe.
10. Legacy records are labelled honestly; no missing history is fabricated.
11. All timestamps sort deterministically by timestamp then event ID.
12. Mobile and Marathi/English labels are readable and accessible.

## 7. Test plan

- Unit: allowed event types/visibility, bounded notes, deterministic ordering.
- DB: append-only update/delete triggers; FK constraints; transaction rollback.
- HTTP E2E: member submission → office assignment → member-visible progress → linked work order → resolution → feedback.
- Security: member A cannot retrieve member B's timeline; resident cannot see OFFICE events; member cannot invoke office mutations.
- Failure: injected event-write failure rolls back the corresponding request transition.
- Idempotency: duplicate link/retry does not duplicate event.
- Regression: all existing service desk and work-order tests remain passing.
- Exact-head CI on the final branch head.

## 8. Integration plan

1. Resolve independent review and integration state of PR #219 first because it changes `src/db.js` and `tests/app.test.js`.
2. Create the implementation branch from the then-current main after the PR decision.
3. Implement the additive schema migration, event helper, and transaction hooks.
4. Add member and office timeline reads/UI in separate commits if useful.
5. Run focused service tests and full suite; verify exact-head CI.
6. Keep PR count at or below two. Do not merge without required review.
7. No production deployment or real data write is authorised by this package.

## 9. Parallel code-generation work packages

These can be prepared independently against this contract:
- **UI package:** resident and office timeline components, Marathi/English copy, accessibility; no schema edits.
- **Test package:** isolated contract test design and synthetic fixtures; avoid editing shared `tests/app.test.js` until integration sequencing is assigned.
- **Documentation package:** service desk lifecycle and resident help content.
- **Backend package:** event table/helper and transaction hooks; owns `src/db.js` and request mutation paths, so it is serialised as one coordinated package.

The packages are parallel only where file ownership does not conflict. Backend/schema changes remain one coordinated lane.
