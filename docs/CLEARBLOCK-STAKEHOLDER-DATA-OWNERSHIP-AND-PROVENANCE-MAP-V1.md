# ClearBlock Stakeholder Data Ownership & Provenance Map V1

**Baseline:** schema version 46; application branch `feat/service-casebook-audit-timeline`; reviewed against `src/auth.js`, `src/db.js`, `src/app.js`, the role workspaces and the Product Integration Map.  
**Status:** read-only design and evidence map. It is not a new permission grant, legal ownership opinion, complete field-level data dictionary or approval to add roles.

## 1. Operating principle

ClearBlock has one society record set. Stakeholders contribute records only through authenticated workflows that the server permits; downstream users consume the same source records through role-scoped views. A person who supplies information does not thereby gain authority to verify, approve, pay, export or delete it.

For each important record, the intended lifecycle is:

`source person → authenticated submission → server validation → record + provenance → assigned reviewer/decision-maker → controlled status change → role-scoped dashboard/report`

Where the current schema or route does not record a distinct creator, reviewer, verifier or approver, this map marks the gap rather than inferring an owner from a column name.

## 2. Current identity model — verified

The `users.role` database constraint currently permits exactly:

- `CHAIRMAN`
- `SECRETARY`
- `TREASURER`
- `AUDITOR`
- `MEMBER`

The application derives an effective `GATE` role when a user has an active row in `gate_operators`; this is an assignment overlay, not a sixth value in the `users.role` constraint. Login/session code resolves the user and effective role on the server. The policy map in `src/auth.js` is the current action allowlist.

There is no distinct maintenance-staff, vendor, external CA, Registrar or builder login role evidenced in the current identity model. Do not create one or widen an existing role as a shortcut.

## 3. Stakeholder-to-data ownership matrix

| Stakeholder | Inputs / records evidenced today | Current permitted action families (policy names) | Review / decision boundary | Current gap |
|---|---|---|---|---|
| Resident / MEMBER | Own service requests and feedback; own-flat documents and confirmations; notice acknowledgements; own permitted statement/receipt and data interactions | Member routes and ownership-scoped interactions; member role is not in `ADMIN_ROLES` | A resident can submit and give feedback, not resolve an office case or review society documents | Consolidate resident inputs, status and next steps; verify every export/download and attachment follows the same flat/user scope |
| Chairman | Society administration and oversight across governance, finance, operations, approvals and assurance | `admin.view`, `approval.request`, `approval.decide`, `flat.edit`, `user.manage`, `payment.record`, `voucher.manage`, `bank.reconcile`, `governance.manage`, `financial.close.manage`, `financial.close.review`, `financial.close.reopen`, `backup.run`, `backup.download`, and other policy-listed actions | Must still respect maker/checker and independent-review constraints; dashboard visibility is not proof of authority for every decision | One source-linked decision inbox and clear distinction between management action, independent review and statutory sign-off |
| Secretary | Member/flat administration, notices, meetings, minutes/actions, documents and compliance coordination | `flat.edit`, `user.manage`, `document.review`, `document.upload_society`, `notice.publish`, `governance.manage`, `compliance.update`, `maintenance.manage`, `procurement.manage`, `contract.manage`, `financial.close.manage`, among the exact policy allowlist | Can prepare/manage specified records; approval/review rights remain action-specific, not universal | Link resolutions to accountable owners, evidence, compliance and annual outputs; avoid duplicate manual registers |
| Treasurer | Bills, receipts, allocations, vouchers, bank imports/reconciliation, budget and close inputs | `billing.run`, `payment.record`, `voucher.manage`, `bank.reconcile`, `utility.invoice.verify`, `procurement.award`, `procurement.delivery.verify`, `financial.close.manage`, `ledger.manage`, `export.view`, plus other allowlisted actions | Financial close review is limited to Chairman/Auditor by policy; approval and reversal controls remain separate | Complete source-to-bank-to-ledger reconciliation and report contracts; no inference that current summaries equal double-entry books |
| Auditor / AUDITOR | Audit observations and review evidence; review-oriented access to source records | `audit.view`, `audit.observe`, `audit.verify`, `export.view`, `financial.close.review`, `ledger.review`, `procurement.declare`, plus read-only `admin.view` | Not authorised by policy for voucher management, payment recording, bank reconciliation, ledger management or financial-close management | A scoped external CA/reviewer workspace is future scope; current AUDITOR role is internal and must not be represented as an external CA portal |
| Gate operator / GATE | Visitor/contractor entry and gate events through gate workflows | `gate.view`, `gate.manage`; configuration limited to Chairman/Secretary via `gate.configure` | Gate scope is operational and must not expose finance, resident ledgers or unrelated personal data | Shift handover and incident follow-up; assignment lifecycle and scope tests |
| Maintenance / facility worker | No separate worker login evidenced. Work-order/service data is currently entered through existing office-role workflows and permissions | Existing `maintenance.manage` is limited to Chairman, Secretary and Treasurer | A work-order completion actor is not an independent verifier; the service-casebook workflow distinguishes completion from independent review | A dedicated least-privilege staff login and staff-specific task queue require a complete permission design and founder approval |
| Vendor / contractor | Vendor directory, procurement, quote/PO/delivery and service evidence are maintained by society users | No vendor self-service identity or vendor permission set evidenced | Vendor must not approve own appointment, delivery acceptance, invoice or payment | Future own-record-only portal; no access to competing bids, resident ledgers or internal approvals |
| External CA / statutory reviewer | Society users prepare evidence and exports; no separate CA identity/portal evidenced | Existing AUDITOR role is not proof of an external CA account | External reviewer access should be time-bound, scoped and read-only; management retains responsibility for books and approvals | Future external-review workspace only after privacy/security approval |
| Registrar / authority | No direct authority login or portal integration evidenced | None | Submission/filing outside ClearBlock unless a separately verified integration is built | Record submission evidence and acknowledgements; never label a task filed solely because it is marked done |
| Builder / handover party | No builder login evidenced; internal users may manage handover documents/discrepancies | None as an external identity | Internal verification must remain separate from builder submission | Future time-limited submission and response channel, not current capability |

