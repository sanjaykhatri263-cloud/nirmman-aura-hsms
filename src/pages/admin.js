import { appendAudit, verifyAuditChain } from '../audit.js';
import { can, isValidIdentifier, normalizeIdentifier } from '../auth.js';
import { complianceAlerts, expiryRadar } from '../compliance.js';
import { addDays, fyOf, istDate } from '../dates.js';
import { many, one, run, transaction } from '../db.js';
import { documentCompleteness } from '../documents.js';
import { openingBalanceControlSnapshot } from '../opening-balance-control.js';
import { bankPeriodContinuitySnapshot, bankPeriodSnapshot } from '../bank-reconciliation.js';
import { badge, card, field, fmtDate, fmtDateTime, fmtPeriod, form, html, inr, table, toneFor } from '../html.js';
import { HttpError } from '../http.js';
import { maskRecipient } from '../notify.js';
import { systemStatus } from '../ops.js';
import { statementFor } from '../payments.js';
import {
  BILL_STATUS,
  DOC_LABELS,
  financialYearStart,
  flashRedirect,
  idParam,
  labelOf,
  maskPhone,
  occupancyLabel,
  PAYMENT_STATUS,
  parseCount,
  purposeLabel,
  relationLabel,
  render,
  requireUser,
  roleLabel,
  SEVERITY,
  text,
  UserError,
} from './common.js';

/** Office pages: overview, flats, users and the audit log. Money and documents live in their own modules. */

const ROLES = ['CHAIRMAN', 'SECRETARY', 'TREASURER', 'AUDITOR', 'MEMBER'];
const RELATIONS = ['OWNER', 'CO_OWNER', 'TENANT', 'FAMILY'];
const OCCUPANCY = ['OWNER_OCCUPIED', 'RENTED', 'VACANT'];

function optionalCount(value, label) {
  const s = String(value ?? '').trim();
  if (!s) return null;
  const n = parseCount(s);
  if (n === null) throw new UserError(`${label} must be a whole number.`);
  return n;
}

function carpetValue(value) {
  const s = String(value ?? '').trim();
  if (!s) return 0;
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) throw new UserError('Carpet area must be a number of square feet, for example 512.');
  return Number(s);
}

function severityBadge(severity) {
  const [label, tone] = SEVERITY[severity] ?? [severity, 'muted'];
  return badge(label, tone);
}

/** Role-first launchpad: show the few workflows that matter most to this officer. */
function workspacePanel(user) {
  const workspaces = {
    CHAIRMAN: { title: 'Chairman · Governance & oversight', mr: 'अध्यक्ष · प्रशासन व देखरेख', intro: 'See the whole society, clear escalations and keep decisions traceable.', links: [['/admin/my-work','My assigned work','माझी नेमलेली कामे','admin.view'],['/admin/tasks','Task command centre','कामकाज नियंत्रण केंद्र','admin.view'],['/admin/outcome-assurance','Decision-to-delivery control tower','निर्णय ते अंमलबजावणी नियंत्रण','admin.view'],['/admin/approvals','Approval queue','मंजुरी प्रलंबित','approval.request'],['/admin/actions','Committee action tracker','समिती कार्यवाही','maintenance.manage'],['/admin/compliance','Compliance calendar','अनुपालन दिनदर्शिका','admin.view'],['/admin/assurance','Audit observations','ऑडिट निरीक्षणे','audit.view'],['/admin/audit','Integrity & audit trail','ऑडिट नोंद','audit.view'],['/admin/backup','Backup health','बॅकअप स्थिती','backup.run'],['/admin/bank-reconciliation','Bank reconciliation','बँक ताळमेळ','admin.view'],['/admin/ownership','Flat ownership register','सदनिका मालकी नोंदवही','admin.view'],['/admin/product-benchmark','Product benchmark','उत्पादन तुलना','admin.view']] },
    SECRETARY: { title: 'Secretary · People & governance', mr: 'सचिव · सभासद व प्रशासन', intro: 'Keep member issues, meetings, notices and compliance moving.', links: [['/admin/my-work','My assigned work','माझी नेमलेली कामे','admin.view'],['/admin/tasks','Task command centre','कामकाज नियंत्रण केंद्र','admin.view'],['/admin/requests','Member service desk','सभासद सेवा केंद्र','admin.view'],['/admin/meetings','Meetings & minutes','बैठका व इतिवृत्त','admin.view'],['/admin/actions','Action tracker','कार्यवाही ट्रॅकर','admin.view'],['/admin/compliance','Compliance calendar','अनुपालन दिनदर्शिका','admin.view'],['/admin/documents','Document review','कागदपत्र तपासणी','document.review'],['/admin/notices','Publish a notice','सूचना प्रसिद्ध करा','notice.publish'],['/admin/ownership','Flat ownership register','सदनिका मालकी नोंदवही','admin.view']] },
    TREASURER: { title: 'Treasurer · Finance & controls', mr: 'खजिनदार · आर्थिक व्यवहार व नियंत्रण', intro: 'Prioritise collections, approvals, vouchers and budget exceptions.', links: [['/admin/my-work','My assigned work','माझी नेमलेली कामे','admin.view'],['/admin/tasks','Task command centre','कामकाज नियंत्रण केंद्र','admin.view'],['/admin/finance','Budget vs actual','अंदाजपत्रक विरुद्ध खर्च','admin.view'],['/admin/vouchers','Expense vouchers','खर्च व्हाउचर्स','voucher.manage'],['/admin/bank-reconciliation','Bank reconciliation','बँक ताळमेळ','admin.view'],['/admin/payments','Receipts & payments','पावत्या व पेमेंट्स','payment.record'],['/admin/approvals','Approval queue','मंजुरी प्रलंबित','approval.decide'],['/admin/monthly-mis','Monthly MIS','मासिक व्यवस्थापन अहवाल','export.view'],['/admin/exports','Finance reports','आर्थिक अहवाल','export.view']] },
    AUDITOR: { title: 'Auditor · Independent review', mr: 'लेखापरीक्षक · स्वतंत्र तपासणी', intro: 'Read-only access to records, supporting evidence and the audit trail.', links: [['/admin/my-work','My assigned work','माझी नेमलेली कामे','admin.view'],['/admin/tasks','Task status overview','कामकाज स्थिती','admin.view'],['/admin/outcome-assurance','Decision-to-delivery control tower','निर्णय ते अंमलबजावणी नियंत्रण','admin.view'],['/admin/assurance','Audit observations','ऑडिट निरीक्षणे','audit.view'],['/admin/audit','Audit trail integrity','ऑडिट नोंदीची अखंडता','audit.view'],['/admin/monthly-mis','Monthly MIS','मासिक व्यवस्थापन अहवाल','export.view'],['/admin/exports','Reports & schedules','अहवाल व अनुसूची','export.view'],['/admin/finance','Finance insights','आर्थिक विश्लेषण','admin.view'],['/admin/compliance','Compliance evidence','अनुपालन पुरावे','admin.view'],['/admin/product-benchmark','Product benchmark','उत्पादन तुलना','admin.view']] },
  };
  const w = workspaces[user.role];
  if (!w) return '';
  const links = w.links.filter(([, , , permission]) => can(user, permission));
  return html`<section class="workspace-panel" aria-label="Role workspace">
    <div class="workspace-heading"><div><span class="workspace-kicker" data-en="YOUR WORKSPACE" data-mr="तुमचे कार्यक्षेत्र">YOUR WORKSPACE</span>
      <h2 data-en="${w.title}" data-mr="${w.mr}">${w.title}</h2><p class="muted">${w.intro}</p></div><span class="workspace-role">${user.role}</span></div>
    <div class="workspace-links" aria-label="Start with these common tasks">${links.slice(0, 4).map(([href, en, mr]) => html`<a class="workspace-link" href="${href}"><span data-en="${en}" data-mr="${mr}">${en}</span><span aria-hidden="true">↗</span></a>`)}</div>
    ${links.length > 4 ? html`<details class="workspace-more">
      <summary><span data-en="More tools for your role" data-mr="तुमच्या भूमिकेसाठी आणखी साधने">More tools for your role</span> <span class="workspace-more-count">${links.length - 4}</span></summary>
      <div class="workspace-links" aria-label="Additional role tools">${links.slice(4).map(([href, en, mr]) => html`<a class="workspace-link" href="${href}"><span data-en="${en}" data-mr="${mr}">${en}</span><span aria-hidden="true">↗</span></a>`)}</div>
    </details>` : ''}
    <section class="panel panel-nested newcomer-launchpad" aria-labelledby="newcomer-title">
      <p class="eyebrow" data-en="YOUR FIRST SAFE STEPS" data-mr="तुमची पहिली सुरक्षित पावले">YOUR FIRST SAFE STEPS</p>
      <h3 id="newcomer-title" data-en="New to society work? Start here." data-mr="सोसायटीचे काम नवीन आहे? येथून सुरुवात करा.">New to society work? Start here.</h3>
      <p class="muted" data-en="No accounting, legal or software experience is assumed. Follow one step at a time. Read first, record the source, and ask for an independent check where required." data-mr="लेखांकन, कायदा किंवा सॉफ्टवेअरचा पूर्वानुभव गृहीत धरलेला नाही. एकावेळी एक पाऊल घ्या. आधी समजून घ्या, मूळ पुरावा नोंदवा आणि आवश्यक तेथे स्वतंत्र तपासणी घ्या.">No accounting, legal or software experience is assumed. Follow one step at a time. Read first, record the source, and ask for an independent check where required.</p>
      <ol class="checklist newcomer-steps">
        <li><strong data-en="Understand your role and first 7/30/45 days" data-mr="तुमची भूमिका आणि पहिले ७/३०/४५ दिवस समजून घ्या">Understand your role and first 7/30/45 days</strong><br><a href="/admin/committee-onboarding" data-en="Open the beginner roadmap ↗" data-mr="नवशिक्यांसाठी कृती आराखडा उघडा ↗">Open the beginner roadmap ↗</a></li>
        <li><strong data-en="Turn duties into assigned, evidence-backed tasks" data-mr="जबाबदाऱ्यांचे मालक व पुराव्यासह कामांत रूपांतर करा">Turn duties into assigned, evidence-backed tasks</strong><br><a href="/admin/committee-companion" data-en="Open the step-by-step task companion ↗" data-mr="पाऊलोपाऊल कृती साथी उघडा ↗">Open the step-by-step task companion ↗</a></li>
        <li><strong data-en="Choose how much personal guidance you want" data-mr="तुम्हाला किती वैयक्तिक मार्गदर्शन हवे ते ठरवा">Choose how much personal guidance you want</strong><br><a href="/admin/guidance-settings" data-en="Set Mentor, handholding, tips and traps ↗" data-mr="Mentor, handholding, tips आणि traps सेट करा ↗">Set Mentor, handholding, tips and traps ↗</a></li>
        <li><strong data-en="Begin each day with the priority brief" data-mr="दररोज प्राधान्य कृतींच्या संक्षिप्त आढाव्याने सुरुवात करा">Begin each day with the priority brief</strong><br><a href="/admin/today" data-en="Open today's attention brief ↗" data-mr="आजचा लक्षवेधी आढावा उघडा ↗">Open today's attention brief ↗</a></li>
      </ol>
      <p class="workspace-note" data-en="Important: a task is not complete just because a form was submitted. Keep the source evidence, record who checked it, and leave unresolved items visible. Guidance is not a legal or audit opinion." data-mr="महत्त्वाचे: फॉर्म भरला म्हणजे काम पूर्ण झाले असे नाही. मूळ पुरावा जतन करा, तपासणी कोणी केली ते नोंदवा आणि प्रलंबित बाबी स्पष्ट ठेवा. हे मार्गदर्शन कायदेशीर किंवा ऑडिट मत नाही.">Important: a task is not complete just because a form was submitted. Keep the source evidence, record who checked it, and leave unresolved items visible. Guidance is not a legal or audit opinion.</p>
    </section>
    <p class="workspace-note" data-en="Specialist registers remain available here and through search. Access is controlled by server-side permissions." data-mr="विशेष नोंदवही येथे आणि शोधातून उपलब्ध आहेत. प्रवेश सर्व्हरवरील परवानग्यांनुसार नियंत्रित आहे.">Specialist registers remain available here and through search. Access is controlled by server-side permissions.</p>
  </section>`;
}
/** Problems the office must see on the overview. Each one is a sentence with a tone. */
function alertsFor(status) {
  const items = [];
  if (!status.passphraseSet) items.push(['bad', 'Backups are off. BACKUP_PASSPHRASE is not set on the server.']);
  if (status.backupError) items.push(['bad', `The last backup failed: ${status.backupError.message ?? 'see the backup page'}`]);
  else if (!status.backupLast) items.push(['warn', 'No backup has been made yet.']);
  if (!status.chain.ok) {
    items.push(['bad', `The audit log check failed at entry ${status.chain.brokenAt}: ${status.chain.reason}. Tell the auditor before anything else.`]);
  }
  if (status.notify.provider === 'console') items.push(['warn', 'Messages are only written to the server log. Set NOTIFY_PROVIDER before go-live.']);
  if (status.notify.dryRun) items.push(['warn', 'Reminders and notices are recorded but not sent, because NOTIFY_DRY_RUN is on.']);
  return items;
}

