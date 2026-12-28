import { appendAudit } from '../audit.js';
import { istDate } from '../dates.js';
import { many, one, run, transaction } from '../db.js';
import { addDocumentVersion, confirmFields, documentCompleteness, readDocument, REQUIRED_FLAT_DOCS, storeNewDocument } from '../documents.js';
import { fieldSpecs } from '../fields.js';
import { badge, card, field, fmtDate, fmtDateTime, fmtPeriod, form, html, inr, table, toneFor } from '../html.js';
import { HttpError, sendDownload } from '../http.js';
import { receiptToken } from '../ops.js';
import { statementFor } from '../payments.js';
import {
  amountInWords,
  attempt,
  attemptAsync,
  BILL_STATUS,
  checkUpload,
  DOC_LABELS,
  DOC_STATUS,
  depositKindLabel,
  depositStatusLabel,
  financialYearStart,
  flashRedirect,
  idParam,
  requireUser,
  labelOf,
  MEMBER_DOC_TYPES,
  occupancyLabel,
  PAYMENT_STATUS,
  purposeLabel,
  REQUEST_KINDS,
  render,
  text,
  UserError,
} from './common.js';

/** Member pages: account home, statement, receipts, documents, notices, requests and data export. */

const REQUEST_LABEL = Object.fromEntries(REQUEST_KINDS);

/** The member's flat. Users not linked to a flat get a clear message instead of an empty account. */
function needFlat(r) {
  const flat = r.user.flat_id ? one(r.c.db, 'SELECT * FROM flats WHERE id = ?', r.user.flat_id) : null;
  if (!flat) throw new HttpError(403, 'Your login is not linked to a flat yet, so there is no account to show. Ask the society office to link it.');
  return flat;
}

/** Documents the member may change: only those of their own flat. Other flats get a plain 404. */
function ownDocument(r, id) {
  const doc = one(r.c.db, 'SELECT * FROM documents WHERE id = ? AND flat_id = ?', id, r.user.flat_id ?? -1);
  if (!doc) throw new HttpError(404, 'Document not found');
  return doc;
}

/** Documents the member may read: their own flat's, plus society documents that the office has verified. */
function readableDocument(r, id) {
  const doc = one(r.c.db, 'SELECT * FROM documents WHERE id = ?', id);
  const own = doc !== null && doc.flat_id !== null && doc.flat_id === r.user.flat_id;
  const shared = doc !== null && doc.scope === 'SOCIETY' && doc.status === 'VERIFIED';
  if (!doc || (!own && !shared)) throw new HttpError(404, 'Document not found');
  return doc;
}

function currentRelation(r) {
  return one(r.c.db, 'SELECT relation FROM users WHERE id = ?', r.user.id)?.relation ?? null;
}

/** Notices this member may read. Owner-only notices go to owners and co-owners. Committee notices never reach members. */
function noticesFor(r, limit) {
  if (r.user.role !== 'MEMBER') {
    return many(r.c.db, "SELECT * FROM notices WHERE audience = 'COMMITTEE' ORDER BY published_at DESC, id DESC LIMIT ?", limit);
  }
  const relation = currentRelation(r);
  const audiences = relation === 'OWNER' || relation === 'CO_OWNER' ? ['ALL', 'OWNERS'] : ['ALL'];
  const marks = audiences.map(() => '?').join(', ');
  return many(r.c.db, `SELECT * FROM notices WHERE audience IN (${marks}) ORDER BY published_at DESC, id DESC LIMIT ?`, ...audiences, limit);
}

/** A receipt as a printable page. Used by members for their own flat and by the office for any flat. */
export function receiptView(r, p) {
  const { db, society } = r.c;
  const flat = one(db, 'SELECT wing, number FROM flats WHERE id = ?', p.flat_id);
  const allocations = many(
    db,
    'SELECT a.amount_paise, b.bill_no, b.period FROM allocations a JOIN bills b ON b.id = a.bill_id WHERE a.payment_id = ? ORDER BY b.due_on, b.id',
    p.id,
  );
  const deposit = p.purpose === 'DEPOSIT' ? one(db, 'SELECT kind FROM deposits WHERE payment_id = ?', p.id) : null;
  const reversed = p.status === 'BOUNCED';
  const token = receiptToken(r.c.keys, p.receipt_no);
  const verifyUrl = `${r.c.config.publicUrl}/verify/receipt/${encodeURIComponent(p.receipt_no)}?t=${token}`;
  return html`<article class="receipt">
    <header class="receipt-head">
      <h1>Payment receipt</h1>
      <p><strong>${society.name}</strong><br><span class="muted">${society.address}</span></p>
    </header>
    <dl class="kv">
      <dt>Receipt number</dt><dd>${p.receipt_no}</dd>
      <dt>Date received</dt><dd>${fmtDate(p.received_on)}</dd>
      <dt>Flat</dt><dd>${flat ? `${flat.wing}-${flat.number}` : '—'}</dd>
      <dt>Amount</dt><dd><strong>${inr(p.amount_paise)}</strong><br><small>${amountInWords(p.amount_paise)}</small></dd>
      <dt>Mode</dt><dd>${p.mode}${p.reference ? ` · ref ${p.reference}` : ''}</dd>
      <dt>Towards</dt><dd>${purposeLabel(p.purpose)}${deposit ? ` (${depositKindLabel(deposit.kind)})` : ''}</dd>
      <dt>Status</dt><dd>${reversed ? badge('Reversed', 'bad') : badge('Recorded', 'good')}</dd>
    </dl>
    ${reversed ? html`<p class="flash flash-error">This payment bounced and was reversed. It is not treated as paid.</p>` : ''}
    ${allocations.length
      ? table(
          [{ label: 'Bill' }, { label: 'Period' }, { label: 'Applied', align: 'right' }],
          allocations.map((a) => [a.bill_no, fmtPeriod(a.period), inr(a.amount_paise)]),
        )
      : ''}
    ${p.purpose === 'MAINTENANCE' && !reversed && p.unallocated_paise > 0
      ? html`<p>Advance kept with the society: <strong>${inr(p.unallocated_paise)}</strong>. It will be applied to the next bill.</p>`
      : ''}
    <p class="verify-line">Verify this receipt at <span class="mono">${verifyUrl}</span></p>
    <p class="no-print"><button type="button" class="link" data-print>Print receipt</button></p>
  </article>`;
}

