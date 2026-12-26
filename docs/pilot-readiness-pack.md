# ClearBlock pilot readiness pack

**Purpose:** a controlled checklist for a committee-led, read-only-first pilot of the bank reconciliation, member statement and annual evidence-pack workflow.

**Status:** preparation document only. The 67 acceptance checks below are **not yet executed against an authorized live society dataset**. Automated synthetic CI evidence is recorded separately. This document is not a security certification, statutory opinion, audit report, restore proof or production approval.

## Verified synthetic build evidence

- Branch: `pilot/three-day-bank-to-statement-acceptance`
- Latest verified functional commit: `a3225e326724b7e4cdf49a4e2d4aba309551e42d`.
- Exact-head push CI run: [51920540926](https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms/actions/runs/51920540926) — completed successfully. GitHub reports the single `test` job and every workflow step successful.
- Exact-head test result recorded in the sprint evidence: **273 passed, 0 failed, 0 skipped**. Public sample-data demo build and generated-output safety/link audit also passed.
- The synthetic acceptance path proves bank CSV import, exact receipt/voucher matching, independent statement-period review by a different officer, refusal of further imports into a reviewed period, bank-reference traceability in the office member statement and CSV, and member-scoped statement visibility.
- Member self-service CSV provenance includes bill, receipt, allocation and matched bank-reference evidence. Historical opening-balance evidence and deposit memo rows remain separate; incomplete or duplicate opening snapshots do not become a definitive running balance. Bounced payments are not exported as credits.
- Bank CSV boundary tests reject malformed post-quote text, invalid UTF-8, files above the 2 MB limit (HTTP 413), and workbook MIME types disguised as CSV (HTTP 415); rejected files create no import batch.
- Bank reconciliation close requires every imported line to fall within a recorded statement period, zero unmatched lines, and independent review of every relevant period. Missing period coverage and unreviewed periods remain exceptions.
- Financial-close evidence exports use an immutable JSON snapshot with SHA-256 verification and a printable HTML evidence index with checklist status and application source routes. Export escaping and authenticated route-reachability regressions are covered.
- The operations runbook documents private S3-compatible backup upload and metadata checks. Metadata verification is not remote retrieval or an isolated restore drill.
- **Not verified:** no live-society data, real bank data, member delivery, CA/advocate opinion, production configuration, external pentest, remote-backup retrieval/restore, device/screen-reader UAT or live pilot acceptance. All 67 live acceptance checks remain **NOT RUN**.
- PR #208 still requires fresh independent review of corrected head `b80a586fd048d4997d6c17cec68175ff795f4e3a`; PR #193 still requires formal independent approval. Neither is merged.
- This evidence is synthetic CI only. It does not establish the correctness of live society records, legal status, accounting policy, statutory compliance, security certification or operational readiness.

## Data-handling statement for pilot operators

1. Start with synthetic data. Use real member or bank data only after the society's authorized committee has documented the purpose, data categories, operator identities, access scope, retention period and incident contact.
2. Collect only fields necessary for reconciliation and statements. Avoid Aadhaar, PAN, full bank account numbers, passwords, OTPs, card data and unrelated personal details. Mask bank account identifiers where possible.
3. Keep original bank statements and source documents in the society-approved restricted document store. Record a stable source reference in ClearBlock; a reference is not proof that the document is authentic or complete.
4. Give each operator an individual account and least-privilege role. Do not share credentials. Remove access promptly when the pilot ends or an operator changes role.
5. Keep maker and checker separate. The person preparing a period must not independently review their own snapshot.
6. Exported HTML/JSON/CSV files can contain sensitive financial information. Store them only in approved restricted locations; do not forward through personal email, public drives or informal WhatsApp groups.
7. Do not enable public, no-login member statement links in this pilot. Existing statement access is authenticated; the admin statement CSV export is committee-protected. The repository does not yet establish a dedicated, reviewed public-link token lifecycle with hashed tokens, short expiry, revocation, rate limits, access audit and safe recipient verification. Do not work around this by sharing an authenticated session URL.
8. No money is collected or held by ClearBlock. No payment gateway, payment initiation or automated external notification is part of this pilot.
9. Define a retention/deletion date before importing any real data. On completion, export only approved records, revoke pilot accounts, remove temporary working copies and record the disposal decision under society policy.
10. If data is misdirected, exposed or altered, stop the affected workflow, preserve audit/log evidence, notify the designated society contact and follow the society's incident process. Do not silently delete evidence.