function analyticsBar(value, maximum) {
  return Math.max(3, Math.min(100, maximum > 0 ? (value / maximum) * 100 : 3));
}

function overview(r) {
  requireUser(r, 'admin.view');
  const { db, rules, society } = r.c;
  const today = istDate();
  const m = rules.fy_start_month ?? 4;
  const fy = fyOf(today, m);
  const fyStart = financialYearStart(today, m);
  const nextStart = `${Number(fy.slice(0, 4)) + 1}-${String(m).padStart(2, '0')}-01`;
  const fyEnd = addDays(nextStart, -1);

  const billed = one(db, "SELECT COALESCE(SUM(total_paise), 0) AS v FROM bills WHERE status != 'VOID' AND issued_on >= ? AND issued_on <= ?", fyStart, fyEnd).v;
  const collected = one(
    db,
    "SELECT COALESCE(SUM(amount_paise), 0) AS v FROM payments WHERE status = 'CLEARED' AND purpose = 'MAINTENANCE' AND received_on >= ? AND received_on <= ?",
    fyStart,
    fyEnd,
  ).v;
  const outstanding = one(db, "SELECT COALESCE(SUM(total_paise - paid_paise), 0) AS v FROM bills WHERE status IN ('OPEN', 'PARTIAL')").v;
  const overdue = one(db, "SELECT COALESCE(SUM(total_paise - paid_paise), 0) AS v FROM bills WHERE status IN ('OPEN', 'PARTIAL') AND due_on < ?", today).v;
  const depositsHeld = one(db, "SELECT COALESCE(SUM(amount_paise), 0) AS v FROM deposits WHERE status = 'HELD'").v;
  const pendingApprovals = one(db, "SELECT COUNT(*) AS n FROM approvals WHERE status = 'PENDING'").n;
  const docsWaiting = one(db, "SELECT COUNT(*) AS n FROM documents WHERE status = 'UPLOADED'").n;
  const openRequests = one(db, "SELECT COUNT(*) AS n FROM member_requests WHERE status = 'OPEN'").n;
  const openWorkOrders = one(db, "SELECT COUNT(*) AS n FROM work_orders WHERE status IN ('OPEN', 'IN_PROGRESS')").n;
  const overdueActions = one(db, "SELECT COUNT(*) AS n FROM committee_actions WHERE status != 'DONE' AND due_on < ?", today).n;
  const serviceDue = one(db, "SELECT COUNT(*) AS n FROM assets WHERE next_service_on IS NOT NULL AND next_service_on <= ?", addDays(today, 30)).n;
  const members = one(db, "SELECT COUNT(*) AS n FROM users WHERE active = 1 AND role = 'MEMBER'").n;
  const flats = one(db, 'SELECT COUNT(*) AS n FROM flats WHERE active = 1').n;
  const alerts = complianceAlerts(db, today, 30).slice(0, 12);
  const expiries = expiryRadar(db, today).slice(0, 12);
  const status = systemStatus(r.c);
  const problems = alertsFor(status);
  const closePulse = one(db, `SELECT p.financial_year, p.status,
      (SELECT COUNT(*) FROM financial_close_tasks t WHERE t.period_id=p.id AND t.status NOT IN ('COMPLETED','NOT_APPLICABLE')) AS open_tasks
    FROM financial_close_periods p ORDER BY p.financial_year DESC, p.id DESC LIMIT 1`);
  // Read-only evidence-confidence signals; opening categories and bank periods stay separate.
  const latestOpeningDate = one(db, "SELECT MAX(as_of_date) AS as_of_date FROM opening_balance_records WHERE status='APPROVED'").as_of_date;
  const openingPulse = latestOpeningDate ? openingBalanceControlSnapshot(db, latestOpeningDate) : null;
  const bankPeriods = many(db, "SELECT * FROM bank_statement_periods ORDER BY to_on DESC, id DESC");
  const bankPeriodChecks = bankPeriods.map((period) => bankPeriodSnapshot(db, period.id));
  const bankPeriodUnreviewed = bankPeriods.filter((period) => !period.reviewed_by).length;
  const bankPeriodExceptions = bankPeriodChecks.filter((snapshot) => !snapshot?.balanced).length;
  const unmatchedBankLines = one(db, "SELECT COUNT(*) AS n FROM bank_statement_lines WHERE match_type IS NULL").n;
  const bankContinuity = bankPeriodContinuitySnapshot(db);

  // Three closed/open monthly periods are shown from the same live bill and receipt tables.
  const monthStart = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  const trendPeriods = [];
  for (let offset = 2; offset >= 0; offset -= 1) {
    const date = new Date(monthStart);
    date.setUTCMonth(date.getUTCMonth() - offset);
    trendPeriods.push(date.toISOString().slice(0, 7));
  }
  const monthlyTrend = trendPeriods.map((period) => ({
    period,
    billed: one(db, "SELECT COALESCE(SUM(total_paise),0) AS v FROM bills WHERE status != 'VOID' AND period = ?", period).v,
    collected: one(db, "SELECT COALESCE(SUM(amount_paise),0) AS v FROM payments WHERE status = 'CLEARED' AND purpose = 'MAINTENANCE' AND substr(received_on,1,7) = ?", period).v,
  }));
  const trendMaximum = Math.max(1, ...monthlyTrend.flatMap((item) => [item.billed, item.collected]));
  const activityFrom = `${trendPeriods[0]}-01`;
  const activityMetrics = [
    { label: 'Gate visits', value: one(db, "SELECT COUNT(*) AS n FROM gate_visits WHERE substr(created_at,1,10) >= ?", activityFrom).n, href: '/gate' },
    { label: 'Member requests', value: one(db, "SELECT COUNT(*) AS n FROM member_requests WHERE substr(created_at,1,10) >= ?", activityFrom).n, href: '/admin/requests' },
    { label: 'Work orders', value: one(db, "SELECT COUNT(*) AS n FROM work_orders WHERE substr(created_at,1,10) >= ?", activityFrom).n, href: '/admin/work-orders' },
    { label: 'Tanker deliveries', value: one(db, "SELECT COUNT(*) AS n FROM utility_records WHERE record_type='TANKER_DELIVERY' AND status='VALID' AND record_on >= ?", activityFrom).n, href: '/admin/utility-register' },
  ];
  const activityMaximum = Math.max(1, ...activityMetrics.map((item) => item.value));

  // Action-first cockpit: concise, role-filtered signals linked to authoritative registers.
  const nextActions = [
    { count: pendingApprovals, attention: 'Review', priority: 2, tone: 'warn', href: '/admin/approvals', title: 'Approvals waiting', detail: 'A second authorised officer needs to review these items.', permission: 'approval.request', action: 'Review approvals' },
    { count: docsWaiting, attention: 'Review', priority: 2, tone: 'warn', href: '/admin/documents', title: 'Documents waiting for review', detail: 'Check the source document before marking it verified.', permission: 'document.review', action: 'Review documents' },
    { count: openRequests, attention: 'Open', priority: 3, tone: 'info', href: '/admin/requests', title: 'Member requests open', detail: 'A member is waiting for an update or resolution.', permission: 'admin.view', action: 'Open service desk' },
    { count: overdueActions, attention: 'Past due', priority: 1, tone: 'bad', href: '/admin/actions', title: 'Committee actions overdue', detail: 'Confirm the owner, progress and revised next step.', permission: 'admin.view', action: 'Open action tracker' },
    { count: serviceDue, attention: 'Due soon', priority: 3, tone: 'info', href: '/admin/asset-lifecycle', title: 'Asset services due soon', detail: 'Check the service schedule and supporting evidence.', permission: 'admin.view', action: 'Review asset services' },
    { count: one(db, "SELECT COUNT(*) n FROM flat_ownership WHERE verification_status = 'UNVERIFIED'").n, attention: 'Review', priority: 2, tone: 'warn', href: '/admin/ownership', title: 'Ownership records awaiting verification', detail: 'Compare the evidence reference before confirming ownership.', permission: 'admin.view', action: 'Review ownership' },
    { count: one(db, "SELECT COUNT(*) n FROM bank_statement_lines WHERE match_type IS NULL").n, attention: 'Review carefully', priority: 2, tone: 'warn', href: '/admin/bank-reconciliation', title: 'Bank statement lines unmatched', detail: 'Compare date, amount, reference and source evidence; do not force a match.', permission: 'admin.view', action: 'Review bank lines' },
    { count: one(db, "SELECT COUNT(*) n FROM bills WHERE status IN ('OPEN','PARTIAL') AND due_on < ?", today).n, attention: 'Past due', priority: 1, tone: 'bad', href: '/admin/billing', title: 'Bills past their due date', detail: 'Review member-wise balances and any payment evidence received.', permission: 'admin.view', action: 'Review overdue bills' },
  ].filter((item) => item.count > 0 && can(r.user, item.permission));
  nextActions.sort((a,b) => a.priority-b.priority || b.count-a.count || a.title.localeCompare(b.title));

  const jobRows = Object.entries(status.jobs).map(([name, j]) => [
    name,
    j ? fmtDateTime(j.at) : 'Never',
    j ? html`${badge(j.status === 'ok' ? 'OK' : 'Failed', j.status === 'ok' ? 'good' : 'bad')} ${j.detail}` : '—',
  ]);

  render(r, {
    title: 'Overview',
    body: html`
      <div class="executive-overview">
      <h1>Overview</h1>
      <p class="muted">${society.name} · financial year ${fy} · as on ${fmtDate(today)}</p>

      <section class="notice" aria-labelledby="next-actions-title">
        <p class="eyebrow" data-en="YOUR NEXT BEST ACTIONS" data-mr="तुमची पुढील महत्त्वाची कामे">YOUR NEXT BEST ACTIONS</p>
        <h2 id="next-actions-title" data-en="What needs attention now" data-mr="आत्ता कोणत्या कामांकडे लक्ष द्यावे">What needs attention now</h2>
        <p class="muted" data-en="A short, prioritised list built from live registers. Open a record, check its evidence and then take the appropriate action." data-mr="नोंदवहीतील माहितीवर आधारित प्राधान्यक्रम. नोंद उघडा, पुरावा तपासा आणि मग योग्य कृती करा.">A short, prioritised list built from live registers. Open a record, check its evidence and then take the appropriate action.</p>
        ${nextActions.length ? html`<div class="checklist">${nextActions.slice(0,7).map((item) => html`<article class="action-card">
          <div><strong>${item.title}</strong> · ${badge(String(item.count), 'warn')} ${badge(item.attention, item.tone)}
            <p class="muted">${item.detail}</p></div>
          <p><a class="button" href="${item.href}">${item.action} ↗</a></p>
        </article>`)}</div>` : html`<p><strong data-en="No open action signals in the current checks." data-mr="सध्याच्या तपासणीत कोणतीही प्रलंबित कृती आढळली नाही.">No open action signals in the current checks.</strong> <span class="muted">This does not certify that all records or obligations are complete.</span></p>`}
        <p class="muted" data-en="These are workflow signals, not findings of wrongdoing or proof of legal or accounting compliance." data-mr="हे कामकाजासाठीचे संकेत आहेत; गैरव्यवहाराचा निष्कर्ष किंवा कायदेशीर/लेखांकन अनुपालनाचा पुरावा नाहीत.">These are workflow signals, not findings of wrongdoing or proof of legal or accounting compliance.</p>
      </section>

      <section class="executive-health" aria-labelledby="society-health-title">
        <div class="executive-health-heading">
          <div><p class="eyebrow" data-en="SOCIETY HEALTH · LIVE REGISTERS" data-mr="सोसायटीची स्थिती · अद्ययावत नोंदवही">SOCIETY HEALTH · LIVE REGISTERS</p>
            <h2 id="society-health-title" data-en="Where leadership attention is needed" data-mr="नेतृत्वाचे लक्ष कुठे आवश्यक आहे">Where leadership attention is needed</h2>
            <p class="muted">Separate operational signals for governance, finance and member service. Counts remain distinct; they are not combined into an invented health score.</p></div>
          <span class="executive-health-asof">As of ${fmtDate(today)}</span>
        </div>
        <div class="executive-health-grid">
          <article class="executive-health-card">
            <span class="executive-health-label">GOVERNANCE</span><h3>Chairman · oversight</h3>
            <ul>
              <li><strong>${overdueActions}</strong><span>overdue committee actions</span></li>
              <li><strong>${alerts.length}</strong><span>compliance items due / overdue in 30 days</span></li>
              <li><strong>${status.chain.ok ? 'Intact' : 'Check'}</strong><span>audit trail integrity</span></li>
            </ul>
            <a href="/admin/actions">Review governance actions ↗</a>
          </article>
          <article class="executive-health-card">
            <span class="executive-health-label">FINANCE</span><h3>Treasurer · controls</h3>
            <ul>
              <li><strong>${pendingApprovals}</strong><span>approvals awaiting review</span></li>
              <li><strong>${one(db, "SELECT COUNT(*) n FROM bank_statement_lines WHERE match_type IS NULL").n}</strong><span>unmatched bank statement lines</span></li>
              <li><strong>${inr(overdue)}</strong><span>overdue bill balance</span></li>
            </ul>
            <a href="/admin/bank-reconciliation">Review bank reconciliation ↗</a>
          </article>
          <article class="executive-health-card">
            <span class="executive-health-label">YEAR-END CONTROL</span><h3>Annual close · readiness</h3>
            <ul>
              <li><strong>${closePulse ? closePulse.financial_year : 'Not set up'}</strong><span>latest financial year workspace</span></li>
              <li><strong>${closePulse ? closePulse.open_tasks : '—'}</strong><span>checklist items still open</span></li>
              <li><strong>${closePulse ? closePulse.status.replaceAll('_',' ') : 'Not started'}</strong><span>workflow status, not audit certification</span></li>
            </ul>
            <a href="/admin/financial-close">Open annual close workspace ↗</a>
          </article>
          <article class="executive-health-card">
            <span class="executive-health-label">MEMBER SERVICE</span><h3>Secretary · responsiveness</h3>
            <ul>
              <li><strong>${openRequests}</strong><span>open member requests</span></li>
              <li><strong>${docsWaiting}</strong><span>documents awaiting review</span></li>
              <li><strong>${one(db, "SELECT COUNT(*) n FROM flat_ownership WHERE verification_status = 'UNVERIFIED'").n}</strong><span>ownership records unverified</span></li>
            </ul>
            <a href="/admin/requests">Open member service desk ↗</a>
          </article>
        </div>
        <p class="executive-health-footnote">These are operational counts from current registers, not service-level ratings, statutory compliance certification or an accounting assurance opinion. Open each register to inspect source records.</p>
      </section>

      ${problems.length
        ? html`<section class="notice" aria-label="Problems to fix"><h2>Fix these first</h2>
            <ul class="checklist">${problems.map(([tone, msg]) => html`<li>${badge(tone === 'bad' ? 'Action' : 'Check', tone)} ${msg}</li>`)}</ul></section>`
        : ''}

      <section class="executive-confidence" aria-labelledby="financial-confidence-title">
        <div class="executive-confidence-heading">
          <div><p class="eyebrow">FINANCIAL EVIDENCE · DATA QUALITY</p>
            <h2 id="financial-confidence-title">Can we rely on the records entered so far?</h2>
            <p class="muted">Coverage and reconciliation signals are shown separately. Missing evidence is never treated as a zero balance or a successful check.</p></div>
          <a href="/admin/finance-assurance">Open financial control cockpit ↗</a>
        </div>
        <div class="executive-confidence-grid">
          <article class="executive-confidence-card">
            <span class="executive-health-label">OPENING BALANCES</span>
            <h3>${openingPulse ? fmtDate(latestOpeningDate) : 'No approved snapshot'}</h3>
            <ul>
              <li><strong>${openingPulse ? openingPulse.flatsWithSnapshot+' / '+openingPulse.activeFlatCount : '—'}</strong><span>flats with an approved snapshot</span></li>
              <li><strong>${openingPulse ? openingPulse.flatsWithoutSnapshot : '—'}</strong><span>flats without a snapshot</span></li>
              <li><strong>${openingPulse ? openingPulse.incompleteFlats : '—'}</strong><span>flats with missing categories</span></li>
              <li><strong>${openingPulse ? openingPulse.duplicateFlats : '—'}</strong><span>flats with duplicate categories</span></li>
              <li><strong>${openingPulse ? openingPulse.pendingCount : '—'}</strong><span>pending entries excluded from approved totals</span></li>
            </ul>
            <a href="/admin/member-ledger/opening-control">Inspect flat-wise opening evidence ↗</a>
          </article>
          <article class="executive-confidence-card">
            <span class="executive-health-label">BANK STATEMENT PERIODS</span>
            <h3>${bankPeriods.length} recorded period(s)</h3>
            <ul>
              <li><strong>${bankPeriodUnreviewed}</strong><span>periods not independently reviewed</span></li>
              <li><strong>${bankPeriodExceptions}</strong><span>periods with arithmetic difference or no lines</span></li>
              <li><strong>${unmatchedBankLines}</strong><span>unmatched statement lines across imported records</span></li>
              <li><strong>${bankContinuity.differences}</strong><span>contiguous periods where next opening differs from prior closing</span></li>
              <li><strong>${bankContinuity.gaps}</strong><span>period pairs with missing dates; continuity not assessed</span></li>
              <li><strong>${bankContinuity.matches}</strong><span>contiguous period pairs with matching balances</span></li>
              <li><strong>${bankPeriods.length-bankPeriodUnreviewed}</strong><span>periods marked independently reviewed</span></li>
            </ul>
            <a href="/admin/bank-reconciliation">Inspect statement periods and lines ↗</a>
          </article>
        </div>
        <p class="executive-health-footnote">A period arithmetic match does not prove statement completeness or continuity between periods. Independent review is a recorded workflow step, not a bank confirmation. Opening-balance category coverage is not a certified balance sheet. Deposit liabilities remain a separate category.</p>
      </section>

      <section class="grid-cards" aria-label="Key figures">
        ${card('Billed this year', inr(billed))}
        ${card('Collected this year', inr(collected), 'Maintenance receipts', 'good')}
        ${card('Outstanding', inr(outstanding), 'Open and part-paid bills', outstanding > 0 ? 'warn' : 'good')}
        ${card('Overdue', inr(overdue), 'Past due date', overdue > 0 ? 'bad' : 'good')}
        ${card('Deposits held', inr(depositsHeld))}
        ${card('Waiting for approval', String(pendingApprovals), 'Maker and checker', pendingApprovals > 0 ? 'warn' : '')}
        ${card('Documents to check', String(docsWaiting), 'Uploaded by members or the office', docsWaiting > 0 ? 'warn' : '')}
        ${card('Flats and members', `${flats} · ${members}`, 'Active flats · active member logins')}
      </section>

      ${workspacePanel(r.user)}

      <section class="cb-analytics" aria-label="Society performance charts">
        <article class="panel cb-chart-panel">
          <div class="cb-chart-heading"><div><p class="eyebrow">FINANCE · LAST THREE MONTHS</p><h2>Assessment & collection trend</h2><p class="muted">Monthly bills raised compared with maintenance receipts cleared in the same month.</p></div><a href="/admin/collection-performance">View collection detail ↗</a></div>
          <div class="cb-chart-legend"><span><i class="cb-dot cb-dot-billed"></i>Assessment billed</span><span><i class="cb-dot cb-dot-collected"></i>Maintenance collected</span></div>
          <div class="cb-trend-chart" role="img" aria-label="Three month comparison of maintenance bills and receipts">
            ${monthlyTrend.map((item) => html`<div class="cb-trend-month"><div class="cb-trend-bars">
              <div class="cb-trend-bar cb-bar-billed" style="height:${analyticsBar(item.billed, trendMaximum)}%" title="Billed: ${inr(item.billed)}"><span>${inr(item.billed)}</span></div>
              <div class="cb-trend-bar cb-bar-collected" style="height:${analyticsBar(item.collected, trendMaximum)}%" title="Collected: ${inr(item.collected)}"><span>${inr(item.collected)}</span></div>
            </div><strong>${item.period}</strong></div>`)}
          </div>
          <p class="cb-chart-footnote">Amounts are calculated from recorded bills and cleared receipts; a receipt is not automatically matched to a particular month’s bill.</p>
        </article>
        <article class="panel cb-chart-panel">
          <div class="cb-chart-heading"><div><p class="eyebrow">OPERATIONS · SAME PERIOD</p><h2>Activity at a glance</h2><p class="muted">Recorded activity across connected registers.</p></div></div>
          <div class="cb-horizontal-chart">
            ${activityMetrics.map((item) => html`<a class="cb-horizontal-row" href="${item.href}"><span>${item.label}</span><span class="cb-horizontal-track"><i style="width:${analyticsBar(item.value, activityMaximum)}%"></i></span><strong>${item.value}</strong></a>`)}
          </div>
          <p class="cb-chart-footnote">Counts are records created in the displayed three-month window, not service-quality scores.</p>
        </article>
      </section>

      <h2>Operations pulse</h2>
      <section class="grid-cards" aria-label="Committee operations">
        ${card('Open member requests', String(openRequests), 'Service desk', openRequests ? 'warn' : 'good')}
        ${card('Active work orders', String(openWorkOrders), 'Repairs and maintenance', openWorkOrders ? 'warn' : 'good')}
        ${card('Overdue committee actions', String(overdueActions), 'Follow-up required', overdueActions ? 'bad' : 'good')}
        ${card('Asset services due', String(serviceDue), 'Overdue or due in 30 days', serviceDue ? 'warn' : 'good')}
      </section>
      <p><a href="/admin/requests">Open service desk</a> · <a href="/admin/work-orders">Work orders</a> · <a href="/admin/actions">Committee actions</a> · <a href="/admin/assets">Asset register</a> · <a href="/admin/finance">Finance insights</a></p>

      <h2>Compliance: due or overdue within 30 days</h2>
      ${table(
        [{ label: 'Due' }, { label: 'Item' }, { label: 'Status' }, { label: 'Days', align: 'right' }],
        alerts.map((a) => [fmtDate(a.due_on), a.title, severityBadge(a.severity), String(a.daysLeft)]),
        { empty: 'Nothing due or overdue in the next 30 days.' },
      )}
      <p><a href="/admin/compliance">Full compliance calendar</a></p>

      <h2>Expiry radar: certificates and contracts</h2>
      ${table(
        [{ label: 'Document' }, { label: 'Scope' }, { label: 'Expires' }, { label: 'Status' }],
        expiries.map((d) => [d.title, d.scope === 'SOCIETY' ? 'Society' : 'Flat', fmtDate(d.expiry_date), severityBadge(d.severity)]),
        { empty: 'No certificate or contract expires in the next 90 days.' },
      )}

      <h2>System</h2>
      ${table([{ label: 'Scheduled job' }, { label: 'Last run' }, { label: 'Result' }], jobRows)}
      <p>Audit log: ${status.chain.ok ? badge(`Intact · ${status.chain.rows} entries`, 'good') : badge('Broken', 'bad')}
        · Last backup: ${status.backupLast ? `${status.backupLast.name} (${fmtDateTime(status.backupLast.at)})` : 'none yet'}
        · <a href="/admin/backup">Backups</a></p>
      </div>
    `,
  });
}

