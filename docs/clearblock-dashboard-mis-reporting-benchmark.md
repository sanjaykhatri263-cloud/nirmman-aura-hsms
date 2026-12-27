# ClearBlock world-class dashboard, MIS and reporting benchmark

**Status:** Product benchmark and acceptance specification · **Date:** 27 December 2026  
**Ambition:** Benchmark against the best global property, community-association, ERP, finance and analytics products. India is the first proving ground, not the ceiling.

## 1. Product standard

ClearBlock dashboards must be decision workspaces, not collections of decorative cards. A user should be able to answer: **What changed? What needs attention? Why? Who owns it? What happens next? Can I trust the number?**

Every headline number must drill down to the underlying authorised records and evidence. Every report must state its period, scope, filters, last refreshed time, data completeness and known limitations. No fabricated totals, unexplained AI summaries or report-only numbers that cannot be reconciled to source records.

## 2. Dashboard and MIS benchmark scorecard

Add **Dashboard, MIS and reporting quality (12%)** as a separately scored global benchmark dimension. Evaluate the same workflows in AppFolio, Buildium, Yardi, MRI, Vantaca, CINC Systems, Condo Control, BuildingLink, TownSq, ADDA, MyGate, NoBrokerHood, ApnaComplex and ClearBlock. Product editions and availability vary; all competitor results remain NOT TESTED until evidenced.

Score 0–5 using the existing benchmark rubric. Assess:
- decision usefulness and role relevance;
- accuracy, lineage and reconciliation;
- drill-down depth and speed;
- filters, comparisons and segmentation;
- exception and risk visibility;
- scheduled / saved / exportable reports;
- portfolio and multi-community consolidation;
- accessibility, mobile readability and performance;
- permissions, privacy and auditability;
- freshness, completeness and transparent caveats.

## 3. Role-based dashboard experiences

| Persona | First-screen questions | Required experience |
|---|---|---|
| Chairperson / board | What needs a decision? What is overdue? What risks need escalation? | Decision queue, approvals, resolutions, finance snapshot, service trends and evidence-backed exceptions |
| Treasurer / finance lead | What was billed, collected, outstanding, spent and reconciled? | Collection funnel, ageing, cash/bank position when ledger-backed, voucher approvals, unmatched lines, close readiness |
| Secretary / administrator | What work is due, delayed or waiting for a person? | Member changes, notices, meetings, statutory-calendar verification, service queue, document and task status |
| Property / facility manager | Which assets, complaints, vendors and preventive jobs need attention? | SLA ageing, repeat complaints, work-order backlog, asset downtime, inspections and vendor performance |
| Security supervisor | What is happening at the gate now? What exceptions remain open? | Live shift view, expected visitors, pending approvals, active visits, incidents and handover |
| Resident / owner | What do I need to know or do? | Personal dues and receipts, requests, notices, approvals, visitor alerts and next actions |
| Auditor / reviewer | Which totals and controls can I verify? | Read-only evidence index, source-to-report lineage, approval trail, reconciliations, exceptions and export history |
| Portfolio / management company | Which communities need attention and why? | Cross-community comparable KPIs, risk ranking with transparent basis, trend and drill-through respecting tenant boundaries |

Dashboards must not expose another flat, resident, society or portfolio's restricted data. A portfolio aggregate must be permissioned separately from underlying record access.

## 4. Core MIS catalogue

### A. Finance and collections
- Monthly billing register by charge head, period, flat and status.
- Collection register by receipt date, mode, purpose and reference.
- Outstanding and ageing: current, 1–30, 31–90 and 90+ days.
- Flat/member ledger statement with bill, receipt, allocation, advance and deposit shown separately.
- Collection efficiency with denominator and period definition shown.
- Advances and unapplied receipts ageing.
- Deposit register by kind, status, refund due and supporting evidence.
- Vendor invoice and voucher register: submitted, verified, pending approval, approved, paid and rejected.
- TDS register and quarter summary with CA-verification warning until policy validated.
- Bank statement coverage, unmatched credits/debits, duplicate imports, period arithmetic and independent review status.
- Budget vs actual and fund-wise position only when approved budget, chart of accounts and posting ledger exist.
- Trial balance, income/expense, balance sheet and cash flow only after complete ledger, approved mappings and reconciliation gates exist.

