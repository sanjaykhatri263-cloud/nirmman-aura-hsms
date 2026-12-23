# Iteration 20 — Decision-to-Delivery Control Tower

## Purpose

Reconcile committee intent with recorded execution evidence across governance, actions, procurement, delivery, inspection, invoice review, contract aftercare and close-out. The control tower is a read-only lens over authoritative registers; it creates no parallel source records.

## Deterministic review signals

- A passed resolution without a linked committee action or procurement requirement is a REVIEW prompt. Some decisions are informational or self-executing.
- An open action past its due date is HIGH.
- An action marked DONE without a closure note is REVIEW.
- A procurement requirement linked to a resolution not recorded as PASSED is a BLOCKER for human reconciliation; the software does not decide legal validity.
- An awarded requirement without a linked non-cancelled PO is HIGH.
- A required-by date passed while a linked PO remains open is HIGH.
- A delivery still marked RECEIVED is awaiting inspection; receipt is not acceptance.
- Captured invoice value above accepted delivery value is a BLOCKER for reconciliation; invoice verification is not payment.
- A completed PO whose recorded received value exceeds accepted value is REVIEW.
- An open contract obligation past its recorded due date is HIGH.

## Data and safety boundaries

- No AI score, vendor ranking, fraud finding, legal conclusion, failure prediction or automatic close-out.
- Missing links mean not recorded in the registers checked, not proof that evidence does not exist.
- Money stages remain distinct; the dashboard does not add budget, commitment, received, accepted, invoiced, verified or paid amounts into a fictitious total.
- Source registers remain authoritative. This route is GET-only and requires admin.view.
- No schema migration, source mutation, approval, payment, notification or production infrastructure change.
- Dates are compared as ISO calendar dates using the shared India-local date utility.

## Validation

The pure snapshot builder is tested for overdue actions, closure evidence gaps, authority linkage, missing PO, delayed delivery, receipt/acceptance/invoice separation, overdue contract obligations, empty states, informational resolutions and input immutability.

This is operational decision support, not statutory audit certification or a substitute for professional review.