function flatsPage(r) {
  requireUser(r, 'admin.view');
  const rows = many(
    r.c.db,
    `SELECT f.*,
        (SELECT COUNT(*) FROM users u WHERE u.flat_id = f.id AND u.active = 1) AS members,
        (SELECT COALESCE(SUM(b.total_paise - b.paid_paise), 0) FROM bills b WHERE b.flat_id = f.id AND b.status IN ('OPEN', 'PARTIAL')) AS outstanding
       FROM flats f ORDER BY f.wing, length(f.number), f.number`,
  );
  render(r, {
    title: 'Flats',
    body: html`
      <h1>Flats</h1>
      ${table(
        [{ label: 'Flat' }, { label: 'Floor', align: 'right' }, { label: 'Carpet sq ft', align: 'right' }, { label: 'Occupancy' }, { label: 'Members', align: 'right' }, { label: 'Outstanding', align: 'right' }, { label: 'Status' }],
        rows.map((f) => [
          html`<a href="/admin/flats/${f.id}">${f.wing}-${f.number}</a>`,
          f.floor === null ? '—' : String(f.floor),
          String(f.carpet_sqft),
          occupancyLabel(f.occupancy),
          String(f.members),
          inr(f.outstanding),
          badge(f.active ? 'Active' : 'Inactive', f.active ? 'good' : 'muted'),
        ]),
        { empty: 'No flats yet. Run the seed script or add them below.' },
      )}
      ${r.user.role && can(r.user, 'flat.edit')
        ? html`<h2>Add a flat</h2>
          ${form({
            action: '/admin/flats',
            csrf: r.csrf,
            submit: 'Add flat',
            body: html`
              ${field({ label: 'Wing', name: 'wing', required: true, placeholder: 'A', autocomplete: 'off' })}
              ${field({ label: 'Flat number', name: 'number', required: true, placeholder: '304', autocomplete: 'off' })}
              ${field({ label: 'Floor', name: 'floor', type: 'number', min: 0, max: 60, placeholder: '3' })}
              ${field({ label: 'Carpet area (sq ft)', name: 'carpet_sqft', type: 'number', step: '0.01', min: 0, required: true, help: 'From the agreement for sale. Maintenance is charged on this figure.' })}
              ${field({ label: 'Occupancy', name: 'occupancy', type: 'select', options: OCCUPANCY.map((o) => ({ value: o, label: occupancyLabel(o) })), value: 'OWNER_OCCUPIED' })}`,
          })}`
        : ''}
    `,
  });
}