function dashboard(r) {
  const { db, society, rules } = r.c;
  const flat = needFlat(r);
  const today = istDate();
  const st = statementFor(db, flat.id, today);
  const t = st.totals;
  const fyStart = financialYearStart(today, rules.fy_start_month);
  const paidThisYear = one(
    db,
    "SELECT COALESCE(SUM(amount_paise), 0) AS paise FROM payments WHERE flat_id = ? AND status = 'CLEARED' AND purpose = 'MAINTENANCE' AND received_on >= ?",
    flat.id,
    fyStart,
  ).paise;
  const docs = documentCompleteness(db, flat.id);
  const notices = noticesFor(r, 3);

  const checklist = REQUIRED_FLAT_DOCS.map((type) => {
    const [label, tone] = docs.verified.includes(type)
      ? ['Verified', 'good']
      : docs.uploadedNotVerified.includes(type)
        ? ['Waiting for check', 'warn']
        : ['Missing', 'bad'];
    return html`<li><span>${DOC_LABELS[type]}</span> ${badge(label, tone)}${docs.missing.includes(type) ? html` · <a href="/me/documents">Upload</a>` : ''}</li>`;
  });

  render(r, {
    title: 'Your account',
    body: html`
      <h1>Hello, ${r.user.name}</h1>
      <p class="muted">Wing ${flat.wing}, flat ${flat.number} · ${occupancyLabel(flat.occupancy)}</p>

      <section class="grid-cards" aria-label="Summary">
        ${card('Outstanding', inr(t.outstandingPaise), st.nextDue ? `Next due ${fmtDate(st.nextDue.due_on)}` : 'Nothing due', t.outstandingPaise > 0 ? 'warn' : 'good')}
        ${card('Overdue', inr(t.overduePaise), t.overduePaise > 0 ? 'Interest is charged on overdue amounts' : 'Nothing overdue', t.overduePaise > 0 ? 'bad' : 'good')}
        ${card('Paid this year', inr(paidThisYear), `Since ${fmtDate(fyStart)}`)}
        ${card('Advance with the society', inr(t.advancePaise), 'Applied to your next bill')}
        ${card('Deposits held', inr(t.depositsHeldPaise), 'Held by the society')}
      </section>

      <section class="notice" aria-labelledby="pay-h">
        <h2 id="pay-h">How to pay</h2>
        ${society.upi_id
          ? html`<p>Pay by UPI to <strong>${society.upi_id}</strong>. Put <strong>${flat.wing}-${flat.number}</strong> in the remarks so the payment is matched to your flat.</p>`
          : html`<p>UPI details are not set up yet. Ask the office how to pay.</p>`}
        <p class="muted">Every payment gets a receipt number. You can print receipts from the Statement page.</p>
      </section>

      <h2>Recent bills</h2>
      ${table(
        [{ label: 'Period' }, { label: 'Due' }, { label: 'Total', align: 'right' }, { label: 'Paid', align: 'right' }, { label: 'Outstanding', align: 'right' }, { label: 'Status' }],
        st.bills.slice(0, 12).map((b) => [fmtPeriod(b.period), fmtDate(b.due_on), inr(b.total_paise), inr(b.paid_paise), inr(b.outstanding_paise), badge(labelOf(BILL_STATUS, b.status), toneFor(b.status))]),
        { empty: 'No bills yet. The first bill appears after the office runs billing.' },
      )}
      <p><a href="/me/statement">Full statement</a></p>

      <h2>Recent payments</h2>
      ${table(
        [{ label: 'Receipt' }, { label: 'Date' }, { label: 'Amount', align: 'right' }, { label: 'Mode' }, { label: 'Towards' }, { label: 'Status' }],
        st.payments.slice(0, 10).map((p) => [
          html`<a href="/me/receipts/${p.id}">${p.receipt_no}</a>`,
          fmtDate(p.received_on),
          inr(p.amount_paise),
          p.mode,
          purposeLabel(p.purpose),
          badge(labelOf(PAYMENT_STATUS, p.status), toneFor(p.status === 'CLEARED' ? 'CLEARED' : 'BOUNCED')),
        ]),
        { empty: 'No payments recorded yet.' },
      )}

      <h2>Your documents <small class="muted">${docs.percent}% verified</small></h2>
      <ul class="checklist">${checklist}</ul>
      <p><a href="/me/documents">Upload or view documents</a></p>

      <h2>Notices</h2>
      ${notices.length
        ? notices.map((n) => html`<article class="notice"><h3>${n.title}</h3><p class="muted">${fmtDateTime(n.published_at)}</p><p class="prewrap">${n.body}</p></article>`)
        : html`<p class="muted">No notices.</p>`}
      <p><a href="/me/notices">All notices</a></p>
    `,
  });
}