## 4. Data families and provenance coverage

This is a conservative mapping from the current schema and application workflows. The presence of a table does not prove every route is complete or that every record has adequate provenance.

| Data family / source records | Primary contributor today | Review / control path evidenced | Provenance observations |
|---|---|---|---|
| Identity, flats, ownership: `users`, `flats`, `flat_ownership`, `sessions`, `gate_operators` | Society office users create/manage identity and flat records; users authenticate themselves | Role policy, server-resolved session; ownership verification fields on `flat_ownership` | `flat_ownership` has `created_by`, `verified_by`, `verified_at`, status and evidence reference. The model still needs lifecycle/overlap and relationship verification tests |
| Resident service: `member_requests`, `member_request_feedback` | Resident/member | Office assignment and resolution workflow; member feedback after resolution; linked service casebook/work orders | `member_requests` has `user_id`, `flat_id`, `assignee_user_id`; feedback records `user_id`. Route-level privacy and status-transition tests remain essential |
| Documents: `documents`, `document_versions` | Member or authorised office uploader | Review status and reviewer fields; versioned file metadata/checksum | `documents` records `uploaded_by`, `reviewed_by`, `reviewed_at`; versions retain filename, MIME, bytes, SHA-256 and extraction/confirmation fields. Storage durability and access parity remain separate readiness gates |
| Finance: bills, bill lines, payments, allocations, deposits, vouchers, approvals | Authorised office roles; member may supply supporting documents/details through permitted workflows | Action-specific payment/voucher/approval/ledger controls and independent review where implemented | Actor fields are not uniform across all financial tables. Do not infer maker, checker or legal ownership where no explicit field/event exists; accounting policy is not approved by this map |
| Bank: `bank_statement_batches`, `bank_statement_lines`, `bank_statement_periods` | Authorised society user imports bank data | Reconciliation permissions and match fields; period reviewer fields | Batch has `imported_by`; line has `matched_by`/time; period has `created_by` and reviewer fields. Match quality, correction lineage and bank corroboration need separate review |
| Governance and compliance | Secretary/Chairman and assigned office users | Meeting/action ownership, compliance status/evidence and audit events where implemented | A status field is not itself proof of a resolution, filing or legal compliance; link to minutes, source evidence and acknowledgement |
| Procurement, vendors, contracts and delivery | Society users create vendor/procurement records; vendor is not a logged-in contributor | Award, delivery verification and invoice/payment controls are separately permissioned | Keep quotation, declaration, approval, PO, acceptance and invoice evidence linked; no vendor self-approval |
| Assets, utilities and work orders | Existing office-role users; no dedicated maintenance worker account | Work-order stage evidence and independent completion review where configured | Completion actor and reviewer should be different; evidence reference is not an independent workmanship or statutory certificate |
| Audit / annual reporting | Society prepares records and schedules; Auditor reviews within current policy | Audit observations, close review and report/export scopes | Generated schedules must expose missing data and source cutoffs; no implied CA opinion, audit certification or statutory filing |