function createFlat(r) {
  requireUser(r, 'flat.edit');
  const { db } = r.c;
  const wing = text(r.fields.wing, 2).toUpperCase();
  if (!/^[A-Z]{1,2}$/.test(wing)) throw new UserError('Wing: one or two letters, for example A.');
  const number = text(r.fields.number, 6).toUpperCase();
  if (!/^\d{1,4}[A-Z]?$/.test(number)) throw new UserError('Flat number: digits, for example 304 or 12A.');
  const floor = optionalCount(r.fields.floor, 'Floor');
  const carpet = carpetValue(r.fields.carpet_sqft);
  const occupancy = text(r.fields.occupancy, 30);
  if (!OCCUPANCY.includes(occupancy)) throw new UserError('Choose the occupancy.');
  transaction(db, () => {
    if (one(db, 'SELECT id FROM flats WHERE wing = ? AND number = ?', wing, number)) throw new UserError(`Flat ${wing}-${number} already exists.`);
    const { lastId } = run(db, 'INSERT INTO flats (wing, number, floor, carpet_sqft, occupancy, active) VALUES (?, ?, ?, ?, ?, 1)', wing, number, floor, carpet, occupancy);
    appendAudit(db, { actorId: r.user.id, action: 'FLAT_CREATED', entity: 'flats', entityId: lastId, payload: { wing, number } });
  });
  flashRedirect(r, '/admin/flats', 'ok', `Flat ${wing}-${number} added.`);
}

