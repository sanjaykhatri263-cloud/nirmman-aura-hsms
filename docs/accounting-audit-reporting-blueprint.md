# World-class society accounting, audit and statutory reporting blueprint

**Status:** Product target and engineering acceptance blueprint. This is not an accounting opinion, legal opinion, audit programme approved by a statutory auditor, or certification of compliance.

## Product ambition

Build an integrated accounting and assurance platform for Indian co-operative housing societies. It must serve the accountant and treasurer day to day, give the committee reliable financial oversight, let members inspect their own transactions, and let an appointed independent auditor obtain complete, reproducible evidence without gaining write access to books.

The competitive differentiator is not a large number of report buttons. It is a trustworthy chain from source document and approval, through operational subledger and balanced journal, into reconciled statutory books, schedules, statements, audit evidence and rectification.

No software can promise to "beat" every competitor or guarantee a statutory audit outcome. We will build toward measurable superiority in traceability, controls, completeness, usability, report reproducibility and transparent exception handling.

## 1. Governing principles

1. **One accounting truth:** all financial statements derive from posted double-entry journals; operational screens are subledgers and source workflows, not competing ledgers.
2. **No silent edits:** posted journals and closed evidence are immutable. Corrections use linked reversals/adjustments with reason, source and independent approval.
3. **Evidence before posting:** every journal line can be traced to its source event, document, approval, actor and mapping version.
4. **Subledger-to-control-account reconciliation:** member, vendor, deposit, bank, tax, fixed-asset and fund schedules must reconcile to their respective general-ledger control accounts at every reporting cut-off.
5. **Fail visibly:** missing, stale, unmatched, unapproved or unreconciled records are exceptions. A blank register is never reported as a clean control.
6. **Policy is explicit and versioned:** cash/accrual basis, chart, fund treatment, recognition, tax and year-end rules require dated approval by the authorised society body and CA where appropriate. Never infer from legacy code.
7. **Law is a versioned input:** every compliance rule has jurisdiction, society classification, legal source/version, effective dates, applicability decision, reviewer and evidence. Conflicts are surfaced; deadlines are not hard-coded from model bye-laws.
8. **Segregation of duties:** maker-checker and approval limits apply at service/API and database boundaries. An auditor is read-only; technical administrators do not automatically gain financial approval rights.
9. **Reproducible reports:** every report records period, filters, generated-at time, source data cutoff, mapping/configuration versions, preparer, reviewer and export checksum.
10. **Human accountability:** AI may explain variances, draft audit responses and find evidence. It must not choose accounting policy, certify applicability, post journals, approve payments, file returns or close findings autonomously.

## 2. Target accounting scope

### A. Source workflows and subledgers

- Member master, flat/unit history, ownership/occupancy effective dates and member personal ledger.
- Demand/billing register: recurring and one-off charges, charge-head splits, bill versions, credit/debit notes, waivers and reversals.
- Receipt/cash collection register: numbered receipts, mode/reference, bank settlement, allocations, unallocated receipts/advances, bounced instruments and refunds.
- Deposits and funds: member deposits, refundable liabilities, corpus, sinking/reserve and other separately governed funds, with restrictions and maturity/return schedules where relevant.
- Procurement and payables: approved requirement, quotes, conflict declarations, purchase order, delivery/measurement, invoice verification, voucher, deduction, payment and vendor ledger.
- Bank and cash: account-wise bank book, cash book, day book, bank statements, opening/closing balances, transfers, charges, interest, outstanding instruments and reconciliation.
- Tax registers: GST and TDS event register, counterparty classification, certificates, challans, returns and reconciliations only after tax policy is confirmed.
- Fixed assets/property: acquisition evidence, location/custodian, capitalisation approval, depreciation policy, additions, disposals, impairment and physical verification.
- Budget and commitments: approved budgets, purchase commitments, actuals, forecast and variance, clearly separating commitments, invoices, vouchers and bank settlements.
- Opening balances and migration: source schedule, control totals, member/vendor-wise balances, evidence, maker-checker approval and a locked migration reconciliation.

### B. General ledger

- Configurable, versioned chart of accounts with account type, hierarchy, normal balance, control-account designation, fund/restriction tags and effective dates.
- Journal templates and source-event mappings, each versioned and approved.
- Draft, validated, approved and posted lifecycle with unique journal numbers and idempotent source references.
- Integer-paise INR storage, safe-integer/overflow controls and deterministic rounding policy.
- Transactional posting or durable outbox with retry/idempotency guarantees; source event and journal may never become half-posted.
- Period controls, close checklist, locked-period guard, late-entry workflow and next-period adjustment/reversal. No silent reopening.
- Reversal chains, correction reasons, approval evidence and full history.
- Trial balance, general ledger, day book, cash book, bank book and personal ledgers all derived from the same posted journal population.

