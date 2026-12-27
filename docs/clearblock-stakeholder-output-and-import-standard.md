# ClearBlock — Stakeholder Output & Data Import Standard

**Status:** Product standard proposal; baseline formats decided for implementation planning. Statutory templates require versioned jurisdictional validation before filing use.
**Date:** 27 December 2026
**Applies to:** ClearBlock, initially Maharashtra cooperative housing societies.
**Core rule:** one authoritative data model; role-filtered outputs; controlled imports; every material output/import is traceable to source, actor, time, version and approval.

## 1. Format principles

1. PDF is the default human-readable, printable, shareable and signable output.
2. XLSX is the default editable operational schedule for committee/CA/auditor work; CSV is the default machine interchange format.
3. Statutory forms must use the exact prescribed form/layout and current version applicable to the society. A ClearBlock-designed report must never be labelled a statutory prescribed form.
4. Every report has a stable report code, title, purpose, audience, period/as-of date, generated-at timestamp, society identity, version, filters, currency, page numbers, preparer and approval/signature status.
5. Every financial report includes INR, paise-accurate underlying amounts, opening/closing dates, source ledger/as-of timestamp, basis (cash/accrual where relevant), reconciliation status and exception disclosure.
6. Every export is permission-filtered and data-minimised. Vendor, tenant, owner, committee, CA and auditor views are not interchangeable.
7. Generated PDFs are immutable snapshots once issued/signed; corrections create a new version with a superseded link. Retain the original and audit trail.
8. CSV/XLSX exports include stable IDs, column definitions, date/number conventions and template version. Formula cells are not accepted as authoritative imported values.
9. Reports distinguish DRAFT, PREPARED, REVIEWED, APPROVED, SIGNED, FILED and SUPERSEDED. Generation alone never means approved or filed.
10. Statutory due dates, form names and applicability are configuration tied to jurisdiction, legal form, registered bye-laws/amendments and effective date—not hard-coded global assumptions.

## 2. Stakeholder output catalogue

| Stakeholder | Standard output pack | Primary format | Access boundary |
|---|---|---|---|
| Flat owner/member | Monthly demand/bill; receipt; member ledger/statement; outstanding and ageing; deposit/share details where applicable; complaint/request timeline; notices; AGM pack and approved minutes/resolutions | PDF + mobile dashboard; XLSX/CSV only for own permitted statement | Own flat/member and general-body disclosures legally available to members |
| Tenant/occupant | Notices, visitor/facility information, own service requests, permitted charge/payment status | Mobile dashboard + PDF | No owner-only title, share, nomination, member register or society-wide financial data |
| Chairman | Monthly governance/operations dashboard; decision register; compliance calendar; financial snapshot; risk/exception report; action tracker | Dashboard + committee PDF pack | Committee-authorised society-wide view; sensitive records need separate permissions |
| Secretary | Member/application/nomination/transfer registers; correspondence; notices; agenda/minutes; resolutions; action-taken register; statutory calendar | PDF + XLSX registers + dashboard | Administrative records; sensitive identity/legal documents separately restricted |
| Treasurer | Cash book, bank book, receipts & payments, general ledger, trial balance, fund-wise balances, budget-vs-actual, receivable/payable ageing, bank reconciliation, vouchers | XLSX/CSV + signed/locked PDF | Financial permissions; maker/checker separation |
| Managing committee | Monthly MIS; financial pack; vendor/work-order performance; complaints; assets/facilities; approvals; compliance; risk and decisions | Dashboard + dated PDF pack | Committee role and recorded resolutions; no automatic access to private member documents |
| General body / AGM | Notice/agenda; annual activity report; annual financial statements; auditor report; audit rectification/action-taken report; budget; surplus-fund proposal; minutes/resolutions | PDF pack + applicable prescribed schedules | Member disclosure according to Act, Rules and registered bye-laws |
| CA/accountant | Opening balances; chart/account mapping; vouchers; journals; cash/bank books; general ledger; trial balance; member control/sub-ledgers; receivables/payables; fixed assets; investments; fund schedules; bank reconciliation; tax working papers where applicable | XLSX/CSV + PDF + source evidence bundle | Assigned engagement, least privilege, time-bounded access; export/download logged |
| Statutory auditor | Trial balance; financial statements; ledger and voucher samples; bank statements/reconciliation; member balances; investments/debtors/creditors/assets/fund schedules; minutes/resolutions; audit observations and rectification evidence | Read-only audit workspace + XLSX/CSV + indexed PDF evidence pack | Auditor appointment/engagement verified; read-only by default; evidence access logged |
| Internal auditor | Control matrix; samples; approvals; exceptions; observation register; management responses; closure evidence | XLSX + PDF + read-only workspace | Scoped audit mandate; cannot alter source transactions |
| Vendor/contractor | RFQ, purchase/work order, scope, SLA, site access, service completion/acceptance, invoice status, remittance/payment advice, applicable TDS certificate | PDF + vendor portal | Only own contracts, work orders, invoices and payment information |
| Security/facility staff | Duty roster; visitor/incident log; work assignments; daily checklists; attendance and escalation reports | Mobile forms + daily PDF/print view | Assigned site/shift; personal data minimised |
| Registrar/authority | Annual returns, audited statements, prescribed registers/forms, resolutions and required supporting documents | Exact current prescribed form + PDF/portal receipt | Authorised officer; submission approval and acknowledgement stored |
| Bank | Account/mandate resolutions; KYC/authority documents; payment instruction; reconciliation/support schedule | Bank-prescribed form + signed PDF | Bank-specific authorised signatories only |
| Insurance provider | Asset schedule; policy/renewal schedule; incident and claim report; estimates, invoices and photographs | Indexed PDF + attachments | Claim/policy scope only |
| Advocate/legal advisor | Resolutions; notices; agreements; title/conveyance; dispute chronology; correspondence and evidence index | Indexed PDF + read-only document workspace | Matter-specific access; privileged documents flagged |
| Builder/promoter/handover party | Flat/member master; opening balances; bank and investment statements; vendor contracts; deposits; asset inventory; employee/contract details; liabilities; litigation/compliance; keys/credentials handover checklist | Standard XLSX/CSV templates + signed PDF evidence | Time-bound handover workspace; both parties' acknowledgements; no silent overwrite |

