# ClearBlock Annual, Statutory, Audit & Stakeholder Reporting Specification V1

**Status:** Requirements baseline and output catalogue. Not a statutory certification, completed report engine or legal opinion.
**Prepared:** 28 December 2026
**Scope:** Maharashtra co-operative housing society reporting; applicability must be configured per society.

## 1. Outcome and meaning of readiness

ClearBlock must make the annual reporting cycle controlled and repeatable: authoritative registers → reconciled books → reviewed statements → statutory audit → AGM pack → Registrar returns → audit rectification → member-safe annual report and archive.

A report is **GENERATABLE** only when sources, formulas, period, coverage, reconciliations, permissions and export tests pass. It is **REVIEWED** only after a designated reviewer records review. It is **AUDITED** only when the appointed statutory auditor issues the signed report. PDF generation never means audited, filed, adopted or compliant.

This specification distinguishes statutory duties, audit-preparation schedules, CA/auditor working papers and useful stakeholder reports. Exact applicability and current forms require CA/auditor and legal review.

## 2. Legal baseline and statutory calendar

The official Maharashtra Co-operative Societies Act text located for this baseline is the Government-published consolidated text as on 6 June 2025.

| Requirement | Reference | ClearBlock output/control |
|---|---|---|
| Annual audit | MCS Act s.81(1): audit at least once each financial year; consolidated text states completion within four months after FY close | Auditor appointment evidence, year-end close calendar, statements, schedules, signed report |
| AGM | MCS Act s.75(1): within six months after FY close; Registrar may extend in specified exceptional circumstances by order, within statutory limit | Due-date calendar, notice, agenda, attendance/quorum, minutes and resolutions |
| AGM papers | MCS Act s.75(2)-(4) | Activity report, surplus disposal plan, bye-law amendments, election declaration when due, prior audit report, audit rectification report, next-year budget, committee report and audited statements |
| Auditor appointment | MCS Act s.75(2A), read with s.81 | General-body appointment, panel eligibility evidence, written consent |
| Auditor appointment return | MCS Act s.75(2A) and s.79(1B): auditor name and written consent within one month after AGM | Registrar return, due-date tracker and acknowledgement |
| Annual return | MCS Act s.79(1A): within six months after FY close | Activity report, audited accounts, approved surplus plan, bye-law amendments, AGM/election declaration and other required information |
| Audit report content | MCS Act s.81(1)(e), (2), (5B) | Defects/irregularities, financial impact, committee/subcommittee functioning, verification of cash/securities/assets/liabilities, overdue items and auditor opinion |
| Audit rectification | MCS Act s.82: explain/rectify defects and report action within three months after audit report; place before next general body; auditor remarks item-wise until rectified | Finding-wise action taken report, owner, due date, evidence, auditor remarks and Registrar status |

**Do not merge these clocks.** The located consolidated Act text states audit within four months (s.81), AGM within six months (s.75), annual returns within six months (s.79(1A)), auditor details/consent within one month after AGM (s.79(1B)), and rectification action within three months after the audit report (s.82). An older official extract located during research states a different audit period; the consolidated text as on 6 June 2025 is the baseline used here. CA/legal reviewer must confirm amendments, current Registrar circulars, extensions and applicable bye-laws before each filing cycle.

### Society-specific applicability profile

Before enabling a statutory obligation, record:
1. Registration type, number/date, applicable Act chapter/provisions, Registrar jurisdiction and registered bye-laws/amendments.
2. Conveyance/deemed conveyance and builder-to-society handover status, date, records, assets, liabilities and unsold-unit contributions.
3. Registrar orders, directions, exemptions and special conditions.
4. Employee/payroll status and applicable PF/ESI/professional tax/TDS/GST or other tax registrations and thresholds.
5. Commercial premises, rentals, taxable income, deposits, restricted funds, loans, grants, insurance claims, litigation and capital projects.
6. Current prescribed forms, portal, auditor appointment requirements and due dates for this society.

Each obligation has status APPLICABLE / NOT APPLICABLE / CONDITIONAL / TO BE CONFIRMED, legal source, evidence, reason, reviewer, effective date and next review. NOT APPLICABLE requires a reason and review; it is never the default for an unassessed item.

## 3. Statutory and annual deliverables

