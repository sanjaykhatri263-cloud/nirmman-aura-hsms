import { addDays, istDate } from './dates.js';
import { many, one, run, transaction } from './db.js';
import { appendAudit } from './audit.js';
import { can } from './auth.js';
import { dataTrustFindings } from './data-trust.js';
import { financeAssuranceSnapshot } from './finance-assurance.js';
import { utilityInvoiceSnapshot } from './utility-invoice-assurance.js';
import { utilityReconciliationSnapshot } from './utility-reconciliation.js';
import { badge, card, fmtDate, html, table } from './html.js';
import { flashRedirect, render, requireUser, text, UserError, validDate } from './pages/common.js';

/**
 * A plain-language daily brief assembled from existing operational registers.
 * It is deliberately read-only: it prioritises work but never changes a record.
 */

/**
 * Cross-register attention signals for the daily brief. These are grouped prompts,
 * not a second ledger: every item links back to the authoritative source register.
 */
export function attentionSignalKey(signal) {
  return `attention:${signal.area}|${signal.title}|${signal.href}`;
}

export function operatingAttentionSnapshot(db, today = istDate()) {
  const signals = [];
  const add = (priority, area, title, count, detail, href) => {
    if (count > 0) signals.push({ priority, area, title, count, detail, href });
  };
  const trust = dataTrustFindings(db, today);
  for (const item of trust.filter(x => x.severity === 'HIGH' || x.severity === 'REVIEW')) {
    add(item.severity === 'HIGH' ? 'HIGH' : 'REVIEW', 'Data integrity', item.title,
      item.count, 'Compare the original source records before changing anything. This is a review signal, not a finding of fault.', item.href);
  }
  const utility = utilityReconciliationSnapshot(db);
  add('REVIEW','Utility evidence','Physical utility records without a linked voucher',utility.unlinkedCount,
    'Check whether the supply is unpaid, recorded elsewhere or still needs a voucher link.','/admin/utility-reconciliation');
  add('HIGH','Utility evidence','Supplier details differ between delivery and voucher',utility.supplierMismatchCount,
    'Compare the supplier identity against the challan, invoice and vendor directory.','/admin/utility-reconciliation');
  add('REVIEW','Utility evidence','Approved utility vouchers without linked resource evidence',utility.vouchersWithoutEvidenceCount,
    'Check whether a meter/bill reference or tanker challan should be linked.','/admin/utility-reconciliation');
  add('REVIEW','Utility evidence','Approved utility vouchers missing an invoice reference',utility.missingInvoiceCount,
    'Review the original invoice and voucher attachment.','/admin/utility-reconciliation');
  add('REVIEW','Utility evidence','Utility records linked to vouchers that are not approved',utility.notApprovedCount,
    'Do not treat a pending or rejected voucher as approved spend.','/admin/vouchers');
  const invoice = utilityInvoiceSnapshot(db);
  add('REVIEW','Invoice measurement','Utility invoice measurements awaiting independent verification',invoice.pending.length,
    'A different authorised checker should compare the captured quantity and service period with the source invoice.','/admin/utility-invoice-assurance');
  const comparisonsNeedingReview = invoice.comparisons.filter(x => x.comparison !== 'MATCH');
  add('HIGH','Invoice measurement','Verified utility measurements need a source review',comparisonsNeedingReview.length,
    'A variance or missing source comparison is a prompt to inspect evidence; it does not prove overbilling, leakage or wastage.','/admin/utility-invoice-assurance');
  const finance = financeAssuranceSnapshot(db);
  const financeGroups = new Map();
  for (const item of finance.exceptions) {
    const key = item.title+'|'+item.href+'|'+item.severity;
    const prior = financeGroups.get(key);
    if (prior) prior.count += 1;
    else financeGroups.set(key,{...item,count:1});
  }
  for (const item of financeGroups.values()) {
    add(item.severity === 'bad' ? 'HIGH' : item.severity === 'warn' ? 'REVIEW' : 'INFO',
      'Financial control', item.title, item.count, item.action, item.href);
  }
  const rank = { HIGH:0, REVIEW:1, INFO:2 };
  signals.sort((a,b)=>rank[a.priority]-rank[b.priority] || b.count-a.count || a.title.localeCompare(b.title));
  return {
    signals,
    highCount:signals.filter(x=>x.priority==='HIGH').reduce((n,x)=>n+x.count,0),
    reviewCount:signals.filter(x=>x.priority==='REVIEW').reduce((n,x)=>n+x.count,0),
    infoCount:signals.filter(x=>x.priority==='INFO').reduce((n,x)=>n+x.count,0),
    signalGroups:signals.length,
  };
}

