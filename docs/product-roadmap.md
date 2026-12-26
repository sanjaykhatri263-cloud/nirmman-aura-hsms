# ClearBlock — Command Centre Product Roadmap

This document defines the target operating model. The public demo must contain fabricated data only. Production data must remain on a society-controlled persistent server with verified backups.

## Product principles

- One daily command centre: exceptions, approvals, deadlines, cash, service requests and next actions.
- Task-first journeys: users should finish common work in as few steps as possible.
- Create-as-you-go master data: authorised users can add a new category, vendor, asset type, payment mode, document type or other master item without leaving the current task. New values are audited and optionally require approval.
- Role-based least privilege: each person sees only the screens and actions required for their responsibility.
- Evidence-first compliance: every statutory item has an owner, due date, applicability, evidence file, reviewer, status and next review date.
- Auditability by design: maker-checker for sensitive financial changes, immutable event history, numbered receipts and reversible corrections rather than silent deletion.
- Marathi and English labels, plain-language help, readable contrast, keyboard access and reduced-motion support.

## Target command-centre areas

1. **Daily pulse** — open requests, urgent incidents, overdue actions, approvals waiting, cash/bank snapshot, dues ageing, compliance due soon, expiring contracts and backup health.
2. **People & homes** — wings/flats, owners/co-owners/tenants, occupancy, member directory, role assignment, move-in/out, nominations and document completeness.
3. **Helpdesk & facilities** — requests, complaints, incidents, visitor/amenity registers, work orders, vendors, assets, warranties, AMC, preventive maintenance, utilities and service-level tracking.
4. **Accounts & treasury** — rate cards, billing, receipts, payment allocation, arrears, deposits, refunds, vouchers, chart of accounts, budgets, bank/cash books, bank reconciliation, petty cash, TDS/GST flags, vendor balances and month-end close.
5. **Governance** — committee, office bearers, meetings, agenda, notices, quorum/evidence, minutes, resolutions, action owners, approvals and handover.
6. **Compliance & audit** — applicability register, due-date calendar, evidence vault, filing tracker, statutory books, audit queries, management replies, rectification tracker and auditor read-only workspace.
7. **Reports & annual close** — monthly MIS, income/expense, receipts/payments, balance sheet inputs, arrears, deposits, vendor ledger, budget variance, asset register, meeting/action report, annual report pack and export index.
8. **Documents & records** — indexed documents, version history, expiry reminders, access logs, retention policy and secure export.
9. **Administration & controls** — roles, granular permissions, approval limits, master data, bilingual labels, notification settings, data retention, backup/restore drills and security events.

## Proposed access model

| Role | Default access intent |
|---|---|
| Member | Own flat statement, receipts, notices, documents and service requests |
| Helpdesk / Facility operator | Requests, incidents, work orders and assigned asset tasks |
| Accountant / Data-entry operator | Draft vouchers, receipts and reconciliations; no approval of own entries |
| Secretary | Member records, governance, notices, documents and compliance coordination |
| Treasurer | Finance, budgets, bank reconciliation, vouchers and finance approvals |
| Chairman | Society-wide oversight and designated high-risk approvals |
| Auditor | Read-only ledgers, registers, supporting evidence, exports and audit trail |
| System administrator | User/security configuration and technical health; no automatic authority to approve financial transactions |

The deployed application currently implements MEMBER, CHAIRMAN, SECRETARY, TREASURER and AUDITOR roles. Additional operational roles and granular permissions are a planned implementation, not yet available.

## Add-as-you-go master data

The intended pattern is an audited master register with:
- A stable code, display name, optional Marathi name, active/inactive state and effective dates.
- Searchable suggestions plus an **Add new…** action beside the selector.
- Duplicate detection and validation.
- Permission checks and optional approval for controlled lists.
- Historical records retaining the original label/code if a master item is later renamed or retired.

This is not implemented across all dropdowns yet. Do not bypass current server-side validation by accepting arbitrary values in the browser.

## Delivery sequence

