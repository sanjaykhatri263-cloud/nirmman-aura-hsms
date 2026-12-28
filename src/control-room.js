import { verifyAuditChain } from './audit.js';
import { addDays, istDate } from './dates.js';
import { many, one } from './db.js';
import { badge, card, html, inr, table } from './html.js';
import { render, requireUser } from './pages/common.js';

/**
 * Read-only executive control room. These are reconciliation prompts, not audit certification.
 * Every figure is calculated from current records and deliberately distinguishes missing data
 * from a clean result. No source record is changed by opening this page.
 */
function controlRoomPage(r) {
  requireUser(r, 'admin.view');
  const { db } = r.c;
  const today = istDate();
  const contractCount = one(db, 'SELECT COUNT(*) AS n FROM service_contracts').n;
  const expiredContracts = one(db, "SELECT COUNT(*) AS n FROM service_contracts WHERE status='ACTIVE' AND end_on<?", today).n;
  const expiringContracts = one(db, "SELECT COUNT(*) AS n FROM service_contracts WHERE status='ACTIVE' AND end_on>=? AND end_on<=?", today, addDays(today,60)).n;
  const overdueContractObligations = one(db, "SELECT COUNT(*) AS n FROM contract_obligations WHERE status IN ('OPEN','IN_PROGRESS') AND due_on<?", today).n;
  const meetingCount = one(db,'SELECT COUNT(*) AS n FROM committee_meetings').n;
  const meetingsWithoutQuorum = one(db,'SELECT COUNT(*) AS n FROM committee_meetings WHERE quorum_required IS NULL').n;
  const openAgendaItems = one(db,"SELECT COUNT(*) AS n FROM meeting_agenda_items WHERE status='OPEN'").n;
  const closePeriodCount = one(db,'SELECT COUNT(*) AS n FROM financial_close_periods').n;
  const unreviewedClosePeriods = one(db,"SELECT COUNT(*) AS n FROM financial_close_periods WHERE status!='REVIEWED'").n;

  const payments = one(db, `SELECT COUNT(*) AS n, COALESCE(SUM(amount_paise),0) AS gross,
    COALESCE(SUM(unallocated_paise),0) AS unallocated
    FROM payments WHERE status = 'CLEARED'`);
  const allocationDrift = many(db, `SELECT p.id, p.receipt_no, p.amount_paise, p.unallocated_paise,
    COALESCE(SUM(a.amount_paise),0) AS allocated
    FROM payments p LEFT JOIN allocations a ON a.payment_id = p.id
    WHERE p.status = 'CLEARED'
    GROUP BY p.id
    HAVING p.amount_paise != p.unallocated_paise + COALESCE(SUM(a.amount_paise),0)
    ORDER BY p.received_on DESC LIMIT 100`);

  const billDrift = many(db, `SELECT b.id, b.bill_no, b.total_paise, b.paid_paise,
    COALESCE(SUM(a.amount_paise),0) AS allocated
    FROM bills b LEFT JOIN allocations a ON a.bill_id = b.id
    WHERE b.status != 'VOID'
    GROUP BY b.id
    HAVING b.paid_paise != COALESCE(SUM(a.amount_paise),0)
    ORDER BY b.issued_on DESC LIMIT 100`);

  const voucherStatus = one(db, `SELECT
    COALESCE(SUM(CASE WHEN status='PENDING_APPROVAL' THEN 1 ELSE 0 END),0) AS pending,
    COALESCE(SUM(CASE WHEN status='APPROVED' THEN 1 ELSE 0 END),0) AS approved,
    COALESCE(SUM(CASE WHEN status='REJECTED' THEN 1 ELSE 0 END),0) AS rejected,
    COALESCE(SUM(CASE WHEN status='APPROVED' THEN gross_paise ELSE 0 END),0) AS approved_gross
    FROM vouchers`);
  const unmatched = one(db, `SELECT COUNT(*) AS n,
    COALESCE(SUM(debit_paise),0) AS debits, COALESCE(SUM(credit_paise),0) AS credits
    FROM bank_statement_lines WHERE match_type IS NULL`);
  const bankRows = one(db, 'SELECT COUNT(*) AS n FROM bank_statement_lines').n;
  const bankBatches = one(db, 'SELECT COUNT(*) AS n FROM bank_statement_batches').n;
  const vendorGaps = one(db, `SELECT COUNT(*) AS n FROM vouchers v
    WHERE NOT EXISTS (SELECT 1 FROM vendors x WHERE lower(trim(x.name)) = lower(trim(v.vendor_name)))`).n;
  const unscheduledAssets = one(db, `SELECT COUNT(*) AS n FROM assets
    WHERE status != 'RETIRED' AND next_service_on IS NULL`).n;
  const activeAssets = one(db, "SELECT COUNT(*) AS n FROM assets WHERE status != 'RETIRED'").n;
  const openActions = one(db, "SELECT COUNT(*) AS n FROM committee_actions WHERE status IN ('OPEN','IN_PROGRESS')").n;
  const openWork = one(db, "SELECT COUNT(*) AS n FROM work_orders WHERE status IN ('OPEN','IN_PROGRESS')").n;
  const openRequests = one(db, "SELECT COUNT(*) AS n FROM member_requests WHERE status = 'OPEN'").n;
  const audit = verifyAuditChain(db);
  const budgetCoverage = one(db, 'SELECT COUNT(*) AS n FROM expense_budgets').n;
  const vendorCount = one(db, 'SELECT COUNT(*) AS n FROM vendors WHERE active = 1').n;
  const totalBills = one(db, "SELECT COUNT(*) AS n FROM bills WHERE status != 'VOID'").n;
  const societyDocs = one(db, "SELECT COUNT(*) AS n FROM documents WHERE scope='SOCIETY'").n;
  const verifiedSocietyDocs = one(db, "SELECT COUNT(*) AS n FROM documents WHERE scope='SOCIETY' AND status='VERIFIED'").n;
  const complianceItems = one(db, 'SELECT COUNT(*) AS n FROM compliance_items').n;
  const openComplianceItems = one(db, "SELECT COUNT(*) AS n FROM compliance_items WHERE status='OPEN'").n;
  const auditObservations = one(db, 'SELECT COUNT(*) AS n FROM audit_observations').n;
  const openAuditObservations = one(db, "SELECT COUNT(*) AS n FROM audit_observations WHERE status NOT IN ('CLOSED','REJECTED')").n;

  const checks = [
    { name: 'Receipt allocation equation', count: allocationDrift.length, detail: 'For every cleared receipt: amount = allocated + unallocated.', href: '/admin/finance', state: allocationDrift.length ? 'ACTION' : 'CLEAR' },
    { name: 'Bill allocation equation', count: billDrift.length, detail: 'For every non-void bill: paid amount equals allocations recorded against it.', href: '/admin/finance', state: billDrift.length ? 'ACTION' : 'CLEAR' },
    { name: 'Bank statement matching', count: unmatched.n, detail: 'Statement lines not yet linked to a cleared receipt or approved voucher.', href: '/admin/bank-reconciliation', state: unmatched.n ? 'REVIEW' : (bankRows ? 'CLEAR' : 'NOT_STARTED') },
    { name: 'Audit hash chain', count: audit.rows, detail: audit.ok ? 'All recorded audit rows recompute and link to the current chain head.' : `Integrity check failed at sequence ${audit.brokenAt}: ${audit.reason}`, href: '/admin/audit', state: audit.ok ? 'CLEAR' : 'CRITICAL' },
    { name: 'Voucher-to-vendor directory', count: vendorGaps, detail: 'Voucher payee names with no exact normalized vendor-directory match. This is a review hint, not proof of a missing vendor.', href: '/admin/vendors', state: vendorGaps ? 'REVIEW' : (voucherStatus.approved + voucherStatus.pending + voucherStatus.rejected ? 'CLEAR' : 'NOT_STARTED') },
    { name: 'Preventive maintenance coverage', count: unscheduledAssets, detail: `${activeAssets} active assets; records without a next service date need scheduling.`, href: '/admin/assets', state: unscheduledAssets ? 'REVIEW' : (activeAssets ? 'CLEAR' : 'NOT_STARTED') },
    { name: 'Contract end-date control', count: expiredContracts, detail: 'Active agreements whose recorded end date has passed. Confirm extension, replacement or termination using signed evidence.', href: '/admin/contracts', state: expiredContracts ? 'ACTION' : (contractCount ? 'CLEAR' : 'NOT_STARTED') },
    { name: 'Contract renewal window', count: expiringContracts, detail: 'Active agreements ending within 60 days; check notice terms and procurement lead time.', href: '/admin/contracts', state: expiringContracts ? 'REVIEW' : (contractCount ? 'CLEAR' : 'NOT_STARTED') },
    { name: 'Contract obligation delivery', count: overdueContractObligations, detail: 'Open or in-progress deliverables past their due dates.', href: '/admin/contracts', state: overdueContractObligations ? 'ACTION' : (contractCount ? 'CLEAR' : 'NOT_STARTED') },
    { name: 'Meeting quorum configuration', count: meetingsWithoutQuorum, detail: 'Meetings without a recorded quorum threshold and source reference. No statutory threshold is inferred.', href: '/admin/governance', state: meetingsWithoutQuorum ? 'REVIEW' : (meetingCount ? 'CLEAR' : 'NOT_STARTED') },
    { name: 'Open agenda items', count: openAgendaItems, detail: 'Agenda items awaiting a recorded outcome or deferral.', href: '/admin/governance', state: openAgendaItems ? 'REVIEW' : (meetingCount ? 'CLEAR' : 'NOT_STARTED') },
    { name: 'Annual financial close review', count: unreviewedClosePeriods, detail: 'Financial-year close periods not yet independently reviewed. Readiness snapshots require every task and automated control to pass.', href: '/admin/financial-close', state: unreviewedClosePeriods ? 'REVIEW' : (closePeriodCount ? 'CLEAR' : 'NOT_STARTED') },
  ];

  // Annual-report schedules are an evidence index, not generated financial statements.
  // A zero count means no evidence is recorded in this register, never that the requirement is inapplicable.
  const reportSchedules = [
    { name: 'Financial close & year-end review', coverage: closePeriodCount ? `${closePeriodCount} close period(s) · ${unreviewedClosePeriods} not independently reviewed` : 'No annual close workspace recorded', state: closePeriodCount ? (unreviewedClosePeriods ? 'REVIEW' : 'RECORDED') : 'NOT_STARTED', href: '/admin/financial-close' },
    { name: 'Receipts, billing & member balances', coverage: `${payments.n} cleared receipts · ${totalBills} non-void bills · ${allocationDrift.length + billDrift.length} allocation exceptions`, state: payments.n || totalBills ? (allocationDrift.length + billDrift.length ? 'REVIEW' : 'RECORDED') : 'NOT_STARTED', href: '/admin/finance' },
    { name: 'Bank statements & reconciliation', coverage: `${bankBatches} imported batches · ${bankRows} lines · ${unmatched.n} unmatched`, state: bankRows ? (unmatched.n ? 'REVIEW' : 'RECORDED') : 'NOT_STARTED', href: '/admin/bank-reconciliation' },
    { name: 'Expenditure, vouchers & supplier evidence', coverage: `${voucherStatus.approved} approved · ${voucherStatus.pending} pending · ${voucherStatus.rejected} rejected · ${vendorGaps} payee-directory gaps`, state: voucherStatus.pending || voucherStatus.rejected || vendorGaps ? 'REVIEW' : (voucherStatus.approved ? 'RECORDED' : 'NOT_STARTED'), href: '/admin/vouchers' },
    { name: 'Statutory & compliance evidence', coverage: `${complianceItems} calendar items · ${openComplianceItems} still open`, state: complianceItems ? (openComplianceItems ? 'REVIEW' : 'RECORDED') : 'NOT_STARTED', href: '/admin/compliance' },
    { name: 'AGM, committee meetings & resolutions', coverage: `${meetingCount} meeting record(s) · ${openAgendaItems} open agenda item(s) · ${meetingsWithoutQuorum} missing quorum configuration`, state: meetingCount ? (openAgendaItems || meetingsWithoutQuorum ? 'REVIEW' : 'RECORDED') : 'NOT_STARTED', href: '/admin/governance' },
    { name: 'Audit observations & responses', coverage: `${auditObservations} observations · ${openAuditObservations} open or in progress`, state: auditObservations ? (openAuditObservations ? 'REVIEW' : 'RECORDED') : 'NOT_STARTED', href: '/admin/assurance' },
    { name: 'Assets, maintenance & contracts', coverage: `${activeAssets} active assets · ${unscheduledAssets} without service dates · ${expiredContracts} expired active contracts`, state: activeAssets || contractCount ? (unscheduledAssets || expiredContracts || overdueContractObligations ? 'REVIEW' : 'RECORDED') : 'NOT_STARTED', href: '/admin/assets' },
    { name: 'Society documents & supporting records', coverage: `${verifiedSocietyDocs} verified of ${societyDocs} society documents`, state: societyDocs ? (verifiedSocietyDocs === societyDocs ? 'RECORDED' : 'REVIEW') : 'NOT_STARTED', href: '/admin/documents' },
    { name: 'Audit-trail integrity', coverage: `${audit.rows} recorded events · ${audit.ok ? 'hash chain recomputes' : 'integrity failure'}`, state: audit.ok ? (audit.rows ? 'RECORDED' : 'NOT_STARTED') : 'CRITICAL', href: '/admin/audit' },
  ];

  const statusBadge = (state) => state === 'CLEAR' ? badge('Clear on recorded data', 'good')
    : state === 'CRITICAL' ? badge('Integrity issue', 'bad')
      : state === 'NOT_STARTED' ? badge('Not started / no data', 'muted')
        : badge('Review needed', 'warn');

  const exceptions = [
    ...allocationDrift.map(x => ['Receipt', x.receipt_no, inr(x.amount_paise), inr(x.allocated + x.unallocated_paise), html`<a href="/admin/finance">Open finance ↗</a>`]),
    ...billDrift.map(x => ['Bill', x.bill_no, inr(x.paid_paise), inr(x.allocated), html`<a href="/admin/finance">Open finance ↗</a>`]),
    ...(expiredContracts ? [['Contract', String(expiredContracts)+' active contracts past end date', 'Review signed extensions', 'Status evidence required', html`<a href="/admin/contracts">Open contracts ↗</a>`]] : []),
    ...(overdueContractObligations ? [['Contract obligation', String(overdueContractObligations)+' overdue deliverables', 'Review due dates', 'Evidence / action needed', html`<a href="/admin/contracts">Open obligations ↗</a>`]] : []),
  ].slice(0, 100);

  render(r, {
    title: 'Executive control room',
    body: html`
      <header class="page-heading">
        <p class="eyebrow">AURA INTELLIGENCE · CONTROL & RECONCILIATION</p>
        <h1>Executive Control Room</h1>
        <p class="muted">A read-only view of whether key registers agree, where evidence is missing, and which queues need committee attention.</p>
      </header>
      <section class="grid-cards" aria-label="Executive control metrics">
        ${card('Cleared receipts', String(payments.n), inr(payments.gross), 'good')}
        ${card('Unallocated receipt value', inr(payments.unallocated), 'Cleared receipts not fully allocated', payments.unallocated ? 'warn' : 'good')}
        ${card('Approved voucher value', inr(voucherStatus.approved_gross), `${voucherStatus.approved} approved · ${voucherStatus.pending} awaiting approval`)}
        ${card('Unmatched bank lines', String(unmatched.n), `${inr(unmatched.debits)} debits · ${inr(unmatched.credits)} credits`, unmatched.n ? 'warn' : 'good')}
      </section>
      <section class="panel annual-report-command">
        <p class="eyebrow">YEAR-END · AUDIT · ANNUAL REPORT</p>
        <h2>Annual report & audit evidence command centre</h2>
        <p class="muted">A source-linked index of the records normally assembled for year-end management reporting and the appointed auditor. Each row opens its live register. This first index is register-level and not yet filtered to a selected financial year; the annual close workspace is year-specific. Coverage reflects what is currently recorded—not statutory applicability, completeness of source documents, audited figures or approval to issue an annual report.</p>
        <div class="signal-grid">
          <article class="signal-card"><span class="signal-domain">YEAR-END CONTROL</span><div class="signal-count">${closePeriodCount}</div><h3>Financial close workspaces</h3><p>${unreviewedClosePeriods} awaiting independent review.</p><a href="/admin/financial-close">Open annual close ↗</a></article>
          <article class="signal-card"><span class="signal-domain">SOURCE RECORDS</span><div class="signal-count">${societyDocs}</div><h3>Society documents</h3><p>${verifiedSocietyDocs} verified in the document register.</p><a href="/admin/documents">Open document vault ↗</a></article>
          <article class="signal-card"><span class="signal-domain">AUDIT FOLLOW-UP</span><div class="signal-count">${openAuditObservations}</div><h3>Open audit observations</h3><p>Recorded observations not yet closed or rejected.</p><a href="/admin/assurance">Open audit observations ↗</a></article>
          <article class="signal-card"><span class="signal-domain">COMPLIANCE</span><div class="signal-count">${openComplianceItems}</div><h3>Open compliance items</h3><p>Items in the compliance calendar still open.</p><a href="/admin/compliance">Open compliance calendar ↗</a></article>
        </div>
        <h3>Annual report schedule index</h3>
        ${table([{label:'Schedule / section'},{label:'Recorded coverage'},{label:'Readiness signal'},{label:'Source register'}],
          reportSchedules.map(x=>[x.name,x.coverage,x.state==='CRITICAL'?badge('Integrity issue','bad'):x.state==='REVIEW'?badge('Review needed','warn'):x.state==='NOT_STARTED'?badge('Not started','muted'):badge('Records present','info'),html`<a href="${x.href}">Open source ↗</a>`]),
          {empty:'No annual report schedules are available.'})}
        <p class="muted">The annual report pack is not yet an issued report or a substitute for the society’s prescribed accounts, auditor’s report, statutory returns, AGM disclosures or professional certification. Financial statements, schedules and notes must be generated from reconciled ledgers and reviewed by the appointed professionals before circulation.</p>
        <p><a href="/admin/financial-close">Annual financial close & audit pack ↗</a> · <a href="/admin/finance">Finance insights ↗</a> · <a href="/admin/governance">AGM and governance records ↗</a></p>
      </section>
      <section class="panel">
        <h2>Control health checks</h2>
        <p class="muted">“Clear” means only that this rule found no exception in the records currently entered. It is not an audit opinion, statutory compliance certificate or proof that source records are complete.</p>
        ${table([{label:'Control'},{label:'Current result'},{label:'What is checked'},{label:'Source'}],
          checks.map(x => [x.name, statusBadge(x.state), x.detail, html`<a href="${x.href}">Open register ↗</a>`]),
          {empty:'No control checks are configured.'})}
      </section>
      <section class="panel">
        <h2>Ledger relationship exceptions</h2>
        <p class="muted">Only equation mismatches are listed here. Unallocated receipts are not automatically errors; they may be valid advances or unapplied credits and should be reviewed by the Treasurer.</p>
        ${table([{label:'Record type'},{label:'Reference'},{label:'Recorded value'},{label:'Calculated allocation'},{label:'Next step'}], exceptions, {empty:'No receipt or bill allocation equation mismatches found in the current records.'})}
      </section>
      <section class="panel">
        <h2>Committee operating queues</h2>
        <div class="signal-grid">
          <article class="signal-card"><span class="signal-domain">APPROVAL CONTROL</span><div class="signal-count">${voucherStatus.pending}</div><h3>Vouchers awaiting checker</h3><p>Maker-checker decisions not yet completed.</p><a href="/admin/approvals">Review approvals ↗</a></article>
          <article class="signal-card"><span class="signal-domain">GOVERNANCE</span><div class="signal-count">${openActions}</div><h3>Open committee actions</h3><p>Open and in-progress decisions or follow-ups.</p><a href="/admin/actions">Review actions ↗</a></article>
          <article class="signal-card"><span class="signal-domain">FACILITIES</span><div class="signal-count">${openWork}</div><h3>Open work orders</h3><p>Maintenance jobs that are not yet closed.</p><a href="/admin/work-orders">Review work ↗</a></article>
          <article class="signal-card"><span class="signal-domain">MEMBER EXPERIENCE</span><div class="signal-count">${openRequests}</div><h3>Open member requests</h3><p>Requests awaiting office resolution.</p><a href="/admin/requests">Open service desk ↗</a></article>
        </div>
      </section>
      <section class="panel">
        <h2>Coverage & interpretation</h2>
        <p>Bank data: ${bankBatches} imported batches / ${bankRows} statement lines. Budget setup: ${budgetCoverage} category-year records. Active vendors: ${vendorCount}. Non-void bills: ${totalBills}.</p>
        <p>Asset schedule coverage: ${activeAssets - unscheduledAssets} of ${activeAssets} active assets have a next service date. Audit chain: ${audit.rows} events, ${audit.ok ? 'verified' : 'integrity check failed'}.</p>
        <p class="muted">This control room does not calculate opening/closing bank balances, certify a full bank reconciliation, validate legal/tax treatment, or prove that every transaction has been entered. Empty registers are labelled as not started rather than being treated as a successful control.</p>
        <p><a href="/admin/intelligence">Society Intelligence Radar ↗</a> · <a href="/admin/finance">Finance insights ↗</a> · <a href="/admin/bank-reconciliation">Bank reconciliation ↗</a></p>
      </section>
    `,
  });
}

export function adminControlRoomRoutes(router) {
  router.get('/admin/control-room', controlRoomPage);
}
