# ClearBlock Core-First Delivery Plan

**Reviewed:** 25 December 2026  
**Planning base:** `security/restore-atomic-integration` at `5845df2f40425fa11c091f8006235508ba226e4d`  
**Purpose:** Reorder delivery around complete, usable society workflows without weakening essential safeguards.

This plan supersedes the earlier delivery ordering for prioritisation. It does not replace the product roadmap, accounting decisions, release-readiness gates or the requirement for independent review of consequential changes.

## 1. Agreed delivery sequence

1. **Core functionality:** finish the highest-value resident, office and committee journeys; close gaps that prevent people completing everyday work.
2. **Integration and product completeness:** connect existing modules, remove duplicate entry and inconsistent status, and make each workflow traceable end to end.
3. **UX and reliability:** simplify common tasks, improve Marathi/English usability, mobile accessibility, error recovery and performance; validate with representative users.
4. **Comprehensive security hardening:** complete independent threat, privacy, role, export, retention and operational security reviews.
5. **Migration readiness:** source-to-target reconciliation, exception handling, sample-member confirmation, rollback rehearsal and signed cutover approval.
6. **Controlled production launch:** hosting, persistence, backup/restore proof, monitoring, UAT, professional review and explicit launch approval.

### Safeguards that remain continuous

The sequence does **not** mean security is postponed. Every feature must retain server-side authorization, least-privilege data scoping, safe handling of personal/financial information, auditability for consequential actions, transaction integrity and regression tests. No feature may weaken the current privacy, WAL, restore-path or backup safeguards.

PR #205's legacy-document privacy correction remains a protected integration item. It must not be dropped or treated as optional merely because comprehensive security hardening is scheduled later. No merge, production migration, restore against live data, external notification, payment or deployment is authorised by this plan.

## 2. Evidence-based core gap inventory

The inventory below is based on the current planning base's source and product documentation, not on the public static demo.

| Priority | Workflow / gap | Evidence and present boundary | Recommended treatment |
|---|---|---|---|
| P1 | Resident request history | The current resident workflow supports submission, assignment, one replaceable progress note, linked work orders and feedback after resolution. A chronological append-only member-safe timeline was implemented in closed, unmerged PR #196, but is absent from the current planning base. | Reconcile and reuse the existing implementation; do not rebuild or blindly merge the stale branch. Preserve member ownership scoping and safe-field allow-lists. |
| P1 | Add-as-you-go master data | The product roadmap explicitly says reusable master registers are not implemented across all dropdowns. Vendor and asset registers exist, but they do not provide a consistent shared pattern across expense heads, asset types, request categories, meeting types and document types. | Build a small reusable pattern and introduce it first for non-financial, low-risk lists. Keep stable codes, duplicate checks, active/inactive history, audit and server-side permission checks. |
| P1 | Resident profile and contact journey | Office user creation/activation exists. The inspected resident route set has no self-service profile/contact-management journey. | Define a safe profile view/edit journey. Contact changes must be verified before becoming login identifiers; record who changed what and when. |
| P2 | Society-wide search and directory | A society-wide directory/search is identified as a missing resident-platform capability in the product roadmap. Existing flat and office user registers are not a privacy-designed directory. | Define visible fields, opt-in/visibility rules and role scopes before implementation. Never expose personal phone/email by default. |
| P2 | Staff and operational roles | The current policy defines the five committee/member roles, with a special Gate-operator context. Helpdesk, facility operator and accountant are described as target roles, not fully implemented role identities. | Add only when the related workflows and least-privilege permission matrix are specified and tested. |
| P2 | Preventive maintenance and amenity booking | Preventive schedules and amenity/facility booking remain identified product gaps; existing work orders, assets and Gate are not substitutes for these complete journeys. | Scope each as a distinct workflow with ownership, conflict handling and member-safe status. |
| P2 | Notifications and communication preferences | A notification abstraction and dry-run controls exist, but live provider setup, consent, recipient controls, failure handling and delivery verification remain deployment/customer tasks. | Complete in-app preferences and delivery observability first. External sends and paid provider activation remain explicit-approval gates. |
| Gated | Accounting completeness | Operational billing, receipts, deposits, vouchers, budgets and matching workflows exist. The release-readiness document explicitly says this is not yet a complete double-entry accounting system or certified financial statements. Bank reconciliation and statement coverage also have material gaps. | Do not improvise accounting rules. Require documented decisions and CA validation before changing ledgers, balances, chart of accounts or statutory reports. |
| Gated | Migration and recovery | Migration tooling, encrypted backup and restore safeguards exist; controlled reconciliation and isolated restore evidence remain incomplete. | Keep detailed migration readiness after core workflow completion, but preserve current safeguards and do not touch real society data without explicit approval. |
| Later | AI Companion | Trust architecture and product concepts are documented; a production AI agent is not claimed as delivered. | Build only after deterministic workflows, scoped tools, evidence access and human-confirmation boundaries are stable. |

