# Audit observation evidence ledger

## Purpose

The Audit Assurance register links each finding to the financial year, the audit report reference, the source record, an accountable owner, a target date, management response, corrective action, evidence reference and independent closure review.

## Guided operator flow

1. **Capture the auditor's wording faithfully.** Record the title and finding as written in the audit report. Add the report number/page/paragraph and source reference. Do not paraphrase away a qualification or allegation.
2. **Tag context only when known.** Add the financial year, amount involved and a statutory/registered-bye-law reference only when the report or a verified source supplies it. An amount may be unknown; do not enter zero to mean unknown.
3. **Assign an owner and a target date.** The owner coordinates the response. The date is an internal target unless a verified legal or Registrar direction is separately recorded.
4. **Record management's response.** Explain the facts, the action taken or proposed, and the evidence reference. Keep the original finding separate from management's response.
5. **Verify independently.** A user with the audit verification permission must be different from the person who created the observation. The verifier records what was checked before closure.
6. **Retain the evidence trail.** Each create, response and verified closure appends an event with actor and timestamp. The event table blocks update and delete operations.

## Important safeguards

- The register is an internal management-control record, not the statutory audit report, auditor's opinion, Form O/rectification filing, statutory return or compliance certificate.
- No legal provision, due date, auditor eligibility, quorum, voting threshold or filing applicability is inferred from a free-text reference.
- Check the society's registered bye-laws and amendments, current Maharashtra Co-operative Societies Act/Rules, applicable Registrar directions and the auditor's report. Ask a qualified CA/co-operative-law professional when uncertain.
- The system does not submit anything to the Government portal, appoint an auditor, make a payment or certify legal compliance.
- Do not store OTPs, passwords, full bank account numbers or unnecessary personal identifiers in the finding text.
- Existing observations remain in place. New context fields are nullable so legacy records are not silently backfilled with invented financial years or amounts.

## Data model

- `audit_observations`: finding and current remediation state.
- `audit_observation_events`: append-only chronological event ledger with actor, status transition, note and metadata.
- Schema v43 adds nullable financial-year, report-reference, amount and statutory-reference fields. Amounts are stored in paise as integers.
- Event history is protected by SQLite triggers against UPDATE and DELETE.

## Official process starting points

- Maharashtra Cooperation Department — [Online Audit Management System](https://mahasahakar.maharashtra.gov.in/en/online-audit-management-system/)
- Maharashtra Cooperation Department — [e-Governance and IT Systems](https://mahasahakar.maharashtra.gov.in/en/e-governance-and-it-systems/)
- Maharashtra Cooperation Department — [Acts, Rules and official documents](https://mahasahakar.maharashtra.gov.in/en/document-category/acts-rules/)

These are starting points. Verify the current consolidated law, society-specific applicability and the latest portal instructions before acting.