### B. Governance and committee
- Pending approvals by age, amount band and approver.
- Meeting calendar, notice, quorum, agenda and minutes completeness.
- Resolution register: owner, due date, status, evidence and overdue age.
- Conflict declarations and procurement decision trail.
- Committee task and decision-to-delivery dashboard.

### C. Maintenance, assets and vendors
- Complaints by category, priority, location, age and status.
- First response and resolution time, with paused/waiting time definition.
- SLA compliance and repeat complaint rate.
- Work orders by trade, vendor, cost, due date and closure evidence.
- Preventive maintenance due/overdue.
- Asset register: age, warranty, service history, downtime and replacement horizon.
- Vendor performance: response, completion, rework, quote variance and invoice ageing.

### D. Security and community operations
- Visitor volume and approval/admit/exit funnel.
- Pending visitor approvals and active visits.
- Delivery/contractor logs with purpose-limited visibility.
- Incidents, escalations and shift handover.
- Gate device/offline queue health only when instrumentation exists.

### E. Compliance, documents and assurance
- Obligations by applicability state: verified, partly verified, unverified, not applicable—with source, effective date and reviewer.
- Upcoming tasks only when date and applicability are verified; uncertain obligations must show “Verify date & applicability”.
- Document expiry, missing evidence, review status and access scope.
- Backup age, last verified restore drill and outstanding resilience actions.
- Audit observations, evidence requests and closure trail.

### F. Resident experience
- Requests by status and ageing.
- Notice delivery/read status where channel evidence exists.
- Resident feedback and satisfaction with response rate and sampling caveats.
- Common questions and self-service completion only from measured product events.

## 5. Reporting builder — required capabilities

- Saved report definitions with name, owner, scope, columns, filters, sort, grouping and schedule.
- Plain-language report request may draft a report definition; user previews and confirms before saving or sharing.
- Date presets and custom ranges; financial-year and calendar-year modes clearly distinguished.
- Filters by society, wing, flat, member, vendor, charge head, status, category, approver, bank account and jurisdiction where authorised.
- Grouping, subtotals, grand totals and comparison periods.
- Drill-through from aggregate to detail to source record and evidence, with permission checks at every step.
- CSV and print/PDF export with stable headings, currency/date formats, totals and generated-at metadata.
- Excel-safe CSV output and formula-injection protection.
- Report templates, version history, owner, last run, run status and failure reason.
- Scheduled delivery only after explicit channel, recipient, consent, permission and cost configuration. No external notifications by default.
- API/export schemas documented for customer-owned BI tools.
- Large reports run asynchronously with progress, cancellation, retry and expiry; avoid blocking the web request.
- No silent truncation. Show row limits, omitted rows and filters when applicable.
- Data minimisation: mask personal/bank identifiers unless the role and task require them.
- Export actions audited; report access cannot widen source-record permissions.

## 6. Dashboard design and interaction standards

- Put the user's top three decisions/actions first, not a wall of KPIs.
- Each KPI shows value, period, scope, comparison basis, freshness and a plain-language definition.
- Show trend and context, not just red/green status; never use colour as the only signal.
- Every chart has a useful table/list alternative and accessible labels.
- Filters persist visibly and can be reset; drill-down preserves the filter context.
- Distinguish zero from missing, not applicable, delayed and incomplete data.
- Explain how each number is calculated and which records are included/excluded.
- Highlight exceptions and next owner/action; allow users to move from insight into the authorised workflow.
- Provide mobile-first summaries with deeper analysis on demand; no dense desktop chart squeezed onto a phone.
- Support Marathi and English labels without truncation; currency, dates, decimals and time zones follow configured locale.
- Performance target: common role dashboard first meaningful content under 2 seconds at p75 on agreed representative hardware/network; heavy reports show progress and do not freeze core operations. Measure rather than claim.