- **Phase 1 — Experience:** command-centre visual language, quick mobile navigation, search affordance, readable density and accessible motion.
- **Phase 2 — Master data:** reusable add-as-you-go registers for expense heads, vendors, asset types, request categories, meeting types and document types.
- **Phase 3 — Governance & access:** additional staff roles, granular permissions, approval limits, assignment queues and role-specific home screens.
- **Phase 4 — Finance controls:** chart of accounts, bank reconciliation, month-end close, audit schedules, opening balances and controlled financial exports.
- **Phase 5 — Compliance & annual pack:** applicability review with CA/advocate, evidence workflow, statutory registers, audit query/rectification workflow and annual report assembly.
- **Phase 6 — Production hardening:** persistent hosting, off-site encrypted backups, restore drills, monitoring, security review, data migration and user acceptance testing.

## Important production boundary

A static demo is a visual sample only: forms do not persist. A free hosting tier may sleep, have ephemeral storage or impose resource limits. Do not store actual member, bank, identity or financial records on a public sample deployment. Before production, verify persistent storage, HTTPS, access controls, backup/restore, notifications, privacy and applicable Maharashtra co-operative housing society requirements with the society's CA and advocate. This software does not certify legal or statutory compliance.


## Delivered accountable ownership and personal work queues

- Committee actions and work orders can now be assigned to a registered, active committee officer. Assignment is stored as a user relationship rather than relying only on free-text labels.
- Committee actions preserve the human-readable owner label for external groups / sub-committees and legacy records. Work orders separately retain vendor assignment and internal accountability.
- Added a personal `My assigned work` queue for each signed-in officer, with due-date and overdue indicators. Members cannot access the officer queue.
- Added schema v7 migration with nullable foreign-key columns so existing tasks and records remain compatible.
- Assignment creation is recorded in the existing audit trail. This phase does not create additional staff roles or send automated notifications.

## Delivered task accountability experience

- Added a task command centre that combines open committee actions and work orders, highlighting overdue items, work due in seven days and tasks without target dates.
- Added evidence-first closure: committee actions and work orders cannot be marked complete without a short outcome / service-report note. Closure notes are retained on the record and included in the audit event metadata.
- The command centre is read-only navigation and does not grant new permissions. Existing maintenance-management checks still govern task updates.
- Staff-account assignment, automatic escalation notifications and reminder delivery remain future work; the dashboard states this boundary clearly.

## Delivered workspace experience

- The office overview now opens with a role-specific launchpad for Chairman, Secretary, Treasurer and Auditor.
- Launchpad destinations are filtered using the same server-side permission policy as the underlying routes; this is navigation assistance, not a replacement for route authorization.
- Auditor launch links are read-only destinations. Operational roles beyond the five currently supported roles remain planned until dedicated permissions, assignment queues and tests are delivered.


## Delivered controlled data intake and monthly MIS export

- Added a role-protected Data Import Centre for the vendor master with a downloadable CSV template and current-register export.
- CSV intake validates the file type, UTF-8 content, exact column set, required values, email syntax, row widths and a 2 MB limit. Any invalid row aborts the batch; duplicate vendor names are skipped rather than overwritten.
- A successful import runs in one database transaction and appends an audit event containing the operator, source filename, row counts, parser version and SHA-256 file fingerprint. The uploaded file itself is not retained.
- Added a monthly MIS CSV export combining bill issue activity, cleared receipts and recorded vendor vouchers by month. It is an operational activity summary, not a cash-flow statement or audited financial statement; receipts and bills may differ in timing and allocation.
- This first upload workflow intentionally supports vendors only. Member, bank, payment and voucher migrations require dedicated field mapping, reconciliation, maker-checker approval and rollback design before enabling bulk writes.


## Delivered audit assurance and corrective-action workflow

