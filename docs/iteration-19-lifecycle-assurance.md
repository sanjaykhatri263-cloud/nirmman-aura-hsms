# Iteration 19 — Lifecycle Assurance Radar

## Purpose
Join the existing asset lifecycle and cost/reliability source snapshots into one review queue before repair, replacement, renewal or deferral decisions.

## Inputs
- Asset register, next-service date, warranty end, last service and trailing-year service-cost records from the existing asset lifecycle snapshot.
- Open work orders, breakdown/repair labels, downtime and non-completed AMC visits from the existing cost/reliability snapshot.

The snapshots are joined by asset ID. Existing registers remain authoritative.

## Transparent rules (no composite score)
- REVIEW_NOW: recorded service date is overdue, or at least two breakdown/repair-labelled events exist in the trailing 365 days.
- FOLLOW_UP: open work order, non-completed AMC visit, service due within 30 days or recorded warranty end date has passed.
- DATA_GAP: missing next-service date, no service history, or fewer than two positive cost records in the trailing year.
- NO_RECORDED_FLAG: none of the above rules matched. This is not a safety or compliance finding.

A higher band does not assert fault, legal breach, future failure or loss. Reasons are retained individually; no opaque points or AI ranking.

## Cost-of-delay guardrail
The system has historical downtime but not a verified asset-specific rupee impact per hour. The radar therefore does not manufacture a cost-of-delay estimate. A committee may enter an evidenced impact assumption into the separate Decision Scenario Studio and preserve its source and approval in the dossier.

## Safety and data integrity
- Read-only route; admin.view permission.
- No schema changes, source mutation, payment, notification or external side effect.
- Service-event cost remains distinct from approved voucher and PO amounts; potentially overlapping measures are not added.
- Missing reliability matches do not discard assets.
- Empty/clean states are not described as safe, compliant or certified.

## Acceptance tests
- Combined signals and stable priority bands.
- Due-soon distinct from overdue.
- Missing schedule/history/cost records surfaced independently.
- No composite score or synthetic safety claim.
- Missing reliability record does not drop an asset.
