# Committee Companion — persistent onboarding controls

The Marathi-first guide at `/admin/committee-onboarding` explains the first 7, 30 and 45 days, monthly operations, year-end audit preparation, statutory returns, official portals and common traps.

The companion at `/admin/committee-companion` turns the guide into an accountable working register.

## Workflow

Each catalogue task has a stable key and a persistent status:
- `OPEN`: not started
- `IN_PROGRESS`: work is underway
- `READY_FOR_REVIEW`: submitted with an evidence reference
- `VERIFIED`: an independent officer has reviewed the evidence
- `NEEDS_HELP`: the owner has recorded a blocker

A committee officer with `governance.manage` can assign an active officer, set a due date, update status, and record an evidence reference and note. The catalogue is seeded with `INSERT OR IGNORE`, so repeated visits do not reset task progress.

## Independent review and traceability

- A task cannot be marked verified through the ordinary update form.
- Only a different officer can verify a task submitted for review.
- A review note and evidence reference are required.
- A returned task goes back to `IN_PROGRESS` and can be corrected and resubmitted.
- Task updates and review decisions are recorded in `committee_onboarding_task_events` and the tamper-evident audit log.
- Verified tasks are locked against ordinary edits to preserve the review record.

## Guardrails

- The progress percentage counts only independently verified tasks. It is not a statutory compliance score or certificate.
- Due dates are entered by the committee after checking the current Act, Rules, Registrar directions and the society's registered bye-laws. The app does not invent legal deadlines.
- The guide and task catalogue are generic starting points. Confirm applicability with the society's CA, advocate or co-operative expert.
- Evidence references point to records in the existing document and governance modules; this workflow does not create duplicate document stores.
- No external payment, statutory filing, auditor appointment or legal certification is performed automatically.

## Data and migration

Schema version 42 adds `committee_onboarding_tasks` and append-only `committee_onboarding_task_events`. Existing society data is not backfilled into completed tasks. All new tasks begin as `OPEN`; progress is entered by authorised committee users after evidence is checked.