- Added an audit observation register with numbered references, severity, control area, source reference, accountable committee owner and target date.
- Management response captures the explanation, corrective action, evidence reference, revised owner and due date.
- Closure requires a response, action and evidence reference, and a different user from the original finding creator. Every create, response and closure is recorded in the hash-chained audit log.
- Permissions separate observation creation, management updates and closure verification. Auditor role can raise findings and read records but cannot change management responses; auditor or chairman may verify closure, subject to creator-separation.
- This is an internal assurance workflow. It does not establish statutory audit independence or replace an appointed auditor's professional judgement.


## Delivered cross-functional Society Intelligence Radar

- Added a read-only /admin/intelligence command view that derives transparent control signals across committee actions, work orders, asset servicing, warranties, compliance, approvals, audit observations, member requests and approved-budget variance.
- Each signal carries a severity, count, plain-language explanation and link to the authoritative source register. A compact exception register provides record-level drill-through.
- Added data-quality warnings for assets without a next-service date and member requests older than seven days.
- Rules are explicit and deterministic; the page does not make autonomous decisions, label people, or claim that an alert proves wrongdoing or statutory non-compliance.
- Budget signals use recorded voucher entries only; they are not bank reconciliation. The radar is only as complete as the data entered and must be reviewed by committee members.


## Delivered financial voucher maker-checker control

- New vendor vouchers are created as PENDING_APPROVAL and create a linked approval request in the same database transaction.
- The approval queue identifies the voucher, vendor, description, amount, maker and decision history. The maker cannot approve their own request.
- A second authorised officer's approval changes the voucher to APPROVED; rejection changes it to REJECTED. Failed decisions leave the approval and voucher unchanged.
- Approved-spend, budget variance, monthly spend, vendor spend and TDS quarter summaries now exclude pending and rejected vouchers. TDS threshold calculations consider approved and pending vouchers to avoid ignoring already-submitted vendor amounts.
- Existing historical vouchers migrate as APPROVED so prior records are preserved.
- Voucher approval is an internal control over the recorded voucher. It does not initiate a bank transfer, confirm a bank debit, or replace bank reconciliation and invoice verification.


## Delivered bank reconciliation workbench

- Added a controlled bank-statement CSV import with UTF-8 validation, a template, a 2 MB limit, exact-file SHA-256 duplicate refusal, row fingerprints and an audited batch register.
- Added a read-only statement-to-ledger matching workbench. Credits can be linked to cleared member receipts; debits can be linked to approved vendor vouchers.
- Matches are exact-amount, direction-aware, one-to-one and recorded transactionally with operator and timestamp. The system never auto-matches or creates accounting entries from a bank line.
- Chairman and Treasurer can import and match; Auditor and other authorised office roles can inspect the reconciliation view without changing it.
- Unmatched statement lines older than three days feed the Society Intelligence Radar.
- The workbench does not reconcile opening/closing balances, create missing ledger transactions, or certify a complete bank reconciliation. Reference, date, payee and supporting evidence still require human review.


## Delivered executive control room — cross-module assurance

- Added a read-only `/admin/control-room` view for authorised office roles.
- Recomputes the audit hash chain and surfaces receipt allocation and bill allocation equation mismatches, unmatched bank statement lines, voucher-to-vendor directory gaps, preventive-maintenance schedule gaps and operational queues.
- Separates a clean rule result from a register that has not started / has no source data; an empty register is not presented as proof of control effectiveness.
- Shows current approved voucher value and pending maker-checker count, unallocated cleared receipt value, unmatched statement debits/credits and data coverage context.
- Every check links back to its authoritative register. Opening the page is read-only and does not alter ledger records.
- Limitations are explicit: no opening/closing bank balance reconciliation, statutory audit opinion, completeness certification, or automatic financial correction. Exact vendor-name matching is only a review prompt.

## Procurement & contract intelligence — initial workflow

