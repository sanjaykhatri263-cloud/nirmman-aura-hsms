# ClearBlock core-function delivery roadmap

**Purpose:** complete and prove the core society workflows across stakeholders without confusing feature presence with production readiness.

This roadmap is an integration and acceptance sequence, not a claim that every module is ready for live society records. The repository already contains a broad set of modules and synthetic end-to-end coverage. The next work should strengthen complete user journeys, role boundaries, source traceability, recovery and usability before adding more feature breadth.

## 1. Stakeholder access and identity

**Existing foundation:** shared OTP sign-in, role-based landing pages, member/committee/Gate navigation, role checks on every signed-in route, committee identity and onboarding modules.

**Acceptance work:** install/share the common HTTPS sign-in URL; test Android, iOS and desktop; verify individual account onboarding, role assignment, account recovery, officer exit/offboarding, and no cross-role access. Test both successful and failed OTP delivery with the configured provider.

**Not included:** shared accounts, shared session links, offline access to private records, APK/app-store distribution, or a public unauthenticated member statement URL.

## 2. Member self-service

**Existing foundation:** member home/action centre, flat-linked account, bills and ageing, statements, receipts and receipt verification, member-owned documents, society documents, notices, service requests, Gate alerts and member data export.

**Acceptance work:** complete a member journey from sign-in through viewing the right flat, understanding a charge, checking a receipt, uploading/confirming a document, raising a request and seeing its progress. Test tenant/co-owner/owner visibility and strict cross-flat isolation. Test mobile Marathi and English layouts and accessible print/download output.

## 3. Committee and office operations

**Existing foundation:** flat/member/role administration, guided work queues, service desk, approvals, meetings/minutes/actions, committee directory/onboarding/briefings, notices, compliance calendar and audit log.

**Acceptance work:** prove that an assigned officer can triage, assign, act, record evidence and close a task; the right committee members can review it; and an auditor can inspect without gaining write access. Confirm maker-checker separation and audit events for every consequential change.

## 4. Financial operations and member statements

**Existing foundation:** rate-card setup, area validation, billing, payment recording, numbered receipts, allocations, deposits/refunds, vouchers, TDS fields, approval workflows, collections/ageing, bank reconciliation, MIS exports and annual close.

**Acceptance work:** run a synthetic month-close from approved rates and verified areas through bills, receipts, allocations, reversals, bank import/matching, exceptions, independent review and traceable member statements. Test duplicate imports, unmatched credits/debits, incorrect matches, rounding and source evidence. Keep accounting policy, rates, opening balances, tax and interest rules behind CA/committee confirmation.

## 5. Procurement, vendors, assets and facilities

**Existing foundation:** vendor onboarding, quote comparison, declarations, procurement award, purchase orders, delivery/inspection, invoice assurance, contracts, work orders, assets/AMC, inventory stock ledger, utility registers and cost/reliability intelligence.

**Acceptance work:** prove one synthetic purchase-to-pay chain from need and comparable quotes through independent award, PO, receipt/inspection, invoice verification, voucher approval and bank evidence. Prove stock cannot go negative, rejected/pending spend is excluded from approved MIS, and asset/work-order costs do not double count.

## 6. Governance, statutory and audit evidence

**Existing foundation:** AGM/meeting agenda, attendance, quorum/votes, resolutions and follow-up; statutory reference library; compliance tasks; audit observations and responses; evidence index; financial-close snapshot and printable report.

**Acceptance work:** every exported figure and evidence row must point to an application record and source reference. Unknown, pending, not applicable and expert-confirmation-required states must remain distinct. CA/advocate confirmation is required for legal interpretation, statutory applicability, filing dates, accounting treatment and report sign-off.

## 7. Security, data trust and service operations

**Existing foundation:** OTP throttling, CSRF/same-origin checks, role authorization, encrypted document vault, audit hash chain, encrypted backups, off-site object-store upload, import boundaries and preflight.

**Acceptance work:** test access revocation, session expiry, upload rejection, export permissions, audit-chain verification, key custody, remote backup retrieval and isolated restore, persistent-storage behavior, incident handling, retention and deletion. Run an independent security assessment before live data.

## Delivery order

1. **Stakeholder app access:** finish install/share behaviour and browser/device verification on the approved HTTPS host.
2. **Member journey:** complete member onboarding, statement, receipt, document and request acceptance across owner/co-owner/tenant scenarios.
3. **Committee operations:** complete role-specific work queues, approvals, task evidence and governance actions.
4. **Financial close:** complete bill-to-bank-to-statement acceptance, independent review and exception handling.
5. **Procurement-to-pay and facilities:** complete vendor, PO, delivery, invoice, voucher, inventory and asset evidence chain.
6. **Audit/AGM pack:** verify evidence lineage, unknowns and expert-review boundaries.
7. **Operational readiness:** security review, OTP provider tests, off-site retrieval/restore drill, retention and signed pilot acceptance.

## Release gates

- Synthetic tests and exact-head CI are required for every implementation.
- Independent review is required for security, permission and financial-control changes.
- No real member/bank data until committee authorization, CA/advocate review, data minimization and operator roles are recorded.
- No production deployment, payments, external notifications, paid infrastructure or destructive migration without explicit approval.
- Backup metadata verification is not a restore drill. A successful synthetic test is not live acceptance.
- The existing 67-step pilot acceptance matrix remains NOT RUN until an authorized live pilot is conducted.