function dailyBriefPage(r) {
  requireUser(r, 'admin.view');
  const db = r.c.db;
  const today = istDate();
  const weekEnd = addDays(today, 7);
  const attention = operatingAttentionSnapshot(db, today);
  const canCreateFollowUp = can(r.user, 'governance.manage');
  const officers = canCreateFollowUp ? many(db, "SELECT id, name, role FROM users WHERE active = 1 AND role <> 'MEMBER' ORDER BY name COLLATE NOCASE") : [];
  const attentionRows = attention.signals.slice(0, 12).map(x => [
    badge(x.priority === 'HIGH' ? 'High attention' : x.priority === 'REVIEW' ? 'Review' : 'Information', x.priority === 'HIGH' ? 'bad' : x.priority === 'REVIEW' ? 'warn' : 'muted'),
    html`<strong>${x.title}</strong><small class="muted">${x.area} · ${x.count} record(s)</small>`,
    x.detail,
    html`<a href="${x.href}">Open source ↗</a>
      ${canCreateFollowUp ? html`<form method="post" action="/admin/attention-follow-ups" class="form" style="min-width:220px;margin-top:.5rem">
        <input type="hidden" name="_csrf" value="${r.csrf}">
        <input type="hidden" name="signal_key" value="${attentionSignalKey(x)}">
        <label>Owner<select name="owner_user_id" required><option value="">Choose officer</option>${officers.map(u=>html`<option value="${u.id}">${u.name} · ${u.role}</option>`)}</select></label>
        <label>Target date<input type="date" name="due_on" min="${today}" value="${weekEnd}" required></label>
        <button type="submit" class="small">Create follow-up</button>
      </form>` : ''}`,
  ]);

  const actions = many(db, `SELECT a.id, a.title, COALESCE(u.name, a.assigned_to, 'Unassigned') AS owner,
      a.assignee_user_id, a.due_on, a.status, CASE WHEN a.assignee_user_id IS NOT NULL OR trim(a.assigned_to) <> '' THEN 1 ELSE 0 END AS has_owner, NULL AS priority, 'Committee action' AS kind
    FROM committee_actions a
    LEFT JOIN users u ON u.id = a.assignee_user_id
    WHERE a.status IN ('OPEN','IN_PROGRESS')`);
  const jobs = many(db, `SELECT w.id, w.title, COALESCE(u.name, v.name, 'Unassigned') AS owner,
      w.assignee_user_id, w.due_on, w.status, CASE WHEN w.assignee_user_id IS NOT NULL OR w.vendor_id IS NOT NULL THEN 1 ELSE 0 END AS has_owner, w.priority, 'Work order' AS kind
    FROM work_orders w
    LEFT JOIN vendors v ON v.id = w.vendor_id
    LEFT JOIN users u ON u.id = w.assignee_user_id
    WHERE w.status IN ('OPEN','IN_PROGRESS')`);

  // Bring four additional authoritative registers into the same read-only action view.
  // A member who submitted a request is not its operational owner. The current
  // request register has no officer-assignment field, so open requests must be
  // surfaced as needing triage rather than appearing falsely assigned.
  const requests = many(db, `SELECT q.id, q.body AS title, COALESCE(u.name, 'Needs triage') AS owner,
      q.assignee_user_id, NULL AS due_on, q.status, q.created_at, CASE WHEN q.assignee_user_id IS NOT NULL THEN 1 ELSE 0 END AS has_owner, NULL AS priority, 'Member request' AS kind
    FROM member_requests q LEFT JOIN users u ON u.id = q.assignee_user_id
    WHERE q.status = 'OPEN'`);
  const compliance = many(db, `SELECT id, title, 'Compliance owner' AS owner,
      NULL AS assignee_user_id, due_on, status, 1 AS has_owner, NULL AS priority, 'Compliance' AS kind
    FROM compliance_items WHERE status NOT IN ('DONE','NOT_APPLICABLE') AND due_on IS NOT NULL`);
  const obligations = many(db, `SELECT o.id, o.title, COALESCE(u.name, 'Unassigned') AS owner,
      o.owner_user_id AS assignee_user_id, o.due_on, o.status, CASE WHEN o.owner_user_id IS NOT NULL THEN 1 ELSE 0 END AS has_owner, NULL AS priority, 'Contract obligation' AS kind
    FROM contract_obligations o LEFT JOIN users u ON u.id = o.owner_user_id
    WHERE o.status IN ('OPEN','IN_PROGRESS')`);
  const renewals = many(db, `SELECT c.id, c.title, v.name AS owner,
      NULL AS assignee_user_id, c.end_on AS due_on, c.status, 1 AS has_owner, NULL AS priority, 'Contract renewal' AS kind
    FROM service_contracts c JOIN vendors v ON v.id = c.vendor_id
    WHERE c.status = 'ACTIVE' AND c.end_on IS NOT NULL
      AND date(c.end_on) <= date(?, '+' || c.notice_days || ' days')`, today);

  const all = [...actions, ...jobs, ...requests, ...compliance, ...obligations, ...renewals].map((item) => ({
    ...item,
    ageDays: item.created_at ? Math.max(0, Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${item.created_at.slice(0, 10)}T00:00:00Z`)) / 86400000)) : null,
    overdue: Boolean(item.due_on && item.due_on < today),
    dueSoon: Boolean(item.due_on && item.due_on >= today && item.due_on <= weekEnd),
    unassigned: item.has_owner === 0,
    href: ({ 'Work order': '/admin/work-orders', 'Committee action': '/admin/actions', 'Member request': '/admin/requests', Compliance: '/admin/compliance', 'Contract obligation': '/admin/contracts', 'Contract renewal': '/admin/contracts' })[item.kind] ?? '/admin/today',
  })).sort((a, b) => {
    const rank = (x) => x.overdue ? 0 : x.priority === 'URGENT' ? 1 : x.priority === 'HIGH' ? 2 : x.unassigned ? 3 : x.ageDays >= 7 ? 4 : x.dueSoon ? 5 : 6;
    return rank(a) - rank(b) || (a.due_on || '9999').localeCompare(b.due_on || '9999');
  });

  const overdue = all.filter((x) => x.overdue);
  const unassigned = all.filter((x) => x.unassigned);
  const dueSoon = all.filter((x) => x.dueSoon);
  const roleGuidance = {
    CHAIRMAN: ['Review overdue commitments and unblock escalations.', 'प्रलंबित कामांचा आढावा घ्या आणि अडथळे दूर करा.'],
    SECRETARY: ['Coordinate owners, member communication and committee follow-ups.', 'जबाबदार व्यक्ती, सभासद संवाद आणि समितीचा पाठपुरावा समन्वित करा.'],
    TREASURER: ['Check work that may affect approvals, vendor commitments or budgets.', 'मंजुरी, पुरवठादार बांधिलकी किंवा अंदाजपत्रकावर परिणाम करणाऱ्या कामांची तपासणी करा.'],
    AUDITOR: ['Review overdue items and check that closure evidence is recorded.', 'प्रलंबित बाबी तपासा आणि काम पूर्ण झाल्याचा पुरावा नोंदवला आहे का ते पाहा.'],
  };
  const guidance = roleGuidance[r.user.role] ?? ['Start with the highest-priority item and ask the responsible office bearer for an update.', 'सर्वाधिक प्राधान्याच्या कामापासून सुरुवात करा आणि जबाबदार पदाधिकाऱ्याकडून माहिती घ्या.'];

  const focusRows = all.slice(0, 12).map((x) => [
    html`<a href="${x.href}">${x.title}</a>`,
    x.kind,
    x.owner,
    x.kind === 'Member request' ? `Received ${x.ageDays} days ago` : x.due_on ? fmtDate(x.due_on) : 'Date not set',
    x.overdue ? badge('Overdue', 'bad') : x.priority === 'URGENT' ? badge('Urgent', 'bad') : x.priority === 'HIGH' ? badge('High priority', 'warn') : x.unassigned ? badge('Needs triage', 'warn') : x.kind === 'Member request' && x.ageDays >= 14 ? badge(`Open ${x.ageDays} days`, 'bad') : x.kind === 'Member request' && x.ageDays >= 7 ? badge(`Open ${x.ageDays} days`, 'warn') : x.dueSoon ? badge('Due soon', 'warn') : badge('Open', 'info'),
  ]);

  render(r, { title: 'Today · Guided operations', body: html`
    <section class="workspace-panel">
      <div class="workspace-heading">
        <div>
          <span class="workspace-kicker" data-en="YOUR DAILY BRIEF" data-mr="तुमचा दैनिक आढावा">YOUR DAILY BRIEF</span>
          <h1 data-en="What needs attention today?" data-mr="आज कोणत्या बाबींवर लक्ष द्यायचे?">What needs attention today?</h1>
          <p class="muted" data-en="A simple starting point for committee work. The system brings existing tasks, member requests, compliance dates and contract commitments together and suggests where to begin." data-mr="समितीच्या कामासाठी सोपी सुरुवात. प्रणाली कामे, सभासद विनंत्या, अनुपालन तारखा आणि करारातील बांधिलकी एकत्र आणते आणि कुठून सुरुवात करावी हे सुचवते.">A simple starting point for committee work. The system brings existing tasks, member requests, compliance dates and contract commitments together and suggests where to begin.</p>
        </div>
        <span class="workspace-role">${r.user.role}</span>
      </div>
      <p><strong data-en="Your role's focus" data-mr="तुमच्या भूमिकेचे प्राधान्य">Your role's focus</strong><br><span data-en="${guidance[0]}" data-mr="${guidance[1]}">${guidance[0]}</span></p>
      <p class="muted">As of ${fmtDate(today)} · Live from the existing registers</p>
    </section>

    <section class="grid-cards task-kpis" aria-label="Daily work summary">
      ${card('Open tasks', String(all.length), 'Tasks, requests, compliance & contracts', all.length ? 'info' : 'good')}
      ${card('Overdue', String(overdue.length), 'Past their target date', overdue.length ? 'bad' : 'good')}
      ${card('Need an owner', String(unassigned.length), 'Assignment is missing', unassigned.length ? 'warn' : 'good')}
      ${card('Due in 7 days', String(dueSoon.length), 'Upcoming commitments', dueSoon.length ? 'warn' : 'good')}
      ${card('Requests 7+ days', String(all.filter((x) => x.kind === 'Member request' && x.ageDays >= 7).length), 'Ageing, not an SLA breach', all.some((x) => x.kind === 'Member request' && x.ageDays >= 7) ? 'warn' : 'good')}
    </section>

    <section class="panel">
      <h2 data-en="Connected control radar" data-mr="एकत्रित नियंत्रण रडार">Connected control radar</h2>
      <p class="muted" data-en="These signals come from data integrity, utility evidence, invoice measurement and financial assurance. They are grouped prompts, not new transactions. Open the source register to verify the original records." data-mr="हे संकेत डेटा अचूकता, युटिलिटी पुरावे, बिल मोजमाप आणि आर्थिक तपासणीतून येतात. हे तपासणीसाठीचे संकेत आहेत; नवीन व्यवहार नाहीत. मूळ नोंदी तपासण्यासाठी संबंधित नोंदवही उघडा.">These signals come from data integrity, utility evidence, invoice measurement and financial assurance. They are grouped prompts, not new transactions. Open the source register to verify the original records.</p>
      ${table([{label:'Priority'},{label:'Signal / register'},{label:'Why it matters / next step'},{label:'Source'}], attentionRows, {empty:'No control signals were detected in these connected registers. This is not a completeness or audit certificate.'})}
      <p class="muted">Showing up to 12 signal groups. Counts reflect records currently captured in HSMS. A signal may overlap another register's review queue; do not add counts across modules as if they were unique incidents.</p>
    </section>

    <h2 data-en="Start here · Priority queue" data-mr="येथून सुरुवात करा · प्राधान्य यादी">Start here · Priority queue</h2>
    <p class="muted" data-en="Overdue work appears first, followed by unassigned and upcoming work. Open a register to review or update the record." data-mr="प्रथम मुदत संपलेली कामे, त्यानंतर जबाबदार व्यक्ती नसलेली आणि जवळ येणारी कामे दिसतात. नोंद तपासण्यासाठी किंवा बदलण्यासाठी संबंधित नोंदवही उघडा.">Overdue work appears first, followed by unassigned and upcoming work. Open a register to review or update the record.</p>
    ${table([{ label: 'Work item' }, { label: 'Type' }, { label: 'Responsible person / vendor' }, { label: 'Target date / received' }, { label: 'Next signal' }], focusRows, { empty: 'No open items were found in the connected registers. Check source records and real-world obligations separately.' })}

    <h2 data-en="A simple 4-step routine" data-mr="सोपे ४ टप्प्यांचे नियोजन">A simple 4-step routine</h2>
    <section class="grid-cards">
      ${card('1 · Review', 'Read the issue', 'Confirm what is actually pending before acting.')}
      ${card('2 · Own', 'Name one responsible person', 'Use the relevant action or work-order register.')}
      ${card('3 · Date', 'Set a realistic due date', 'Agree a target and communicate it to the owner.')}
      ${card('4 · Prove', 'Record closure evidence', 'Add a work note or evidence reference before closing.')}
    </section>

    <h2 data-en="Go directly to a register" data-mr="थेट नोंदवही उघडा">Go directly to a register</h2>
    <div class="workspace-links">
      <a class="workspace-link" href="/admin/tasks"><span data-en="All tasks" data-mr="सर्व कामे">All tasks</span><span>↗</span></a>
      <a class="workspace-link" href="/admin/my-work"><span data-en="My assigned work" data-mr="माझी नेमलेली कामे">My assigned work</span><span>↗</span></a>
      <a class="workspace-link" href="/admin/requests"><span data-en="Member service desk" data-mr="सभासद सेवा केंद्र">Member service desk</span><span>↗</span></a>
      <a class="workspace-link" href="/admin/compliance"><span data-en="Compliance calendar" data-mr="अनुपालन दिनदर्शिका">Compliance calendar</span><span>↗</span></a>
      <a class="workspace-link" href="/admin/digital-twin"><span data-en="Society Digital Twin" data-mr="सोसायटी डिजिटल ट्विन">Society Digital Twin</span><span>↗</span></a>
      <a class="workspace-link" href="/admin/intelligence"><span data-en="Intelligence radar" data-mr="इंटेलिजन्स रडार">Intelligence radar</span><span>↗</span></a>
    </div>
    <p class="muted" data-en="This is a prioritisation aid, not an automatic instruction. Counts only reflect records entered in HSMS; compliance dates and contract terms must be professionally verified. An empty queue does not prove that no real-world work is pending. No record is changed by opening this page." data-mr="हे प्राधान्य ठरवण्यासाठीचे सहाय्यक साधन आहे; स्वयंचलित आदेश नाही. संख्या HSMS मध्ये नोंदवलेल्या माहितीवर आधारित आहेत. यादी रिकामी असणे म्हणजे प्रत्यक्षात कोणतेही काम बाकी नाही असे सिद्ध होत नाही. हे पृष्ठ उघडल्याने कोणतीही नोंद बदलत नाही.">This is a prioritisation aid, not an automatic instruction. Counts only reflect records entered in HSMS; an empty queue does not prove that no real-world work is pending. No record is changed by opening this page.</p>
  `});
}

function createAttentionFollowUp(r) {
  requireUser(r, 'governance.manage');
  const db = r.c.db;
  const key = text(r.fields.signal_key, 1200);
  const signal = operatingAttentionSnapshot(db).signals.find(item => attentionSignalKey(item) === key);
  if (!signal) throw new UserError('This signal has changed or is no longer active. Refresh Today and review the source register.');
  const ownerRaw = text(r.fields.owner_user_id, 12);
  const ownerId = Number(ownerRaw);
  const due = text(r.fields.due_on, 10);
  if (!/^[0-9]+$/.test(ownerRaw) || !Number.isSafeInteger(ownerId) || ownerId <= 0 ||
      !one(db, "SELECT id FROM users WHERE id = ? AND active = 1 AND role <> 'MEMBER'", ownerId)) {
    throw new UserError('Choose an active committee officer as the accountable owner.');
  }
  if (!validDate(due) || due < istDate()) throw new UserError('Choose today or a future target date.');
  const existing = one(db, "SELECT id FROM committee_actions WHERE attention_source_key = ? AND status IN ('OPEN','IN_PROGRESS')", key);
  if (existing) {
    flashRedirect(r, '/admin/actions', 'info', 'An active follow-up already exists for this signal. Open the action tracker to update it.');
    return;
  }
  const owner = one(db, 'SELECT name FROM users WHERE id = ?', ownerId);
  const title = `Review: ${signal.title}`.slice(0, 240);
  const details = [`Control signal: ${signal.title} (${signal.count} record(s)).`, signal.detail,
    `Source register: ${signal.href}`,
    'Review the underlying evidence and record the outcome. This prompt is not a finding of fault or a legal/compliance conclusion.'
  ].join(' ');
  const now = new Date().toISOString();
  transaction(db, () => {
    const saved = run(db, `INSERT INTO committee_actions
      (title, details, assigned_to, assignee_user_id, due_on, status, created_by, created_at, updated_at, attention_source_key)
      VALUES (?, ?, ?, ?, ?, 'OPEN', ?, ?, ?, ?)`,
      title, details, owner.name, ownerId, due, r.user.id, now, now, key);
    appendAudit(db, { actorId: r.user.id, action: 'ATTENTION_SIGNAL_FOLLOW_UP_CREATED', entity: 'committee_actions', entityId: saved.lastId,
      payload: { sourceKey: key, title, ownerId, dueOn: due, sourceHref: signal.href } });
  });
  flashRedirect(r, '/admin/actions', 'ok', 'Accountable follow-up created. Track its owner, target date and closure in the Action Tracker.');
}
export function guidedOperationsRoutes(router) {
  router.get('/admin/today', dailyBriefPage)
    .post('/admin/attention-follow-ups', createAttentionFollowUp, { back: '/admin/today' });
}