## Minimum authorized intake

Obtain written committee authorization and an identified records custodian before intake. Request only the relevant financial year and accounts:

- Complete bank statement exports for every in-scope operating/reserve account, preferably CSV plus original PDF; include opening/closing balances and statement period.
- Receipt register and payment/receipt references; bank deposit slips or UTR references only where needed to resolve exceptions.
- Flat/member master limited to flat identifier, current owner/member display name and the minimum contact detail required for an approved statement delivery process. Do not import contact details until that process is approved.
- Bill register, credit notes, reversals, payment allocations and outstanding ageing.
- Approved historical opening-balance schedule with date, category, amount and signed/source reference; unapproved estimates remain clearly pending.
- Approved expense vouchers and relevant vendor references for the in-scope period.
- Society registered bye-laws and amendments, current committee appointment/resolution records and relevant AGM/committee minutes, where needed for the requested review.
- Statutory filings, challans and acknowledgements only as requested by the CA/appointed auditor.
- Documented exclusions, missing months, closed accounts and known data-quality limitations.

Do not infer missing transactions, opening balances, statutory applicability, tax treatment or due dates. Record gaps as exceptions.

## 67-step pilot acceptance matrix

All checks below begin as **NOT RUN**. Record operator, date, evidence reference, result and exception for each check before declaring a live pilot accepted.