function flatPage(r) {
  requireUser(r, 'admin.view');
  const { db, rules } = r.c;
  const id = idParam(r.params.id);
  const flat = one(db, 'SELECT * FROM flats WHERE id = ?', id);
  if (!flat) throw new HttpError(404, 'Flat not found');
  const today = istDate();
  const st = statementFor(db, id, today);
  const openingBalances = many(db, `SELECT o.*, maker.name AS maker_name, reviewer.name AS reviewer_name
    FROM opening_balance_records o
    JOIN users maker ON maker.id=o.created_by
    LEFT JOIN users reviewer ON reviewer.id=o.reviewed_by
    WHERE o.flat_id=? AND o.status='APPROVED'
    ORDER BY o.as_of_date DESC,o.id DESC`, id);
  // Opening balances are dated snapshots, not cumulative transactions. Only the latest
  // approved snapshot is used for the summary; older snapshots remain visible as history.
  const openingSnapshotDate = openingBalances[0]?.as_of_date ?? null;
  const latestOpeningBalances = openingSnapshotDate
    ? openingBalances.filter(x => x.as_of_date === openingSnapshotDate)
    : [];
  const openingSnapshotTypes = new Set(latestOpeningBalances.map(x => x.balance_type));
  const openingTotals = Object.fromEntries(['RECEIVABLE','ADVANCE','DEPOSIT_LIABILITY','CREDIT'].map(type => [
    type, latestOpeningBalances.filter(x=>x.balance_type===type).reduce((sum,x)=>sum+x.amount_paise,0)
  ]));
  const members = many(db, 'SELECT id, name, role, relation, phone, email, active, last_login_at FROM users WHERE flat_id = ? ORDER BY name', id);
  const ownership = many(db, `SELECT o.*, creator.name AS creator_name, verifier.name AS verifier_name
    FROM flat_ownership o LEFT JOIN users creator ON creator.id=o.created_by LEFT JOIN users verifier ON verifier.id=o.verified_by
    WHERE o.flat_id=? ORDER BY o.effective_from DESC,o.id DESC`, id);
  const flatDocs = many(db, 'SELECT id,doc_type,title,status,current_version,expiry_date,created_at FROM documents WHERE flat_id=? ORDER BY created_at DESC,id DESC LIMIT 30', id);
  const flatRequests = many(db, "SELECT mr.*,u.name AS requester_name FROM member_requests mr LEFT JOIN users u ON u.id=mr.user_id WHERE mr.flat_id=? ORDER BY CASE mr.status WHEN 'OPEN' THEN 0 ELSE 1 END,mr.created_at DESC LIMIT 20", id);
  const deposits = many(db, 'SELECT id,kind,amount_paise,received_on,status,refunded_on FROM deposits WHERE flat_id=? ORDER BY received_on DESC,id DESC LIMIT 20', id);
  const bankMatches = many(db, `SELECT l.transaction_on,l.description,l.reference,l.credit_paise,p.receipt_no
    FROM bank_statement_lines l JOIN payments p ON l.match_type='PAYMENT' AND l.match_id=p.id
    WHERE p.flat_id=? ORDER BY l.transaction_on DESC,l.id DESC LIMIT 20`, id);
  const docs = documentCompleteness(db, id);
  const canEdit = can(r.user, 'flat.edit');
  const openRequests = flatRequests.filter((x) => x.status === 'OPEN').length;
  const verifiedOwners = ownership.filter((x) => !x.effective_to && x.verification_status === 'VERIFIED').length;
  const unverifiedOwners = ownership.filter((x) => !x.effective_to && x.verification_status === 'UNVERIFIED').length;
  const bills = st.bills.slice(0, 24);
  const payments = st.payments.slice(0, 24);
  const activeMemberCount = members.filter((x) => x.active && x.role === 'MEMBER').length;
  const currentOwnershipCount = ownership.filter((x) => !x.effective_to).length;
  const approvedOpeningTypes = openingSnapshotTypes;
  const missingOpeningTypes = ['RECEIVABLE','ADVANCE','DEPOSIT_LIABILITY','CREDIT'].filter(type => !approvedOpeningTypes.has(type));
  const flatReadiness = [
    [ 'Ownership information', currentOwnershipCount ? (unverifiedOwners ? 'Review needed' : 'Recorded') : 'Not recorded', currentOwnershipCount ? (unverifiedOwners ? 'Current entries still need source checking.' : 'Current entries have an internal source check.') : 'No current ownership entry is captured for this flat.', '/admin/ownership', currentOwnershipCount && !unverifiedOwners ? 'good' : currentOwnershipCount ? 'warn' : 'muted' ],
    [ 'Member login', activeMemberCount ? 'Linked' : 'Not linked', activeMemberCount ? activeMemberCount+' active member login(s) are linked.' : 'No active MEMBER login is linked to this flat.', '/admin/users', activeMemberCount ? 'good' : 'warn' ],
    [ 'Opening balance', !openingSnapshotDate ? 'Not recorded' : missingOpeningTypes.length ? 'Latest snapshot incomplete' : 'Latest snapshot recorded', !openingSnapshotDate ? 'No approved historical opening balance is recorded; this does not mean the balance is zero.' : 'Latest approved snapshot: '+fmtDate(openingSnapshotDate)+'. '+(missingOpeningTypes.length ? 'Unknown categories: '+missingOpeningTypes.join(', ')+'.' : 'All four categories have an approved entry.'), '/admin/member-ledger', !openingSnapshotDate ? 'muted' : missingOpeningTypes.length ? 'warn' : 'good' ],
    [ 'Required documents', docs.percent+'% verified', docs.missing.length ? docs.missing.length+' required document type(s) still need attention.' : 'All configured required document types are verified.', '/admin/documents', docs.percent === 100 ? 'good' : 'warn' ],
    [ 'Maintenance dues', st.totals.overduePaise > 0 ? 'Overdue' : 'No recorded overdue amount', st.totals.overduePaise > 0 ? 'Recorded overdue bills total '+inr(st.totals.overduePaise)+'.' : 'No overdue amount appears in the current bill records.', '/admin/member-ledger/flat/'+flat.id, st.totals.overduePaise > 0 ? 'warn' : 'good' ],
    [ 'Recent service requests', openRequests ? 'Open in recent history' : 'No open recent requests', openRequests ? openRequests+' open request(s) appear in the latest 20 flat-linked records.' : 'No open request appears in the latest 20 flat-linked records.', '/admin/requests', openRequests ? 'warn' : 'good' ],
  ];

  render(r, {
    title: `Flat ${flat.wing}-${flat.number}`,
    body: html`
      <h1>Flat ${flat.wing}-${flat.number} ${badge(flat.active ? 'Active' : 'Inactive', flat.active ? 'good' : 'muted')}</h1>
      <p class="muted"><a href="/admin/flats">All flats</a> · Financial year starts ${fmtDate(financialYearStart(today, rules.fy_start_month))}</p>

      <section class="grid-cards">
        ${card('Outstanding', inr(st.totals.outstandingPaise), '', st.totals.outstandingPaise > 0 ? 'warn' : 'good')}
        ${card('Overdue', inr(st.totals.overduePaise), '', st.totals.overduePaise > 0 ? 'bad' : 'good')}
        ${card('Advance', inr(st.totals.advancePaise))}
        ${card('Historical receivable', openingSnapshotTypes.has('RECEIVABLE') ? inr(openingTotals.RECEIVABLE) : 'Not recorded', openingSnapshotDate ? 'Latest snapshot · '+fmtDate(openingSnapshotDate) : 'No approved snapshot')}
        ${card('Historical advance', openingSnapshotTypes.has('ADVANCE') ? inr(openingTotals.ADVANCE) : 'Not recorded', openingSnapshotDate ? 'Latest snapshot · '+fmtDate(openingSnapshotDate) : 'No approved snapshot')}
        ${card('Historical deposits', openingSnapshotTypes.has('DEPOSIT_LIABILITY') ? inr(openingTotals.DEPOSIT_LIABILITY) : 'Not recorded', 'Separate liability · '+(openingSnapshotDate ? fmtDate(openingSnapshotDate) : 'no approved snapshot'))}
        ${card('Deposits held', inr(st.totals.depositsHeldPaise))}
        ${card('Documents', `${docs.percent}% verified`, docs.missing.length ? `Missing: ${docs.missing.map((t) => DOC_LABELS[t]).join(', ')}` : 'All required documents uploaded', docs.percent === 100 ? 'good' : 'warn')}
      </section>

      <section class="notice">
        <h2>Flat 360° · One connected record</h2>
        <p class="muted">This view brings together records already entered in the society system. It does not establish legal title, prove that every document or transaction has been entered, or certify the account.</p>
        <div class="grid-cards">
          ${card('Current ownership entries', String(ownership.filter((x) => !x.effective_to).length), `${verifiedOwners} source-checked · ${unverifiedOwners} awaiting check`, unverifiedOwners ? 'warn' : 'good')}
          ${card('Active member logins', String(members.filter((x) => x.active && x.role === 'MEMBER').length), `${members.length} linked login(s) in total`)}
          ${card('Open service requests', String(openRequests), `${flatRequests.length} recent request(s) shown`, openRequests ? 'warn' : 'good')}
          ${card('Required documents', `${docs.percent}% verified`, docs.missing.length ? `${docs.missing.length} required type(s) not yet verified` : 'Required document types verified', docs.percent === 100 ? 'good' : 'warn')}
        </div>
        <p><a href="/admin/member-ledger/flat/${flat.id}">Member Financial Statement ↗</a> · <a href="/admin/ownership">Ownership register ↗</a> · <a href="/admin/requests">Society service desk ↗</a> · <a href="/admin/documents">Document vault ↗</a></p>
      </section>

      <section class="panel" aria-label="Flat record readiness">
        <div class="panel-heading"><div><p class="eyebrow">FLAT 360° · NEXT BEST ACTIONS</p><h2>Record completeness & next steps</h2></div><span class="badge tone-muted">Evidence-led · advisory</span></div>
        <p class="muted">A simple operational checklist built from records currently entered in this system. “Not recorded” means information is missing here; it does not mean the real-world record or right does not exist. No automatic correction is made.</p>
        ${table(
          [{label:'Area'},{label:'Current status'},{label:'What this means'},{label:'Open register'}],
          flatReadiness.map(([area,status,detail,href,tone])=>[
            html`<strong>${area}</strong>`,badge(status,tone),detail,html`<a href="${href}">Review ↗</a>`
          ]),
        )}
        <div class="actions">
          <a class="button" href="/admin/member-ledger/flat/${flat.id}">Open detailed financial statement</a>
          <a class="button secondary" href="/admin/ownership">Review ownership evidence</a>
          <a class="button secondary" href="/admin/requests">Open service desk</a>
        </div>
      </section>

      <h2>Ownership history & evidence</h2>
      ${table(
        [{ label: 'Name / interest' }, { label: 'Period' }, { label: 'Share', align: 'right' }, { label: 'Source reference' }, { label: 'Source check' }],
        ownership.map((o) => [
          `${o.owner_name} · ${o.relation.replace('_',' ')}`,
          `${fmtDate(o.effective_from)} → ${o.effective_to ? fmtDate(o.effective_to) : 'Current'}`,
          o.ownership_share_percent === null ? '—' : `${o.ownership_share_percent}%`,
          o.evidence_reference || 'Not supplied',
          badge(o.verification_status, o.verification_status === 'VERIFIED' ? 'good' : o.verification_status === 'REJECTED' ? 'bad' : 'warn'),
        ]),
        { empty: 'No ownership history is recorded for this flat yet. This is a missing record, not evidence that the flat has no owner.' },
      )}
      <p class="muted">Ownership evidence remains separate from login access and billing. A source check is an internal record, not a legal title determination.</p>

      <h2>Members and logins</h2>
      ${table(
        [{ label: 'Name' }, { label: 'Role' }, { label: 'Relation' }, { label: 'Contact' }, { label: 'Last sign-in' }, { label: 'Active' }],
        members.map((u) => [
          u.name,
          roleLabel(u.role),
          relationLabel(u.relation),
          u.phone ? maskPhone(u.phone) : u.email ? maskRecipient(u.email) : '—',
          u.last_login_at ? fmtDateTime(u.last_login_at) : 'Never',
          u.active ? 'Yes' : 'No',
        ]),
        { empty: 'No logins linked to this flat.' },
      )}

      <h2>Verified historical opening balances</h2>
      <p class="muted">Only independently approved historical records appear here. Summary cards above use the latest approved snapshot only; older snapshots remain below as history and are never added together. A missing category is unknown, not zero. These figures are separate from current bills, receipts, advances and deposits.</p>
      ${table(
        [{label:'As at'},{label:'Category'},{label:'Amount',align:'right'},{label:'Source / explanation'},{label:'Entered by'},{label:'Reviewed by'}],
        openingBalances.map(x=>[
          fmtDate(x.as_of_date),
          ({RECEIVABLE:'Historical receivable',ADVANCE:'Member advance / credit',DEPOSIT_LIABILITY:'Deposit liability',CREDIT:'Other member credit'})[x.balance_type],
          inr(x.amount_paise),
          html`<strong>${x.evidence_reference}</strong><br><span class="muted">${x.note}</span>`,
          x.maker_name,x.reviewer_name ?? '—'
        ]),
        {empty:'No approved historical opening balances are recorded for this flat. This is not proof that the historical balance is zero.'}
      )}

      <h2>Bills</h2>
      ${table(
        [{ label: 'Bill' }, { label: 'Period' }, { label: 'Due' }, { label: 'Total', align: 'right' }, { label: 'Paid', align: 'right' }, { label: 'Outstanding', align: 'right' }, { label: 'Status' }],
        bills.map((b) => [b.bill_no, fmtPeriod(b.period), fmtDate(b.due_on), inr(b.total_paise), inr(b.paid_paise), inr(b.outstanding_paise), badge(labelOf(BILL_STATUS, b.status), toneFor(b.status))]),
        { empty: 'No bills yet.' },
      )}

      <h2>Payments</h2>
      ${table(
        [{ label: 'Receipt' }, { label: 'Date' }, { label: 'Amount', align: 'right' }, { label: 'Mode' }, { label: 'Towards' }, { label: 'Status' }],
        payments.map((p) => [
          html`<a href="/admin/payments/${p.id}/receipt">${p.receipt_no}</a>`,
          fmtDate(p.received_on),
          inr(p.amount_paise),
          p.mode,
          purposeLabel(p.purpose),
          badge(labelOf(PAYMENT_STATUS, p.status), toneFor(p.status === 'CLEARED' ? 'CLEARED' : 'BOUNCED')),
        ]),
        { empty: 'No payments yet.' },
      )}

      <h2>Deposits held & history</h2>
      ${table(
        [{ label: 'Deposit type' }, { label: 'Received' }, { label: 'Amount', align: 'right' }, { label: 'Status' }],
        deposits.map((d) => [d.kind.replaceAll('_',' '), fmtDate(d.received_on), inr(d.amount_paise), badge(d.status.replaceAll('_',' '), d.status === 'HELD' ? 'warn' : d.status === 'REFUNDED' ? 'good' : 'muted')]),
        { empty: 'No deposit entries are recorded for this flat.' },
      )}

      <h2>Documents linked to this flat</h2>
      ${table(
        [{ label: 'Document' }, { label: 'Type' }, { label: 'Version' }, { label: 'Expiry' }, { label: 'Review status' }],
        flatDocs.map((d) => [d.title, DOC_LABELS[d.doc_type] ?? d.doc_type, String(d.current_version), d.expiry_date ? fmtDate(d.expiry_date) : '—', badge(d.status, d.status === 'VERIFIED' ? 'good' : d.status === 'REJECTED' ? 'bad' : 'warn')]),
        { empty: 'No flat-specific documents are recorded.' },
      )}

      <h2>Member service history</h2>
      ${table(
        [{ label: 'Request' }, { label: 'Raised by' }, { label: 'Date' }, { label: 'Status' }],
        flatRequests.map((q) => [`${q.kind}: ${q.body}`, q.requester_name ?? 'Office entry', fmtDate(q.created_at.slice(0,10)), badge(q.status, q.status === 'OPEN' ? 'warn' : 'good')]),
        { empty: 'No member service requests are recorded for this flat.' },
      )}

      <h2>Bank statement evidence linked to receipts</h2>
      ${table(
        [{ label: 'Statement date' }, { label: 'Bank description' }, { label: 'Reference' }, { label: 'Receipt' }, { label: 'Credit', align: 'right' }],
        bankMatches.map((m) => [fmtDate(m.transaction_on), m.description, m.reference || '—', m.receipt_no, inr(m.credit_paise)]),
        { empty: 'No bank statement lines are explicitly matched to receipts for this flat. Cash receipts or not-yet-reconciled receipts may not appear here.' },
      )}

      <h2>Register details</h2>
      ${canEdit
        ? form({
            action: `/admin/flats/${flat.id}`,
            csrf: r.csrf,
            submit: 'Save flat',
            body: html`
              ${field({ label: 'Floor', name: 'floor', type: 'number', min: 0, max: 60, value: flat.floor ?? '' })}
              ${field({ label: 'Carpet area (sq ft)', name: 'carpet_sqft', type: 'number', step: '0.01', min: 0, required: true, value: flat.carpet_sqft })}
              ${field({ label: 'Occupancy', name: 'occupancy', type: 'select', options: OCCUPANCY.map((o) => ({ value: o, label: occupancyLabel(o) })), value: flat.occupancy })}
              ${field({ label: 'Share numbers from', name: 'share_from', type: 'number', min: 0, value: flat.share_from ?? '', help: 'Distinctive share numbers on the share certificate.' })}
              ${field({ label: 'Share numbers to', name: 'share_to', type: 'number', min: 0, value: flat.share_to ?? '' })}
              ${field({ label: 'Share certificate number', name: 'share_cert_no', value: flat.share_cert_no ?? '', autocomplete: 'off' })}
              ${field({ label: 'Nominee', name: 'nominee_name', value: flat.nominee_name ?? '', autocomplete: 'off', help: 'As on the nomination form.' })}
              ${field({ label: 'Active (billed)', name: 'active', type: 'checkbox', value: flat.active })}`,
          })
        : html`<dl class="kv">
            <dt>Carpet area</dt><dd>${String(flat.carpet_sqft)} sq ft</dd>
            <dt>Occupancy</dt><dd>${occupancyLabel(flat.occupancy)}</dd>
            <dt>Share certificate</dt><dd>${flat.share_cert_no ?? '—'}</dd>
            <dt>Nominee</dt><dd>${flat.nominee_name ?? '—'}</dd>
          </dl>`}
    `,
  });
}