## 3. Canonical report layout and status

### 3.1 PDF report header
- Society legal name, registration number/type, registered address, PAN/GSTIN only where required and access-appropriate.
- Report code/name, period or as-of date, generated timestamp, template version and page x of y.
- Prepared by, reviewed by, approved by/signatory and signature status.
- Data source/as-of, accounting basis and currency.
- Classification label: MEMBER-COPY, COMMITTEE-CONFIDENTIAL, CA-WORKING, AUDIT-EVIDENCE, VENDOR-ONLY, LEGAL-PRIVILEGED or STATUTORY-SUBMISSION.

### 3.2 XLSX/CSV rules
- First sheet/README: purpose, template version, instructions, allowed values, date format (YYYY-MM-DD), currency INR, encoding UTF-8 for CSV.
- Stable immutable IDs; human labels are not keys.
- One record per row; no merged cells, hidden business logic or formula-driven import fields.
- Separate master, transaction, attachment/evidence and mapping sheets/files where needed.
- Explicit blanks vs zero; no locale-dependent date/decimal parsing.
- Reject unknown enum values, duplicate keys and invalid references; return row-level error report.
- Preserve original uploaded file and calculate a SHA-256 digest.

## 4. Statutory output catalogue — Maharashtra baseline

For a registered Maharashtra cooperative housing society, configure and validate against the current Maharashtra Cooperative Societies Act, 1960, Rules, 1961, registered bye-laws and amendments, Registrar circulars/orders and current prescribed forms. At minimum, the product must be able to assemble:
- Annual activity report.
- Annual audited financial statements and supporting schedules.
- Form N output where Rule 62 / applicable rules require it.
- Annual return components under Section 75, including audited accounts and other applicable declarations/particulars.
- Auditor appointment/consent return where applicable.
- Audit report, audit observations/memo, rectification report and action-taken tracking.
- Member and other statutory registers required by the society's applicable rules/registered bye-laws.
- AGM notice, agenda, annual accounts pack, minutes, resolutions and budget/surplus-fund proposals.
- Applicable tax/statutory workpapers and filing acknowledgements, only where the entity's legal/tax facts make them applicable.

**Legal safety:** the Maharashtra Government's published Model Bye-laws PDF is a model/proposed text, not proof of this society's adopted/registered bye-laws. Store the society's actual registered bye-laws, amendments and legal form. The system may label an output STATUTORY-CANDIDATE; only after a qualified CA/legal reviewer validates the current prescribed form and applicability may it become APPROVED-FOR-FILING. Never imply CA certification or filing merely because a report was generated.

## 5. Data migration/import standard

Every import family uses a versioned template, preview, validation, mapping, approval and reconciliation. Never import directly into live ledgers from a spreadsheet.