| # | Acceptance check | Expected evidence / pass condition | Status |
|---:|---|---|---|
| 1 | Committee sponsor named | Written pilot sponsor and authority recorded | NOT RUN |
| 2 | Pilot purpose approved | Scope limited to reconciliation, statements and evidence pack | NOT RUN |
| 3 | Data custodian named | One accountable source-record custodian | NOT RUN |
| 4 | Operators named | Individual committee/office user list approved | NOT RUN |
| 5 | Role mapping reviewed | Each operator has only required permissions | NOT RUN |
| 6 | Pilot period agreed | Exact financial year and date range documented | NOT RUN |
| 7 | In-scope bank accounts agreed | Account identifiers masked in working notes | NOT RUN |
| 8 | CA/auditor contact confirmed | Named reviewer and review questions recorded | NOT RUN |
| 9 | Data categories approved | Minimum necessary fields documented | NOT RUN |
| 10 | Privacy notice approved | Purpose, access, retention and contact communicated | NOT RUN |
| 11 | Member master minimized | No unrelated identifiers or sensitive fields imported | NOT RUN |
| 12 | Bank source custody agreed | Original files stored in approved restricted location | NOT RUN |
| 13 | Source file inventory signed | Period, account, filename, source and custodian listed | NOT RUN |
| 14 | Missing periods declared | Gaps and unavailable statements explicitly listed | NOT RUN |
| 15 | Temporary files controlled | Working copies encrypted/restricted and expiry defined | NOT RUN |
| 16 | Operator accounts individual | No shared usernames or passwords | NOT RUN |
| 17 | Access review recorded | Least privilege and role separation checked | NOT RUN |
| 18 | Bank CSV accepted | Correct file format and columns validated | NOT RUN |
| 19 | Duplicate import tested | Re-import does not silently duplicate statement lines | NOT RUN |
| 20 | Date parsing checked | Dates agree with source statement and period | NOT RUN |
| 21 | Debit/credit sign checked | Direction agrees with bank statement | NOT RUN |
| 22 | Amount precision checked | Currency precision preserved without rounding drift | NOT RUN |
| 23 | Opening balance checked | Imported opening balance agrees with bank source | NOT RUN |
| 24 | Closing balance checked | Opening plus credits less debits reconciles to statement close | NOT RUN |
| 25 | All statement lines counted | Imported count agrees with source file count | NOT RUN |
| 26 | Duplicate bank lines reviewed | Potential duplicates identified and resolved with evidence | NOT RUN |
| 27 | Member credit matched | Each proposed credit maps to one supported receipt/member | NOT RUN |
| 28 | Ambiguous credit exception | Unidentified credits remain exceptions, not forced matches | NOT RUN |
| 29 | Split/combined receipt exception | Non-one-to-one cases are separately documented | NOT RUN |
| 30 | Bank reference preserved | UTR/reference/date retained for matched entries | NOT RUN |
| 31 | Match reversal controlled | Incorrect match can be corrected with audit trail | NOT RUN |
| 32 | Unmatched debit reviewed | Unknown debits remain visible for investigation | NOT RUN |
| 33 | Unmatched credit reviewed | Unknown credits remain visible and included in bank balance | NOT RUN |
| 34 | Reconciliation summary checked | Counts and totals agree with source statement | NOT RUN |
| 35 | Maker identity recorded | Import/matching operator is attributable | NOT RUN |
| 36 | Independent reviewer assigned | Reviewer differs from preparer | NOT RUN |
| 37 | Self-review blocked | Maker cannot approve own reconciliation period | NOT RUN |
| 38 | Review note recorded | Checker decision and evidence note retained | NOT RUN |
| 39 | Member/flat mapping verified | Every matched credit maps to the correct flat | NOT RUN |
| 40 | Bill source trace checked | Each statement bill line links to a bill record | NOT RUN |
| 41 | Receipt source trace checked | Each receipt line links to receipt and bank evidence | NOT RUN |
| 42 | Allocation equation checked | Receipt amount equals allocations plus unallocated balance | NOT RUN |
| 43 | Bill allocation checked | Paid amount agrees with linked allocations | NOT RUN |
| 44 | Opening balance provenance checked | Opening figures link to approved signed schedule | NOT RUN |
| 45 | Missing opening categories flagged | Unknown categories are not treated as zero | NOT RUN |
| 46 | Deposit separation checked | Deposit liabilities are not netted against maintenance dues | NOT RUN |
| 47 | Reversal treatment checked | Bounced/reversed receipts do not remain as settled credits | NOT RUN |
| 48 | Running balance recomputed | Statement arithmetic agrees to source rows | NOT RUN |
| 49 | Member statement reviewed | Sample statement checked by authorized office user | NOT RUN |
| 50 | Member privacy checked | A member cannot access another flat's statement | NOT RUN |
| 51 | Statement export restricted | Admin CSV requires authenticated authorized access | NOT RUN |
| 52 | No-login link gate confirmed | No public share URL is enabled without separate security review | NOT RUN |
| 53 | Recipient process approved | Any later delivery channel has verified recipient and consent | NOT RUN |
| 54 | Evidence index completeness reviewed | Each required area has reference, source-required or expert-review status | NOT RUN |
| 55 | Bye-law source checked | Registered copy and amendments obtained or marked unavailable | NOT RUN |
| 56 | Statutory applicability checked | CA/Registrar confirms forms and due dates in writing | NOT RUN |
| 57 | AGM validity checked | Qualified reviewer examines notice, quorum, voting and resolutions | NOT RUN |
| 58 | Snapshot generated | Immutable readiness snapshot saved after checklist completion | NOT RUN |
| 59 | Snapshot hash verified | Recomputed SHA-256 equals stored snapshot hash | NOT RUN |
| 60 | Tamper rejection tested | Altered snapshot cannot be exported or reviewed | NOT RUN |
| 61 | HTML evidence pack reviewed | Controls, index, checklist, hash and limitations render correctly | NOT RUN |
| 62 | JSON evidence snapshot reviewed | Machine-readable snapshot matches the captured evidence | NOT RUN |
| 63 | Export audit checked | Actor, period, hash and export format are logged | NOT RUN |
| 64 | Backup policy confirmed | Backup frequency, encryption, custody and retention approved | NOT RUN |
| 65 | Restore drill planned | Isolated restore steps and success criteria approved | NOT RUN |
| 66 | Restore drill executed | Authorized isolated restore succeeds; audit chain and app health verified | NOT RUN |
| 67 | Pilot close-out signed | Exceptions, limitations, data disposal and next decision recorded | NOT RUN |