function updateFlat(r) {
  requireUser(r, 'flat.edit');
  const { db } = r.c;
  const id = idParam(r.params.id);
  const before = one(db, 'SELECT * FROM flats WHERE id = ?', id);
  if (!before) throw new HttpError(404, 'Flat not found');
  const after = {
    floor: optionalCount(r.fields.floor, 'Floor'),
    carpet_sqft: carpetValue(r.fields.carpet_sqft),
    occupancy: text(r.fields.occupancy, 30),
    share_from: optionalCount(r.fields.share_from, 'Share numbers from'),
    share_to: optionalCount(r.fields.share_to, 'Share numbers to'),
    share_cert_no: text(r.fields.share_cert_no, 40) || null,
    nominee_name: text(r.fields.nominee_name, 120) || null,
    active: r.fields.active ? 1 : 0,
  };
  if (!OCCUPANCY.includes(after.occupancy)) throw new UserError('Choose the occupancy.');
  const changed = Object.keys(after).filter((k) => before[k] !== after[k]);
  transaction(db, () => {
    run(
      db,
      'UPDATE flats SET floor = ?, carpet_sqft = ?, occupancy = ?, share_from = ?, share_to = ?, share_cert_no = ?, nominee_name = ?, active = ? WHERE id = ?',
      after.floor,
      after.carpet_sqft,
      after.occupancy,
      after.share_from,
      after.share_to,
      after.share_cert_no,
      after.nominee_name,
      after.active,
      id,
    );
    if (changed.length) appendAudit(db, { actorId: r.user.id, action: 'FLAT_UPDATED', entity: 'flats', entityId: id, payload: { changed } });
  });
  flashRedirect(r, `/admin/flats/${id}`, 'ok', changed.length ? 'Flat saved.' : 'No changes to save.');
}

