# Iteration 18 — Decision Scenario Studio

## Purpose
Give a committee a transparent way to compare repair/continue, replace/modernise and defer/stabilise alternatives before a material asset or service decision.

## Model
For each alternative, over a selected 1, 3, 5 or 10 year horizon:

**Undiscounted lifecycle cost = one-time cost + (annual recurring cost × years) + (annual downtime hours × assumed impact per hour × years).**

All monetary values are represented in integer paise. The optional sensitivity band applies a user-entered percentage to recurring and downtime cost only; one-time cost remains fixed. The model does not discount cash flows or inflate future costs.

## Guardrails
- Every input is explicitly user-supplied. No silent default cost assumptions.
- Missing alternatives remain incomplete; they are never treated as zero.
- A lowest base-case total is displayed only when all three options are complete.
- Exact ties remain ties; no arbitrary winner.
- Sensitivity ranges are displayed and their overlap prompts human review.
- No inferred failure probability, asset life, warranty value, residual value, energy saving, tax, inflation, financing cost or ROI.
- Downtime impact is a declared assumption, not a verified loss.
- This is a cash-cost comparison, not a recommendation, valuation, legal opinion, procurement approval or accounting treatment.
- GET-only, read-only scenario inputs; no scenario persistence or source-record mutation.
- Admin view permission required; no new write route, payment, notification or external side effect.

## Acceptance coverage
- Separate one-time, recurring and downtime components.
- Horizon and sensitivity calculations are deterministic.
- Missing option, ties, invalid range, negative values and overflow are handled.
- No portfolio winner when an option is incomplete.
- Source evidence, comparability, safety, statutory obligations, service level, disruption and committee rationale remain human review responsibilities.