### A. AGM and annual governance pack
- Annual activity report: society profile, membership/flat changes, committee activity, services, major works, risks and year highlights.
- Committee report attached to balance sheet: state of affairs, reserve/surplus proposal and recommendations required by s.75(3).
- Audited financial statements: Form N-aligned balance sheet and income & expenditure account (or P&L where appropriate), receipts & payments, schedules, comparative figures and notes.
- Signed statutory audit report and annexures, including required audit observations/classification/opinion.
- Prior audit rectification report: finding, response, action, evidence, auditor remarks and status.
- Surplus disposal proposal with calculation, authority and approval.
- Next-year annual budget by head/month, assumptions, actual comparison and approval.
- Bye-law amendment list with text, resolution, approval/filing status and effective date.
- Election declaration when due, with dates, authority and evidence.
- Committee/member related-party loan disclosure required by s.75(2)(i), including repayments, year-end outstanding and overdue; restricted access.
- AGM notice, agenda, attachment list, notice-delivery evidence, attendance, quorum calculation, minutes, voting/resolutions and action tracker.
- AGM decision/action tracker: resolution, owner, due date, status, evidence and independent closure review.

### B. Registrar return pack
1. Annual return under s.79(1A) and current prescribed attachments.
2. Auditor appointment return under s.79(1B), including panel details and written consent, within one month of AGM.
3. Annual activity report.
4. Audited statement of accounts.
5. General-body-approved surplus disposal plan.
6. Bye-law amendment list.
7. Declaration of AGM date and election conduct when due.
8. Other returns/information required by current Rules, Registrar circulars, orders or society-specific directions.
9. Submission receipt/reference, timestamp, exact submitted version, file checksum and deficiency notice/reply.

Do not hard-code form numbers or portal steps until current Registrar instructions for the society class and district are verified. Templates must be versioned.

### C. Statutory books and records index
Maintain a year-end custody/completeness index for:
- Member register, member admission/cessation/transfer, flat/unit and share registers/certificates where applicable.
- Committee/subcommittee composition, tenure, notices, minutes, resolutions; general body notices, attendance, quorum and minutes.
- Cash book, bank book, general ledger, subsidiary ledgers, journal/voucher register.
- Receipt, demand/bill, collection/allocation, payment/voucher registers.
- Bank statements, bank confirmations, reconciliation statements, investment/deposit certificates.
- Fixed asset/dead-stock register, stock/inventory register and physical verification.
- Deposits, advances, creditors, debtors, suspense, prepaid, accrued and outstanding registers.
- Contracts, purchase orders, quotations, work orders, service visits and vendor invoices.
- Insurance, claims, property/title/conveyance and statutory certificates.
- Audit reports, audit queries, management replies, rectification reports and Registrar correspondence.
- Compliance calendar, filed returns and acknowledgements.
- Litigation, contingent liabilities, claims, guarantees and commitments.
- Prior-year closing balances and carry-forward evidence.

For every book: period, custodian, format, last updated, closing reference, reviewer, missing period/pages, file checksum and export location.

## 4. CA / statutory auditor PBC pack

The Maharashtra Co-operative Audit Manual (revised edition 2019), section 12.5, lists core Rule 69(8) audit-preparation statements and schedules. ClearBlock should generate these linked to source evidence. Final audit scope remains with the appointed auditor.