function usersPage(r) {
  requireUser(r, 'user.manage');
  const { db } = r.c;
  const users = many(
    db,
    `SELECT u.*, f.wing, f.number FROM users u LEFT JOIN flats f ON f.id = u.flat_id ORDER BY u.active DESC, u.role, u.name`,
  );
  const flats = many(db, 'SELECT id, wing, number FROM flats ORDER BY wing, length(number), number');
  const roles = r.user.role === 'CHAIRMAN' ? ROLES : ROLES.filter((x) => x !== 'CHAIRMAN');
  render(r, {
    title: 'Users',
    body: html`
      <h1>Users and logins</h1>
      <p class="muted">Each person signs in with a one-time code sent to the email or mobile number recorded here. A member's login is linked to one flat.</p>
      ${table(
        [{ label: 'Name' }, { label: 'Role' }, { label: 'Relation' }, { label: 'Flat' }, { label: 'Contact' }, { label: 'Last sign-in' }, { label: 'Status' }, { label: '' }],
        users.map((u) => [
          u.name,
          roleLabel(u.role),
          relationLabel(u.relation),
          u.wing ? `${u.wing}-${u.number}` : '—',
          u.phone ? maskPhone(u.phone) : u.email ? maskRecipient(u.email) : '—',
          u.last_login_at ? fmtDateTime(u.last_login_at) : 'Never',
          badge(u.active ? 'Active' : 'Inactive', u.active ? 'good' : 'muted'),
          u.id === r.user.id
            ? html`<span class="muted">You</span>`
            : form({
                action: `/admin/users/${u.id}/toggle`,
                csrf: r.csrf,
                className: 'inline',
                submit: u.active ? 'Deactivate' : 'Activate',
                confirm: u.active ? `Deactivate ${u.name}'s login? They will be signed out.` : undefined,
                body: '',
              }),
        ]),
        { empty: 'No users yet.' },
      )}

      <h2>Add a user</h2>
      ${form({
        action: '/admin/users',
        csrf: r.csrf,
        submit: 'Add user',
        body: html`
          ${field({ label: 'Full name', name: 'name', required: true, autocomplete: 'off' })}
          ${field({ label: 'Email or mobile number', name: 'contact', required: true, placeholder: 'name@example.com or 9876543210', autocomplete: 'off' })}
          ${field({ label: 'Role', name: 'role', type: 'select', required: true, value: 'MEMBER', options: roles.map((x) => ({ value: x, label: roleLabel(x) })) })}
          ${field({ label: 'Relation to the flat (members only)', name: 'relation', type: 'select', options: [{ value: '', label: 'Not a member' }, ...RELATIONS.map((x) => ({ value: x, label: relationLabel(x) }))] })}
          ${field({ label: 'Flat (members only)', name: 'flat_id', type: 'select', options: [{ value: '', label: 'No flat' }, ...flats.map((f) => ({ value: f.id, label: `${f.wing}-${f.number}` }))] })}`,
      })}
    `,
  });
}

function createUser(r) {
  requireUser(r, 'user.manage');
  const { db } = r.c;
  const name = text(r.fields.name, 120);
  if (name.length < 2) throw new UserError('Enter the person’s name.');
  const contact = normalizeIdentifier(r.fields.contact);
  if (!isValidIdentifier(contact)) throw new UserError('Enter an email address, or a 10-digit mobile number.');
  const role = text(r.fields.role, 20);
  if (!ROLES.includes(role)) throw new UserError('Choose a role.');
  if (role === 'CHAIRMAN' && r.user.role !== 'CHAIRMAN') throw new UserError('Only the chairman can add another chairman.');
  const relation = role === 'MEMBER' ? text(r.fields.relation, 20) || null : null;
  if (role === 'MEMBER' && !RELATIONS.includes(relation)) throw new UserError('Choose the relation to the flat: owner, co-owner, tenant or family member.');
  const flatId = optionalCount(r.fields.flat_id, 'Flat');
  if (role === 'MEMBER' && !flatId) throw new UserError('Choose the flat this member belongs to.');
  if (flatId && !one(db, 'SELECT id FROM flats WHERE id = ?', flatId)) throw new UserError('That flat does not exist.');
  const isEmail = contact.includes('@');
  transaction(db, () => {
    if (one(db, 'SELECT id FROM users WHERE phone = ? OR email = ?', contact, contact)) {
      throw new UserError('That email or mobile number is already registered.');
    }
    const { lastId } = run(
      db,
      'INSERT INTO users (name, phone, email, role, relation, flat_id, active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)',
      name,
      isEmail ? null : contact,
      isEmail ? contact : null,
      role,
      relation,
      flatId,
      new Date().toISOString(),
    );
    // The audit entry records the role and the kind of contact, never the contact itself.
    appendAudit(db, { actorId: r.user.id, action: 'USER_CREATED', entity: 'users', entityId: lastId, payload: { role, relation, flatId, contactType: isEmail ? 'email' : 'phone' } });
  });
  flashRedirect(r, '/admin/users', 'ok', `${name} added. They sign in with a code sent to their ${isEmail ? 'email' : 'mobile'}.`);
}

function toggleUser(r) {
  requireUser(r, 'user.manage');
  const { db } = r.c;
  const id = idParam(r.params.id);
  if (id === r.user.id) throw new UserError('You cannot deactivate your own login.');
  const u = one(db, 'SELECT id, name, role, active FROM users WHERE id = ?', id);
  if (!u) throw new HttpError(404, 'User not found');
  if (u.role === 'CHAIRMAN' && r.user.role !== 'CHAIRMAN') throw new UserError('Only the chairman can change a chairman’s login.');
  const next = u.active ? 0 : 1;
  transaction(db, () => {
    run(db, 'UPDATE users SET active = ? WHERE id = ?', next, id);
    appendAudit(db, { actorId: r.user.id, action: 'USER_TOGGLED', entity: 'users', entityId: id, payload: { active: next === 1 } });
  });
  flashRedirect(r, '/admin/users', 'ok', next ? 'Login activated.' : 'Login deactivated. The person is signed out on their next page load.');
}

function productBenchmarkPage(r) {
  requireUser(r, 'admin.view');
  const competitors = [
    ['ADDA', 'Accounting, billing, helpdesk, visitor management, facilities and compliance in one suite.', 'Accounting depth, 150+ action-oriented reports, resident + front-desk + office + gate + clubhouse roles.', 'https://ind.adda.io/society-management-system'],
    ['MyGate', 'Society ERP spanning accounting, maintenance billing, gate, helpdesk, facilities and communication.', 'Ledgers, journals, trial balance, bank reconciliation, GST/TDS workflows and integrated resident app.', 'https://mygate.com/society-management-system/'],
    ['NoBrokerHood', 'Broad society ERP with financial accounting and smart security.', 'Double-entry ledger claims, billing formulas, purchase-to-pay, vendor/inventory, gate hardware and role matrix.', 'https://www.nobrokerhood.com/solutions/nobrokerhood-features'],
    ['ApnaComplex', 'Apartment management and security suite for co-operative societies.', 'Society billing, collection gateway, bank reconciliation, accounting statements, tanker monitoring and helpdesk.', 'https://www.apnacomplex.com/'],
  ];
  const priorities = [
    ['Financial books', 'Gap to close', 'Build a complete, reviewed double-entry ledger, trial balance, fund-wise statements and controlled year-end close. Existing billing, receipts, vouchers and MIS are not a substitute.'],
    ['Evidence-led governance', 'Differentiation to prove', 'Connect each decision to accountable owner, approval, delivery evidence, exception and independent closure. Existing audit/evidence workflows are a foundation, not a completed assurance claim.'],
    ['Resident and committee journeys', 'Partial', 'Finish joined mobile-first journeys for requests, notices, documents, payments, work orders and transparent progress.'],
    ['Gate and field operations', 'Partial', 'Complete guard/resident flows, then validate offline operation and hardware integrations before claiming parity.'],
    ['AI Society Agent', 'Not yet live', 'Build a Marathi/English, read-only, record-grounded assistant with typed tools, source citations and evaluation. Current guidance is deterministic, not generative AI.'],
    ['Privacy and portability', 'Foundation only', 'Prove export, retention, deletion, access review and incident handling; do not market a certification or compliance status without independent evidence.'],
  ];
  render(r, {
    title: 'Product benchmark',
    body: html`
      <h1>ClearBlock · Product benchmark</h1>
      <p class="muted">Leadership view · Public product claims reviewed 28 Dec 2026 · Read-only</p>
      <section class="grid-cards">
        ${card('Market baseline', '4 platforms', 'ADDA · MyGate · NoBrokerHood · ApnaComplex')}
        ${card('ClearBlock posture', 'Evidence-led', 'Governance and traceability as the intended differentiator', 'info')}
        ${card('Largest capability gap', 'Full accounting', 'Double-entry books and financial statements require a separate reviewed build', 'warn')}
      </section>
      <section class="panel">
        <h2>What established platforms already sell</h2>
        <p class="muted">This is a comparison of vendors’ published feature descriptions, not a hands-on product test or independent verification. Each vendor may package features differently by plan, implementation and integration.</p>
        ${table(
          [{ label: 'Platform' }, { label: 'Published positioning' }, { label: 'Notable published capabilities' }, { label: 'Vendor source' }],
          competitors.map(([name, positioning, capabilities, url]) => [html`<strong>${name}</strong>`, positioning, capabilities, html`<a href="${url}" target="_blank" rel="noopener noreferrer">Official feature page ↗</a>`]),
          { empty: 'No benchmark entries.' },
        )}
      </section>
      <section class="panel">
        <h2>ClearBlock capability reality check</h2>
        <p class="muted">Status is based on the repository implementation inventory and current product scope. “Foundation” or “partial” must not be read as production readiness.</p>
        ${table(
          [{ label: 'Capability' }, { label: 'Current status' }, { label: 'Major product work required' }],
          priorities.map(([area, status, work]) => [area, status === 'Gap to close' ? badge(status, 'bad') : status === 'Partial' ? badge(status, 'warn') : status === 'Not yet live' ? badge(status, 'warn') : badge(status, 'info'), work]),
        )}
      </section>
      <section class="panel">
        <h2>Where ClearBlock should win</h2>
        <ol>
          <li><strong>Decision-to-evidence continuity:</strong> no unresolved action disappears behind a “completed” status; evidence and independent verification stay visible.</li>
          <li><strong>Committee handover:</strong> incoming officers can understand what is open, why, who owns it and which source documents support it.</li>
          <li><strong>Financial trust:</strong> every balance must be traceable to a complete ledger and bank evidence; uncertain figures must be flagged, not dressed up as certainty.</li>
          <li><strong>Marathi-first guidance:</strong> make complex society work understandable without pretending guidance is legal, accounting or audit advice.</li>
        </ol>
      </section>
      <section class="panel">
        <h2>Commercial and validation notes</h2>
        <ul>
          <li>Public pages reviewed do not provide a reliable like-for-like total price for the same flat count, modules, support and implementation. Obtain written quotes; do not infer a market price from third-party blogs.</li>
          <li>Ask each vendor for a live workflow demonstration using the society’s own anonymised billing cases, bank statement, deposit lifecycle, complaint escalation and committee handover.</li>
          <li>Request written answers on data location, subprocessors, retention, complete export, deletion, role access, incident response, offline gate operation and exit assistance.</li>
          <li>Do not treat a vendor’s certification, customer count or performance claim as independently verified by this benchmark.</li>
        </ul>
        <p class="muted">Benchmark method: public vendor product pages only; checked 28 Dec 2026. No competitor account access, paid demo, pricing quote, security audit or feature acceptance test was performed. Revalidate before procurement decisions.</p>
      </section>
      <p><a href="/admin">← Back to society overview</a></p>
    `,
  });
}

function auditPage(r) {
  requireUser(r, 'audit.view');
  const { db } = r.c;
  const chain = verifyAuditChain(db);
  const rows = many(
    db,
    `SELECT a.seq, a.ts, a.action, a.entity, a.entity_id, a.payload, u.name AS actor
       FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id
      ORDER BY a.seq DESC LIMIT 200`,
  );
  render(r, {
    title: 'Audit log',
    body: html`
      <h1>Audit log</h1>
      <p>${chain.ok
        ? html`${badge('Intact', 'good')} ${chain.rows} entries checked. Every entry is chained to the one before it, so an edit or a deletion would show here.`
        : html`${badge('Broken', 'bad')} The chain breaks at entry ${chain.brokenAt}: ${chain.reason}.`}</p>
      <p class="muted">The newest 200 entries are shown. Nothing in this log can be edited from the application.</p>
      ${table(
        [{ label: '#', align: 'right' }, { label: 'When' }, { label: 'Who' }, { label: 'Action' }, { label: 'Record' }, { label: 'Details' }],
        rows.map((a) => [
          String(a.seq),
          fmtDateTime(a.ts),
          a.actor ?? 'System',
          a.action,
          a.entity_id ? `${a.entity} ${a.entity_id}` : a.entity,
          String(a.payload).slice(0, 140),
        ]),
        { empty: 'The log is empty.' },
      )}`,
  });
}


function requestsPage(r) {
  requireUser(r, 'admin.view');
  const rows = many(r.c.db,
    `SELECT q.*, u.name AS member_name, f.wing, f.number, a.name AS assignee_name,
            (SELECT COUNT(*) FROM work_orders w WHERE w.member_request_id = q.id) AS linked_work_order_count,
            (SELECT GROUP_CONCAT(w.id || ':' || w.status, ', ') FROM work_orders w WHERE w.member_request_id = q.id) AS linked_work_orders
       FROM member_requests q
       LEFT JOIN users u ON u.id = q.user_id
       LEFT JOIN users a ON a.id = q.assignee_user_id
       LEFT JOIN flats f ON f.id = q.flat_id
      ORDER BY CASE q.status WHEN 'OPEN' THEN 0 ELSE 1 END, q.id DESC LIMIT 200`);
  const today = istDate();
  const ageDays = (q) => Math.max(0, Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${q.created_at.slice(0, 10)}T00:00:00Z`)) / 86400000));
  const agedOpen = rows.filter((q) => q.status === 'OPEN' && ageDays(q) >= 7).length;
  const canAssign = can(r.user, 'maintenance.manage');
  const officers = canAssign ? many(r.c.db, "SELECT id, name, role FROM users WHERE active = 1 AND role <> 'MEMBER' ORDER BY name COLLATE NOCASE") : [];
  const labels = { CORRECTION: 'Profile correction', MAINTENANCE: 'Maintenance complaint', GRIEVANCE: 'Grievance', ERASURE: 'Data erasure' };
  render(r, {
    title: 'Member requests',
    body: html`
      <h1>Society service desk</h1>
      <p class="muted">One place to track member complaints and requests. Start with open items; record closure only after the member's issue is addressed.</p>
      <section class="grid-cards">
        ${card('Open requests', String(rows.filter((q) => q.status === 'OPEN').length), 'Needs office attention', rows.some((q) => q.status === 'OPEN') ? 'warn' : 'good')}
        ${card('Closed requests', String(rows.filter((q) => q.status === 'DONE').length), 'Marked complete')}
        ${card('Total received', String(rows.length), 'Latest 200 requests')}
        ${card('Open 7+ days', String(agedOpen), 'Ageing indicator, not an invented SLA', agedOpen ? 'warn' : 'good')}
      </section>
      ${table(
        [{ label: 'Received' }, { label: 'Age' }, { label: 'Flat / member' }, { label: 'Category' }, { label: 'Request' }, { label: 'Accountable officer' }, { label: 'Status' }, { label: 'Member-visible progress' }, { label: 'Linked maintenance job' }, { label: 'Action' }],
        rows.map((q) => [
          fmtDate(q.created_at.slice(0, 10)),
          q.status === 'OPEN' && ageDays(q) >= 14 ? badge(`${ageDays(q)} days open`, 'bad') : q.status === 'OPEN' && ageDays(q) >= 7 ? badge(`${ageDays(q)} days open`, 'warn') : `${ageDays(q)} days`,
          q.wing ? `${q.wing}-${q.number} · ${q.member_name ?? 'Member'}` : (q.member_name ?? 'Member'),
          labels[q.kind] ?? q.kind,
          q.body,
          q.status === 'OPEN' && canAssign
            ? form({ action: `/admin/requests/${q.id}/assign`, csrf: r.csrf, submit: 'Save owner', body: field({ label: 'Internal owner', name: 'assignee_user_id', type: 'select', value: q.assignee_user_id ?? '', options: [{ value: '', label: 'Needs triage / unassign' }, ...officers.map((u) => ({ value: u.id, label: `${u.name} · ${u.role}` }))] }) })
            : (q.assignee_name || (q.status === 'OPEN' ? 'Needs triage' : '—')),
          html`${badge(q.status === 'DONE' ? 'Closed' : 'Open', q.status === 'DONE' ? 'good' : 'warn')}${q.updated_at ? html`<br><small>Updated ${fmtDate(q.updated_at.slice(0, 10))}</small>` : ''}`,
          q.status === 'OPEN' && canAssign
            ? form({ action: `/admin/requests/${q.id}/update`, csrf: r.csrf, submit: 'Save update', body: field({ label: 'Progress update visible to member', name: 'progress_note', type: 'textarea', rows: 2, value: q.progress_note ?? '', placeholder: 'What has been checked or what happens next?' }) })
            : (q.progress_note || '—'),
          q.linked_work_order_count > 0
            ? html`<a href="/admin/work-orders">${q.linked_work_order_count} job(s) · ${q.linked_work_orders}</a>`
            : q.status === 'OPEN' && q.kind === 'MAINTENANCE' && canAssign
              ? html`<a class="button small" href="/admin/work-orders?request_id=${q.id}">Create linked work order</a>`
              : '—',
          q.status === 'OPEN'
            ? html`<form method="post" action="/admin/requests/${q.id}/done"><input type="hidden" name="_csrf" value="${r.csrf}"><button type="submit" class="small">Mark resolved</button></form>`
            : '—',
        ]),
        { empty: 'No member requests have been received.' },
      )}
      <p class="muted">For privacy, do not copy sensitive identity or bank details into request notes.</p>
    `,
  });
}

