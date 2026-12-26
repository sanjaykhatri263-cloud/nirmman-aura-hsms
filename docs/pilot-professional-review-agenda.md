# ClearBlock pilot professional review agenda

**Purpose:** prepare a focused CA, advocate and independent security review before any live-society data is considered. This is a question list, not legal, tax, accounting or security advice. All decisions remain pending until the named professional or society authority records written evidence.

## 1. CA review — accounting, tax and financial accuracy

Bring the society's registered bye-laws and amendments, General Body/committee resolutions, audited financial statements, bank statements, member ledgers, approved opening-balance schedules, sample bills/receipts, vendor invoices and current statutory filings. Use synthetic records during the software walkthrough.

| Topic | Questions requiring a written CA answer | Current software status |
|---|---|---|
| Accounting framework | Which accounting framework and reporting basis apply to this society? Which books, schedules and financial statements must be produced? | NOT REVIEWED |
| Chart of accounts | Approve account code, name, nature, normal balance, control-account mapping and effective dates. Which funds/reserves need separate presentation? | Blank template only |
| Member billing | Which components are income, fund contributions, recoveries, deposits or liabilities? What is the recognition trigger and service-period basis? | No CA-approved journal mappings |
| Interest on arrears | Confirm the registered bye-law, current General Body rate/resolution, simple/compound basis, eligible base, due date, grace period, start/end dates, rounding and waiver authority. Is the configured 21% and 15-day grace valid for this society? | 21% simple / 15-day default is PARTLY VERIFIED; society-specific approval missing |
| GST | Confirm registration status and aggregate turnover. Resolve the ₹7,500 member exemption and contested whole-amount versus excess-only treatment; confirm tax point, rate, CGST/SGST, invoice and return handling. | CONTESTED; no CA sign-off |
| TDS | Determine applicability under the Income-tax Act 2025 for payments from 1 April 2026: current section references, payee classification, thresholds, rates, timing, TAN, challan, return form and correction process. | UNVERIFIED; legacy values must not be relied on |
| Receipts and allocation | Define receipt date, bank-cleared date, allocation priority, unapplied receipts, advances, bounced payments, refunds and correction treatment. | Operational subledger exists; GL treatment not approved |
| Deposits and corpus | Classify refundable deposits, corpus, sinking fund and other restricted balances. Define refund/transfer approvals and liability release evidence. | Separate operational records; mapping not approved |
| Vendor expenses | Define invoice/delivery/service-period recognition, accruals, advances, credit notes, gross expense, TDS payable and net payment. | Operational records exist; mapping not approved |
| Bank reconciliation | Confirm statement opening/closing control, value date vs posting date, transfers between own accounts, bank charges, interest and treatment of unresolved lines. | Synthetic matching/review workflow covered; live source reconciliation not run |
| Opening balances | Approve source-by-source cutover, member receivables, deposits, creditors, bank, funds and reserves. How are unknown or disputed figures held without inventing a balance? | Evidence controls exist; no live opening balance approved |
| Period close and corrections | Define close checklist, reviewer authority, reopen criteria, late entries, reversal/replacement rules and audit evidence. | Technical primitives exist; policy not approved |
| Reporting | Approve trial balance, income/expenditure, balance sheet, member statements, audit schedules and AGM pack format, with reconciliation and disclosure rules. | Synthetic exports only; no CA-approved statements |

### Ten synthetic acceptance scenarios for CA walkthrough

The CA should confirm the expected accounting treatment and supporting evidence for each scenario before any mapping is enabled. Do not pre-fill debit/credit accounts or tax outcomes.

1. Monthly maintenance bill issued, partly disputed by a member.
2. Member pays the exact bill amount; receipt is matched to a bank credit.
3. Member pays more than the bill; excess remains unapplied pending an approved allocation.
4. Member payment is reversed/bounced after an earlier receipt and allocation.
5. Refundable deposit is received and later refunded with approval.
6. Vendor invoice spans two service periods; delivery/service acceptance evidence is incomplete.
7. Contractor payment requires a TDS determination under the law effective on the payment date.
8. Bank statement contains a charge or interest credit not yet recorded in the books.
9. Opening member balance is missing one category or duplicates a category.
10. A journal is posted, the period is reviewed/closed, and a subsequently discovered error requires correction.

For each scenario record: expected source evidence, recognition trigger/date, approved account treatment, tax/withholding treatment, integer-paise amount derivation, preparer/checker roles, reversal/correction path, report impact and CA sign-off reference.

## 2. Advocate review — authority, records and privacy

- Verify the society's registered bye-laws and amendments, registration particulars, current committee appointment and delegated-authority resolutions.
- Confirm AGM deadline, notice window, quorum, voting, minutes, statutory registers and audit/rectification process from current primary legal sources and society records.
- Confirm which member, tenant, co-owner and office-bearer records the society may collect, view, correct, disclose and retain; approve notice and grievance wording.
- Review data-processing purpose, access, retention/deletion, breach escalation, children's data and any vendor/hosting arrangements against applicable law and commencement dates.
- Confirm lawful and safe member-statement delivery. No public no-login statement links are enabled by this pilot; do not bypass authentication by sharing session URLs.
- Confirm who may approve the pilot, which records are in scope, who is the custodian, and how members are informed.

Record the exact legal source, provision, effective date, reviewer, scope, exceptions and signed opinion/reference. Where the source or applicability is uncertain, mark it PENDING; do not turn an uncertainty into a software default.

## 3. Independent security and recovery review

- Review the threat model, authentication/OTP lifecycle, session expiry/revocation, CSRF/same-origin controls, role matrix, flat-level isolation, exports, upload boundaries, audit integrity and secrets handling.
- Perform a scoped independent penetration test by a CERT-In-empanelled auditor before any real member data is loaded. Record scope, exclusions, severity, remediation and retest evidence.
- Perform a remote-backup retrieval and isolated restore drill. A successful upload or checksum metadata check is not a restore test.
- Agree recovery-time objective (RTO), recovery-point objective (RPO), incident owner, monitoring/alerting and restore sign-off.
- Complete keyboard, screen-reader, Marathi/English and mobile-device acceptance on the core member and committee journeys.

## 4. Pilot approval record

| Field | Required evidence |
|---|---|
| CA reviewer | Name, membership/professional details, organisation and date |
| CA scope | Written answers, approved policy/COA/mapping versions and exceptions |
| Advocate reviewer | Name, capacity, date, legal sources and written opinion |
| Committee authority | Resolution reference, scope, purpose and pilot dates |
| Data custodian | Named person and approved source inventory |
| Operators | Individual accounts, approved roles and access review |
| Security auditor | CERT-In empanelment evidence, scope, report and retest |
| Restore drill | Retrieved backup reference, isolated restore result, RTO/RPO evidence |
| Final decision | NOT APPROVED until every applicable gate is signed |

## 5. Explicit boundaries

- This agenda does not approve any rate, tax treatment, accounting policy, opening balance, chart of accounts, journal mapping or statutory deadline.
- Do not import real member or bank data, enable live notifications or payment handling, or deploy a production service based on a completed software test.
- Synthetic CI is not a substitute for CA review, advocate review, independent pentest, committee authorization, operator training or a restore drill.
