# ClearBlock stakeholder dashboard experience blueprint

**Status:** Product and implementation specification; not a claim that every persona dashboard is already implemented.  
**Branch:** `strategy/global-product-benchmark`  
**North star:** Every stakeholder gets a purpose-built operating cockpit, not a generic dashboard with a different menu.

## Product standard

ClearBlock dashboards must compete with the strongest global property-management, community operations and enterprise workflow products on usefulness and craft. The differentiator is not decorative charts. It is the combination of:

1. A role-specific answer to “What needs my attention now?”
2. A small number of trustworthy measures with visible definitions and freshness.
3. One-tap movement from a signal to the exact source record and evidence.
4. Clear ownership, next action, due date and escalation path.
5. A calm, premium visual hierarchy that works on a phone at the point of work.
6. Consistent source truth across stakeholders, with role-appropriate visibility.
7. Honest empty, stale, incomplete, unavailable and error states. Missing data is never presented as a reassuring zero.

## Stakeholder map and dashboard contracts

The first group maps to roles already present in the application. The second group is a product roadmap: those personas must not be represented as implemented roles until identity, tenant scoping and permission policies are deliberately designed and tested.

### Current application roles

| Stakeholder | Current access identity | Dashboard job | Primary cockpit content |
|---|---|---|---|
| Chairperson / Board lead | `CHAIRMAN` | Govern the whole community and remove blockers | Society pulse; overdue committee decisions; approvals needing chair action; unresolved high-priority member issues; compliance deadlines; major asset risks; bank/reconciliation exceptions; decision-to-delivery progress; evidence gaps |
| Secretary / Society administrator | `SECRETARY` | Keep people, governance and statutory administration moving | Member service queue; meeting and minutes actions; notices; document verification; ownership changes awaiting evidence; compliance calendar; unresolved requests by age; communication delivery status where available |
| Treasurer / Finance lead | `TREASURER` | Protect financial accuracy and cash-control workflows | Bills raised; recorded collections; open/overdue receivables; approval queue; vouchers; unmatched bank statement lines; statement-period coverage; deposit liability register; reconciliation exceptions; receipt-to-member allocation status |
| Auditor / Independent reviewer | `AUDITOR` | Verify completeness, traceability and control operation without operating the process | Read-only evidence inbox; audit observations by severity and age; source-to-record traceability; bank period review status; document completeness; immutable audit-chain verification; export lineage and report period; unresolved control exceptions |
| Security / Gate operator | Derived `GATE` session role | Process arrivals safely, quickly and consistently across shifts | Waiting for resident response; approved arrivals ready to admit; people currently inside; arrivals today; long-waiting requests; recent denied entries; shift handover notes; connection/notification status; quick arrival entry; emergency instructions |
| Resident / Owner / Tenant / Family | `MEMBER` with verified flat relationship where applicable | Manage their home and get timely answers | Flat-specific gate alerts; approve/decline expected arrivals; own bills and receipts; own request status; notices and meeting information; household contacts where permitted; documents and profile; service history |

### Roadmap personas (not yet separate authenticated roles)

| Persona | Dashboard job | Required content before launch |
|---|---|---|
| Facility / Maintenance manager | Keep assets reliable and work orders moving | Work-order backlog by priority and ageing; SLA clock; technician assignment; preventive-maintenance due list; repeat faults; asset downtime; parts and vendor dependencies; safety permits; completion evidence |
| Housekeeping supervisor | Prove daily service coverage and resolve missed work | Shift/zone roster; attendance/coverage; cleaning checklist completion; missed rounds; consumable stock alerts; resident-reported cleanliness issues; photo/evidence capture; supervisor sign-off |
| Security supervisor / Estate manager | Manage multiple gates, guards and incidents | Shift coverage; guard attendance and handover; visitor flow; unresolved alerts; incident log; patrol/checkpoint completion; emergency readiness; gate device/network health; privacy-safe incident review |
| Vendor / Service partner | Fulfil assigned work with clear proof | Assigned jobs and due dates; site instructions; access window; quote/PO scope; work acceptance checklist; upload evidence; invoice status only where policy allows; no access to unrelated society/member data |
| Portfolio / Management-company executive | Compare communities without mixing their data | Per-community health with freshness; collections and ageing using common definitions; work-order ageing; compliance readiness; service levels; exception trends; portfolio filters; drill-through constrained to authorised society |
| Committee member (non-office bearer) | Follow decisions and assigned responsibilities | Meeting decisions; assigned actions; due dates; evidence of completion; notices; read-only dashboards explicitly permitted by committee policy |

## Role dashboard experience specification

### Shared shell, different workspaces