| PBC | Schedule / working paper | Minimum contents |
|---|---|---|
| 01 | Books/registers index | Statutory and statistical books, period, custodian, format, availability |
| 02 | Prior audit/inspection file | Prior reports, rectification reports, inspection memos, department/federal body reports and replies |
| 03 | Receipts/payments or trial balance | Opening, debit/credit movement, closing, ledger code, period, control totals, agreed status |
| 04 | Trading/P&L/income & expenditure and balance sheet | Current/comparative year, Form N mapping, notes, schedules and sign-off |
| 05 | Bank reconciliation and confirmation | All accounts, book/bank balances, outstanding/stale items, confirmation requests/receipts and reviewer |
| 06 | Committee/subcommittee/staff list | Roles, appointment/tenure, duties; staff details restricted |
| 07 | Contingent liabilities, unrecorded debts and prior losses | Claim, counterparty, amount/range, basis, uncertainty, provision and legal reference |
| 08 | Overdue receivables/recovery | Member/flat, amount, ageing/as-of date, dispute, follow-up and recovery action |
| 09 | Member/share/personal ledger | Opening, movements, closing, control totals, differences and sample references |
| 10 | Deposit schedules | Type, holder, receipt/maturity, terms, opening, additions, adjustment/refund, closing and confirmation |
| 11 | Debtors/creditors/suspense/accruals | Counterparty, invoice, due date, ageing, movement, confirmation, dispute and settlement |
| 12 | Prepaid/deferred expenses | Nature, original amount, period, allocation basis and unamortised balance |
| 13 | Unpaid interest/unclaimed balances/payables | Party, nature, year-wise ageing, amount, basis and subsequent payment |
| 14 | Stock and stores | Item, unit, quantity, valuation basis, count date, count sheet, variance and custodian |
| 15 | Dead stock/fixed assets | ID, description, location, acquisition/cost, additions/disposals, depreciation, WDV and physical verification |
| 16 | Investments/fixed deposits | Institution, masked account/certificate ref, face/book/market value where required, maturity, lien, accrued interest and confirmation |
| 17 | Immovable property | Description, title/conveyance/lease reference, ownership, restrictions, insurance and legal verification |
| 18 | Balance-sheet supporting schedules | Every balance-sheet line mapped to subsidiary register, ledger, evidence, preparer and reviewer |
| 19 | Cash/securities verification | Count sheet, date/time, custodian, verifier, differences and resolution |
| 20 | Income/expense voucher samples | Voucher, supplier, invoice, purpose, approval, payment, tax-treatment status and evidence |
| 21 | Related-party/committee transactions | Relationship, transaction, approval, amount, repayment and disclosure; restricted |
| 22 | Compliance/statutory payments | Obligation, applicability, period, due date, amount, challan/return, receipt and delay/penalty |
| 23 | Procurement/contract commitments | Quotations, comparison, declarations, PO, delivery, invoice, approval and open commitments |
| 24 | Asset/service/major repair evidence | Asset, work order, inspection, scope, completion proof, independent review, AMC and invoice links |
| 25 | Complaints/governance exceptions | Decision reference, action, legal/financial implications, response and closure; privacy scoped |
| 26 | Opening balance continuity | Prior signed/audited closing, current opening by account/register, migration mapping, difference and approved correction |
| 27 | Subsequent events | Post-year-end receipts/payments, claims, disputes, asset failures, approvals and material events |
| 28 | Management representation/audit queries | Query, requested evidence, response, preparer, reviewer, submitted version, date and auditor follow-up |

PBC-01 to PBC-18 expand the core categories in the Audit Manual's Rule 69(8) preparation section. PBC-19 to PBC-28 are additional practical evidence packs, not a verbatim statutory form list.

### Financial statement safeguards
- Form N is the ordinary reference format for balance sheet and P&L under Rule 62 as described in the Audit Manual; confirm the current prescribed version and any permitted variation.
- For a society not carrying on business for profit, s.75 Explanation II refers to audited income & expenditure instead of P&L.
- Never manufacture a trial balance from incomplete receipts/expense summaries. It requires complete ledger postings and equal debit/credit totals.
- Bank balance is not available cash until reconciled and assessed for restrictions, liens and uncleared items.
- Do not infer deposit, sinking, repair, corpus, member advance or builder dues classification from labels. Require approved policy and CA sign-off.
- Accruals, prepaid expenses, outstanding liabilities, depreciation, provisions, contingent liabilities and subsequent events remain visible until supported and approved.
- Opening balances reconcile by account and subsidiary register to prior signed/audited closing. Missing/duplicate components block certification; never silently set to zero or sum duplicates.
- Every published figure drills to ledger, voucher/receipt/bank line/member subledger, approval and evidence. Post-review changes create a new version and invalidate prior review.

## 5. Stakeholder outputs and access