### 5.1 Common import envelope
- Import ID, import type, template ID/version, society ID, source system, source period/as-of date, uploaded by, uploaded at, source filename, SHA-256, file size and declared row count.
- Original file stored read-only; parsed staging copy; row-level validation report; mapping decisions; approver; import result and reconciliation.
- Status lifecycle: UPLOADED → SCANNED → PARSED → VALIDATION_ERRORS / READY_FOR_PREVIEW → APPROVED → IMPORTED → RECONCILED. Rejected/cancelled imports remain auditable.
- Idempotency: repeated upload of the same file is detected; business keys and row fingerprints prevent accidental duplicate records; user must not bypass duplicate warnings.
- Import first into staging. Preview inserts/updates/skips/errors and totals. Approval by authorised person distinct from uploader for financial/master-data imports.
- Atomic batch commit where practical; otherwise resumable chunking with deterministic idempotency and a batch-level completion marker. Never leave an apparently complete partial import.
- Reconcile source vs imported row counts and monetary totals; exceptions require resolution and sign-off.
- No import overwrites a posted transaction, signed statement period, approved member history or audit record. Corrections use controlled adjustment/reversal/versioning.
- Never import passwords, OTPs, PINs, CVVs, API secrets or unnecessary full bank account/card identifiers.

### 5.2 Standard migration template families

| Template ID | File family | Key fields (minimum) | Import policy |
|---|---|---|---|
| MIG-SOC-001 | Society/legal profile | legal name, registration type/no., registered address, jurisdiction, financial year, registered bye-law version, PAN/GSTIN where applicable | Admin + document evidence; verify legal identity |
| MIG-FLAT-001 | Building/wing/flat master | building, wing, flat number, carpet area, usage, parking IDs, active dates, stable external ID | Validate uniqueness and approved source |
| MIG-MEMBER-001 | Member/occupant master | external member ID, flat ID, name, member type, relation, effective dates, contact fields, share/member references | Restricted PII; verify membership documents; preserve history |
| MIG-OPEN-001 | Opening balances | flat/member ID, account code, debit/credit, amount paise, as-of date, source reference, fund/category, approval reference | CA-approved mapping and trial balance; no silent plug entry |
| MIG-COA-001 | Chart of accounts mapping | source account code/name, ClearBlock account code, account type, fund, effective dates, CA-approved mapping | Draft mapping; CA approval required |
| MIG-BILL-001 | Historical bills/demands | external bill ID, flat/member ID, bill date, due date, period, charge code, amount, tax components if applicable, status | Duplicate detection; no recalculation of historic approved bill |
| MIG-RECEIPT-001 | Historical receipts/allocations | receipt ID, flat/member, received date, amount, mode, bank reference, bill allocation, source | Reconcile to bank/cash book; receipt number preserved as external reference |
| MIG-VENDOR-001 | Vendor master | vendor ID, legal/trade name, contact, PAN/GSTIN where applicable, bank beneficiary token/reference, service category, contract dates | Restricted finance/PII; verify beneficiary out-of-band |
| MIG-ASSET-001 | Asset register | asset ID, category, location, make/model/serial, installed date, warranty, condition, ownership, evidence | Duplicate/serial checks; attach invoices and handover evidence |
| MIG-DOC-001 | Document index | document ID, category, title, owner entity, dates, confidentiality, file path/reference, checksum, retention class | Malware scan, privacy classification, ACL validation |
| MIG-BANK-001 | Bank statement transactions | account alias, transaction date, description, reference/UTR, debit, credit, currency, source batch | Staging + row validation + duplicate detection; never auto-create receipts/vouchers |
| MIG-PERIOD-001 | Bank statement period control | account alias, from/to, opening/closing balances, source statement reference, statement checksum | Separate control record; non-overlapping periods; maker/checker review |
| MIG-CONTRACT-001 | Contracts/SLAs | vendor, contract ID, start/end, scope, value, renewal, SLA, notice, evidence | Legal/committee review before activation |

Each downloadable template must include a sample row using synthetic data, mandatory/optional marker, data dictionary, allowed values, field length, date/currency rules and version. Do not use a single generic spreadsheet for unrelated entities.

## 6. Bank statement upload — prescribed operating workflow

### 6.1 Supported input formats
- **Current pilot implementation:** CSV UTF-8 only, with exact columns `date,description,reference,debit,credit`; dates must be YYYY-MM-DD; amounts are rupees; enter a positive value in exactly one of debit or credit; account label is a nickname, not the account number. Current parser limits file size to 2 MB and 10,000 transaction rows. It rejects invalid batches rather than partially importing them.
- Bank-native CSV exports with different headers must be mapped to the canonical template first. Do not assume all banks export identical CSV schemas.
- XLSX, PDF statement extraction/OCR and direct bank API/statement-feed ingestion are future adapters unless separately implemented and tested. Never claim they are supported just because a bank file can be manually converted.
- Retain the original bank-issued PDF/CSV as immutable evidence alongside the normalized transaction import. A normalized CSV alone is not proof that the source statement was authentic or complete.