## 3. Core reports and financial statements

All reports must be derived from posted journals and reconciled subledgers, with explicit accounting basis and reporting period.

| Report family | Minimum deliverables | Required controls |
|---|---|---|
| Books | Day book, cash book, bank book, general ledger, member/personal ledger, vendor ledger, journal register | Continuous numbering, date filters, source links, opening/movement/closing totals |
| Trial balance | Opening, period debit/credit, closing balances, account type and drill-down | Total debits = credits; suspense/unmapped balances visible; control-account tie-outs |
| Member receivables | Flat-wise ledger, demand/collection/balance, ageing, advances/unapplied cash, disputed items | Member subledger equals receivable/advance control accounts; no netting of unlike balances without approved policy |
| Vendor/payables | Vendor ledger, invoice/PO/acceptance/voucher/payment chain, ageing, TDS deductions | Invoice-to-accepted-work and voucher-to-bank differences visible |
| Funds and deposits | Fund-wise movement, opening/receipts/utilisation/interest/closing; refundable deposit register | Restriction and approval evidence; GL-to-register reconciliation |
| Bank/cash | Account-wise book, statement reconciliation, outstanding items, cash count and bank confirmation schedule | Opening + credits - debits = closing; every unmatched item listed with age and owner |
| Income and expenditure | Period and year-to-date statement with schedules and prior-year comparison | Mapping version, accrual/cash basis, non-recurring and restricted-fund disclosure as approved |
| Receipts and payments | Period cash/bank movement statement with schedules | Reconciles to bank/cash books; do not label as income/expenditure |
| Balance sheet | Assets, liabilities and funds/equity categories with supporting schedules | Trial-balance tie-out; member/vendor/bank/tax/asset/fund schedules reconcile |
| Budget | Approved budget, committed, invoiced, approved voucher, paid and variance | No double counting across PO, invoice, voucher and bank event stages |
| Tax | GST/TDS registers, deduction/collection summary, return/challan/certificate reconciliation | Applicability and rate version, PAN/GSTIN evidence access controls, CA sign-off |
| Annual pack | Approved financial statements, notes/schedules, committee report inputs, annual activity/return checklist and evidence index | Report manifest, review sign-offs, AGM/Registrar filing evidence |

Do not manufacture a profit-and-loss statement for a society whose approved reporting format is income-and-expenditure. The applicable statement set and headings must be confirmed for the society's classification and professional reporting basis.

## 4. Audit-ready evidence and auditor workspace

### Evidence graph

Each source event and journal must link to:
- original invoice/receipt/bank statement/contract/resolution/measurement or other source evidence;
- source record ID and immutable version/checksum;
- preparer, approver, timestamps and approval notes;
- account mapping and rule/configuration version;
- journal number and line IDs;
- subsequent settlement, reconciliation, reversal or correction;
- report and audit-query references.

### Auditor read-only workspace

- Time-bounded auditor access with named identity, MFA where available, least privilege and access logging.
- Read-only access to source registers, journals, member/vendor ledgers, bank reconciliations, supporting documents, approvals, prior periods and report manifests.
- PBC (prepared-by-client) request list, evidence upload/response, due date, owner, status and auditor follow-up.
- Audit sampling support with reproducible population, selection method, sample IDs and export manifest; auditor remains responsible for sample design and conclusions.
- Confirmation tracking: bank, vendor, member, legal and other confirmations with request, response and evidence.
- Exception and query register with severity, financial-statement impact estimate, owner, management response, supporting evidence, auditor disposition and unresolved status.
- Audit adjustments recorded as proposed adjustments separately from posted books until authorised; approved adjustments become journals with clear audit references.
- Export pack: trial balance, lead schedules, detailed ledgers, source documents, approvals, bank statements/reconciliations, statutory registers, prior audit observations, management responses and file index.
- No editing, approving, suppressing, deleting or closing findings on behalf of the auditor.

### Audit quality controls

- Immutable append-only activity log for create/update/approval/post/reversal/export/access events; record actor, timestamp, entity, before/after or structured diff, reason and correlation ID.
- Tamper-evident report manifests and evidence hashes; periodic integrity verification and alerting.
- No shared auditor accounts. No hidden superuser bypass of business approvals.
- Period snapshots and exports reproducible as at a specified cutoff.
- Auditor can trace every reported number to account, journal line, source event and document.

## 5. Statutory compliance and annual reporting