- Added procurement requirement register with reference numbering, scope, budget ceiling and required-by date.
- Added multi-vendor quote capture with base amount, tax/additional charges, delivery days, validity and evidence reference.
- Added per-requirement conflict-of-interest declarations for all active non-member officers; award is blocked until each has declared.
- Added independent Chairman/Treasurer award gate: two distinct vendor quotations minimum, awarding officer must have a no-conflict declaration, selected total must fit the requirement ceiling, and rationale plus committee resolution reference are mandatory.
- Successful award creates a purchase-order commitment record and audit event. It does not initiate payment or imply delivery.
- Schema version 11 introduces procurement requests, quotations, declarations and purchase orders with foreign keys, uniqueness constraints and indexes.
- Permissions separate requirement/quote/declaration management from award authority.
- Limitations: no payment, contract signing, delivery acceptance, quotation document upload or vendor scorecard yet; retain source quotations and committee minutes in the document vault and record references.


## Delivered historical data migration centre — phase 1

- Added a role-protected staging pipeline for vendor and asset master registers.
- CSV uploads are size-limited, fingerprinted with SHA-256 and validated before staging. Duplicate names are excluded from the proposed insert set; invalid rows stop the batch.
- Previewed batches are stored separately from live master registers. An authorised operator must explicitly apply a batch; apply rechecks duplicates and commits all rows in one transaction.
- Applied batches retain their inserted record IDs and can be rolled back only while no downstream work-order, procurement or asset references exist. Unsafe rollback is blocked rather than cascading deletes.
- Every stage, apply and rollback is recorded in the hash-chained audit log.
- This is not a generic database restore or ledger importer. Member/flat ownership, bills, receipts, deposits, vouchers and bank statements remain excluded until their own reconciliation, provenance and maker-checker workflows are built.


## Delivered contract lifecycle intelligence — phase 1

- Added a vendor-linked contract register with optional building-asset linkage, contract category, term, notice period, total recorded value, payment frequency, renewal policy, service scope, performance-term summary and document-vault reference.
- Draft and active states are supported; activation is tied to a documentary reference. Status changes to expired or terminated require a decision reference and reason and are audit logged. Closed contracts are not silently reopened; renewals/replacements should be new records.
- Added an obligation calendar with due date, accountable committee officer, acceptance/evidence reference and controlled status transitions. Fulfilment/waiver requires an evidence or decision reference; closed obligations cannot be edited.
- Connected expiring agreements, active contracts past their recorded end date and overdue obligations to the Society Intelligence Radar and Executive Control Room.
- Schema version 13 adds service-contract and obligation tables with vendor/asset foreign keys and due-date indexes.
- This is an internal register and alerting layer. It does not draft, sign, amend or interpret legal contracts, calculate enforceable notice, approve invoices, prove service delivery or initiate payments. Store executed agreements and service evidence in the document vault and have authorised professionals review legal terms.


## Purchase order delivery, quality and invoice assurance — phase 1

- Added delivery / service milestone records linked to an issued purchase order, with receipt date, received value, delivery note and document-vault evidence reference.
- Delivery records remain pending until an independent Chairman/Treasurer inspector (not the receiver) records accepted and rejected values that exactly reconcile to the received value, plus findings and inspection evidence.
- Accepted value cannot exceed the PO commitment. PO progress moves to IN_PROGRESS on receipt and COMPLETED when independently accepted value reaches the approved commitment.
- Added vendor invoice capture linked to the PO and its vendor. Invoice total must fit independently accepted value not already reserved by another captured invoice; base and tax are stored separately.
- Invoice review is maker-checker: a different authorised Chairman/Treasurer must verify or dispute the invoice with a written review note.
- Every receipt, inspection, invoice capture and invoice decision is recorded in the hash-chained audit log. No payment or accounting voucher is created.
- Schema version 14 adds delivery and invoice tables with constraints, uniqueness and lookup indexes.
- This phase does not prove legal title transfer, tax correctness, vendor payment, or statutory procurement compliance. Quantity, scope, GST, contract clauses, supporting originals and bank execution require separate verification.


## AGM & governance engine — phase 1