## 7. Trust, freshness and lineage contract

Every metric/report must expose:
1. **Definition:** formula, numerator/denominator, inclusion/exclusion rules.
2. **Scope:** community, role, filters and date/period basis.
3. **Freshness:** data-through timestamp and refresh time.
4. **Completeness:** source tables/accounts/periods included and known gaps.
5. **Lineage:** drill-through to source records, approvals and evidence.
6. **Reconciliation:** tie-out to authoritative register or ledger where available.
7. **Limitations:** unverified policy, partial migration, missing accounts or unavailable instrumentation.
8. **Authority:** whether it is an operational indicator, reviewed control report, or CA/auditor-approved statement.

Do not call operational billing/receipt summaries audited financial statements. Do not present a cash/bank balance from receipt totals. Do not produce budget-vs-actual, trial balance or statutory reports until their source-of-truth and approval gates exist.

## 8. Acceptance bake-off scenarios

- EX-01 Chairperson finds the five most important overdue decisions and opens the source resolution.
- EX-02 Treasurer compares this month with the prior month and explains the collection-efficiency denominator.
- EX-03 Treasurer drills from total collection to receipt to allocation to member statement.
- EX-04 Finance reviewer sees all bank accounts, missing statement periods, unmatched lines and review status without false “reconciled” labels.
- EX-05 Administrator filters complaints by age/category/vendor and assigns the oldest unresolved item.
- EX-06 Facility manager identifies repeat faults and overdue preventive maintenance for an asset.
- EX-07 Auditor traces a report amount to source rows, approvals and attached evidence.
- EX-08 Resident sees only own-flat dues, receipts and request status on a low-end phone.
- EX-09 Portfolio manager compares communities while being unable to open unauthorised member records.
- EX-10 User saves a report, reruns it with another period and can see the changed filters and run timestamp.
- EX-11 CSV export opens safely in spreadsheet software; formulas cannot execute from untrusted text.
- EX-12 A missing or stale source is labelled incomplete, never converted into a false zero or green success.
- EX-13 A scheduled report respects recipient permissions, consent, quiet hours and delivery cost gates.
- EX-14 A large report runs asynchronously, can be cancelled/retried and reports partial/failure states clearly.
- EX-15 Marathi/English labels, date/currency formatting, keyboard navigation and screen-reader alternatives are usable.

Record taps/clicks, time, filters, row counts, export fidelity, errors, performance, user training, accessibility and evidence. Run the same tasks on competitor editions and ClearBlock.

## 9. Initial ClearBlock reporting delivery order

1. **Truth layer:** metric dictionary, source lineage, freshness and completeness definitions.
2. **Role dashboards:** chairperson, treasurer, administrator, facility manager, security, resident and auditor.
3. **Operational MIS:** existing source-backed billing, collection, ageing, approvals, service and gate registers.
4. **Report builder:** saved filters, grouping, drill-down, safe CSV/PDF and audit trail.
5. **Finance statements:** only after approved general ledger, chart of accounts, period close and CA review.
6. **Portfolio intelligence:** cross-community comparisons with strict tenant isolation.
7. **Predictive/AI insights:** only after reliable historical data, evaluated models, explainability and human confirmation.

## 10. Current-state honesty

The repository currently has operational finance, bank reconciliation, governance, maintenance, gate and audit workflows and several output/reporting foundations. This specification does **not** assert that the complete role-based dashboard suite, configurable report builder, metric lineage layer, scheduled reports or global portfolio analytics are implemented. It is a benchmark and acceptance target, not a completion claim.