The software will provide a **compliance preparation and evidence system**, not legal certification or autonomous filing.

### Maharashtra co-operative housing society candidate controls

The official Maharashtra Co-operative Societies Act text and departmental material indicate the following areas must be modelled and verified against current law, Rules, amendments, Registrar directions and the society's registered bye-laws:

- Section 79: proper books of account and annual returns. The Act text includes annual activity report, audited statements, general-body-approved surplus-fund disposal plan, bye-law amendments and AGM/election declaration among return contents.
- Section 81: annual statutory audit, audited financial statements and schedules, auditor report and audit observations. The consolidated Act text dated 6 June 2025 states audit completion within four months from financial-year close; the newer official Act copy must be checked before activating a due-date rule.
- Section 82: item-wise audit-defect rectification, explanation/action reporting and placing the rectification before the next general body meeting. The Act text states a three-month period from the audit report for the society's response/action; configure only after CA/Registrar validation.
- Rule 65 / departmental audit guidance: books and records including member/share registers, minutes and attendance, cash/day/bank books, general and personal ledgers, stock/property registers, auditor register, annual returns and audit-objection/rectification register. Exact current Rule text, prescribed forms and applicability must be verified from amended Rules.
- Rule 67 / Form Y: return pack content and current prescribed format/portal workflow must be versioned and checked against official current sources.
- Auditor appointment, consent and filing evidence; AGM notice/meeting and adoption evidence; annual committee report and approved surplus-fund plan.

### Compliance register fields

Each obligation must store:
- obligation code, jurisdiction and society classification;
- law/rule/order/by-law clause and source URL/document;
- source publication/effective date and superseded version;
- applicability status: pending review / applicable / not applicable / advice required;
- written decision, decision-maker, CA/advocate reviewer and date;
- formula or event trigger for due date, exceptions/extensions and internal buffer;
- responsible officer, preparer, reviewer and escalation path;
- required report/register/evidence checklist;
- filing method, acknowledgement/reference, date and exact submitted-file checksum;
- next review date and change-impact assessment.

Never convert a general deadline into a fixed calendar date without recording the event trigger, applicability and legal source. Surface conflicting sources as a blocker, not an AI-resolved answer.

### Filing pack workflow

1. Applicability review and source-version check.
2. Close books and complete all reconciliations.
3. Generate draft statements and statutory registers.
4. Treasurer/accountant prepares; independent reviewer checks.
5. CA/auditor reviews and signs the professional statements/reports where required.
6. Committee approves the relevant report and surplus-fund plan.
7. AGM adoption/meeting evidence is captured.
8. Authorised officer files through the current prescribed channel.
9. Filing acknowledgement and submitted artefacts are retained.
10. Any audit observation enters the item-wise rectification workflow and is tracked through reviewer/Registrar disposition.

The app must not claim that uploading a PDF, generating Form Y, or checking a due-date box is equivalent to filing, statutory audit, AGM adoption or professional certification.

## 6. Period close and annual close

A guided close should refuse completion while mandatory controls are unresolved or explicitly waived by an authorised reviewer with a reason.

- Confirm source cut-off and all receipt/billing/voucher/bank imports complete.
- Reconcile member subledger to receivable/advance control accounts.
- Reconcile deposits and funds registers to liability/fund control accounts.
- Reconcile vendor invoices/vouchers/payables and bank settlements.
- Reconcile each bank statement period and cash count; list stale/unmatched items.
- Review GST/TDS registers and challan/return evidence, where applicable.
- Review fixed-asset additions/disposals and approved depreciation schedule.
- Review prepaid/accrued items and other estimates only under approved policy.
- Review suspense, unmapped, duplicate, negative or unusual balances.
- Review manual journals, back-dated entries, reversals and post-close adjustments.
- Generate trial balance, statements and supporting schedules; run cross-report invariants.
- Prepare management representation and audit evidence index.
- Treasurer/committee close sign-off; auditor review remains independent.
- Lock the period and preserve a signed report manifest. Late corrections use controlled adjustment/reversal in an open period unless an approved legal/accounting procedure requires another route.

## 7. Product experience and competitive differentiators

- One finance command centre: cash/bank position, collections, overdue dues, payables, fund balances, pending approvals, reconciliation gaps, close status and filing deadlines.
- Role-based experiences: accountant, treasurer, secretary, chairman, committee reviewer, member and external auditor.
- Marathi/English labels, plain-language explanations, accessible mobile workflows and printable records.
- Bulk import with preview, validation, duplicate detection, source-file hash, dry-run, control totals, maker-checker and rollback.
- Member self-service statement and receipt access scoped to their own flat/account.
- Vendor portal/workflow for invoice status and missing evidence without granting ledger access.
- Drill-through from dashboard KPI to schedule to transaction to source document.
- Report builder with locked templates, configurable filters and export manifests.
- AI copilot for "why does this balance differ?", "show unmatched bank items", "prepare the auditor's evidence list" and draft explanations. AI outputs are cited to records, marked as drafts and require human action.
- No AI-generated journal posting or statutory interpretation without explicit human-authorised workflow.

