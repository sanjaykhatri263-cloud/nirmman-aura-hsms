import { addDays, fyOf, istDate } from './dates.js';
import { many, one } from './db.js';
import { dataTrustFindings } from './data-trust.js';
import { badge, card, fmtDate, html, inr, table } from './html.js';
import { render, requireUser } from './pages/common.js';

/**
 * Read-only society intelligence radar.
 * Signals are transparent rules over recorded data, not predictions or proof of wrongdoing.
 */
function intelligencePage(r) {
  requireUser(r, 'admin.view');
  const { db, rules } = r.c;
  const today = istDate();
  const horizon = addDays(today, 30);
  const fy = fyOf(today, rules.fy_start_month ?? 4);
  const fyStart = Number(fy.slice(0, 4));
  const from = `${fyStart}-${String(rules.fy_start_month ?? 4).padStart(2, '0')}-01`;
  const to = addDays(`${fyStart + 1}-${String(rules.fy_start_month ?? 4).padStart(2, '0')}-01`, -1);

  const overdueActions = many(db, "SELECT id, title, due_on, status FROM committee_actions WHERE status IN ('OPEN','IN_PROGRESS') AND due_on IS NOT NULL AND due_on < ? ORDER BY due_on LIMIT 100", today);
  const overdueWork = many(db, "SELECT id, title, due_on, status FROM work_orders WHERE status IN ('OPEN','IN_PROGRESS') AND due_on IS NOT NULL AND due_on < ? ORDER BY due_on LIMIT 100", today);
  const serviceDue = many(db, "SELECT id, name, next_service_on, status FROM assets WHERE status != 'RETIRED' AND next_service_on IS NOT NULL AND next_service_on <= ? ORDER BY next_service_on LIMIT 100", today);
  const warrantySoon = many(db, "SELECT id, name, warranty_until FROM assets WHERE status != 'RETIRED' AND warranty_until >= ? AND warranty_until <= ? ORDER BY warranty_until LIMIT 100", today, horizon);
  const complianceDue = many(db, "SELECT id, title, due_on, status FROM compliance_items WHERE status = 'OPEN' AND due_on < ? ORDER BY due_on LIMIT 100", today);
  const pendingApprovals = one(db, "SELECT COUNT(*) AS n FROM approvals WHERE status = 'PENDING'").n;
  const agedBankLines = one(db, "SELECT COUNT(*) AS n FROM bank_statement_lines WHERE match_type IS NULL AND transaction_on <= date(?, '-3 day')", today).n;
  const openObservations = many(db, "SELECT id, reference_no, title, severity, due_on, status FROM audit_observations WHERE status NOT IN ('CLOSED','REJECTED') ORDER BY CASE severity WHEN 'CRITICAL' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END, due_on LIMIT 100");
  const agedRequests = one(db, "SELECT COUNT(*) AS n FROM member_requests WHERE status = 'OPEN' AND date(created_at) <= date(?, '-7 day')", today).n;
  const unscheduledAssets = one(db, "SELECT COUNT(*) AS n FROM assets WHERE status != 'RETIRED' AND next_service_on IS NULL").n;
  const assetsWithoutHistory = one(db, "SELECT COUNT(*) AS n FROM assets a WHERE a.status!='RETIRED' AND NOT EXISTS (SELECT 1 FROM asset_service_events e WHERE e.asset_id=a.id)").n;
  const expiringContracts = many(db, "SELECT id,contract_no,title,end_on,notice_days FROM service_contracts WHERE status='ACTIVE' AND end_on>=? AND end_on<=? ORDER BY end_on LIMIT 100", today, addDays(today,60));
  const expiredContracts = many(db, "SELECT id,contract_no,title,end_on FROM service_contracts WHERE status='ACTIVE' AND end_on<? ORDER BY end_on LIMIT 100", today);
  const overdueContractObligations = many(db, "SELECT o.id,o.title,o.due_on,c.contract_no,c.title contract_title FROM contract_obligations o JOIN service_contracts c ON c.id=o.contract_id WHERE o.status IN ('OPEN','IN_PROGRESS') AND o.due_on<? ORDER BY o.due_on LIMIT 100", today);
  const meetingsWithoutQuorum = one(db, 'SELECT COUNT(*) AS n FROM committee_meetings WHERE quorum_required IS NULL').n;
  const openAgendaItems = many(db, "SELECT g.id,g.title,m.title meeting_title,m.meeting_on FROM meeting_agenda_items g JOIN committee_meetings m ON m.id=g.meeting_id WHERE g.status='OPEN' ORDER BY m.meeting_on DESC,g.item_no LIMIT 100");
  const unreviewedClosePeriods = one(db,"SELECT COUNT(*) AS n FROM financial_close_periods WHERE status!='REVIEWED'").n;
  const budgetOverruns = many(db, `SELECT b.category, c.label, b.budget_paise, COALESCE(v.actual,0) AS actual
    FROM expense_budgets b LEFT JOIN expense_categories c ON c.code = b.category
    LEFT JOIN (SELECT expense_category, SUM(gross_paise) AS actual FROM vouchers WHERE paid_on >= ? AND paid_on <= ? GROUP BY expense_category) v
      ON v.expense_category = b.category
    WHERE b.financial_year = ? AND COALESCE(v.actual,0) > b.budget_paise ORDER BY (COALESCE(v.actual,0)-b.budget_paise) DESC LIMIT 50`, from, to, fy);

  const signals = [];
  const add = (level, domain, title, detail, count, href) => {
    if (count > 0) signals.push({ level, domain, title, detail, count, href });
  };

  // Bring cross-register integrity checks into the same prioritised command view.
  // The Data Trust module remains the source of truth for its rules and explanations.
  const dataTrust = dataTrustFindings(db, today);
  for (const finding of dataTrust) {
    const level = finding.severity === 'HIGH' ? 'HIGH' : finding.severity === 'REVIEW' ? 'ATTENTION' : 'INFO';
    add(level, 'Data integrity', finding.title,
      finding.detail + ' · ' + finding.code + '. Verify against the original source register before changing anything.',
      finding.count, finding.href);
  }
  add('CRITICAL', 'Audit & assurance', 'Critical audit observations remain open', 'Review the finding, owner, management response and evidence before closure.', openObservations.filter(x => x.severity === 'CRITICAL').length, '/admin/assurance');
  add('HIGH', 'Compliance', 'Compliance items are past their due date', 'Check applicability, filing status and supporting evidence with the responsible professional.', complianceDue.length, '/admin/compliance');
  add('HIGH', 'Facilities', 'Preventive maintenance is due or overdue', 'Review the asset, AMC provider and service report; update the next service date after work.', serviceDue.length, '/admin/assets');
  add('HIGH', 'Governance', 'Committee actions are overdue', 'Confirm the owner, revised target date and evidence of completion.', overdueActions.length, '/admin/actions');
  add('HIGH', 'Operations', 'Work orders are overdue', 'Escalate with the assigned officer and vendor; record the service outcome.', overdueWork.length, '/admin/work-orders');
  add('HIGH', 'Finance', 'Expense categories exceed approved budgets', 'Compare invoices, approvals and coding before treating the variance as final.', budgetOverruns.length, '/admin/finance');
  add('ATTENTION', 'Approvals', 'Approvals are waiting for a second officer', 'The requester must not approve their own request.', pendingApprovals, '/admin/approvals');
  add('HIGH', 'Finance controls', 'Bank statement lines remain unmatched for over three days', 'Compare the statement reference, amount, receipt or approved voucher. Do not force a match when evidence differs.', agedBankLines, '/admin/bank-reconciliation');
  add('ATTENTION', 'Member services', 'Member requests are open for more than seven days', 'Review ageing requests and assign a clear next action.', agedRequests, '/admin/requests');
  add('ATTENTION', 'Audit & assurance', 'High-severity audit observations remain open', 'Confirm management response, corrective action and independent verification.', openObservations.filter(x => x.severity === 'HIGH').length, '/admin/assurance');
  add('ATTENTION', 'Facilities', 'Active assets have no next service date', 'Add the maintenance interval or next due date to avoid a blind spot.', unscheduledAssets, '/admin/assets');
  add('ATTENTION', 'Asset lifecycle', 'Active assets have no recorded service history', 'Build an evidence-backed baseline by recording completed inspections and maintenance visits.', assetsWithoutHistory, '/admin/asset-lifecycle');
  add('HIGH', 'Contract continuity', 'Active contracts have passed their recorded end date', 'Verify whether the agreement was extended, replaced or terminated; update status only against documentary evidence.', expiredContracts.length, '/admin/contracts');
  add('HIGH', 'Contract performance', 'Contract obligations are overdue', 'Contact the accountable officer, review vendor delivery and attach service evidence or a documented waiver.', overdueContractObligations.length, '/admin/contracts');
  add('ATTENTION', 'Contract renewal', 'Contracts enter their 60-day renewal window', 'Review notice clauses, performance history, budget and procurement lead time before the recorded notice deadline.', expiringContracts.length, '/admin/contracts');
  add('ATTENTION', 'Governance', 'Meetings have no recorded quorum threshold', 'Enter the threshold from the applicable approved rules and record its source reference; the system does not infer statutory quorum.', meetingsWithoutQuorum, '/admin/governance');
  add('ATTENTION', 'Governance', 'Agenda items remain open', 'Record discussion outcomes, defer items transparently or convert decisions into linked follow-up actions.', openAgendaItems.length, '/admin/governance');
  add('ATTENTION', 'Annual close', 'Financial years await independent close review', 'Complete the evidence checklist, clear automated exceptions, prepare a hash-verified snapshot and obtain an independent reviewer decision.', unreviewedClosePeriods, '/admin/financial-close');
  add('INFO', 'Asset lifecycle', 'Warranties expire within 30 days', 'Review renewal options and schedule vendor inspection before expiry.', warrantySoon.length, '/admin/assets');

  const priority = { CRITICAL: 0, HIGH: 1, ATTENTION: 2, INFO: 3 };
  signals.sort((a, b) => priority[a.level] - priority[b.level] || b.count - a.count);
  const openSignalCount = signals.filter(x => x.level !== 'INFO').length;
  const dataTrustCount = dataTrust.reduce((n, x) => n + x.count, 0);
  const dataTrustHigh = dataTrust.filter(x => x.severity === 'HIGH').reduce((n, x) => n + x.count, 0);
  const criticalCount = signals.filter(x => x.level === 'CRITICAL').reduce((n, x) => n + x.count, 0);
  const detailRows = [
    ...overdueActions.map(x => ['Governance', x.title, fmtDate(x.due_on), badge('Overdue', 'bad'), html`<a href="/admin/actions">Open tracker ↗</a>`]),
    ...overdueWork.map(x => ['Work order', x.title, fmtDate(x.due_on), badge('Overdue', 'bad'), html`<a href="/admin/work-orders">Open work orders ↗</a>`]),
    ...serviceDue.map(x => ['Asset service', x.name, fmtDate(x.next_service_on), badge('Due', 'warn'), html`<a href="/admin/assets">Open assets ↗</a>`]),
    ...complianceDue.map(x => ['Compliance', x.title, fmtDate(x.due_on), badge('Past due', 'bad'), html`<a href="/admin/compliance">Open calendar ↗</a>`]),
    ...openObservations.filter(x => ['CRITICAL','HIGH'].includes(x.severity)).map(x => ['Audit', `${x.reference_no} · ${x.title}`, x.due_on ? fmtDate(x.due_on) : 'No due date', badge(x.severity, x.severity === 'CRITICAL' ? 'bad' : 'warn'), html`<a href="/admin/assurance/${x.id}">Review finding ↗</a>`]),
    ...expiredContracts.map(x => ['Contract expiry', `${x.contract_no} · ${x.title}`, fmtDate(x.end_on), badge('Past end date','bad'), html`<a href="/admin/contracts">Review contract ↗</a>`]),
    ...overdueContractObligations.map(x => ['Contract obligation', `${x.contract_no} · ${x.title}`, fmtDate(x.due_on), badge('Overdue','bad'), html`<a href="/admin/contracts">Review obligation ↗</a>`]),
    ...openAgendaItems.map(x => ['Agenda item', `${x.meeting_title} · ${x.title}`, fmtDate(x.meeting_on), badge('Open','warn'), html`<a href="/admin/governance">Review agenda ↗</a>`]),
  ].slice(0, 100);

  render(r, {
    title: 'Society intelligence',
    body: html`
      <header class="page-heading">
        <p class="eyebrow">AURA INTELLIGENCE · LIVE FROM RECORDED REGISTERS</p>
        <h1>Society Intelligence Radar</h1>
        <p><a href="/admin/control-room">Open Executive Control Room ↗</a></p>
        <p class="muted">One cross-functional view of what needs attention across finance, governance, compliance, facilities, audit and member services.</p>
      </header>
      <section class="grid-cards" aria-label="Intelligence summary">
        ${card('Priority signals', String(openSignalCount), 'Non-informational control signals', openSignalCount ? 'warn' : 'good')}
        ${card('Critical findings', String(criticalCount), 'Open critical audit observations', criticalCount ? 'bad' : 'good')}
        ${card('Approvals waiting', String(pendingApprovals), 'Second-officer decision required', pendingApprovals ? 'warn' : 'good')}
        ${card('Budget overruns', String(budgetOverruns.length), `Approved categories · ${fy}`, budgetOverruns.length ? 'bad' : 'good')}
        ${card('Data integrity flags', String(dataTrustCount), `${dataTrustHigh} high priority · verify source records`, dataTrustHigh ? 'bad' : dataTrustCount ? 'warn' : 'good')}
      </section>
      <section class="panel">
        <h2>Priority signals</h2>
        <p class="muted">Signals are generated from explicit rules and current records. They are prompts for human review, not findings of misconduct or legal non-compliance. Cross-register Data Trust checks are included below; open the linked source register to review details and, where appropriate, create an accountable assurance action.</p>
        ${signals.length ? html`<div class="signal-grid">${signals.map(s => html`
          <article class="signal-card signal-${s.level.toLowerCase()}">
            <div class="signal-top"><span class="signal-domain">${s.domain}</span>${badge(s.level, s.level === 'CRITICAL' || s.level === 'HIGH' ? 'bad' : s.level === 'ATTENTION' ? 'warn' : 'muted')}</div>
            <div class="signal-count">${s.count}</div>
            <h3>${s.title}</h3>
            <p>${s.detail}</p>
            <a class="signal-link" href="${s.href}">Review source records <span aria-hidden="true">↗</span></a>
          </article>`)}</div>` : html`<p class="empty-state">No active signals were found by the current rule set. This is not a certification that all records are complete.</p>`}
      </section>
      <section class="panel">
        <h2>Evidence-linked exception register</h2>
        <p class="muted">The table links each exception back to its authoritative register. Resolve the source record there; this radar is read-only.</p>
        ${table([{label:'Area'},{label:'Record'},{label:'Due date'},{label:'Signal'},{label:'Source'}], detailRows, {empty:'No overdue or high-priority records matched these rules.'})}
      </section>
      <section class="panel">
        <h2>Data quality & early warning</h2>
        <div class="signal-grid">
          <article class="signal-card"><span class="signal-domain">ASSET REGISTER</span><div class="signal-count">${unscheduledAssets}</div><h3>Assets without service dates</h3><p>Missing schedules reduce preventive-maintenance visibility.</p><a href="/admin/assets">Improve asset records ↗</a></article>
          <article class="signal-card"><span class="signal-domain">SERVICE HISTORY</span><div class="signal-count">${assetsWithoutHistory}</div><h3>Assets with no recorded service history</h3><p>Historical records improve lifecycle visibility and maintenance planning.</p><a href="/admin/asset-lifecycle">Open lifecycle intelligence ↗</a></article>
          <article class="signal-card"><span class="signal-domain">WARRANTY RADAR</span><div class="signal-count">${warrantySoon.length}</div><h3>Warranties expiring soon</h3><p>Thirty-day forward look from ${fmtDate(today)}.</p><a href="/admin/assets">Review warranties ↗</a></article>
          <article class="signal-card"><span class="signal-domain">MEMBER EXPERIENCE</span><div class="signal-count">${agedRequests}</div><h3>Ageing service requests</h3><p>Open requests older than seven calendar days.</p><a href="/admin/requests">Clear the service queue ↗</a></article>
        </div>
      </section>
      <p class="muted">Data scope: records currently entered in this system only. Missing, unrecorded or unreconciled transactions cannot be detected. Budget variance uses voucher entries, not bank reconciliation. Rule thresholds should be reviewed by the committee and its CA / advocate.</p>
    `,
  });
}

export function adminIntelligenceRoutes(router) {
  router.get('/admin/intelligence', intelligencePage);
}