function actionCenter(r) {
  const { db } = r.c;
  const flat = needFlat(r);
  const st = statementFor(db, flat.id, istDate());
  const docs = documentCompleteness(db, flat.id);
  const requests = many(db, `SELECT q.id,q.kind,q.status,q.progress_note,q.updated_at,q.resolved_at,q.created_at,q.assignee_user_id,f.id AS feedback_id,\n      (SELECT COUNT(*) FROM work_orders w WHERE w.member_request_id=q.id) AS work_order_count,\n      (SELECT GROUP_CONCAT(w.status, ', ') FROM work_orders w WHERE w.member_request_id=q.id) AS work_order_statuses\n    FROM member_requests q LEFT JOIN member_request_feedback f ON f.request_id=q.id\n    WHERE q.user_id=? ORDER BY COALESCE(q.updated_at,q.created_at) DESC,q.id DESC LIMIT 100`, r.user.id);
  const requestIds = requests.map((q) => String(q.id));
  const progressRows = requestIds.length ? many(db, `SELECT a.entity_id,a.ts,a.payload,u.name AS actor_name
    FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id
    WHERE a.action='MEMBER_REQUEST_PROGRESS_UPDATED' AND a.entity='member_requests'
      AND a.entity_id IN (${requestIds.map(() => '?').join(',')})
    ORDER BY a.seq DESC`, ...requestIds) : [];
  const progressByRequest = new Map();
  for (const event of progressRows) {
    let note = '';
    try {
      const payload = JSON.parse(event.payload || '{}');
      if (typeof payload.memberVisibleNote === 'string') note = payload.memberVisibleNote;
    } catch { /* Ignore malformed legacy audit payloads. */ }
    if (!note) continue;
    const key = String(event.entity_id);
    if (!progressByRequest.has(key)) progressByRequest.set(key, []);
    progressByRequest.get(key).push({ ...event, note });
  }
  const openRequests = requests.filter((q) => q.status !== 'DONE');
  const feedbackDue = requests.filter((q) => q.status === 'DONE' && !q.feedback_id);
  const notices = noticesFor(r, 5);
  const actions = [];
  if (st.totals.overduePaise > 0) actions.push({ title: 'Review overdue maintenance', detail: `${inr(st.totals.overduePaise)} is shown as overdue. Check bill periods and receipts before taking action.`, href: '/me/statement', link: 'Review statement', tone: 'warn' });
  else if (st.totals.outstandingPaise > 0) actions.push({ title: 'Review your outstanding balance', detail: `${inr(st.totals.outstandingPaise)} is currently outstanding. Review bill and payment allocations.`, href: '/me/statement', link: 'View bills and payments', tone: 'info' });
  if (docs.missing.length) actions.push({ title: 'Complete your flat documents', detail: `${docs.missing.length} required document type(s) are not yet on file.`, href: '/me/documents', link: 'View document checklist', tone: 'warn' });
  if (docs.uploadedNotVerified.length) actions.push({ title: 'Documents awaiting office verification', detail: `${docs.uploadedNotVerified.length} uploaded document type(s) are waiting for an office check. Do not upload them again unless asked.`, href: '/me/documents', link: 'Check document status', tone: 'info' });
  if (openRequests.length) actions.push({ title: 'Follow your open requests', detail: `${openRequests.length} request(s) are still open. Review the latest office update and linked maintenance job, if any.`, href: '/me/requests', link: 'Track requests', tone: 'info' });
  if (feedbackDue.length) actions.push({ title: 'Share feedback on completed service', detail: `${feedbackDue.length} resolved request(s) are waiting for your optional rating.`, href: '/me/requests', link: 'Rate a completed request', tone: 'info' });
  if (notices.length) actions.push({ title: 'Read society notices', detail: `${notices.length} recent notice(s) are available for your account.`, href: '/me/notices', link: 'Read notices', tone: 'info' });
  render(r, {
    title: 'My Society Action Center',
    body: html`
      <header class="page-heading"><p class="eyebrow">YOUR SOCIETY · YOUR NEXT STEPS</p><h1>My Society Action Center</h1><p class="muted">A simple personal view of bills, documents, service requests and notices for flat ${flat.wing}-${flat.number}. Only your own records are used here.</p></header>
      <section class="grid-cards" aria-label="Your status at a glance">
        ${card('Outstanding', inr(st.totals.outstandingPaise), st.totals.overduePaise > 0 ? `${inr(st.totals.overduePaise)} overdue` : 'As shown on your statement', st.totals.overduePaise > 0 ? 'bad' : st.totals.outstandingPaise > 0 ? 'warn' : 'good')}
        ${card('Documents verified', `${docs.percent}%`, `${docs.verified.length} of ${REQUIRED_FLAT_DOCS.length} required types verified`)}
        ${card('Open requests', String(openRequests.length), 'Awaiting office closure', openRequests.length ? 'warn' : 'good')}
        ${card('Recent notices', String(notices.length), 'Available to your account')}
      </section>
      <section class="panel action-center-panel" aria-labelledby="next-steps-title">
        <div class="action-center-heading"><div><p class="eyebrow">PRIORITISED FOR YOU</p><h2 id="next-steps-title">Your next steps</h2></div>${actions.length ? badge(`${actions.length} item(s)`, 'info') : badge('All clear', 'good')}</div>
        ${actions.length ? html`<ol class="action-center-list">${actions.map((a, index) => html`
          <li class="action-center-item" data-tone="${a.tone}"><span class="action-center-number" aria-hidden="true">${index + 1}</span><div class="action-center-copy"><h3>${a.title}</h3><p>${a.detail}</p><a class="button-link" href="${a.href}">${a.link} →</a></div></li>`)}</ol>`
          : html`<div class="action-center-clear"><span aria-hidden="true">✓</span><div><h3>No urgent action is showing</h3><p>Your recorded data shows no overdue maintenance, missing required documents, open requests or recent notices. This is not a certificate that every society record is complete.</p></div></div>`}
      </section>
      <section class="panel" aria-labelledby="request-journey-title">
        <div class="action-center-heading"><div><p class="eyebrow">NO MORE GUESSWORK</p><h2 id="request-journey-title">तुमच्या विनंत्यांचा प्रवास · Request tracker</h2></div><a href="/me/requests">सर्व विनंत्या ↗</a></div>
        <p class="muted">प्रत्येक विनंती कुठे आहे, पुढे कोणती पायरी अपेक्षित आहे आणि कार्यालयाने शेवटचे काय कळवले आहे ते येथे पाहा.</p>
        ${requests.length ? html`<div class="request-journey-list">${requests.slice(0,5).map((q) => html`
          <article class="request-journey-item">
            <div class="action-center-heading"><div><strong><a href="/me/requests/${q.id}">#${q.id} · ${labelOf(REQUEST_LABEL,q.kind)} · तपशील पाहा</a></strong><p class="muted">नोंद: ${fmtDate((q.created_at || '').slice(0,10))}</p></div>${badge(q.status === 'DONE' ? 'कार्यालयाने पूर्ण केले' : 'प्रगतीत',q.status === 'DONE' ? 'good' : 'warn')}</div>
            <ol class="request-journey-steps">
              <li data-done="true"><strong>विनंती प्राप्त</strong><small>कार्यालयीन नोंद तयार झाली</small></li>
              <li data-done="${q.assignee_user_id ? 'true' : 'false'}"><strong>${q.assignee_user_id ? 'जबाबदार अधिकारी नियुक्त' : 'जबाबदार अधिकारी नियुक्ती बाकी'}</strong><small>${q.assignee_user_id ? 'पुढील कार्यवाहीसाठी मालक निश्चित' : 'कार्यालयाकडून जबाबदारी निश्चित होणे बाकी'}</small></li>
              <li data-done="${q.work_order_count ? 'true' : 'false'}"><strong>${q.work_order_count ? 'देखभाल कामाशी जोडले' : 'देखभाल कामाची जोडणी नाही'}</strong><small>${q.work_order_count ? `${q.work_order_count} काम · ${q.work_order_statuses || 'स्थिती नोंद नाही'}` : 'लागू असल्यास कार्यालय कामाची नोंद जोडेल'}</small></li>
              <li data-done="${q.status === 'DONE' ? 'true' : 'false'}"><strong>${q.status === 'DONE' ? 'कार्यालयाने निराकरण नोंदवले' : 'निराकरणाची पुष्टी बाकी'}</strong><small>${q.resolved_at ? `निराकरण नोंद: ${fmtDate(q.resolved_at.slice(0,10))}` : 'तुम्हाला अपडेट मिळाल्यावर येथे स्थिती बदलेल'}</small></li>
            </ol>
            <div class="request-journey-update"><strong>शेवटचा कार्यालयीन अपडेट</strong><p>${q.progress_note || 'अद्याप कोणताही प्रगती अपडेट नोंदवलेला नाही.'}</p><small class="muted">${q.updated_at ? `अपडेट: ${fmtDate(q.updated_at.slice(0,10))}` : 'अद्ययावत वेळ नोंद उपलब्ध नाही'}</small></div>
            ${(progressByRequest.get(String(q.id)) || []).slice(1,4).length ? html`<div class="request-journey-update"><strong>मागील कार्यालयीन अपडेट · Earlier updates</strong>${(progressByRequest.get(String(q.id)) || []).slice(1,4).map((event) => html`<article><p>${event.note}</p><small class="muted">${event.actor_name || 'Society office'} · ${fmtDateTime(event.ts)}</small></article>`).join('')}</div>` : ''}
          </article>`).join('')}</div>` : html`<div class="action-center-clear"><span aria-hidden="true">✓</span><div><h3>अद्याप कोणतीही विनंती नाही</h3><p>देखभाल, दुरुस्ती किंवा नोंदीतील बदलासाठी विनंती पाठवा. तिची स्थिती येथे दिसेल.</p><a class="button-link" href="/me/requests">नवीन विनंती करा →</a></div></div>`}
        <p class="muted">कामाशी जोडलेली नोंद म्हणजे काम पूर्ण किंवा समाधानकारक झाले याचा पुरावा नाही. निराकरणानंतर तुमचा अभिप्राय देऊ शकता.</p>
      </section>
      <section class="grid-cards action-center-shortcuts" aria-label="Quick actions">
        <article class="card"><h3>Money & receipts</h3><p>See bills, payment allocations, deposits and printable receipts.</p><a href="/me/statement">Open statement →</a></article>
        <article class="card"><h3>Flat documents</h3><p>Upload a missing document or check office verification status.</p><a href="/me/documents">Open documents →</a></article>
        <article class="card"><h3>Ask the office</h3><p>Raise a maintenance issue, correction request or grievance and track progress.</p><a href="/me/requests">Open requests →</a></article>
      </section>
      <p class="muted action-center-footnote">This is a navigation aid. Financial balances remain subject to source records. Document verification is an office review, not a legal title determination. Notices follow society audience settings.</p>`,
  });
}

function statementPage(r) {
  const { db, rules } = r.c;
  const flat = needFlat(r);
  const today = istDate();
  const st = statementFor(db, flat.id, today);
  const t = st.totals;
  const deposits = st.deposits;
  const openingRows = many(db, `SELECT balance_type,amount_paise,as_of_date,evidence_reference,note
    FROM opening_balance_records WHERE flat_id=? AND status='APPROVED'
    ORDER BY as_of_date DESC,id DESC`, flat.id);
  const openingDate = openingRows[0]?.as_of_date ?? null;
  const openingSnapshot = openingDate ? openingRows.filter(x=>x.as_of_date===openingDate) : [];
  render(r, {
    title: 'Statement',
    body: html`
      <h1>Statement</h1>
      <p class="muted">Flat ${flat.wing}-${flat.number} · as on ${fmtDate(today)} · financial year starts ${fmtDate(financialYearStart(today, rules.fy_start_month))}</p>
      <p class="no-print"><button type="button" class="link" data-print>Print or save as PDF</button></p>

      <section class="grid-cards">
        ${card('Total billed', inr(t.billedPaise))}
        ${card('Total paid', inr(t.paidPaise))}
        ${card('Outstanding', inr(t.outstandingPaise), '', t.outstandingPaise > 0 ? 'warn' : 'good')}
        ${card('Advance', inr(t.advancePaise), 'Applied to the next bill')}
      </section>

      <section class="notice" aria-labelledby="historical-opening">
        <h2 id="historical-opening">Historical opening balance · approved records</h2>
        <p class="muted">${openingDate ? 'Latest approved snapshot as at '+fmtDate(openingDate)+'.' : 'No approved historical opening balance has been recorded for this flat.'} These are historical records and are shown separately from current bills and receipts. They are not a new receipt or a demand for payment.</p>
        ${table(
          [{label:'Category'},{label:'Amount',align:'right'},{label:'Source reference'}],
          openingSnapshot.map(x=>[
            ({RECEIVABLE:'Historical maintenance receivable',ADVANCE:'Member advance / credit',DEPOSIT_LIABILITY:'Deposit liability',CREDIT:'Other member credit'})[x.balance_type],
            inr(x.amount_paise),
            html`<strong>${x.evidence_reference}</strong><br><span class="muted">${x.note}</span>`,
          ]),
          {empty:'No approved opening snapshot is available. This does not mean the historical balance is zero.'}
        )}
        <p class="muted">The opening snapshot is not automatically added to the current outstanding figure. If you believe a source record is incorrect or missing, raise a correction request with the office and attach the supporting reference.</p>
      </section>

      <h2>Ageing of unpaid bills</h2>
      ${table(
        [{ label: 'Ageing' }, { label: 'Amount', align: 'right' }],
        [
          ['Not yet due', inr(st.aging.current)],
          ['1 to 30 days overdue', inr(st.aging.d1_30)],
          ['31 to 90 days overdue', inr(st.aging.d31_90)],
          ['More than 90 days overdue', inr(st.aging.d90_plus)],
        ],
      )}

      <h2>Bills</h2>
      ${table(
        [{ label: 'Bill' }, { label: 'Period' }, { label: 'Due' }, { label: 'Days overdue', align: 'right' }, { label: 'Total', align: 'right' }, { label: 'Paid', align: 'right' }, { label: 'Outstanding', align: 'right' }, { label: 'Status' }],
        st.bills.map((b) => [
          b.bill_no,
          fmtPeriod(b.period),
          fmtDate(b.due_on),
          b.overdue_days > 0 ? String(b.overdue_days) : '—',
          inr(b.total_paise),
          inr(b.paid_paise),
          inr(b.outstanding_paise),
          badge(labelOf(BILL_STATUS, b.status), toneFor(b.status)),
        ]),
        { empty: 'No bills yet.' },
      )}

      <h2>Payments</h2>
      ${table(
        [{ label: 'Receipt' }, { label: 'Date' }, { label: 'Amount', align: 'right' }, { label: 'Mode' }, { label: 'Reference' }, { label: 'Towards' }, { label: 'Status' }],
        st.payments.map((p) => [
          html`<a href="/me/receipts/${p.id}">${p.receipt_no}</a>`,
          fmtDate(p.received_on),
          inr(p.amount_paise),
          p.mode,
          p.reference || '—',
          purposeLabel(p.purpose),
          badge(labelOf(PAYMENT_STATUS, p.status), toneFor(p.status === 'CLEARED' ? 'CLEARED' : 'BOUNCED')),
        ]),
        { empty: 'No payments recorded yet.' },
      )}

      <h2>Deposits</h2>
      ${table(
        [{ label: 'Kind' }, { label: 'Received' }, { label: 'Amount', align: 'right' }, { label: 'Status' }, { label: 'Refunded on' }],
        deposits.map((d) => [depositKindLabel(d.kind), fmtDate(d.received_on), inr(d.amount_paise), depositStatusLabel(d.status), d.refunded_on ? fmtDate(d.refunded_on) : '—']),
        { empty: 'No deposits held.' },
      )}
    `,
  });
}