## 8. Delivery sequence and gates

| Stage | Delivery | Exit criteria |
|---|---|---|
| 0. Foundation assurance | Independent review of ledger migration, triggers, reversal, transaction atomicity, access boundaries and trial balance | Review approved; all blocking findings fixed; exact-head CI green |
| 1. Accounting design | CA-reviewed chart, accounting basis, fund taxonomy, recognition and tax policies; signed mapping specs | Versioned policy decisions and testable examples |
| 2. Posting engine | Idempotent source-event adapter/outbox; journal lifecycle; transactional rollback and concurrency tests | No duplicate/phantom journals; every mapping traceable |
| 3. Subledger integration | Bills, receipts, allocations, advances, deposits, vouchers, invoices, payments and bank events | Each subledger reconciles to control account in synthetic FY |
| 4. Core books/reports | Day/cash/bank books, GL, personal/member/vendor ledgers, TB, receipts/payments, income/expenditure, balance sheet schedules | Cross-report equations and control-account reconciliations pass |
| 5. Close and audit | Period close, audit workspace, evidence graph, PBC, sampling, queries, proposed adjustments and rectification | Auditor can reproduce selected reported balances from source evidence |
| 6. Statutory pack | Versioned applicability register, current prescribed registers/forms, annual return pack and filing evidence | CA/advocate confirms source versions and applicability; user acceptance with auditor |
| 7. Migration/go-live | Parallel run, opening balances, reconciled control totals, backups/restore, security review and training | Explicit founder approval, CA sign-off, independent security review and tested restore |
| 8. Continuous assurance | Rule-source monitoring, change-impact review, audit rectification, report reproducibility and regression suite | Every regulatory change reviewed before effective use |

No stage is complete merely because a screen exists. Acceptance requires end-to-end tests, reconciliation evidence, permission tests and reproducible sample exports.

## 9. Mandatory engineering acceptance suite

- Balanced/unbalanced journal, safe integer/paise overflow, rounding and currency validation.
- Duplicate source event, retry, concurrent posting, crash between source event and journal, rollback and outbox recovery.
- Maker cannot approve own journal; role and account scope enforced server-side.
- Posted journal, closed period, report snapshot and evidence cannot be silently mutated.
- Reversal exactness, correction chain and audit linkage.
- Every control account equals its source subledger at the same cutoff.
- Trial-balance debits equal credits; statement totals reconcile to trial balance.
- Bank opening + credits - debits = closing; unmatched items remain visible.
- Member demand - valid credits/allocations = member balance under approved policy.
- PO, delivery, invoice, voucher and payment stages are not double-counted.
- Tax registers reconcile to underlying transactions and approved tax policy.
- Report exports are deterministic for the same snapshot/configuration and include source manifest.
- Auditor can read every authorised record and cannot mutate books or management responses.
- Member cannot access another member's personal ledger or documents.
- Migration is additive, idempotent and preserves legacy operational records.
- Restore test proves database, documents, evidence hashes and audit chain are consistent.
- No synthetic demo data is mistaken for live records.

## 10. Current implementation baseline and next work

The repository already has meaningful operational building blocks: bill/receipt allocation, deposits, member statements, opening-balance maker-checker, vendor invoices/PO/fulfilment/vouchers, bank-statement matching and balance snapshots, finance lifecycle assurance, audit observations/rectification and an executive control room. These must be integrated rather than replaced.

PR #216 currently adds the first persistent double-entry layer (chart accounts, periods, journal drafts/posting, reversals and trial balance). It is not yet wired to operational source events and does not yet expose a production accounting UI. The immediate next engineering work after independent review is to define and implement the source-event posting contract and synthetic integration harness, while CA policy choices remain explicit blockers for real mappings.

## 11. Governance and non-claims

- The platform supports preparation, evidence, reconciliation and workflow. It does not act as the appointed statutory auditor, CA, advocate, Registrar or tax authority.
- It cannot guarantee statutory compliance, audit grade, filing acceptance or a clean audit.
- Legal/tax rules, forms and deadlines require current primary-source verification and professional applicability sign-off.
- No real opening balances, member financial data migration, production deployment, payment initiation or statutory filing is authorised by this blueprint.
