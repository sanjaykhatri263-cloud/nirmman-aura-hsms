# ClearBlock migration template library — v1

This document describes the downloadable CSV templates exposed by the Migration Centre and Bank Reconciliation workbench. Templates use UTF-8 with a BOM, a single canonical header row, CRLF record separators, ISO dates where applicable, and INR amounts as decimal rupees. Samples are synthetic and must be replaced.

## Available templates

| Template | Download route | Columns | Current system behaviour |
|---|---|---|---|
| Society / legal profile | `/admin/migration/template?entity=SOCIETY` | `society_name, legal_form, registration_number, registered_address, financial_year_start_month, registered_bye_laws_reference, source_reference, notes` | Download/review only. Not stageable or importable. Legal form and registered bye-laws must be verified from original records. |
| Flat master | `/admin/migration/template?entity=FLATS` | `wing, number, floor, carpet_sqft, occupancy` | Dry-run preview and controlled apply. Creates physical flat records only; it does not prove title, membership or billing liability. |
| Flat master — common register aliases | `/admin/migration/template?entity=FLATS&profile=india_register` | `building, flat_no, floor_no, carpet_area_sqft, occupancy_status` | Explicit alias profile; preview must show mapping. |
| Member account intake | `/admin/migration/template?entity=MEMBERS` | `wing, number, name, email, phone, relation` | Creates inactive member accounts only after matching a flat and validating contact uniqueness. Does not establish legal ownership or grant login access. |
| Vendor master | `/admin/migration/template?entity=VENDORS` | `name, category, contact_person, phone, email, notes` | Dry-run preview and controlled apply. Duplicate names are skipped; vendor payment/bank details are not collected. |
| Asset register | `/admin/migration/template?entity=ASSETS` | `name, category, location, installed_on, warranty_until, service_interval_months, vendor_name, notes` | Dry-run preview and controlled apply. Referenced vendors must already exist. |
| Opening-balance review | `/admin/migration/template?entity=OPENING_BALANCES` | `financial_year, account_code, account_name, debit_inr, credit_inr, flat_wing, flat_number, source_reference, notes` | Download/review only. It is deliberately not accepted by the migration apply endpoint. Requires CA-reviewed chart mapping, source evidence, trial-balance agreement, subledger reconciliation and explicit founder approval before any posting implementation. |
| Bank statement transactions | `/admin/bank-reconciliation/template` | `date, description, reference, debit, credit` | Separate bank-reconciliation importer. CSV UTF-8 only; amounts in INR; one positive debit or credit per row. Statement ingestion does not create receipts, vouchers or journals. |

## Common validation and controls

- CSV only; maximum 2 MB per upload for these pilot importers.
- Do not upload passwords, OTPs, PINs, CVVs, full bank account numbers, Aadhaar or PAN.
- Preserve the original source file and source-document reference outside the normalized import; do not replace original evidence with a re-keyed CSV.
- Stage and preview before applying. Invalid input blocks the batch; duplicate handling is explicit and visible.
- The active flat/member/vendor/asset importers are not a universal importer. Never change an entity to an importable state merely by adding a template.
- Opening balances, receipts, deposits, journals, tax, interest, statutory treatment and fund allocations remain policy-gated.
- Bank statement CSVs use a separate route, account nickname, duplicate checks and independent period review. A bank line is evidence, not an accounting posting.

## Import sequence

1. Verify society legal form and obtain registered bye-laws, handover records and current source registers.
2. Load and verify flat master.
3. Stage member intake as inactive records; independently verify identity and relationship before activation.
4. Load vendors and assets with evidence references.
5. Reconcile opening balances offline with the appointed CA; no live posting through this template.
6. Import bank statement CSVs through the bank workbench; preserve original statements and reconcile periods independently.
7. Only after dry-run reconciliation, backup/restore verification, CA review and explicit approval may a real-society migration plan be considered.

## Known implementation boundaries

This increment adds the Society and Opening Balance download templates and surfaces them in the Migration Centre. It does not implement society-profile persistence, opening-balance posting, XLSX/PDF/OCR ingestion, bank API connectivity, a generic import queue, or statutory filing exports. Those are separate, reviewable features. The bank workbench currently requires transaction rows before a statement period can be recorded; zero-activity statement periods remain an identified gap.

Version: `1.0`  
Status: implementation template catalogue; not a statutory form or CA-approved migration instruction.
