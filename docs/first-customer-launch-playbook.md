# ClearBlock A-to-Z — First-customer launch playbook

**Customer configuration:** Nirmman Aura HSMS  
**Product:** ClearBlock A-to-Z  
**Promise:** Clear records. Confident decisions.  
**Marathi:** स्पष्ट नोंदी. विश्वासपूर्ण निर्णय.

This playbook is the single operational map from demo to controlled pilot. It is not a legal opinion, CA certification, security certification or proof that a deployment has passed.

## 1. Launch stages — never skip a gate

| Stage | What it means | Evidence required |
|---|---|---|
| Demo | Fabricated data, public static site | Demo build and current live deploy |
| Foundation | Production service, keys, persistent storage, notifications | Approved infrastructure, health, storage and access tests |
| Rehearsal | Test records only, no society books replaced | Migration counts, role tests, notification tests, backup/restore proof |
| Controlled pilot | Small approved group, parallel records | Signed scope, daily issue log, reconciliations and user acceptance |
| Production | Approved operational system of record for agreed scope | Committee approval, professional review, security and recovery evidence |

A feature being visible in the menu is not evidence that its workflow is accepted. A green CI run is not evidence that the customer configuration, data or controls are correct.

## 2. First-customer command team

Record named primary and deputy people before the pilot begins.

| Role | Owns | Must not do alone |
|---|---|---|
| Society sponsor / Chairman | Scope, committee approvals, escalations | Verify their own sensitive changes |
| Secretary / Society administrator | Identity, flats, users, notices, gate policy | Approve unverified source records |
| Treasurer | Billing, receipts, deposits, bank controls | Independently review own entries |
| Auditor / independent reviewer | Sample checks, evidence, exceptions | Edit source transactions under review |
| Gate supervisor | Guard accounts, shifts, visitor policy | Share credentials between guards |
| Security guard | Entry, member response, exit, incidents | Access finance or member-wide data |
| ClearBlock deployment operator | Hosting, backups, technical operations | Hold the only recovery key copy |
| CA / co-operative-law advocate | Professional validation | Delegate statutory judgement to software |

## 3. The zero-experience operating principle

Every screen should answer five questions in plain Marathi first, English second:

1. **What is this?** One sentence, no jargon.
2. **Why does it matter?** Explain the risk or benefit.
3. **What should I do now?** One primary action.
4. **What proof is needed?** Show examples and accepted file types.
5. **Who checks it next?** Show owner, reviewer and expected response.

Use progressive disclosure: simple task first, expert detail when needed. Keep Mentor, Handholding and Tips / Traps independently switchable. Never hide an overdue control just because guidance is switched off.

## 4. First 10-minute role-based journeys

### Security guard
- Sign in with their own OTP account.
- See only the gate desk and shift instructions.
- Record a visitor, delivery, courier, cab, staff member or technician against the selected flat.
- Wait for a clear member approval or decline.
- Admit only an approved visitor; record exit.
- If a resident does not respond, follow the society's approved escalation rule. Never invent permission.
- For network outage or emergency, use the approved physical register and inform the supervisor; do not bypass a safety policy silently.

### Resident
- Confirm flat and preferred language.
- Receive gate requests and approve or decline only expected arrivals.
- Review parcel/visitor history and report an incorrect entry.
- Raise a request and track its owner and due date.
- Download their own records and submit correction/privacy requests.

### Secretary
- Complete society identity and authority checklist from original documents.
- Verify each flat/member mapping with a different reviewer.
- Assign each user the minimum role needed.
- Configure notices, gate policy and service escalation.
- Review overdue, unassigned and evidence-missing work each morning.

### Treasurer
- Confirm approved rate card and opening balances before billing.
- Record each receipt against the source proof.
- Keep deposits separate from maintenance dues.
- Reconcile bank statements and unresolved items.
- Require independent approval for reversals and material adjustments.

### Auditor / reviewer
- Open the evidence centre and exception register.
- Trace a sample from source document to entry, approval, ledger/report and export.
- Confirm the preparer differs from the reviewer where required.
- Record observation, evidence and disposition; never silently edit the preparer's work.

### Vendor
- Receive a scoped work order with service location, scope, due date and safety conditions.
- Submit quotation, completion evidence and invoice.
- See only the work and documents shared with that vendor.
- No vendor receives resident-wide or finance-wide access.

## 5. Gate operating policy — configure before use

The current Gate release supports guard OTP login, preset arrival types/providers, flat-linked member approval, admission only after approval, exit recording, operator assignment and an append-only visit event history.

Before live use, committee must decide and record:
- Which arrival categories require approval and which, if any, use pre-authorised policy.
- Who is the primary and secondary resident contact for each flat.
- What happens when nobody responds, the phone is unreachable or the network is down.
- Whether delivery agents may enter the building or must hand over at the gate.
- Parcel receipt, custody, storage location, resident collection proof and unclaimed parcel process.
- Domestic-help / recurring staff verification, attendance correction and consent.
- Contractor, cab, vehicle and visitor parking rules.
- Emergency access and emergency services override.
- Visitor retention period, incident access, export authority and deletion policy.
- Shift handover, lost phone, guard exit and immediate access revocation.