| Stakeholder | Outputs | Delivery format |
|---|---|---|
| Members/residents | AGM annual summary, audited statements/audit report placed before AGM, activity report, approved budget, own statement/receipts, approved notices/resolutions | Member HTML, accessible/print PDF, own-ledger PDF/CSV |
| Chairman/committee | Executive annual report, annual risk/service review, budget vs actual, audit rectification, decisions/actions, vendor/asset risk, compliance | Board-pack PDF, dashboard, XLSX appendix |
| Treasurer | Trial balance, cash/bank, reconciliation, income & expenditure, balance sheet, ledgers, collections/arrears, deposits/liabilities, vouchers, budget/close | XLSX/CSV schedules + signed PDF |
| Secretary/admin | Activity report, member/flat changes, meetings/elections, statutory return checklist, compliance, document custody | DOCX draft, PDF final, register export |
| Statutory auditor/CA | PBC index, Form N mapping, statements, ledgers, confirmations, reconciliations, schedules, samples, queries, rectification and representation | Read-only evidence room, PDF, XLSX/CSV, source bundle |
| Registrar/regulator | Prescribed annual return, audited accounts, activity report, approved surplus plan, bye-law changes, AGM/election declaration and directed returns | Current prescribed form/portal export, signed PDF, acknowledgement |
| Internal auditor/reviewer | Period-scoped read-only controls, exception populations, approvals, audit events, reconciliations and samples | Read-only workspace, CSV/XLSX, PDF |
| Facility/maintenance | Assets, PM, work orders, contracts, downtime, utilities and major repairs | Mobile worklists, dashboard, XLSX/PDF |
| Vendor/contractor | Own assigned PO/work order, scope, milestones, due dates, evidence requests, invoice/review and authorised payment status | Scoped portal, PDF/CSV |
| Employees/office staff | Assigned tasks, pending documents, collection/service follow-ups, daily/weekly exceptions | Role-based task list, CSV/PDF |
| Builder/outgoing manager | Period handover: bank/cash/deposits, unsold-unit contribution, contracts, assets, warranties, claims, open jobs, member balances and evidence | Jointly signed dossier, XLSX controls, PDF inventory |
| Bank/insurer/legal adviser | Purpose-limited confirmations, account/investment schedule, insured assets/claims and case chronology | Authorised purpose-specific PDF and secure bundle |

**Privacy:** members see own ledgers/receipts/requests, not others' personal data. Committee loans, staff remuneration, sensitive legal and complaint records are restricted. Vendors see only their own work. Public/noticeboard outputs aggregate or redact. Exports enforce the same row/column permissions as the UI and log access.

## 6. Master MIS catalogue — minimum output and export

Every report needs owner, purpose, formula contract, period/as-of logic, sources, filters, inclusion/exclusion, completeness and reconciliation controls, freshness, drill-through, permissions, export schema, version and acceptance tests.

| MIS | Report | Minimum output | Audience | Format |
|---|---|---|---|---|
| 01 | Executive society health | KPIs, trends, exceptions, owners, coverage/reconciliation | Committee | Dashboard + board PDF |
| 02 | Demand and billing | Flat/period demand, rate version, coverage, adjustments | Treasurer/member own | XLSX/CSV + PDF |
| 03 | Collection performance | Demand, receipts, allocations, advances, reversals, outstanding, ratio | Treasurer/committee | XLSX/CSV + PDF |
| 04 | Arrears and recovery | As-of ageing, disputes, follow-up, notices, outcomes | Treasurer/committee | Restricted XLSX + summary PDF |
| 05 | Member ledger/statement | Opening, demand, receipt allocation, adjustment, closing, sources | Member own/CA | PDF/CSV; auditor XLSX |
| 06 | Bank reconciliation | Account balances, matched/unmatched, timing, stale/duplicate lines | Treasurer/auditor | XLSX/CSV + PDF |
| 07 | Income and expenditure | Account/category/month, prior year, budget variance, voucher | Committee/CA | XLSX + Form N-mapped PDF |
| 08 | Cash/bank/fund position | Account, book/bank, restrictions, reconciliation, approved mapping | Committee/CA | XLSX + PDF |
| 09 | Deposits and liabilities | Opening, additions, adjustment/refunds, closing, confirmations | Treasurer/auditor | Restricted XLSX + PDF |
| 10 | Vendor/procurement | Request→quotes→PO→delivery→invoice→approval | Committee/auditor | XLSX/CSV + PDF |
| 11 | Work-order operations | Open/overdue jobs, priority, age, asset, owner, stage, downtime, review | Facility/committee | Dashboard + XLSX/PDF |
| 12 | Asset lifecycle | Inventory, condition, criticality, warranty, AMC, service, replacement | Facility/committee | XLSX + PDF |
| 13 | Preventive maintenance | Due/overdue plan, completion, missed PM, repeat failure, evidence | Facility/committee | Worklist + XLSX/PDF |
| 14 | Resident request/grievance | Volume, ageing, category, assignment, response, resolution, feedback | Committee/member own | Privacy-safe PDF + restricted XLSX |
| 15 | Staff/service performance | Workload, ageing, response/resolution, returned reviews and context | Committee/manager | Restricted XLSX + PDF |
| 16 | Compliance calendar | Obligation, source, due date, owner, evidence, filing receipt/status | Secretary/committee/CA | XLSX register + PDF |
| 17 | Governance/decisions | Meetings, quorum, resolutions, conflicts, action owner and delivery | Members/committee | AGM PDF + XLSX |
| 18 | Audit/assurance | Findings, severity, age, owner, response, evidence, auditor remark/closure | Auditor/committee | Dossier PDF + XLSX |
| 19 | Document custody | Type, owner, version, checksum, expiry, verification, access/retention | Secretary/auditor | CSV/XLSX + PDF |
| 20 | Annual society report | Governance, audited statements, budget, audit, assets, services, compliance | Members/committee | Designed annual PDF + HTML |
| 21 | Water/utilities | Monthly tanker count/volume/cost, electricity, DG fuel, meter and invoices | Committee/facility | XLSX + trend PDF |
| 22 | Budget/forecast | Approved budget, actual, commitments, variance, labelled assumptions | Treasurer/committee | XLSX + board PDF |
| 23 | Resident experience | Aggregated feedback, themes, service trends, unresolved concerns | Committee/member summary | Privacy-safe PDF + dashboard |
| 24 | Data quality/migration | Missing/duplicate records, control totals, unmapped balances, rejected rows | CA/auditor/implementation | XLSX/CSV + PDF |