### 6.2 User workflow
1. Treasurer/authorised bank-reconciliation user selects the registered bank-account alias. Full account number is never required in the upload form.
2. Download the ClearBlock CSV template, or select a verified bank-specific mapping profile.
3. Download/export the statement from the bank portal independently. Never ask for or store internet banking password, OTP, PIN, CVV or login cookies.
4. Upload the original bank statement evidence and the normalized CSV. Provide statement period, currency and account alias.
5. System scans file type/size, validates UTF-8, exact headers or approved mapping, dates, descriptions, references and debit/credit rules.
6. Stage the rows and show a preview: transaction count, opening/closing values if supplied, total debits, total credits, duplicates, skipped rows and validation errors.
7. Detect exact file duplicate and row-level duplicates. Show skipped duplicates; do not silently merge changed source rows. Any changed/reversal/correction must be explicitly reviewed.
8. User confirms the preview. Import rows as **bank statement lines only**; do not create member receipts, expense vouchers, journal entries or payment settlements automatically.
9. Create a separate statement-period control: account alias, from/to dates, opening balance, closing balance, statement evidence reference/checksum. Verify opening + credits − debits equals bank closing balance.
10. A second authorised person reviews the period; maker cannot self-review. Periods cannot overlap; coverage gaps, missing accounts and zero-activity periods need explicit documented treatment.
11. Reconciliation suggestions match candidate ledger entries using date, amount, UTR/reference, payee and source evidence. Exact amount alone is insufficient.
12. Treasurer resolves matches/unmatched items; authorised reviewer signs off. Any resulting accounting posting follows separate approved voucher/journal/receipt workflow and maker-checker controls.
13. Lock reviewed statement period against silent additions or edits. Corrections require a controlled new batch/adjustment, re-review and preserved audit history.

### 6.3 Bank import canonical CSV

Header (exact order for the current pilot):
`date,description,reference,debit,credit`

Example (synthetic only):
```csv
date,description,reference,debit,credit
2026-04-02,Monthly bank interest,INT-APR26,,1250.00
2026-04-03,Water tanker payment,UTR-DEMO-001,8500.00,
2026-04-05,Member transfer,UTR-DEMO-002,,5000.00
```

Validation:
- Date: ISO YYYY-MM-DD.
- Description: required.
- Reference: optional where the bank does not provide one; preserve exact bank text.
- Debit/credit: INR rupees with decimal point; one positive side only; other side blank. Never put a negative amount in the opposite column.
- Currency: INR only in the current pilot; multi-currency requires explicit future support.
- Account: selected by registered nickname in the import metadata, not embedded full account number.
- Source: bank-generated export; preserve original file, checksum, account alias, period and uploader.

### 6.4 What bank import does NOT mean
Importing a statement is not reconciliation, not a receipt, not a voucher, not a ledger posting, not proof of statement completeness and not approval of a payment. A matched bank line is an evidence link, not an accounting event by itself.

## 7. Product implementation sequence

1. Register report catalogue and role/access matrix; define common PDF/XLSX/CSV export envelope.
2. Build versioned import template registry and generic staging/preview/error/reconciliation pipeline.
3. Stabilise bank import and statement-period coverage controls before expanding file types.
4. Implement society/flat/member/vendor/asset/document imports with history and approval.
5. Build CA/auditor workspace and statutory output assembly from source ledger/registers.
6. Add report snapshots, signatures/approvals, supersession, retention and export audit logs.
7. Only then add bank-specific CSV adapters, XLSX import, PDF/OCR extraction or bank API feeds as separately tested integrations.

## 8. Source and legal references to validate at implementation time

- Maharashtra Cooperative Societies Act, 1960, Section 75 (annual returns): Maharashtra Government published Act PDF, modified to 6 June 2015; verify subsequent amendments and current filing instructions before implementation.
- Maharashtra Cooperative Societies Rules, 1961, Rules 61–62 (annual statements and Form N): verify current consolidated Rules and prescribed schedules.
- Maharashtra Government / Commissioner for Cooperation Model Bye-laws PDF: use as model guidance only; obtain this society's registered bye-laws and amendments.
- Income-tax, GST, labour, fire, lift, municipal and other requirements are applicability-dependent and must be maintained as separate, versioned compliance modules with professional review.

## 9. Explicit non-assumptions and approval gates

- No assumption that the society is already registered as a cooperative society or that model bye-laws have been adopted.
- No assumption that GST, TDS, income-tax, labour or other filings apply without verifying entity facts and thresholds.
- No automatic accounting policy, opening balance, fund classification, interest allocation, tax treatment or receipt creation.
- No production import of real member, bank or accounting data without explicit founder approval, CA review where financial, tested backup/restore plan, dry-run reconciliation and rollback/forward-recovery plan.
- No external notifications or bank connectivity without explicit approval and security review.