function assignRequest(r) {
  requireUser(r, 'maintenance.manage');
  const id = idParam(r.params.id);
  const row = one(r.c.db, 'SELECT id, status, assignee_user_id FROM member_requests WHERE id = ?', id);
  if (!row) throw new HttpError(404, 'That request could not be found.');
  if (row.status !== 'OPEN') throw new UserError('Only open requests can be assigned. Reopen the request through the approved process before changing ownership.');
  const rawAssignee = String(r.fields.assignee_user_id ?? '').trim();
  let assigneeId = null;
  if (rawAssignee) {
    if (!/^\d+$/.test(rawAssignee) || !Number.isSafeInteger(Number(rawAssignee)) || Number(rawAssignee) <= 0) throw new UserError('Choose a valid committee officer.');
    assigneeId = Number(rawAssignee);
    if (!one(r.c.db, "SELECT id FROM users WHERE id = ? AND active = 1 AND role <> 'MEMBER'", assigneeId)) throw new UserError('Choose an active committee officer.');
  }
  transaction(r.c.db, () => {
    run(r.c.db, 'UPDATE member_requests SET assignee_user_id = ? WHERE id = ? AND status = \'OPEN\'', assigneeId, id);
    appendAudit(r.c.db, { actorId: r.user.id, action: 'MEMBER_REQUEST_ASSIGNED', entity: 'member_requests', entityId: id, payload: { from: row.assignee_user_id, to: assigneeId } });
  });
  flashRedirect(r, '/admin/requests', 'ok', assigneeId ? 'Request owner updated.' : 'Request returned to the triage queue.');
}

function updateRequestProgress(r) {
  requireUser(r, 'maintenance.manage');
  const id = idParam(r.params.id);
  const row = one(r.c.db, 'SELECT id, status, progress_note FROM member_requests WHERE id = ?', id);
  if (!row) throw new HttpError(404, 'That request could not be found.');
  if (row.status !== 'OPEN') throw new UserError('Progress updates can only be added to an open request.');
  const note = text(r.fields.progress_note, 1000);
  if (note.length < 5) throw new UserError('Write a useful progress update of at least 5 characters.');
  const now = new Date().toISOString();
  transaction(r.c.db, () => {
    run(r.c.db, "UPDATE member_requests SET progress_note = ?, updated_at = ? WHERE id = ? AND status = 'OPEN'", note, now, id);
    appendAudit(r.c.db, { actorId: r.user.id, action: 'MEMBER_REQUEST_PROGRESS_UPDATED', entity: 'member_requests', entityId: id, payload: { noteLength: note.length, previousNoteLength: (row.progress_note ?? '').length } });
  });
  flashRedirect(r, '/admin/requests', 'ok', 'Member-visible progress update saved.');
}

function resolveRequest(r) {
  requireUser(r, 'admin.view');
  const id = idParam(r.params.id);
  const row = one(r.c.db, 'SELECT id, status, kind FROM member_requests WHERE id = ?', id);
  if (!row) throw new HttpError(404, 'That request could not be found.');
  if (row.status === 'DONE') {
    flashRedirect(r, '/admin/requests', 'info', 'This request is already closed.');
    return;
  }
  const activeJobs = one(r.c.db, "SELECT COUNT(*) AS n FROM work_orders WHERE member_request_id = ? AND status IN ('OPEN','IN_PROGRESS')", id).n;
  if (activeJobs > 0) throw new UserError('Complete or cancel the linked maintenance work order(s) before resolving this member request.');
  const resolvedAt = new Date().toISOString();
  transaction(r.c.db, () => {
    run(r.c.db, "UPDATE member_requests SET status = 'DONE', resolved_at = ? WHERE id = ? AND status = 'OPEN'", resolvedAt, id);
    appendAudit(r.c.db, { actorId: r.user.id, action: 'MEMBER_REQUEST_RESOLVED', entity: 'member_requests', entityId: id, payload: { kind: row.kind, resolvedAt } });
  });
  flashRedirect(r, '/admin/requests', 'ok', 'Request marked as resolved.');
}

export function adminRoutes(router) {
  router
    .get('/admin', overview)
    .get('/admin/flats', flatsPage)
    .post('/admin/flats', createFlat, { back: '/admin/flats' })
    .get('/admin/flats/:id', flatPage)
    .post('/admin/flats/:id', updateFlat, { back: (p) => `/admin/flats/${p.id}` })
    .get('/admin/users', usersPage)
    .post('/admin/users', createUser, { back: '/admin/users' })
    .post('/admin/users/:id/toggle', toggleUser, { back: '/admin/users' })
    .get('/admin/audit', auditPage)
    .get('/admin/product-benchmark', productBenchmarkPage)
    .get('/admin/requests', requestsPage)
    .post('/admin/requests/:id/assign', assignRequest, { back: '/admin/requests' })
    .post('/admin/requests/:id/update', updateRequestProgress, { back: '/admin/requests' })
    .post('/admin/requests/:id/done', resolveRequest, { back: '/admin/requests' });
}
