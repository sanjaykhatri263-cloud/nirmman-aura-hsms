# Guided Society Operating Model

## Purpose

Nirmman Aura HSMS should behave like a guided society operating system, not a collection of technical modules. The software may contain complex controls, but day-to-day users should work through plain-language tasks, clear ownership, evidence and next steps.

This document defines the next product layer. It does not claim that planned screens or automations are already implemented.

## The five-part task pattern

Every important workflow should use the same pattern:

1. **Understand** — explain in one sentence what needs to happen and why.
2. **Prepare** — show the minimum information and documents required before starting.
3. **Do** — present one clear primary action at a time; keep advanced fields behind an optional “More details” section.
4. **Verify** — show what changed, what evidence was recorded and who performed the action.
5. **Continue** — suggest the next safe step, its owner and due date.

Never present a successful save as proof that a payment cleared, a service was delivered, a statutory filing was accepted or a legal requirement was satisfied.

## One daily cockpit, different responsibilities

The home screen should prioritise work rather than expose a long module list.

| Role | First questions the home screen should answer |
|---|---|
| Chairman | What is critical? Which decisions need my authority? What is overdue? |
| Secretary | Which member requests, notices, meetings and committee actions need attention? |
| Treasurer | What money came in, what was approved, what is unmatched and what is due? |
| Auditor | Which records, evidence references, reconciliations or control exceptions need independent review? |
| Member | What do I owe? What have I paid? What is the status of my request? |

The role-specific home screen must never grant permission. Every action must continue to be authorised by the server.

## The action card standard

Every actionable alert should expose:

- **Plain-language title** — describe the issue, not an internal database term.
- **Why it matters** — one short explanation.
- **Evidence** — source register, document reference and relevant date/amount where available.
- **Owner** — one accountable person, not merely a department.
- **Next step** — one recommended action, written as a verb.
- **Due date** — when follow-up is expected.
- **Status** — New, In progress, Waiting for evidence, Ready for review, Verified, or Closed.
- **Decision history** — who changed the status, when, and what note/evidence was supplied.

Severity and confidence must be separate. A high-impact issue can still have incomplete evidence. Never infer misconduct from a data mismatch.

## Guided journeys to prioritise

### 1. Add a home and verify ownership

1. Create the flat using wing, number, floor and occupancy.
2. Add each owner/co-owner as a separate ownership record with effective dates.
3. Attach the agreement/share certificate or other society-approved evidence reference.
4. A second authorised reviewer verifies the ownership record.
5. Link member login accounts to the correct flat and person.
6. Show unresolved items separately: missing owner, overlapping ownership dates, total ownership share outside 100% where shares are supplied, expired owner record, or login not linked.

A login account is not proof of legal ownership. A tenant or family member may need access without being recorded as an owner.

### 2. Bring forward opening balances

1. Select the migration cut-off date and financial year.
2. Import flat-wise opening receivable, advance, deposit and other balance categories into a staging batch.
3. Retain source file name, source row, source reference and file fingerprint.
4. Preview duplicates, missing flats, invalid signs, category totals and control totals.
5. Compare batch totals to the signed/approved source schedule.
6. Require independent review and explicit apply approval.
7. Preserve the applied batch and record IDs; block rollback if downstream records depend on them.

Opening balances must not be represented as fresh cash receipts. Do not create bank credits from an opening balance schedule.

### 3. Bill, receive and allocate

1. Generate a bill from the approved rate card and effective period.
2. Record receipt only against verifiable payment evidence.
3. Allocate the receipt to the intended flat and bill(s).
4. Display received, allocated and unallocated amounts separately.
5. Reconcile bank evidence independently.
6. Handle bounce, reversal, refund and adjustment through controlled workflows; never erase the original transaction.

### 4. Close a month

1. Confirm all expected bills and receipts are recorded.
2. Review bank statement coverage and unmatched lines.
3. Review pending vouchers and maker-checker decisions.
4. Review deposits, refunds, vendor invoices and commitments.
5. Review exceptions and assign each one an owner.
6. Export a dated MIS snapshot with source period and control limitations.

### 5. Prepare an AGM or committee decision

1. Record agenda item and source papers.
2. Capture attendance and the approved quorum source.
3. Record proposer, seconder and votes where applicable.
4. Preserve the resolution wording and outcome.
5. Convert each approved action into an owned task with a due date.
6. Link later completion evidence to the action.

The application must not infer legal quorum, proxy rights, notice validity or statutory sufficiency.

## Data trust and reconciliation principles

- **One fact, one authoritative record:** other screens should link to it rather than create conflicting copies.
- **Effective dates:** ownership, occupancy, rates, contracts and office-bearer roles need start/end dates where history matters.
- **Provenance:** imported values retain source batch, row and reference.
- **No silent overwrites:** changes to financial and ownership records need a reason and audit history.
- **No forced balancing:** a mismatch remains visible until source evidence justifies a correction.
- **Reversible where safe:** use reversal/adjustment records; do not delete history.
- **Human confirmation:** exact amount or matching name alone is not enough to prove a bank or invoice match.
- **Independent review:** sensitive entries require a different authorised reviewer where the control design calls for it.

## Accessibility and bilingual interaction

- Use short Marathi and English labels, not machine-translated paragraphs.
- Pair unfamiliar terms with a plain-language explanation and a small example.
- Use consistent verbs: Add, Review, Approve, Match, Verify, Close, Export.
- Keep primary actions visually distinct; do not rely on colour alone for status.
- Make forms mobile-friendly, keyboard accessible and forgiving of common date/number entry.
- Use progressive disclosure: show the essentials first and advanced accounting metadata only when needed.
- Respect reduced-motion settings. Animation must explain state or guide attention, never delay a task.

## Intelligence and recommendation boundaries

The intelligence layer may:
- detect duplicate candidates, missing links, unusual amounts and overdue work;
- explain the exact rule that triggered a signal;
- show the source records and evidence gaps;
- recommend a next review step;
- route work to an authorised owner;
- track whether a human verified the resolution.

It must not:
- auto-correct money, ownership or legal records;
- approve a payment or procurement award;
- infer guilt, fraud or statutory non-compliance;
- treat an empty register as proof that nothing is missing;
- claim predictive certainty from incomplete historical data.

Each rule should have a version, plain-language explanation, threshold, source fields, last-reviewed date and an owner responsible for periodic review.

## Delivery gates

A feature is not complete merely because a screen exists. Before release, require:

1. Server-side permission tests for allowed and denied roles.
2. Validation and boundary tests for dates, amounts, duplicates and status transitions.
3. Transaction rollback tests for failed multi-record writes.
4. Audit-event tests for every sensitive mutation.
5. Migration tests from the previous schema version.
6. Mobile and keyboard usability checks.
7. Demo-copy crawl and sample-data privacy checks.
8. Clear explanation of what the feature does not prove or automate.

## Non-negotiable deployment boundary

The public free demo must contain fabricated data only. Its static forms do not persist. Real member, identity, ownership, bank or financial data must not be entered there. Production requires a persistent database, access-controlled hosting, tested encrypted backups and restore drills, monitoring, security review, user acceptance testing and professional review of applicable Maharashtra co-operative society requirements.