- Added structured agenda items with sequence, presenter, allotted time, discussion/outcome note and controlled completed/deferred states.
- Added attendance against active registered user accounts, with present, online and absent states. The dashboard reports attendance against a quorum threshold entered for that meeting by an authorised officer.
- Quorum thresholds require a source reference. The system does not infer statutory quorum, voting rights, proxy rules, notice periods or member eligibility.
- Added resolution book with unique references, exact motion wording, proposer/seconder, vote counts, abstentions, computed passed/rejected outcome and a deferred disposition when no vote is recorded.
- Formal voting is blocked unless a quorum threshold is configured, the recorded attendance reaches it, and proposer/seconder are distinct attendees marked present or online. Vote counts cannot exceed recorded attendance.
- A resolution can create a linked, assigned committee action with a due date. This connects meeting decisions to the existing accountable work queue.
- Governance setup, agenda outcomes, attendance and resolutions are written to the hash-chained audit log. Permissions restrict governance mutations to Chairman and Secretary.
- Schema version 15 adds agenda, attendance and resolution records, meeting quorum/reference fields and a resolution link on committee actions.
- This is a workflow and evidence register, not a statutory minute book or legal opinion. Notice, quorum, voting entitlement, proxies, signatures, procedure and resolution wording must be checked against the applicable Act, Rules, registered bye-laws and authorised professional advice.


## Annual financial close & audit pack — phase 1

- Added financial-year close periods with a 12-point evidence checklist covering bank statements/matching, receipts, bills, vouchers, deposits, assets/commitments, compliance, governance, audit evidence, member balances and management sign-off.
- Added accountable officer assignment, due dates, status, completion notes and evidence references. Completion requires an evidence reference; not-applicable requires a reason.
- Added automated, transparent controls for audit-chain integrity, receipt and bill allocation equations, unmatched bank statement lines, pending voucher approvals, compliance items, open audit observations and budget-category coverage.
- Distinguishes PASS, EXCEPTION and NOT STARTED. Missing source data cannot be treated as a clean control.
- A readiness snapshot is blocked until all manual tasks are completed/not applicable and every automated control passes. The snapshot captures period metrics, control results, checklist evidence and audit-chain head; its JSON is SHA-256 fingerprinted.
- Independent Chairman/Auditor review is required and the period maker cannot review their own snapshot. Review decision and snapshot hash are retained. A Chairman can reopen a reviewed period only with a recorded reason.
- This is a readiness and evidence-pack workflow, not a ledger lock, accounting close entry, statutory audit, tax return or certification. It does not establish source completeness, opening/closing bank balance reconciliation or tax correctness; professional review remains necessary.
- Schema version 16 adds close periods, tasks and review history.


## Communication accountability

- Published notices support explicit, authenticated member acknowledgements.
- Office-bearers can review eligible, acknowledged and pending counts.
- Acknowledgements are idempotent and recorded in the hash-chained audit log.
- An in-app acknowledgement records a portal action only; it is not proof of legal service, delivery, reading or understanding.


## Delivered facilities reliability intelligence — cross-register service continuity

- Added a read-only Facilities Reliability Intelligence cockpit joining active asset schedules and service history with linked open work orders, internal assignees, linked vendor contracts, contractor service visits, overdue contract obligations and shared stores reorder signals.
- Surfaces practical review prompts for overdue service without an open job, service due within 30 days without a linked job, assets marked under repair without an open job, unassigned linked work, expired linked contract records, overdue work orders and overdue contract obligations.
- Adds an asset-to-service continuity map and links every prompt to the source register responsible for authorised action.
- Shared low-stock items are shown separately; the system does not infer which spare fits which asset or recommend a purchase without human verification.
- No schema migration or paid infrastructure. No automatic work order, assignment, procurement, inventory, approval or financial mutation.
- Limitations: does not diagnose engineering condition, determine statutory inspection frequency or AMC necessity, establish vendor fault/performance, prove service quality or certify asset safety. Source records and signed evidence remain authoritative.


## Delivered water, electricity & common-area cost intelligence — phase 1