## Backup and restore drill plan — not yet executed

This plan is not evidence of a completed restore. Obtain the system owner's approval before any restore operation, and never restore over a live database during the pilot.

1. Confirm the configured backup mechanism, schedule, encryption, retention, off-site custody and recovery-key custody with the system operator.
2. Select a synthetic or specifically authorized backup. Record its creation time, size, checksum and source environment.
3. Verify the backup integrity and required decryption key using the documented process. Keep secrets out of tickets and logs.
4. Provision an isolated, access-restricted recovery environment with no production network routes or external notification credentials.
5. Restore the backup into that isolated environment using the approved restore command/runbook. Do not overwrite the source or production database.
6. Run database integrity checks, application startup/health checks, audit-chain verification and key functional smoke tests.
7. Confirm restored record counts and critical references against the backup manifest. For real-data restores, use only the authorized validation scope.
8. Record operator, reviewer, start/end time, backup reference, software version, results, exceptions and screenshots/log references without exposing secrets or unnecessary personal data.
9. Tear down or securely retain the isolated recovery environment according to the approved retention decision.
10. A successful drill requires documented evidence and independent review. A planned drill, a backup file existing, or a CI restore test is not a production restore proof.

## CA / appointed auditor review questions

- Confirm the society's financial-year start and the correct reporting period.
- Confirm the approved opening balances and the source schedule for each member/category.
- Confirm receipt recognition, bank matching, unallocated advances, bounced receipts and correction treatment.
- Confirm the treatment of deposits, interest, refunds and other liabilities separately from maintenance receivables.
- Confirm chart-of-account mapping, expense classification, capitalization and depreciation where applicable.
- Confirm GST, TDS and other tax applicability, thresholds, returns, challans and due dates for this society and period.
- Confirm statutory register formats, audit schedules, filing forms and current authority directions.
- Confirm the source and legal status of registered bye-laws and amendments.
- Review AGM notice, quorum, attendance, voting, resolutions and minute-book evidence.
- Confirm which reports may be circulated to members and which require CA/auditor sign-off.
- Identify every exception that must remain open rather than being force-closed.

## Advocate / privacy review questions

- Confirm the society's authority and lawful process for the proposed member/bank data use.
- Confirm notice, consent or other required communication for the chosen processing and delivery purpose.
- Review access roles, data minimization, retention, deletion, incident handling and vendor/operator responsibilities.
- Review any proposed no-login statement delivery design before implementation. Require short-lived, revocable, recipient-bound tokens stored only as hashes, rate limits, audit events, no search/index exposure and safe resend/revocation behavior.
- Confirm whether WhatsApp/email delivery and any third-party processor require additional terms, approvals or records.

## Current hard gates

- Independent formal review remains outstanding for privacy seed PR #208 and request-resolution permission PR #193. Do not use the pilot branch as a substitute for merging those reviewed fixes.
- No public no-login statement links until a dedicated token lifecycle is designed, independently reviewed and authorized.
- No real member/bank data until committee authorization, data scope, operator roles and retention are recorded.
- No production deployment, restore, payments, external notifications, paid infrastructure, new credentials or billing without explicit owner approval.
- No accounting policy, opening-balance, tax classification or statutory applicability decisions without CA/appointed auditor confirmation.
- A passing synthetic CI run does not remove any of these gates.