- Keep one design system, navigation language and interaction model.
- Change the information architecture, KPI hierarchy, default filters, action queue and quick actions by role.
- Every dashboard starts with role name, community, current date/time, selected period, data freshness and a short “today's focus”.
- Show a visible “My work” queue with owner, age, due date and next safe action.
- Every metric has a definition tooltip or linked methodology and a drill-down to its source register.
- Use progressive disclosure: decision-critical information first; detailed tables and diagnostics below.
- Mobile first: high-priority actions remain reachable one-handed; cards collapse cleanly; no critical action depends on hover.
- Accessibility: keyboard navigation, visible focus, semantic headings, colour-independent status labels, reduced motion, adequate contrast and readable Marathi/English text.
- Support light/dark themes without changing the meaning of warning, risk or success states.

### Chairperson cockpit

**Hero:** “Community at a glance” with a clear distinction between operational health and items requiring a board decision.

**Priority modules:**
- Decisions waiting for chair/board action.
- Committee actions overdue and due in the next 7/30 days.
- Member requests breaching their target age (only once service targets are defined).
- Compliance items due/overdue with evidence links.
- Asset and safety exceptions with owner and mitigation.
- Finance control exceptions as status/coverage signals; never imply audited financial health.
- Decision → assigned action → completion evidence timeline.

**Do not:** make the chairperson dashboard a wall of every register count. Do not infer “society health score” until its formula and source completeness are approved and validated.

### Secretary cockpit

**Hero:** “People and governance, under control”.

**Priority modules:**
- New, ageing and unresolved member requests.
- Meeting calendar, minutes awaiting review and action follow-through.
- Notices and member communications with delivery status only where a provider returns evidence.
- Ownership and occupancy records needing verification.
- Documents awaiting review and expiring records.
- Compliance calendar with accountable owner and supporting document.
- Flat/member record exceptions with safe next step.

**Do not:** treat an uploaded document as verified, or a sent notification as read.

### Treasurer cockpit

**Hero:** “Cash control and financial operations”.

**Priority modules:**
- Maintenance billed and receipts recorded for a selected financial period.
- Open and overdue bill balances with member-level drill-down governed by finance permissions.
- Pending approvals and vouchers.
- Bank statement import coverage, unmatched lines and independently reviewed periods.
- Member allocation status and receipt evidence.
- Advances and deposits shown separately from maintenance income.
- Exception queue: duplicate, amount mismatch, unallocated receipt, reversed receipt, missing statement period.

**Do not:** show trial balance, profit/loss, balance sheet, budget-versus-actual or statutory financial statements as authoritative until a complete, approved double-entry ledger, opening balances, accounting policies and professional review are in place. A payment recorded by office staff is not proof of a verified gateway transaction.

### Auditor cockpit

**Hero:** “Evidence, exceptions and independent assurance”.

**Priority modules:**
- New evidence available for review.
- Open audit observations by severity, age, owner and due date.
- Audit chain verification result and last verification time.
- Bank reconciliation periods awaiting independent review.
- Source event → transaction → allocation → bank evidence trace.
- Missing/duplicate/incomplete records with explicit limitation labels.
- Report catalogue with scope, filters, generation time, source period and export audit trail.

**Do not:** provide write actions that compromise independence. The auditor's role is read-only except for explicitly authorised audit observation workflows already permitted by policy.

### Security / Gate operator cockpit

**Hero:** “Gate control — fast, safe, shift-ready”.

**Above the fold on a phone:**
1. Waiting for resident approval.
2. Approved — ready to admit.
3. Currently inside.
4. One prominent “New arrival” action.
5. A compact live queue with the oldest waiting request first.

**Each arrival card:** visitor type, provider, person, flat, request time, elapsed wait, member response, visit reference and only the next valid action. Admit is enabled only after member approval; exit is enabled only after admission.

**Shift and safety modules:**
- Shift handover: unresolved visits and currently inside list.
- Long-wait alert and a clear escalation path (no invented automatic escalation).
- Notification state: delivered, failed, dry-run or in-app only, when known.
- Network/service status and approved manual emergency procedure.
- Quick guide in simple Marathi and English; never request or store a delivery OTP.

**Privacy:** hide phone numbers and unnecessary personal details from routine views; expose only the minimum needed to verify an arrival. Security must never see resident financial records, member ledgers, committee documents or unrelated personal data.

**Data sources already present:** `gate_visits`, `gate_visit_events`, `gate_operators`, active `flats`, member responses and notification outcomes. Current gate page already has counts for pending approval, approved-at-gate and admitted/inside, plus a live visit register and quick-entry form. This is a starting point, not yet the complete supervisor/shift dashboard described above.

### Resident cockpit

**Hero:** “Your home, sorted”.

**Priority modules:**
- Gate alerts needing a decision.
- My maintenance bill and payment/receipt history.
- My open requests and latest progress update.
- Important notices and upcoming meetings.
- My documents/profile and household contacts where allowed.
- Clear help route and service history.