- Added a read-only, role-protected cost cockpit covering approved voucher gross/net/TDS, monthly paid-date movement, expense-head mix, entered financial-year budgets, vendor concentration and evidence-led review prompts.
- Material monthly cost movement is compared with the previous three completed calendar months; a signal is a reason to inspect bills and approvals, not proof of excess consumption, leakage, overcharging or misconduct.
- Budget comparisons show missing budgets explicitly rather than treating them as zero. Cost per active flat is labelled as a denominator for context only, not an occupancy or legal-liability calculation.
- Uses only approved vouchers and the recorded paid date. Pending/rejected vouchers are excluded; paid date is not a service/consumption month and gross voucher amount is not bank-confirmed payment.
- No meter readings, tanker litres, kWh, tariffs, occupancy, leakage, consumption or service-month data are fabricated or inferred. A later phase should introduce a separately evidenced utility reading/supply register before any consumption analytics.
- No schema migration, paid infrastructure or financial mutation. Source vouchers, invoices, bank statements and authorised approvals remain authoritative.
- Limitations: not a consumption audit, bank reconciliation, tariff verification, statutory audit, engineering diagnosis or proof of completeness.


## Utility cost intelligence quality assurance

- Added deterministic tests for approved-only inclusion, paid-date month bucketing, current-month visibility, FY budget comparison, vendor totals and conservative three-month baseline prompts.
- Clarified the per-active-flat figure as a 12-month denominator-based context metric. It is not a monthly bill, occupancy measure or legally apportioned charge.


## Utility readings & deliveries register — phase 1

- Added an evidence-backed meter register for water/electricity and an append-only utility record ledger for tanker deliveries and cumulative meter readings.
- Captures unique record references, date, unit, quantity, supplier/approved voucher links where applicable, evidence reference, recorder and audit event.
- Calculates interval usage only between valid sequential readings for the same meter. Decreases are flagged for meter-reset/rollover review; future-dated readings, duplicate references and non-increasing reading dates are refused.
- Meter units are explicit (m³ for water meters, kWh for electricity meters; tanker deliveries in kL). Meter multipliers, CT/PT ratios, tariff slabs, occupancy and leakage are not inferred.
- No sample readings or real society records are seeded. No paid infrastructure.


## Utility resource-to-cost reconciliation — phase 1

- Added a read-only evidence bridge joining valid tanker deliveries and cumulative meter readings to explicitly linked vouchers, invoice references, supplier directory records and voucher approval status.
- Surfaces unlinked resource records, utility vouchers without linked resource evidence, non-approved linked vouchers, missing invoice references and supplier-directory mismatches.
- Shows distinct approved voucher gross without double-counting vouchers linked to multiple utility records. Voucher paid date is displayed as a payment date, not treated as a service or consumption period.
- No cost-per-kL or cost-per-kWh calculation: voucher records do not yet capture a controlled invoice service period and billed quantity. No inferred tariff, leakage, wastage, consumption variance or vendor score.
- Bank settlement remains a separate evidence check; approved voucher status is not proof of payment.
- No schema migration, financial mutation, sample society data or paid infrastructure. Original bills, challans, meter evidence, approvals and bank statements remain authoritative.


## Utility invoice measurement assurance — phase 1

- Added a maker-checker register for the billed quantity and service period printed on approved WATER / ELECTRICITY vouchers.
- Metered invoice lines must link to an active meter of the same utility type and exact unit. Tanker invoice quantities are captured in KL and cannot be mistaken for a meter reading.
- Invoice measurements begin as PENDING; only a different authorised Chairman/Treasurer can verify or reject with a review note. Creator/verifier and timestamps are retained in the audit log.
- Verified tanker quantities compare only with valid tanker deliveries linked to the same voucher inside the invoice period. Metered quantities compare only when valid cumulative readings exist on both exact period boundary dates. No interpolation or estimated usage.
- A quantity difference is a review prompt, not proof of overbilling, leakage, wastage or misconduct. Meter multipliers, CT/PT ratios, meter accuracy, tariff slabs and taxes are not inferred.
- No automatic voucher changes, payments or accounting entries. No paid infrastructure or real society data seeded.


