# ClearBlock supervised-pilot cut — decision register

Date: 2026-12-25  
Status: Proposed operating baseline; not a release approval.

## Delivery principles

1. Keep no more than two active implementation PRs in flight. Security/privacy remediation and public-exposure containment take priority over feature breadth.
2. One primary roadmap step per implementation issue/PR. Split work that cannot be reviewed coherently.
3. Pilot-grade means one society, supervised operation, explicit limitations and operator procedures. World-grade applies to security, privacy, finance correctness, migrations, restore and production release.
4. A step is verified only when its PR is merged to the approved integration target, required checks pass on the exact merged commit, and required evidence is linked.
5. Agents use attributable identities and least privilege. They work only with synthetic fixtures or approved anonymised copies. No self-approval.
6. Auto-merge is limited to low-risk documentation/copy after all checks. Security, money, personal data, permissions, migration, restore and production changes require independent human approval.

## Immediate containment and sequencing

- PR #197: future public-demo build isolation for customer-specific society configuration. Keep draft pending independent review and a full historical/public-artifact exposure assessment.
- PR #198: remove the committee roster from current public seed source. Keep draft pending independent review and reachable-history/fork/cache assessment.
- PR #193: isolated request-resolution permission correction. Review and integrate only after checking overlap with #196 and current main.
- PR #195: superseded by #196; do not merge independently. Close only after preserving any unique evidence and confirming #196 contains the complete intended change.
- PR #196: keep draft while reconciling its base and security-sensitive overlaps. Do not merge on historical green checks.
- Restore stack: retain fail-closed master-key mismatch and restore path confinement protections. Pilot target is restore into a fresh volume, verify row counts and hashes, then controlled maintenance-window cutover. Park the in-place journaled restore engine unless a security review identifies a necessary pilot dependency.

## Pilot exclusions and decisions

- Payment execution and payment gateway: OUT of the Nirmman Aura pilot. No payment execution feature is authorised by this plan.
- WhatsApp, bank integrations, multi-society SaaS and store packaging: defer.
- AI features: defer. Build an evaluation harness before any agent feature is admitted.
- Step 40 (visitor/gate management): committee decision required. Do not pilot until guard access and delivery policies are approved in writing.
- Steps.yml marks only explicit choices as pilot/defer/decision. Entries marked scope_review are intentionally unresolved; do not infer the remaining 66/33 allocation from a percentage target.

## Missing cross-cutting controls to add before pilot sign-off

- Threat model covering tenant isolation, role escalation, document access, exports, OTP, restore, public demo and agent/tool access.
- DPDP Act 2023 implementation register: notices, purposes, lawful basis/consent where applicable, grievance route, retention/deletion schedule, breach response, processor terms and accountable data-controller roles. Legal interpretation requires advocate review.
- Statutory-rules register with source URL, jurisdiction, last verified date, applicability, owner and legal/CA verification status. Do not treat AI-generated legal summaries as authoritative.
- Marathi product glossary with approved Marathi terms, English canonical labels, usage examples and reviewer.
- AI evaluation harness before agents: synthetic test corpus, Marathi/English quality, refusal/permission tests, prompt-injection tests, leakage tests, action confirmation and auditable scoring.
- Finance invariant suite and ten release-document acceptance scenarios as automated end-to-end tests, with CA sign-off for applicable rules.
- Accessibility gate: WCAG 2.2 AA automated checks plus a screen-reader pass each release.
- Reliability evidence: encrypted off-site backups, restore rehearsal, monitoring, incident runbook and recovery targets.

## Decisions still requiring named human owners

| Decision | Proposed default | Approval owner |
|---|---|---|
| Hosting | Choose Render or society-hosted server; reconcile current Docker guidance and runbook before pilot | Founder + technical operator |
| Product name | Use ClearBlock as working name only; trademark search before public launch/printing | Founder + advocate |
| OTP channel | Email-only for first pilot unless phone OTP/DLT readiness is evidenced | Founder + security reviewer |
| Visitor/gate feature | Excluded until guard and delivery policies are signed | Society committee |
| Restore approach | Fresh-volume restore and verified cutover | Technical operator + independent reviewer |
| Data-controller and processor roles | Document per society contract and DPDP review | Committee + advocate |

## People and calendar dependencies

Book a CA review, advocate review, committee pilot-scope/data-role meeting, and a CERT-In-empanelled security auditor quotation. Recruit UAT participants covering secretary, treasurer, residents and guard. Set the pilot date only after these people and the restore rehearsal are scheduled.

## Limitations

This is a planning proposal, not a legal opinion, external security certification, committee resolution, production runbook approval or authorisation to access live data, incur costs, send notifications, make payments, change repository visibility or rewrite Git history.