## 7. Best-in-class design and output standards

### Annual/AGM board pack — designed PDF
1. Cover: society name, registration number, FY, version, generated date, confidentiality.
2. One-page executive summary: outcomes, exceptions, coverage and unresolved matters.
3. Society profile: buildings/wings, flats, member changes, committee and service context.
4. Governance: meetings, resolutions, election status, action delivery.
5. Financial highlights with audited/provisional labels.
6. Income & expenditure and balance-sheet summary, comparative year and notes.
7. Collections/arrears and member-ledger coverage (aggregate only).
8. Bank/investment reconciliation status.
9. Deposits, restricted funds and liabilities with approved classification references.
10. Procurement, major works, vendors and commitments.
11. Assets, AMC, PM and utility performance.
12. Resident service/grievance trends, privacy-safe.
13. Compliance and filing status.
14. Audit findings and rectification.
15. Next-year budget, surplus proposal and priorities.
16. Annexure index, source scope, sign-offs and caveats.

### CA workbook
Tabs: Cover & Controls; Trial Balance; Balance Sheet Mapping; Income & Expenditure; Receipts & Payments; Bank Reconciliation; Member Control; Deposits & Liabilities; Fixed Assets; Creditors & Accruals; Investments; Audit Schedules; Exceptions; Source Index.

Every amount has account code, description, period, source reference, formula/manual-entry flag, preparer, reviewer and reconciliation status. Input/formula cells are distinguishable; unresolved exceptions remain visible; CSV is UTF-8 with stable IDs, ISO dates, units and documented columns. Escape untrusted text to prevent spreadsheet formula injection.

### Audit evidence bundle
- 00 Index and ReadMe PDF
- 01 Society Profile and Applicability PDF
- 02 Statutory Books Register XLSX
- 03 Financial Statements/Form N PDF
- 04 Trial Balance and Ledgers XLSX
- 05 Bank Reconciliation and Confirmations
- 06 Member and Deposit Schedules XLSX
- 07 Assets, Inventory and Investments XLSX
- 08 Vouchers, Procurement and Contracts
- 09 Governance and Committee Records
- 10 Compliance and Filings
- 11 Prior Audit and Rectification
- 12 Audit Queries and Management Replies XLSX
- 13 Management Representation PDF
- 14 Source Evidence Manifest CSV

Manifest fields: ID, period, generated-at, source scope, version, checksum, confidentiality, preparer, reviewer, status and superseded version.

### Interactive report experience
Visible FY/as-of date; consistent filter chips/reset; metric definitions; status labels AUDITED / REVIEWED / RECONCILED / PROVISIONAL / INCOMPLETE / UNRECONCILED / NOT APPLICABLE; freshness and coverage; source drill-through; exception owner/next action; role-appropriate print/export; accessible contrast, keyboard/mobile tables and Marathi/English labels. Missing data must never silently display as zero.

## 8. Workflow and sign-off

1. Society profile and applicability reviewed by Secretary/CA.
2. Year-end cutoff proposed and frozen; later entries separately disclosed as subsequent events.
3. Completeness checks: register counts, opening/closing totals, sequence gaps, duplicates, missing evidence.
4. Books closed and balanced trial balance produced; unresolved differences block financial statement certification.
5. Reconcile bank, member control, deposits/liabilities, creditors/debtors, assets/inventory, investments and prior-year carry-forward.
6. Preparer/reviewer sign-offs; independent reviewer for critical reconciliations.
7. Versioned PBC export; auditor queries and submitted versions retained immutably.
8. Auditor independently performs audit and issues signed report; software records, never creates, auditor conclusions.
9. AGM papers, notice, delivery, attendance, quorum, minutes, adoption and resolutions recorded.
10. Registrar return submitted; acknowledgement stored.
11. Audit defects tracked item-wise with owner, due date, evidence, auditor remarks and Registrar status.
12. Member-safe report published; restricted schedules remain role-scoped.
13. Archive exact versions/checksums/source index and opening bridge for next year.