Never collect delivery OTPs, full Aadhaar/PAN, bank/card details or unnecessary identity-document photographs. Do not treat a guard's screen as an emergency response system.

### Gate acceptance drill
Run fabricated scenarios on day and night shifts:
1. Expected guest approved; entry and exit both recorded.
2. Unexpected guest declined; guard cannot admit.
3. Delivery to a flat with two linked members; all configured channels behave as intended.
4. Member has email only; email provider sends to email, not to a phone number.
5. Notification is dry-run or fails; screen must not say delivered.
6. Guard is deactivated; their next request cannot retain Gate privileges.
7. Member attempts to approve another flat's visitor; request is denied.
8. Double tap / retry does not create duplicate notification or duplicate approval.
9. Network failure follows the approved physical fallback procedure.
10. Shift handover reconciles all visitors still inside.

## 6. First-customer technical runbook

### Infrastructure
- Dedicated paid production web service with persistent disk; one instance only for this SQLite architecture.
- Separate public static demo; never connect demo to customer records.
- HTTPS, /healthz, deployment checks, runtime error review and storage-capacity monitoring.
- Render persistent disk is not a backup. Keep encrypted off-site backup storage private and separately administered.
- No production records before preflight and signed approval.

### Keys and access
- Generate unique HSMS_MASTER_KEY and a different BACKUP_PASSPHRASE.
- Escrow both in the society-approved password/key custody system, with two authorised custodians and an offline recovery procedure.
- Never put secrets in GitHub, chat, spreadsheets, tickets or guard devices.
- Create individual officer and guard accounts; no shared login.
- Test onboarding, offboarding, role changes, OTP rate limits and recovery.

### Backup and restore
- Verify a successful encrypted local backup.
- Upload to the private object store and verify remote size and SHA-256 metadata.
- Retrieve the remote object using a separate restore credential.
- Restore to a separate isolated instance with the correct keys.
- Record restore time, data-loss window, row counts, document checks and audit-chain result.
- Only then set the off-site verification flag. Repeat on a schedule and after material changes.

### Release
1. Review PR and CI.
2. Back up production before migration.
3. Apply one release to the one-instance service.
4. Check deploy is LIVE, /healthz, login, critical workflows and recent error logs.
5. Check backup and audit chain.
6. Record release SHA, deploy ID, operator, time and result.
7. If a release fails, stop; use the documented recovery plan. A code rollback does not reverse database writes or migrations.

## 7. Data migration — source before convenience

Minimum evidence pack:
- Society registration certificate, registered bye-laws and latest amendments.
- Committee authority and current office-bearer evidence.
- Approved flat register and ownership/occupancy source records.
- Member access roster with verified contact and role approval.
- Carpet-area evidence and approved rate card.
- Member-wise opening dues, advances, deposits and credits.
- Bank statements and reconciliation control totals.
- Vendor contracts, invoices, assets and recurring obligations.
- Statutory calendar and CA / advocate-reviewed rule register.

For every imported row preserve source reference, source date, preparer, reviewer, review status and exception reference. Missing is UNKNOWN, not zero. Disputed records remain outside cutover. No silent overwrite.

## 8. Audit evidence standard

A material workflow should retain:
- Who created it and when.
- Source document or source register reference.
- What changed, from and to.
- Who approved/rejected and when.
- Independent reviewer and review note, where required.
- Supporting evidence reference and version.
- Notification outcome (SENT / DRY_RUN / FAILED / IN_APP_ONLY).
- Export/report version and period.
- Exception, owner, due date and closure evidence.

Hash-chain integrity is a tamper-evidence control, not proof that source facts are true or that the whole environment is independently audited. Keep external backups and independent review.

## 9. Launch blockers currently known

- Production Blueprint exists but has no provisioned resources. Paid service and persistent disk are not approved/applied.
- Society registration number, official email and phone are blank in repository configuration; all values must be verified from source documents.
- GST treatment is marked contested; several interest, TDS and AGM rules are unverified or partly verified.
- No approved Resend sender / API key or SMS/WhatsApp gateway credentials are configured.
- Private off-site bucket, credentials, retention policy and isolated restore drill are not complete.
- Role matrix, migration rehearsal, financial opening-balance reconciliation, security/privacy review and customer acceptance are outstanding.
- Gate v1 has no offline synchronisation, resident push/chime, QR pre-pass, parcel custody, recurring staff attendance or patrol module. Do not promise these as delivered features.

## 10. Go / no-go decision

**NO-GO for real customer records** until all applicable gates are evidenced and approved.

The first production pilot may proceed only when:
- Infrastructure cost is approved by the owner.
- Society and professional source documents are verified.
- Production secrets and notification provider are configured.
- Backup retrieval and isolated restore pass.
- Migration and financial control totals reconcile.
- Access, privacy, security and Gate acceptance drills pass.
- Named owners, support, rollback and exit/export procedures are signed.
- Committee records explicit written approval and scope.

A successful deploy means the software is running. It does not mean the society is ready to entrust its records to it.