function receiptRoute(r) {
  const flat = needFlat(r);
  const p = one(r.c.db, 'SELECT * FROM payments WHERE id = ? AND flat_id = ?', idParam(r.params.id), flat.id);
  if (!p) throw new HttpError(404, 'Receipt not found');
  render(r, { title: `Receipt ${p.receipt_no}`, body: receiptView(r, p) });
}

function uploadFields() {
  return html`
    ${field({
      label: 'What is this document?',
      name: 'doc_type',
      type: 'select',
      required: true,
      options: [{ value: '', label: 'Choose…' }, ...MEMBER_DOC_TYPES.map((t) => ({ value: t, label: DOC_LABELS[t] }))],
    })}
    ${field({ label: 'Title (optional)', name: 'title', placeholder: 'For example: Agreement 2019', autocomplete: 'off' })}
    ${field({
      label: 'File (PDF, JPG or PNG, up to 15 MB)',
      name: 'file',
      type: 'file',
      accept: '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png',
      required: true,
    })}`;
}

function documentsPage(r) {
  const { db } = r.c;
  const flat = needFlat(r);
  const mine = many(db, 'SELECT * FROM documents WHERE flat_id = ? ORDER BY created_at DESC, id DESC', flat.id);
  const shared = many(db, "SELECT * FROM documents WHERE scope = 'SOCIETY' AND status = 'VERIFIED' ORDER BY doc_type, title");
  render(r, {
    title: 'Documents',
    body: html`
      <h1>Documents</h1>
      <p class="muted">Upload scans of your flat's papers. Each file is encrypted before it is stored, and the office checks it. Aadhaar and PAN numbers are masked, and a full Aadhaar number is never kept.</p>

      <h2>Your documents</h2>
      ${table(
        [{ label: 'Document' }, { label: 'Type' }, { label: 'Status' }, { label: 'Uploaded' }],
        mine.map((d) => [
          html`<a href="/me/documents/${d.id}">${d.title}</a>`,
          DOC_LABELS[d.doc_type] ?? d.doc_type,
          badge(labelOf(DOC_STATUS, d.status), toneFor(d.status)),
          fmtDate(d.created_at.slice(0, 10)),
        ]),
        { empty: 'No documents yet. Start with the agreement for sale, possession letter, share certificate and nomination form.' },
      )}

      <h2>Upload a document</h2>
      ${form({ action: '/me/documents', csrf: r.csrf, enctype: 'multipart/form-data', submit: 'Upload', body: uploadFields() })}

      ${shared.length
        ? html`<h2>Society documents</h2>
          ${table(
            [{ label: 'Document' }, { label: 'Type' }, { label: 'Expires' }],
            shared.map((d) => [html`<a href="/me/documents/${d.id}">${d.title}</a>`, DOC_LABELS[d.doc_type] ?? d.doc_type, d.expiry_date ? fmtDate(d.expiry_date) : '—']),
          )}`
        : ''}
    `,
  });
}

async function uploadDocument(r) {
  const flat = needFlat(r);
  const docType = text(r.fields.doc_type, 40);
  if (!MEMBER_DOC_TYPES.includes(docType)) throw new UserError('Choose what kind of document this is.');
  const file = r.files.file;
  checkUpload(file);
  const title = text(r.fields.title, 120) || DOC_LABELS[docType];
  const { documentId } = await attemptAsync(() =>
    storeNewDocument({
      db: r.c.db,
      vault: r.c.vault,
      uploaderId: r.user.id,
      flat,
      scope: 'FLAT',
      docType,
      title,
      filename: file.filename,
      buffer: file.data,
      today: istDate(),
    }),
  );
  flashRedirect(r, `/me/documents/${documentId}/review`, 'ok', 'Uploaded. Check the details we read from it, then confirm them.');
}

function documentDetail(r) {
  const { db } = r.c;
  const doc = readableDocument(r, idParam(r.params.id));
  const own = doc.flat_id !== null && doc.flat_id === r.user.flat_id;
  const versions = many(db, 'SELECT * FROM document_versions WHERE document_id = ? ORDER BY version DESC', doc.id);
  const notes = {
    UPLOADED: 'The office has not checked this document yet.',
    VERIFIED: 'The office has checked and verified this document.',
    REJECTED: 'The office asked for changes. Read the note below, then correct the details or upload a new version.',
  };
  render(r, {
    title: doc.title,
    body: html`
      <h1>${doc.title}</h1>
      <p class="muted">${DOC_LABELS[doc.doc_type] ?? doc.doc_type} · ${own ? 'Your flat' : 'Society document'} · ${badge(labelOf(DOC_STATUS, doc.status), toneFor(doc.status))}</p>
      <p>${notes[doc.status]}</p>
      ${doc.reviewer_note ? html`<p class="notice"><strong>Note from the office:</strong> ${doc.reviewer_note}</p>` : ''}
      <p>Expires: ${doc.expiry_date ? fmtDate(doc.expiry_date) : 'not stated'}</p>
      <p class="actions-row">
        ${own ? html`<a class="button" href="/me/documents/${doc.id}/review">Check the details</a>` : ''}
        <a class="button secondary" href="/me/documents/${doc.id}/file/${doc.current_version}">Download current version</a>
      </p>

      <h2>Versions</h2>
      ${table(
        [{ label: 'Version' }, { label: 'File' }, { label: 'Size', align: 'right' }, { label: 'Uploaded' }, { label: 'Read' }, { label: 'Details' }, { label: '' }],
        versions.map((v) => [
          String(v.version),
          v.filename,
          `${Math.round(v.bytes / 1024)} KB`,
          fmtDateTime(v.created_at),
          v.extraction_status === 'DONE' ? 'Read' : 'Could not read text',
          v.confirmed_json ? 'Confirmed' : 'Not yet',
          html`<a href="/me/documents/${doc.id}/file/${v.version}">Download</a>`,
        ]),
      )}

      ${own
        ? html`<h2>Add a new version</h2>
          <p class="muted">Use this when the document is replaced or a corrected scan is available. The office checks the new version again.</p>
          ${form({ action: `/me/documents/${doc.id}/version`, csrf: r.csrf, enctype: 'multipart/form-data', submit: 'Upload new version', body: html`${field({ label: 'File (PDF, JPG or PNG, up to 15 MB)', name: 'file', type: 'file', accept: '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png', required: true })}` })}`
        : ''}
    `,
  });
}