## 9. Readiness gates — no false green

Lifecycle: CATALOGUED → SOURCE_MAPPED → FORMULA_APPROVED → IMPLEMENTED → TESTED → RECONCILED → REVIEWED → APPROVED_FOR_PUBLICATION → FILED / ADOPTED / AUDITED (only with external evidence).

Hard blockers: incomplete/duplicate opening components; unbalanced trial balance; unreconciled bank; material member-control difference; unapproved deposit/fund classification; missing material vouchers; unapproved manual journals; wrong year cutoff; no independent review; missing statutory attachment/receipt; material unresolved audit query or prior defect falsely marked closed.

Status/evidence must be server-derived. Client-supplied status, screenshots or typed totals cannot certify reconciliation, review, filing or audit.

## 10. Implementation priority

**P0 — Legal and close foundation:** applicability profile/calendar; accounting source-of-truth and approved chart-of-accounts policy; trial balance, Form N mapping, opening continuity, bank and subsidiary reconciliations; PBC index/export.

**P1 — AGM and statutory return:** activity/committee report, surplus proposal, next-year budget, audit/rectification attachments, AGM notice/minutes, auditor appointment return and annual return builder with prescribed-template versioning/receipt.

**P2 — MIS and annual report:** canonical metric contracts for all 24 reports; annual PDF/HTML, board pack and stakeholder-specific privacy-safe exports.

**P3 — Audit and handover maturity:** auditor workspace, sampling, evidence requests, item-wise rectification, Registrar status and builder-to-society handover dossier.

## 11. Acceptance criteria

- Every applicable obligation has legal source, owner, due date, evidence and reviewed applicability.
- All annual/AGM/Registrar deliverables are in a versioned checklist.
- Every PBC schedule is source-generated or explicitly MANUAL EVIDENCE REQUIRED.
- Financial statements tie to balanced trial balance and reconciled subsidiary controls, or are blocked.
- Every amount drills to source entries and evidence.
- Exports preserve role permissions, report version and source scope.
- Auditor can retrieve original evidence, queries and submitted versions without ClearBlock influencing independent judgement.
- Findings cannot be independently closed by the same person who prepared corrective evidence where review is required.
- Filed/adopted/audited statuses require actual receipt, resolution or signed report.
- PDF/XLSX/CSV/HTML are tested for accuracy, accessibility, print layout, bilingual labels and privacy.

## 12. Official references and professional validation

1. Government of Maharashtra, Maharashtra Co-operative Societies Act, 1960, consolidated text as on 6 June 2025: https://cdnbbsr.s3waas.gov.in/s36a4cbdaedcbda0fa8ddc7ea32073c475/uploads/2026/03/20260302791643950.pdf — sections 75, 79, 81, 82.
2. Commissioner for Co-operation and Registrar of Co-operative Societies, Maharashtra, Co-operative Societies Audit Manual, revised edition 2019, especially section 12.5 / Rule 69(8): https://cdnbbs.s3waas.gov.in/s392c5ad73d34a8c18d276a0f0b60ea745/uploads/2025/04/20250427452820133.pdf
3. Official Registrar extract of MCS Act section 81: https://sahakarayukta.maharashtra.gov.in/site/upload/documents/Relevant_extract_of_Section_81_of_Maharashtra_Co-Operative-Societies-Act-1960.pdf

This is a product requirements and control-design specification, not legal/tax advice. Before statutory use, the appointed Maharashtra co-operative auditor/CA and, where needed, a co-operative-law professional must validate current Rules, prescribed forms, Registrar circulars, bye-laws, tax registrations and society-specific directions.


## Database and exact output implementation contract

The mandatory persistent database, controlled data-entry/import workbench, canonical data domains, fixed report shell, exact MIS column layouts, CA workbook tab order, validation rules and infrastructure readiness gates are defined in [CLEARBLOCK-DATABASE-DATA-ENTRY-EXACT-REPORT-FORMATS-V1.md](./CLEARBLOCK-DATABASE-DATA-ENTRY-EXACT-REPORT-FORMATS-V1.md). The database requirement is a product decision; this is not a claim that durable production storage has been provisioned.