## 5. Current action policy — selected exact boundaries

The following boundaries are important when routing work:

- `document.review` and `document.upload_society`: Chairman/Secretary.
- `payment.record`: Chairman/Secretary/Treasurer.
- `voucher.manage`: Chairman/Treasurer.
- `bank.reconcile`: Chairman/Treasurer.
- `export.view`: Chairman/Treasurer/Auditor.
- `audit.verify`: Chairman/Auditor.
- `financial.close.manage`: Chairman/Secretary/Treasurer.
- `financial.close.review`: Chairman/Auditor.
- `financial.close.reopen`: Chairman only.
- `governance.manage`: Chairman/Secretary.
- `maintenance.manage`: Chairman/Secretary/Treasurer.
- `gate.view` and `gate.manage`: active GATE assignment plus office roles; `gate.configure`: Chairman/Secretary.

This list is intentionally not a replacement for the full `POLICY` object in `src/auth.js`. Every route must continue to check the specific action it needs. A dashboard link or hidden form is not an access-control boundary.

## 6. Gaps to close before calling data ownership complete

1. **Field-level business dictionary:** document meaning, source, units, sensitivity, retention, correction method and accountable steward for every material field.
2. **Actor attribution coverage:** inventory every create/update/delete/review/approve/export action and prove actor, timestamp, source and reason are retained. Identify tables that lack explicit creator/reviewer fields.
3. **Relationship lifecycle:** define owner/co-owner/tenant/family access during transfer, tenancy end, death, dispute and flat reassignment. Do not infer current ownership from a stale `users.flat_id`.
4. **Separation of duties:** map maker/checker and independent reviewer requirements by action and test self-approval and creator-reviewer conflicts.
5. **Evidence lineage:** connect source file, uploader, checksum/version, extraction, human confirmation, review, downstream record and report output.
6. **Report stewardship:** every dashboard KPI/MIS/CA schedule needs a source query, cutoff, owner, exception treatment, permission scope and reconciliation test.
7. **External stakeholders:** maintenance staff, vendors, CA, Registrar and builder require distinct threat models, data scopes, expiry/revocation and audit trails before any login is created.
8. **Privacy and retention:** define least-privilege field visibility, export controls, former-member access, deletion/retention and incident handling.

## 7. Safe next implementation sequence

- **S0 — Read-only route/action inventory:** enumerate each route, required permission, read/write behaviour, source tables and audit events. No policy changes.
- **S1 — Attribution coverage tests:** test existing actor/time fields and flag gaps without changing schema.
- **S2 — Ownership lifecycle and access tests:** test member/flat scope, owner/tenant changes, former user access and exports against an approved policy.
- **S3 — Permission design:** propose separate staff/vendor/external-reviewer scopes as a review document only.
- **S4 — Approval gate:** any new roles, permission changes, schema migrations or real-member-data handling require explicit founder approval and independent security review.

## 8. Non-claims

This document does not certify the current access-control system, accounting books, statutory compliance, data accuracy, backup/restore, production readiness or legal data ownership. It is a baseline map to guide evidence-based review. The current application remains a five-role society user model with a gate-operator overlay, not a complete multi-stakeholder SaaS identity platform.