async function addVersion(r) {
  const doc = ownDocument(r, idParam(r.params.id));
  const file = r.files.file;
  checkUpload(file);
  await attemptAsync(() =>
    addDocumentVersion({
      db: r.c.db,
      vault: r.c.vault,
      documentId: doc.id,
      uploaderId: r.user.id,
      filename: file.filename,
      buffer: file.data,
      flat: needFlat(r),
      today: istDate(),
    }),
  );
  flashRedirect(r, `/me/documents/${doc.id}/review`, 'ok', 'New version uploaded. Check the details we read from it.');
}

function reviewPage(r) {
  const { db } = r.c;
  const doc = ownDocument(r, idParam(r.params.id));
  const v = one(db, 'SELECT * FROM document_versions WHERE document_id = ? AND version = ?', doc.id, doc.current_version);
  const extraction = v?.extraction_json
    ? JSON.parse(v.extraction_json)
    : { status: 'NO_TEXT', fields: {}, crossChecks: [], warnings: [], redactions: [] };
  const confirmed = v?.confirmed_json ? JSON.parse(v.confirmed_json).values : {};
  const specs = fieldSpecs(doc.doc_type);
  const masked = (extraction.redactions ?? []).reduce((sum, x) => sum + x.count, 0);

  const inputs = specs.map((spec) => {
    const found = extraction.fields?.[spec.key];
    const current = confirmed[spec.key] ?? found?.value ?? '';
    return field({
      label: spec.label,
      name: spec.key,
      type: spec.type === 'date' ? 'date' : spec.type === 'number' ? 'number' : 'text',
      value: current,
      step: spec.type === 'number' ? 'any' : undefined,
      placeholder: spec.type === 'money' ? 'For example 6250000' : '',
      help: found ? `Read from the file (${found.confidence} confidence): "${found.evidence}"` : 'Not found in the file. Type it in if the document has it.',
    });
  });

  const severityTone = { critical: 'bad', warning: 'warn', info: 'info' };
  const severityLabel = { critical: 'Mismatch', warning: 'Check', info: 'Note' };

  render(r, {
    title: 'Check the details',
    body: html`
      <h1>Check the details</h1>
      <p class="muted">${DOC_LABELS[doc.doc_type] ?? doc.doc_type} · ${doc.title} · version ${doc.current_version} · <a href="/me/documents/${doc.id}/file/${doc.current_version}">Download the file</a></p>

      ${extraction.status === 'NO_TEXT'
        ? html`<p class="notice">We could not read text from this file. It may be a scan. Type the details from the document below. Scans at 300 dpi or better work best.</p>`
        : html`<p class="muted">We read the text in this file automatically. These values are suggestions. Check each one against the document, correct anything wrong, then confirm.</p>`}
      ${masked ? html`<p class="muted">${masked} Aadhaar or PAN number(s) were masked before anything was stored.</p>` : ''}

      ${extraction.crossChecks?.length
        ? html`<h2>Things to check</h2><ul class="checklist">${extraction.crossChecks.map((c) => html`<li>${badge(severityLabel[c.severity] ?? c.severity, severityTone[c.severity] ?? 'muted')} ${c.message}</li>`)}</ul>`
        : ''}
      ${extraction.warnings?.length ? html`<ul class="muted">${extraction.warnings.map((w) => html`<li>${w}</li>`)}</ul>` : ''}

      ${specs.length
        ? form({
            action: `/me/documents/${doc.id}/confirm`,
            csrf: r.csrf,
            submit: 'Confirm these details',
            confirm: 'Confirm these details match the document?',
            body: html`${inputs}`,
          })
        : form({
            action: `/me/documents/${doc.id}/confirm`,
            csrf: r.csrf,
            submit: 'Confirm this document',
            body: html`<p class="muted">This type has no fields to check. Confirm to show the office that you have reviewed the upload.</p>`,
          })}
    `,
  });
}

function confirmDetails(r) {
  const { db } = r.c;
  const doc = ownDocument(r, idParam(r.params.id));
  const before = one(db, 'SELECT confirmed_json FROM document_versions WHERE document_id = ? AND version = ?', doc.id, doc.current_version)?.confirmed_json;
  const previous = before ? JSON.parse(before).values : null;
  const result = attempt(() =>
    confirmFields({ db, documentId: doc.id, version: doc.current_version, actorId: r.user.id, submitted: r.fields, docType: doc.doc_type }),
  );
  if (result.errors.length) throw new UserError(result.errors.join('. '));
  const changed = JSON.stringify(previous) !== JSON.stringify(result.values);
  // Changing a verified document, or confirming a rejected one, sends it back for another check.
  if (doc.status === 'REJECTED' || (doc.status === 'VERIFIED' && changed)) {
    transaction(db, () => {
      run(db, "UPDATE documents SET status = 'UPLOADED', reviewed_by = NULL, reviewed_at = NULL, reviewer_note = NULL WHERE id = ?", doc.id);
      appendAudit(db, { actorId: r.user.id, action: 'DOCUMENT_REOPENED', entity: 'documents', entityId: doc.id, payload: { previousStatus: doc.status } });
    });
  }
  flashRedirect(r, `/me/documents/${doc.id}`, 'ok', 'Details confirmed. The office will check them.');
}

function downloadFile(r) {
  const id = idParam(r.params.id);
  const version = idParam(r.params.version);
  const doc = readableDocument(r, id);
  return fetchAndSend(r, doc, version);
}

async function fetchAndSend(r, doc, version) {
  let file;
  try {
    file = await readDocument({ db: r.c.db, vault: r.c.vault, documentId: doc.id, version });
  } catch (err) {
    if (/not found/i.test(err.message)) throw new HttpError(404, 'Version not found');
    throw err;
  }
  appendAudit(r.c.db, { actorId: r.user.id, action: 'DOCUMENT_DOWNLOADED', entity: 'documents', entityId: doc.id, payload: { version } });
  sendDownload(r.res, { buffer: file.buffer, contentType: file.mime, filename: file.filename });
}

function noticesPage(r) {
  requireUser(r);
  const list = noticesFor(r, 100);
  render(r, {
    title: 'Notices',
    body: html`<h1>Notices</h1>
      <p class="muted">Read the notice and acknowledge it when you have reviewed it. Your acknowledgement is recorded against your signed-in account.</p>
      ${list.length
        ? list.map((n) => {
            const ack = one(r.c.db, 'SELECT acknowledged_at FROM notice_acknowledgements WHERE notice_id = ? AND user_id = ?', n.id, r.user.id);
            return html`<article class="notice"><h2>${n.title}</h2><p class="muted">${fmtDateTime(n.published_at)}</p><p class="prewrap">${n.body}</p>
              ${ack
                ? html`<p class="muted">✓ Acknowledged on ${fmtDateTime(ack.acknowledged_at)}</p>`
                : form({ action: `/me/notices/${n.id}/acknowledge`, csrf: r.csrf, className: 'inline', submit: 'Acknowledge notice', body: html`<p class="muted">This records that you are acknowledging this notice in the portal.</p>` })}
            </article>`;
          })
        : html`<p class="muted">No notices yet.</p>`}`,
  });
}

function acknowledgeNotice(r) {
  requireUser(r);
  const noticeId = idParam(r.params.id);
  const visible = noticesFor(r, 10000).some((n) => n.id === noticeId);
  if (!visible) throw new HttpError(404, 'Notice not found.');
  const acknowledgedAt = new Date().toISOString();
  transaction(r.c.db, () => {
    const result = run(r.c.db,
      'INSERT OR IGNORE INTO notice_acknowledgements (notice_id, user_id, acknowledged_at) VALUES (?, ?, ?)',
      noticeId, r.user.id, acknowledgedAt);
    if (result.changes > 0) {
      appendAudit(r.c.db, { actorId: r.user.id, action: 'NOTICE_ACKNOWLEDGED', entity: 'notices', entityId: noticeId, payload: { audience: one(r.c.db, 'SELECT audience FROM notices WHERE id = ?', noticeId)?.audience ?? null } });
    }
  });
  flashRedirect(r, '/me/notices', 'ok', 'Your acknowledgement has been recorded.');
}