**Privacy:** every query must remain flat/member scoped. A household member must not see another flat's requests, bills, gate alerts or contact details.

## Visual design direction

- Premium, editorial dashboard rather than a generic admin template: strong typography, generous spacing, restrained colour, deliberate hierarchy and high-quality data visualisation.
- Use a consistent grid and spacing scale; reserve bright status colours for actual exceptions.
- Use a role-specific accent treatment only as a subtle orientation cue, not as a substitute for semantic status.
- KPI cards must include label, value, period/scope, comparison where meaningful, source freshness and a clear click target.
- Prefer compact trend lines, distribution bars, ageing bands and timelines over decorative pie charts.
- Every chart needs a plain-language takeaway, date range, units, legend, accessible text equivalent and link to underlying records.
- Use skeletons only while loading; then show real data, a clear empty state, or an honest unavailable state.
- No fake sample values in production. Synthetic examples must be visibly labelled.
- Motion is purposeful and optional; honour `prefers-reduced-motion`.
- Keep critical security workflows usable on small Android devices, weak connections and quick shift handovers.

## Metric trust contract

Each metric definition must document:
- Name and business meaning.
- Source table(s) and fields.
- Exact filter, date basis and formula.
- Society/flat/role scope.
- Inclusion/exclusion rules and status mapping.
- Refresh timestamp and expected refresh interval.
- Known gaps, reconciliation status and owner.
- Drill-down destination.
- Permission required to view both the metric and its underlying records.

A dashboard must distinguish:
- **Zero:** source query completed and there are no qualifying records.
- **Unavailable:** source query failed or capability is not connected.
- **Incomplete:** records or period coverage are known to be partial.
- **Stale:** latest refresh is older than the documented freshness target.
- **Not configured:** required setup or source is absent.
- **Not applicable:** metric does not apply to this society or role.

## Implementation sequence

1. **Trust and access foundation:** metric dictionary, role/source matrix, flat/society scoping tests, freshness and empty-state conventions.
2. **Current role cockpit v1:** chairperson, secretary, treasurer, auditor, resident and security/gate dashboards using only existing source records and existing permissions.
3. **Operational roles:** facility manager, housekeeping supervisor and security supervisor only after dedicated identities, scoped permissions and accountable workflows are designed.
4. **Portfolio cockpit:** multi-society aggregation only after tenant isolation, comparable metric definitions and explicit portfolio access controls are independently tested.
5. **Report studio:** saved reports, parameterised filters, drill-through, exports, scheduling and lineage; no silent truncation.
6. **Intelligence layer:** recommendations and anomaly signals only after metric reliability, explainability and human review are demonstrated.

## Acceptance gates

- Every current authenticated role lands on the correct dashboard; no role can switch into a more privileged dashboard by changing a URL or client-side control.
- Security/Gate cannot read finance, member account or committee administration records.
- Resident views cannot cross flat boundaries.
- Committee role dashboards show only actions permitted by existing policy.
- Dashboard KPIs reconcile to their source registers for synthetic fixtures.
- Every displayed KPI can be traced to its definition and source rows.
- Missing data is not silently converted to zero.
- Stale, partial and failed data are visible and distinguishable.
- All primary actions work by keyboard and touch; mobile layouts have no horizontal page overflow.
- Charts remain understandable without colour and have text equivalents.
- Existing route, workflow and permission tests remain green.
- No production deployment, permission expansion, accounting policy, live payment, external notification or real-member-data change is included in this workstream without explicit approval.

## Current implementation reality

The repository currently has four administrative roles (`CHAIRMAN`, `SECRETARY`, `TREASURER`, `AUDITOR`), a flat-linked `MEMBER` role and a derived `GATE` role for assigned security operators. The administrative overview already queries bill, receipt, outstanding, overdue, deposit, approval, document, request, work-order, committee-action, asset-service, ownership and bank-statement signals. It renders a shared KPI set and role-specific launchpad links. The Gate desk is a separate route and already has its own operational workflow. This means the next implementation must evolve these existing entry points rather than invent a new permission system.

**Implementation increment on this strategy branch (not yet merged to `main`):** the administrative overview now selects distinct KPI cards and drill-down destinations for Chairperson, Secretary, Treasurer and Auditor, while preserving existing server-side route permissions. The dashboard heading is role-labelled. The Gate desk received a visual hierarchy refinement for its security-first arrival workflow. These changes are a first slice, not the finished premium dashboard suite; they have passed JavaScript syntax checks only, with automated tests and browser/device visual review still outstanding.

Facility, housekeeping, vendor and portfolio personas are roadmap requirements, not existing login roles. Do not expose their dashboards by adding a role label alone; each requires a reviewed identity, scope and permission design.

**Scope of this document:** product UX and engineering contract only. It does not claim the dashboard redesign, all role dashboards, report studio or portfolio features are implemented or independently tested.