## Utility register all-history calculation hardening

- Kept the recent evidence table capped for a responsive screen while moving counts, 30-day tanker totals, void totals and meter interval calculations to uncapped source queries.
- Prevented older readings from disappearing from interval calculations when a meter has more than 250 records.
- Added a regression test with more than 500 utility records to verify full-history counts and totals alongside the recent-record display cap.


## Unified Society Attention Engine

- Expanded the Today / Guided Operations view into a cross-register attention layer joining data-trust findings, utility evidence reconciliation, verified utility invoice measurements and the financial assurance exception queue.
- High-priority and review prompts are grouped by source category, with direct links to authoritative registers and plain-language next steps.
- Signals are read-only and do not create observations, alter source records, post accounting entries or make compliance conclusions.
- Counts can overlap across modules and must not be summed as unique incidents. The daily task queue remains separate from control signals so review prompts are not mistaken for assigned work.
- Empty signals are not a completeness certificate; the view only reflects information captured in the connected registers.


## Delivered accountable action execution & independent closure assurance — phase 1

- Extended committee actions with a timestamped event history for creation, status changes, completion submissions, independent verification and returns for further work.
- Completion now requires two distinct inputs: a plain-language outcome and a separate evidence reference. A completion submission enters an explicit pending-review state rather than being treated as independently verified.
- A different authorised Chairman or Secretary must review the submitted outcome and evidence, record a reasoned decision, and either verify closure or return the action to IN_PROGRESS with a review note.
- The original completion submitter cannot verify their own submission. Returned work must be resubmitted with an updated outcome and evidence reference before a second independent review.
- Legacy actions already marked DONE before this feature are labelled as legacy closures without a recorded independent review; historical verification is not inferred.
- The Action Tracker displays owner, due date, overdue state, evidence, reviewer, review outcome and the event timeline. The Task Command Centre continues to surface open work and overdue items.
- Schema v36 adds closure maker/checker fields and the action event ledger. Mutations are transactional and recorded in the hash-chained audit log.
- This is an internal accountability control, not proof that work is physically satisfactory, a legal certification, or a substitute for committee inspection. Evidence must be checked against original records and, where appropriate, an on-site inspection.


## Delivered action accountability changes & central closure-review queue — phase 1

- Added a controlled owner / target-date update workflow for open committee actions. Every change requires a reason and retains previous and new owner/date values, actor and timestamp.
- Changes are recorded in a dedicated accountability history table and the hash-chained audit log; the Action Tracker timeline combines these with creation, progress and closure-review events.
- Added pending independent closure reviews to the Task Command Centre and Committee Briefing Pack so completed-but-unverified actions remain visible to the people responsible for governance.
- Review queue items are distinct from open operational tasks; they are not counted as overdue tasks using the action delivery deadline.
- Schema v37 adds the accountability-change history. No automatic reminders, reassignment, deadline extension or reviewer assignment is performed.

## Role-aware personal work & independent review inbox

- Expanded the officer's personal work page into a prioritised delivery inbox spanning assigned committee actions, work orders, contract obligations and resident requests.
- Delivery items are ordered using transparent signals: overdue target date, resident request age (7+ / 14+ days), then upcoming target dates. Resident requests retain their received-age indicator and are not assigned an invented due date.
- Added a separate independent closure-review section only for users with the existing `governance.manage` permission. It excludes the current user's own completion submissions and links to the authoritative action tracker for the decision.
- Delivery work and independent checking remain separate responsibilities and separate counts. The inbox is read-only; it does not auto-assign, approve, re-date, send notifications or mutate source records.
- This is an in-app work surface, not an email/SMS reminder service or a substitute for officers reviewing the underlying evidence.

## Committee accountability snapshot — evidence-led, non-ranking