function requestsPage(r) {
  needFlat(r);
  const mine = many(r.c.db, `SELECT q.*, f.id AS feedback_id, f.rating AS feedback_rating, f.comment AS feedback_comment,
      f.created_at AS feedback_created_at,
      (SELECT COUNT(*) FROM work_orders w WHERE w.member_request_id = q.id) AS work_order_count,
      (SELECT GROUP_CONCAT(w.status, ', ') FROM work_orders w WHERE w.member_request_id = q.id) AS work_order_statuses
    FROM member_requests q LEFT JOIN member_request_feedback f ON f.request_id = q.id
    WHERE q.user_id = ? ORDER BY q.id DESC LIMIT 50`, r.user.id);
  render(r, {
    title: 'Requests',
    body: html`
      <h1>Requests to the office</h1>
      <p class="muted">Ask for a correction, report a maintenance problem, raise a grievance, or ask for your personal data to be erased. Some records must be kept by law, such as accounts and receipts. The office will say what can be removed.</p>
      <section class="panel request-coach" aria-labelledby="request-coach-title">
        <p class="eyebrow" data-en="A LITTLE HELP BEFORE YOU SEND" data-mr="विनंती पाठवण्यापूर्वी थोडी मदत">A LITTLE HELP BEFORE YOU SEND</p>
        <h2 id="request-coach-title" data-en="Not sure what to write? Choose the closest example." data-mr="काय लिहावे हे समजत नाही? जवळचा पर्याय निवडा.">Not sure what to write? Choose the closest example.</h2>
        <p class="muted" data-en="You do not need official or technical language. Explain what happened in your own words. These prompts help the office understand and keep a traceable record." data-mr="अधिकृत किंवा तांत्रिक भाषा आवश्यक नाही. काय घडले ते तुमच्या शब्दांत सांगा. या सूचनांमुळे कार्यालयाला समजणे आणि नोंद ठेवणे सोपे होईल.">You do not need official or technical language. Explain what happened in your own words. These prompts help the office understand and keep a traceable record.</p>
        <div class="request-coach-list">
          <details><summary><span data-en="Maintenance problem" data-mr="देखभाल किंवा दुरुस्तीची समस्या">Maintenance problem</span></summary>
            <p data-en="Mention the exact place (wing, floor or common area), what is not working, when you first noticed it, and whether it is getting worse. Example: “B wing, 3rd-floor passage light is not working since Monday.”" data-mr="अचूक ठिकाण (विंग, मजला किंवा सामायिक जागा), काय बिघडले आहे, प्रथम कधी लक्षात आले आणि समस्या वाढत आहे का ते लिहा. उदाहरण: “बी विंग, तिसऱ्या मजल्यावरील पॅसेजचा दिवा सोमवारपासून बंद आहे.”">Mention the exact place, what is not working, when you first noticed it, and whether it is getting worse.</p>
          </details>
          <details><summary><span data-en="Correction to my flat or account details" data-mr="माझ्या सदनिका किंवा खात्याच्या तपशिलात दुरुस्ती">Correction to my flat or account details</span></summary>
            <p data-en="Name the field, what the record currently shows, what you believe is correct, and the supporting document or receipt reference. Do not include Aadhaar, PAN, full bank or card numbers." data-mr="कोणत्या नोंदीत दुरुस्ती हवी, सध्या काय दिसते, योग्य तपशील काय असावा आणि आधारभूत कागदपत्र किंवा पावतीचा संदर्भ द्या. आधार, पॅन, पूर्ण बँक किंवा कार्ड क्रमांक लिहू नका.">Name the field, what the record currently shows, what you believe is correct, and the supporting document or receipt reference. Do not include Aadhaar, PAN, full bank or card numbers.</p>
          </details>
          <details><summary><span data-en="Grievance or concern" data-mr="तक्रार किंवा गंभीर बाब">Grievance or concern</span></summary>
            <p data-en="Describe what happened, the date or period, who or which office function was involved (if known), any earlier follow-up, and the outcome you are requesting. Keep the wording factual and respectful." data-mr="काय घडले, तारीख किंवा कालावधी, संबंधित व्यक्ती किंवा कार्यालयीन जबाबदारी (माहित असल्यास), आधी केलेला पाठपुरावा आणि अपेक्षित तोडगा लिहा. भाषा वस्तुनिष्ठ व आदरयुक्त ठेवा.">Describe what happened, the date or period, any earlier follow-up, and the outcome you are requesting. Keep the wording factual and respectful.</p>
          </details>
          <details><summary><span data-en="Request about personal data" data-mr="वैयक्तिक माहितीबाबत विनंती">Request about personal data</span></summary>
            <p data-en="Identify the information and where you saw it. Some accounting, receipt, governance or other records may need to be retained. The office will review the request and explain what can lawfully be changed or removed." data-mr="कोणती माहिती आणि ती कुठे दिसली ते सांगा. लेखा, पावती, प्रशासन किंवा इतर काही नोंदी जतन करणे आवश्यक असू शकते. कायदेशीररीत्या काय बदलता किंवा हटवता येईल याची कार्यालय तपासणी करून माहिती देईल.">Identify the information and where you saw it. Some records may need to be retained; the office will review what can lawfully be changed or removed.</p>
          </details>
        </div>
        <p class="muted" data-en="Before sending: never enter Aadhaar/PAN, passwords, OTPs or full bank/card details. If there is immediate danger (fire, a person trapped in a lift, exposed live wiring), contact emergency services/building security directly; do not wait for an app response." data-mr="पाठवण्यापूर्वी: आधार/पॅन, पासवर्ड, OTP किंवा पूर्ण बँक/कार्ड तपशील देऊ नका. तातडीचा धोका (आग, लिफ्टमध्ये अडकलेली व्यक्ती, उघडी विद्युत तार) असल्यास थेट आपत्कालीन सेवा/इमारत सुरक्षा यांच्याशी संपर्क करा; अॅपच्या उत्तराची वाट पाहू नका.">Never enter identity numbers, passwords, OTPs or full bank details. For immediate danger, contact emergency services/building security directly; do not wait for an app response.</p>
      </section>
      ${form({
        action: '/me/requests',
        csrf: r.csrf,
        submit: 'Send to the office',
        body: html`
          ${field({ label: 'Type of request', name: 'kind', type: 'select', required: true, options: [{ value: '', label: 'Choose…' }, ...REQUEST_KINDS.map(([v, l]) => ({ value: v, label: l }))] })}
          ${field({ label: 'Describe it', name: 'body', type: 'textarea', rows: 5, required: true, help: '10 to 2,000 characters. Do not include Aadhaar, PAN or bank numbers.' })}`,
      })}
      <h2>Your requests</h2>
      ${table(
        [{ label: 'Sent' }, { label: 'Type' }, { label: 'Status' }, { label: 'Maintenance job' }, { label: 'Latest office update' }, { label: 'Your feedback' }],
        mine.map((q) => [
          html`<a href="/me/requests/${q.id}">${fmtDate(q.created_at.slice(0, 10))} · #${q.id}</a>`,
          labelOf(REQUEST_LABEL, q.kind),
          html`${badge(q.status === 'DONE' ? 'Done' : 'Open', q.status === 'DONE' ? 'good' : 'warn')}${q.resolved_at ? html`<br><small>Resolved ${fmtDate(q.resolved_at.slice(0,10))}</small>` : ''}`,
          q.work_order_count ? `${q.work_order_count} linked · ${q.work_order_statuses}` : 'Not yet linked',
          html`${q.progress_note || 'No progress update yet'}${q.updated_at ? html`<br><small>Updated ${fmtDate(q.updated_at.slice(0, 10))}</small>` : ''}`,
          q.feedback_id
            ? html`${badge('Feedback submitted','good')}<br><small>Rating: ${q.feedback_rating}/5</small>${q.feedback_comment ? html`<br>${q.feedback_comment}` : ''}`
            : q.status === 'DONE'
              ? form({
                  action: `/me/requests/${q.id}/feedback`,
                  csrf: r.csrf,
                  submit: 'Send feedback',
                  body: html`
                    ${field({ label: 'How was the resolution?', name: 'rating', type: 'select', required: true, options: [{ value: '', label: 'Choose a rating…' }, ...[1,2,3,4,5].map((v) => ({ value: String(v), label: `${v} / 5` }))] })}
                    ${field({ label: 'Optional note', name: 'comment', type: 'textarea', rows: 2, help: 'Up to 1,000 characters. Avoid personal ID or bank details.' })}`,
                })
              : 'Available after closure',
        ]),
        { empty: 'No requests yet.' },
      )}
      <p class="muted">One feedback response is accepted for each closed request. A low rating prompts human follow-up; it does not automatically reopen a request.</p>`,
  });
}


/**
 * A member-scoped service case detail. It exposes only the signed-in member's request,
 * member-visible progress and a deliberately limited summary of linked work orders.
 * Internal closure notes, vendor costs, staff-only audit events and other members' data
 * are not exposed through this route.
 */
function memberRequestDetail(r) {
  needFlat(r);
  const id = idParam(r.params.id);
  const request = one(r.c.db, `SELECT q.*, f.id AS feedback_id, f.rating AS feedback_rating,
      f.comment AS feedback_comment, f.created_at AS feedback_created_at
    FROM member_requests q
    LEFT JOIN member_request_feedback f ON f.request_id=q.id
    WHERE q.id=? AND q.user_id=?`, id, r.user.id);
  if (!request) throw new HttpError(404, 'That request could not be found.');

  const jobs = many(r.c.db, `SELECT id,title,status,opened_on,due_on,completed_on
    FROM work_orders WHERE member_request_id=? ORDER BY created_at,id`, id);
  const progressHistory = many(r.c.db, `SELECT a.ts,a.payload,u.name AS actor_name
    FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id
    WHERE a.action='MEMBER_REQUEST_PROGRESS_UPDATED' AND a.entity='member_requests' AND a.entity_id=?
    ORDER BY a.seq ASC`, String(id)).map((event) => {
      let note = '';
      try {
        const payload = JSON.parse(event.payload || '{}');
        if (typeof payload.memberVisibleNote === 'string') note = payload.memberVisibleNote;
      } catch { /* Ignore malformed legacy payloads; the current note remains visible below. */ }
      return { ...event, note };
    }).filter((event) => event.note);
  const openJobs = jobs.filter((job) => ['OPEN','IN_PROGRESS'].includes(job.status)).length;
  const feedbackForm = request.status === 'DONE' && !request.feedback_id
    ? form({
        action: `/me/requests/${id}/feedback`,
        csrf: r.csrf,
        submit: 'Send feedback to the office',
        body: html`
          ${field({ label: 'How was the resolution?', name: 'rating', type: 'select', required: true, options: [{ value: '', label: 'Choose a rating…' }, ...[1,2,3,4,5].map((v) => ({ value: String(v), label: `${v} / 5` }))] })}
          ${field({ label: 'Optional note', name: 'comment', type: 'textarea', rows: 3, help: 'Up to 1,000 characters. Avoid personal ID or bank details.' })}
        `,
      })
    : request.feedback_id
      ? html`<div class="notice"><strong>तुमचा अभिप्राय नोंदवला आहे · Feedback received</strong><p>Rating: ${request.feedback_rating}/5</p><p class="prewrap">${request.feedback_comment || 'No additional comment.'}</p><small class="muted">${fmtDateTime(request.feedback_created_at)}</small></div>`
      : html`<p class="muted">Feedback becomes available after the office records the request as resolved.</p>`;

  render(r, {
    title: `Request #${id}`,
    body: html`
      <header class="page-heading">
        <p class="eyebrow">CLEARBLOCK · MY SERVICE REQUEST</p>
        <h1>तुमची विनंती · Request #${id}</h1>
        <p class="muted">Your private case view. Only the request you submitted and its member-visible service information are shown here.</p>
        <p><a href="/me/requests">← Back to all my requests</a> · <a href="/me/action-center">My Society Action Center</a></p>
      </header>
      <section class="grid-cards" aria-label="Request status">
        ${card('Request status',request.status==='DONE'?'Resolved':'Open',request.resolved_at?`Resolved ${fmtDate(request.resolved_at.slice(0,10))}`:'Waiting for office action',request.status==='DONE'?'good':'warn')}
        ${card('Submitted',fmtDate(request.created_at.slice(0,10)),'Recorded by the society office')}
        ${card('Linked maintenance jobs',String(jobs.length),`${openJobs} active · ${jobs.length-openJobs} not active`)}
        ${card('Feedback',request.feedback_id?`${request.feedback_rating}/5`:request.status==='DONE'?'Your response is due':'Not yet available',request.feedback_id?'Submitted': 'Optional resident response')}
      </section>
      <section class="panel">
        <h2>1 · Your original request</h2>
        <dl class="kv">
          <dt>Request type</dt><dd>${labelOf(REQUEST_LABEL,request.kind)}</dd>
          <dt>Submitted</dt><dd>${fmtDateTime(request.created_at)}</dd>
          <dt>Current status</dt><dd>${badge(request.status==='DONE'?'Resolved':'Open',request.status==='DONE'?'good':'warn')}</dd>
          <dt>Last updated</dt><dd>${request.updated_at?fmtDateTime(request.updated_at):'No update time recorded'}</dd>
        </dl>
        <blockquote><strong>Your description</strong><p class="prewrap">${request.body}</p></blockquote>
      </section>
      <section class="panel">
        <h2>2 · Office progress</h2>
        <div class="request-journey-list">
          <article class="request-journey-item">
            <ol class="request-journey-steps">
              <li data-done="true"><strong>विनंती प्राप्त · Request received</strong><small>${fmtDate(request.created_at.slice(0,10))}</small></li>
              <li data-done="${request.assignee_user_id?'true':'false'}"><strong>${request.assignee_user_id?'जबाबदार अधिकारी निश्चित · Office owner assigned':'जबाबदार अधिकारी नियुक्ती बाकी · Owner assignment pending'}</strong><small>${request.assignee_user_id?'The office has recorded an accountable owner.':'The office has not recorded an owner yet.'}</small></li>
              <li data-done="${jobs.length?'true':'false'}"><strong>${jobs.length?'देखभाल काम जोडले · Maintenance job linked':'देखभाल काम जोडलेले नाही · No linked maintenance job'}</strong><small>${jobs.length?`${jobs.length} linked job(s) are listed below.`:'If physical work is required, the office may link a work order.'}</small></li>
              <li data-done="${request.status==='DONE'?'true':'false'}"><strong>${request.status==='DONE'?'निराकरण नोंदवले · Office marked resolved':'निराकरण बाकी · Resolution pending'}</strong><small>${request.resolved_at?fmtDate(request.resolved_at.slice(0,10)):'The office has not recorded a resolution date.'}</small></li>
            </ol>
          </article>
        </div>
        <h3>शेवटचा कार्यालयीन अपडेट · Latest office update and history</h3>
        <div class="request-journey-list">
          ${progressHistory.length ? progressHistory.map((event) => html`
            <article class="request-journey-item">
              <p class="prewrap">${event.note}</p>
              <small class="muted">${event.actor_name || 'Society office'} · ${fmtDateTime(event.ts)}</small>
            </article>`).join('') : request.progress_note
              ? html`<article class="request-journey-item"><p class="prewrap">${request.progress_note}</p><small class="muted">Latest recorded note · ${request.updated_at?fmtDateTime(request.updated_at):'time not recorded'}</small></article>`
              : html`<p class="muted">अद्याप कोणताही प्रगती अपडेट नोंदवलेला नाही. · No progress update has been recorded yet.</p>`}
        </div>
        <p class="muted">Only updates explicitly published to you by the society office appear here. Internal staff notes and other residents' records are not shown.</p>
      </section>
      <section class="panel">
        <h2>3 · Maintenance work linked to your request</h2>
        ${jobs.length?table(
          [{label:'Work item'},{label:'Status'},{label:'Opened'},{label:'Target date'},{label:'Completed'}],
          jobs.map((job)=>[
            html`<strong>${job.title}</strong><br><small>Work order #${job.id}</small>`,
            badge(job.status.replaceAll('_',' '),job.status==='COMPLETED'?'good':job.status==='CANCELLED'?'muted':'warn'),
            job.opened_on?fmtDate(job.opened_on):'Not recorded',
            job.due_on?fmtDate(job.due_on):'No target recorded',
            job.completed_on?fmtDate(job.completed_on):'Not completed',
          ]),
        ):html`<p class="muted">No maintenance work order is linked to this request. This may be appropriate for non-maintenance requests.</p>`}
        <p class="muted">This view shares the work item title, status and dates only. Internal staff notes, vendor costs and internal audit records remain in the office workflow.</p>
      </section>
      <section class="panel">
        <h2>4 · तुमचा अभिप्राय · Your feedback</h2>
        ${feedbackForm}
      </section>
      <section class="notice">
        <strong>Need to add information?</strong>
        <p>Contact the society office and quote request #${id}. For immediate danger, contact building security or emergency services directly; do not wait for an app response.</p>
      </section>
    `,
  });
}

function postRequest(r) {
  const flat = needFlat(r);
  const kind = text(r.fields.kind, 20);
  if (!REQUEST_KINDS.some(([k]) => k === kind)) throw new UserError('Choose the kind of request.');
  const body = text(r.fields.body, 2001);
  if (body.length < 10) throw new UserError('Describe the request in at least 10 characters.');
  if (body.length > 2000) throw new UserError('Keep the request under 2,000 characters.');
  transaction(r.c.db, () => {
    const { lastId } = run(
      r.c.db,
      'INSERT INTO member_requests (flat_id, user_id, kind, body, status, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      flat.id,
      r.user.id,
      kind,
      body,
      'OPEN',
      new Date().toISOString(),
    );
    appendAudit(r.c.db, { actorId: r.user.id, action: 'MEMBER_REQUEST', entity: 'member_requests', entityId: lastId, payload: { kind } });
  });
  flashRedirect(r, '/me/requests', 'ok', 'Sent to the office. You can see its status here.');
}

function submitRequestFeedback(r) {
  needFlat(r);
  const id = idParam(r.params.id);
  const request = one(r.c.db, 'SELECT id, status FROM member_requests WHERE id = ? AND user_id = ?', id, r.user.id);
  if (!request) throw new HttpError(404, 'That request could not be found.');
  if (request.status !== 'DONE') throw new UserError('Feedback is available after the office marks the request resolved.');
  if (one(r.c.db, 'SELECT id FROM member_request_feedback WHERE request_id = ?', id)) {
    throw new UserError('Feedback has already been submitted for this request.');
  }
  const rawRating = String(r.fields.rating ?? '').trim();
  if (!/^[1-5]$/.test(rawRating)) throw new UserError('Choose a rating from 1 to 5.');
  const comment = text(r.fields.comment, 1001);
  if (comment.length > 1000) throw new UserError('Keep the feedback note under 1,000 characters.');
  const now = new Date().toISOString();
  transaction(r.c.db, () => {
    const saved = run(r.c.db, `INSERT INTO member_request_feedback
      (request_id,user_id,rating,comment,created_at) VALUES (?,?,?,?,?)`,
    id, r.user.id, Number(rawRating), comment, now);
    appendAudit(r.c.db, {
      actorId: r.user.id,
      action: 'MEMBER_REQUEST_FEEDBACK_SUBMITTED',
      entity: 'member_request_feedback',
      entityId: saved.lastId,
      payload: { requestId: id, rating: Number(rawRating), commentLength: comment.length },
    });
  });
  flashRedirect(r, '/me/requests', 'ok', 'Thank you. Your feedback has been recorded for the committee.');
}

/** Everything the society holds about this flat and this login, as one JSON file. Confirmed values only. */
function exportData(r) {
  const { db, society } = r.c;
  const flat = needFlat(r);
  const st = statementFor(db, flat.id, istDate());
  const documents = many(
    db,
    'SELECT id, doc_type, title, scope, status, current_version, expiry_date, created_at FROM documents WHERE flat_id = ? ORDER BY id',
    flat.id,
  ).map((d) => {
    const v = one(db, 'SELECT confirmed_json FROM document_versions WHERE document_id = ? AND version = ?', d.id, d.current_version);
    return { ...d, confirmed_values: v?.confirmed_json ? JSON.parse(v.confirmed_json).values : null };
  });
  const requests = many(db, `SELECT q.id, q.kind, q.body, q.status, q.progress_note, q.updated_at, q.created_at, q.resolved_at,
    f.rating AS feedback_rating, f.comment AS feedback_comment, f.created_at AS feedback_created_at,
    (SELECT COUNT(*) FROM work_orders w WHERE w.member_request_id = q.id) AS work_order_count,
    (SELECT GROUP_CONCAT(w.status, ', ') FROM work_orders w WHERE w.member_request_id = q.id) AS work_order_statuses
    FROM member_requests q LEFT JOIN member_request_feedback f ON f.request_id=q.id WHERE q.user_id = ? ORDER BY q.id`, r.user.id).map((request) => {
      const progress_history = many(db, `SELECT a.ts,a.payload,u.name AS actor_name
        FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id
        WHERE a.action='MEMBER_REQUEST_PROGRESS_UPDATED' AND a.entity='member_requests' AND a.entity_id=?
        ORDER BY a.seq ASC`, String(request.id)).map((event) => {
          let note = '';
          try {
            const payload = JSON.parse(event.payload || '{}');
            if (typeof payload.memberVisibleNote === 'string') note = payload.memberVisibleNote;
          } catch { /* Ignore malformed legacy payloads. */ }
          return { ts: event.ts, actor_name: event.actor_name || 'Society office', note };
        }).filter((event) => event.note);
      return { ...request, progress_history };
    });
  const payload = {
    exportedAt: new Date().toISOString(),
    society: society.name,
    member: { name: r.user.name, flat: `${flat.wing}-${flat.number}` },
    bills: st.bills.map((b) => ({ bill_no: b.bill_no, period: b.period, due_on: b.due_on, total_paise: b.total_paise, paid_paise: b.paid_paise, outstanding_paise: b.outstanding_paise, status: b.status })),
    payments: st.payments.map((p) => ({ receipt_no: p.receipt_no, received_on: p.received_on, amount_paise: p.amount_paise, mode: p.mode, purpose: p.purpose, status: p.status })),
    deposits: st.deposits.map((d) => ({ kind: d.kind, received_on: d.received_on, amount_paise: d.amount_paise, status: d.status, refunded_on: d.refunded_on })),
    documents,
    requests,
  };
  appendAudit(db, { actorId: r.user.id, action: 'MEMBER_EXPORT', entity: 'users', entityId: r.user.id, payload: { bills: payload.bills.length } });
  sendDownload(r.res, {
    buffer: Buffer.from(JSON.stringify(payload, null, 2), 'utf8'),
    contentType: 'application/json; charset=utf-8',
    filename: `my-data-${flat.wing}-${flat.number}.json`,
  });
}

export function memberRoutes(router) {
  router
    .get('/me', dashboard)
    .get('/me/action-center', actionCenter)
    .get('/me/statement', statementPage)
    .get('/me/receipts/:id', receiptRoute)
    .get('/me/documents', documentsPage)
    .post('/me/documents', uploadDocument, { back: '/me/documents' })
    .get('/me/documents/:id', documentDetail)
    .post('/me/documents/:id/version', addVersion, { back: (p) => `/me/documents/${p.id}` })
    .get('/me/documents/:id/review', reviewPage)
    .post('/me/documents/:id/confirm', confirmDetails, { back: (p) => `/me/documents/${p.id}/review` })
    .get('/me/documents/:id/file/:version', downloadFile)
    .get('/me/notices', noticesPage)
    .post('/me/notices/:id/acknowledge', acknowledgeNotice, { back: '/me/notices' })
    .get('/me/requests', requestsPage)
    .get('/me/requests/:id', memberRequestDetail)
    .post('/me/requests', postRequest, { back: '/me/requests' })
    .post('/me/requests/:id/feedback', submitRequestFeedback, { back: '/me/requests' })
    .get('/me/export.json', exportData);
}