## 3. First implementation sequence

### C1.2 — Reconcile the resident request timeline

Reuse the work already present in PR #196. Its current branch is materially divergent from the present integration base (35 commits ahead and 113 behind at the last comparison), so no blind merge, rebase or cherry-pick is acceptable.

Required reconciliation:
- Compare the full request-timeline diff against the current base file by file.
- Preserve the current v47 privacy correction and PR #205's rule that unknown historical document relationships remain unknown.
- Preserve restore path confinement, WAL recovery and bounded document extraction.
- Verify that request state changes and timeline events commit or roll back together.
- Keep resident reads scoped through the authenticated request owner and expose only explicitly member-safe event fields.
- Test legacy requests without fabricated history, repeated updates, reassignment, linked work-order transitions, rollback, cross-resident IDOR and auditor denial.
- Run fresh push and pull-request CI on the exact resulting head. Historical green CI is not evidence for a new head.

### C1.3 — Deliver the first reusable master-data pattern

After C1.2 is reconciled, implement one narrow, non-financial master-data use case first (prefer request categories or meeting types). Validate the pattern before expanding it to other registers. Do not introduce arbitrary browser-supplied values or change accounting classifications as part of this step.

### C1.4 — Resident profile and contact journey

Define and test verified contact updates, profile-field ownership, office correction workflow, audit events and login-identifier change handling before implementation.

## 4. Definition of done for core features

A core feature is complete only when:
- A resident or authorised officer can finish the full intended journey without manual database intervention.
- Empty, first-use, invalid-input, duplicate, retry and recovery states are understandable.
- Server-side permissions and record ownership are enforced on every read and write.
- Personal or internal-only fields are not exposed through pages, exports or identifiers.
- Multi-row changes are transactionally consistent; failed operations leave no partial or phantom records.
- Sensitive actions are auditable without copying unnecessary personal data into logs.
- Automated positive and negative tests pass on the exact commit.
- Mobile and desktop behaviour is checked; real-user acceptance is recorded before a pilot.

## 5. Release boundaries

- A feature-complete codebase is not automatically pilot-ready or production-ready.
- Public demo data must remain synthetic.
- No real-member-data migration, destructive operation, live restore, payment, external notification, paid infrastructure activation or production deployment without explicit approval.
- Finance and statutory outputs require the appropriate society decisions and professional validation.
- Independent review and exact-head CI remain mandatory for consequential security/integration work.

## 6. Progress record

- **C1.1 — Evidence-based gap inventory:** completed in this planning document.
- **C1.2 — Resident request timeline reconciliation:** next; not started on this branch.
- **C1.3 — Reusable master-data pattern:** pending.
- **C1.4 — Resident profile/contact journey:** pending.

The plan is intentionally evidence-led. Status changes only when the relevant code, tests, review or acceptance evidence exists.