- Added a read-only officer-level view joining current assignments across committee actions, work orders, contract obligations and resident requests.
- Shows current open assigned workload, overdue assigned items, completion submissions awaiting independent review, and closure decisions verified/returned in the rolling 90-day window.
- Displays open work without a registered internal owner separately, with direct links to the source registers.
- Deliberately avoids composite scores, rankings or performance grades. The page explains that task complexity, dependencies, absence, external sub-committees, reassignment history and unrecorded work are not fully represented.
- Counts are operational prompts based on current register links and event history, not an employee appraisal or proof of committee effectiveness. No source records are changed.


## Release readiness and completion gates

The authoritative distinction between public demo, controlled AURA pilot and production readiness is maintained in [`docs/release-readiness.md`](./release-readiness.md). Do not equate feature delivery, green CI or a live static demo with operational readiness. Finance acceptance must reconcile source records and professional review before a pilot; the current operational registers are not a complete double-entry accounting system or certified financial statements.


## Current three-month commercial wedge — December 2026

The near-term product focus is intentionally narrower than the full command-centre vision:

1. **Bank reconciliation:** import a bank statement, match credits to member receipts, and leave unidentified or inconsistent lines as explicit exceptions.
2. **Member financial statements:** show opening evidence, bills, cleared receipts, allocations, advances and bank references with traceability.
3. **Audit and AGM evidence pack:** assemble a hash-verified readiness snapshot with a source index, explicit unknowns and professional-confirmation requirements.

### Pilot-candidate status

- The repository contains the existing bank-reconciliation and member-statement modules. The isolated pilot branch adds a synthetic bank-to-statement acceptance path and an annual close evidence index.
- A printable HTML evidence-pack export and immutable JSON snapshot export are implemented on the pilot branch. The HTML export rechecks the snapshot hash, requires authenticated `admin.view` access and records the export event.
- Exact-head CI for the code candidate passed 265 tests, the public sample-data demo build and generated-output safety audit. This is software verification on synthetic fixtures, not live society acceptance or a production security certification.
- The pilot operator pack defines a 67-step live acceptance matrix. All steps remain NOT RUN until performed with committee-authorized records and named operators.
- Member no-login sharing is not implemented. Existing statement access is authenticated. Do not introduce public statement links until a dedicated short-lived, revocable, recipient-bound token design is independently reviewed and authorized.
- The double-entry ledger foundation remains parked pending resolution of its independent review findings and CA-approved accounting policy. This roadmap does not authorize journal posting, opening-balance conversion, tax classification or live accounting migration.

### Required external gates

Independent formal review of the privacy seed correction and request-resolution permission change remains outstanding. A CA/appointed auditor must confirm opening balances, accounting treatment, statutory applicability and report formats; an advocate/privacy reviewer must confirm data use and any external delivery model. Committee authorization, production infrastructure approval, security review and an executed isolated restore drill are required before live pilot or production data cutover.

Until those gates are evidenced, the pilot branch is a synthetic-data candidate for controlled review only.

## Flat-owner maintenance payments

The member experience should let an owner review the exact outstanding balance, choose a full or partial amount, and initiate a payment without exposing another flat's information. The payment journey is separate from payment confirmation: a browser redirect, UPI app return, screenshot or member-entered reference is never proof of settlement.

Delivery is staged:
- First, build a mobile-first synthetic checkout preview and test the owner journey without changing balances or creating receipts.
- Next, add immutable payment intents with INR integer-paise amounts, flat/user/bill snapshots, expiry and idempotency. Pending, failed and expired attempts never reduce dues.
- Then implement a provider adapter with signed server-to-server confirmation, replay protection, strict amount/currency/order matching, idempotent callbacks and reconciliation.
- Only verified settlement may create one cleared payment, one receipt and one set of allocations. Duplicate callbacks must not create duplicate financial records.
- Refunds, chargebacks, convenience fees, GST/accounting treatment and settlement reconciliation require CA/committee decisions and maker-checker controls.

No live gateway credentials, merchant KYC, real-money transactions or production payment enablement until separately authorised by the founder and society. Public demos use fabricated data and a visibly simulated checkout only. See [the owner maintenance payment design](owner-maintenance-payments.md).
