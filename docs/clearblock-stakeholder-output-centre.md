# ClearBlock Stakeholder Output Centre

**Status:** implemented working-output catalogue, synthetic/pilot scope  
**Audience:** society office bearers, accountant, CA, auditor and authorised committee members

The Output Centre is the single entry point for the CSV working extracts currently implemented by the application. Access is governed by the existing `export.view` permission. Each download is recorded in the audit log with the export key and row count.

## Current outputs

| Output | Primary users | Typical cadence | Important limitation |
|---|---|---|---|
| Payments and receipts | Treasurer, accountant, CA, auditor | Daily / monthly | Recorded payment rows; not a bank statement or bank reconciliation. |
| Bills | Members, treasurer, accountant, auditor | Monthly / on demand | Bill-level extract; verify voids, corrections and period before circulation. |
| Deposits | Treasurer, committee, CA, auditor | Monthly / annual | Deposit register extract; refundable deposits must not be assumed to be operating income. |
| Vouchers and TDS | Treasurer, accountant, CA, auditor | Monthly / quarterly | Recorded voucher fields; tax applicability and treatment require CA validation. |
| Monthly MIS | Chairman, committee, treasurer, auditor | Monthly | Bills, receipts and approved voucher activity; not a complete income-and-expenditure statement or audited accounts. |
| Flats register | Secretary, committee, auditor | On change / annual review | System-held flat/share fields; verify against original registers and source documents. |
| Members and logins | Secretary, committee, auditor | On change / annual review | Contact details are masked; does not prove legal ownership or membership entitlement. |
| Audit observations | Committee, internal auditor, statutory auditor, CA | Monthly / audit cycle | Remediation register; not the statutory auditor's report. |

## Output controls

- CSV is the current supported export format. Do not advertise PDF, XLSX, ZIP or statutory filing generation until implemented and tested.
- Exports use the current database contents at download time; they are not immutable signed snapshots.
- The export action is written to the audit log. A download does not constitute review, approval, certification or filing.
- Check the reporting period, completeness, source evidence and recipient permissions before sharing.
- Keep member contact fields masked in the member export.
- Use the source module for corrections; do not edit an exported file and treat it as the system record.
- A statutory return, balance sheet, Form N, audit report, AGM pack or tax return must not be labelled filing-ready until its exact legal applicability, prescribed format, source mapping and professional review are established.

## Next implementation layers

1. Period selection and explicit as-of / from-to labels on each report.
2. Reconciliation status and source coverage metadata.
3. Immutable, versioned report snapshots with preparer/reviewer/approver fields.
4. Additional operational and governance outputs (complaints, work orders, utilities, contracts, meetings, resolutions and compliance).
5. CA-reviewed financial statements and legally applicable statutory return mappings.
6. PDF/XLSX/ZIP renderers only after each output's calculation and approval contract is validated.

## Design rule

**Enter once. Verify once. Approve once. Reuse everywhere.** Every output should point back to its source records and preserve its period, version, review status and audit evidence.
