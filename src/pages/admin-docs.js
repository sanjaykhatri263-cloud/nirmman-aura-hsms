import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { appendAudit } from '../audit.js';
import { can } from '../auth.js';
import { daysBetween, fyOf, istDate } from '../dates.js';
import { many, one, run, transaction } from '../db.js';
import { readDocument, reviewDocument, storeNewDocument } from '../documents.js';
import { fieldSpecs } from '../fields.js';
import { badge, field, fmtDate, fmtDateTime, form, html, raw, rs, table, toneFor } from '../html.js';
import { HttpError, sendDownload } from '../http.js';
import { BACKUP_NAME, checkStoredBackup, listStoredBackups, makeBackup, syncComplianceCalendar, systemStatus } from '../ops.js';
import {
  attemptAsync,
  bytesLabel,
  checkUpload,
  DOC_LABELS,
  DOC_STATUS,
  flashRedirect,
  idParam,
  labelOf,
  NOTICE_AUDIENCES,
  optionalDate,
  render,
  requireUser,
  SEVERITY,
  SOCIETY_DOC_TYPES,
  text,
  UserError,
} from './common.js';

/** Office pages: document review, compliance calendar, notices and backups. */

const pad = (n) => String(n).padStart(2, '0');
const DOC_FILTERS = [
  ['UPLOADED', 'To check'],
  ['VERIFIED', 'Verified'],
  ['REJECTED', 'Needs changes'],
  ['ALL', 'All'],
];

function criticalCount(json) {
  if (!json) return 0;
  try {
    return JSON.parse(json).crossChecks?.filter((c) => c.severity === 'critical').length ?? 0;
  } catch {
    return 0;
  }
}

/** A stored value, shown the way a person reads it. Money is whole rupees in documents. */
function showValue(value, type) {
  if (value === null || value === undefined || value === '') return '—';
  if (type === 'money') return rs(value);
  if (type === 'date') return fmtDate(String(value));
  return String(value);
}

function documentsPage(r) {
  requireUser(r, 'document.review');
  const { db } = r.c;
  const asked = String(r.url.searchParams.get('status') ?? 'UPLOADED');
  const filter = DOC_FILTERS.some(([k]) => k === asked) ? asked : 'UPLOADED';
  const base = `SELECT d.*, f.wing, f.number, u.name AS uploader, v.extraction_json
      FROM documents d
      LEFT JOIN flats f ON f.id = d.flat_id
      JOIN users u ON u.id = d.uploaded_by
      LEFT JOIN document_versions v ON v.document_id = d.id AND v.version = d.current_version`;
  const rows =
    filter === 'ALL'
      ? many(db, `${base} ORDER BY d.created_at DESC, d.id DESC LIMIT 300`)
      : many(db, `${base} WHERE d.status = ? ORDER BY d.created_at DESC, d.id DESC LIMIT 300`, filter);
  const canUpload = can(r.user, 'document.upload_society');

  render(r, {
    title: 'Documents',
    body: html`
      <h1>Documents</h1>
      <nav class="tabs" aria-label="Filter documents">
        ${DOC_FILTERS.map(([key, label]) => html`<a href="/admin/documents?status=${key}"${raw(key === filter ? ' aria-current="page"' : '')}>${label}</a>`)}
      </nav>
      ${table(
        [{ label: 'Document' }, { label: 'Flat' }, { label: 'Type' }, { label: 'Status' }, { label: 'Uploaded by' }, { label: 'Uploaded' }, { label: 'Expires' }, { label: 'Mismatches', align: 'right' }],
        rows.map((d) => {
          const flags = criticalCount(d.extraction_json);
          return [
            html`<a href="/admin/documents/${d.id}">${d.title}</a>`,
            d.scope === 'SOCIETY' ? 'Society' : `${d.wing}-${d.number}`,
            DOC_LABELS[d.doc_type] ?? d.doc_type,
            badge(labelOf(DOC_STATUS, d.status), toneFor(d.status)),
            d.uploader,
            fmtDate(d.created_at.slice(0, 10)),
            d.expiry_date ? fmtDate(d.expiry_date) : '—',
            flags ? badge(String(flags), 'bad') : '0',
          ];
        }),
        { empty: 'No documents in this view.' },
      )}

      ${canUpload
        ? html`<h2>Upload a society document</h2>
          <p class="muted">For documents the society holds for the whole building, such as the occupancy certificate, lift licence, fire NOC and AMC contracts. Members see them once they are verified.</p>
          ${form({
            action: '/admin/documents',
            csrf: r.csrf,
            enctype: 'multipart/form-data',
            submit: 'Upload',
            body: html`
              ${field({ label: 'Type', name: 'doc_type', type: 'select', required: true, options: [{ value: '', label: 'Choose…' }, ...SOCIETY_DOC_TYPES.map((t) => ({ value: t, label: DOC_LABELS[t] }))] })}
              ${field({ label: 'Title (optional)', name: 'title', autocomplete: 'off' })}
              ${field({ label: 'Expiry date (if it has one)', name: 'expiry_date', type: 'date' })}
              ${field({ label: 'File (PDF, JPG or PNG, up to 15 MB)', name: 'file', type: 'file', accept: '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png', required: true })}`,
          })}`
        : ''}
    `,
  });
}

async function uploadSociety(r) {
  requireUser(r, 'document.upload_society');
  const docType = text(r.fields.doc_type, 40);
  if (!SOCIETY_DOC_TYPES.includes(docType)) throw new UserError('Choose the type of document.');
  const file = r.files.file;
  checkUpload(file);
  const title = text(r.fields.title, 120) || DOC_LABELS[docType];
  const expiryDate = optionalDate(r.fields.expiry_date, 'Expiry date');
  const { documentId } = await attemptAsync(() =>
    storeNewDocument({
      db: r.c.db,
      vault: r.c.vault,
      uploaderId: r.user.id,
      flat: null,
      scope: 'SOCIETY',
      docType,
      title,
      filename: file.filename,
      buffer: file.data,
      expiryDate,
      today: istDate(),
    }),
  );
  flashRedirect(r, `/admin/documents/${documentId}`, 'ok', 'Uploaded. Check the details, then verify it so members can see it.');
}

function documentDetail(r) {
  requireUser(r, 'document.review');
  const { db } = r.c;
  const id = idParam(r.params.id);
  const doc = one(
    db,
    `SELECT d.*, f.wing, f.number, u.name AS uploader, rv.name AS reviewer
       FROM documents d
       LEFT JOIN flats f ON f.id = d.flat_id
       JOIN users u ON u.id = d.uploaded_by
       LEFT JOIN users rv ON rv.id = d.reviewed_by
      WHERE d.id = ?`,
    id,
  );
  if (!doc) throw new HttpError(404, 'Document not found');
  const versions = many(db, 'SELECT * FROM document_versions WHERE document_id = ? ORDER BY version DESC', id);
  const current = versions.find((v) => v.version === doc.current_version) ?? versions[0] ?? null;
  const extraction = current?.extraction_json ? JSON.parse(current.extraction_json) : null;
  const confirmed = current?.confirmed_json ? JSON.parse(current.confirmed_json).values : null;
  const specs = fieldSpecs(doc.doc_type);
  const crossChecks = extraction?.crossChecks ?? [];
  const severityTone = { critical: 'bad', warning: 'warn', info: 'info' };
  const severityLabel = { critical: 'Mismatch', warning: 'Check', info: 'Note' };
  const canReview = can(r.user, 'document.review');

  const comparison = specs.map((spec) => {
    const found = extraction?.fields?.[spec.key];
    const member = confirmed ? confirmed[spec.key] : undefined;
    let verdict;
    if (member === undefined) verdict = badge('Not confirmed', 'muted');
    else if (found && String(found.value) === String(member)) verdict = badge('Matches', 'good');
    else if (found) verdict = badge('Changed by member', 'warn');
    else verdict = badge('Typed in', 'info');
    return [
      spec.label,
      found ? showValue(found.value, spec.type) : '—',
      found ? `${found.confidence} · ${found.evidence}` : '—',
      member === undefined ? '—' : showValue(member, spec.type),
      verdict,
    ];
  });

  render(r, {
    title: doc.title,
    body: html`
      <h1>${doc.title}</h1>
      <p class="muted">${DOC_LABELS[doc.doc_type] ?? doc.doc_type} · ${doc.scope === 'SOCIETY' ? 'Society document' : `Flat ${doc.wing}-${doc.number}`} · uploaded by ${doc.uploader} on ${fmtDateTime(doc.created_at)} · ${badge(labelOf(DOC_STATUS, doc.status), toneFor(doc.status))}</p>
      ${doc.reviewer_note ? html`<p class="notice"><strong>Last note${doc.reviewer ? ` from ${doc.reviewer}` : ''}:</strong> ${doc.reviewer_note}</p>` : ''}
      ${current?.extraction_status === 'NO_TEXT' ? html`<p class="notice">No text could be read from this file. Check it by eye against the details.</p>` : ''}

      ${crossChecks.length
        ? html`<h2>Mismatches and checks</h2><ul class="checklist">${crossChecks.map((c) => html`<li>${badge(severityLabel[c.severity] ?? c.severity, severityTone[c.severity] ?? 'muted')} ${c.message}</li>`)}</ul>`
        : ''}
      ${extraction?.warnings?.length ? html`<ul class="muted">${extraction.warnings.map((w) => html`<li>${w}</li>`)}</ul>` : ''}

      ${specs.length
        ? html`<h2>Read from the file and confirmed</h2>
          ${table(
            [{ label: 'Field' }, { label: 'Read from file' }, { label: 'How it was read' }, { label: 'Confirmed' }, { label: 'Check' }],
            comparison,
            { empty: 'No fields for this type.' },
          )}`
        : ''}

      <h2>Versions</h2>
      ${table(
        [{ label: 'Version' }, { label: 'File' }, { label: 'Size', align: 'right' }, { label: 'Uploaded' }, { label: 'Read' }, { label: 'Confirmed' }, { label: '' }],
        versions.map((v) => [
          String(v.version),
          v.filename,
          bytesLabel(v.bytes),
          fmtDateTime(v.created_at),
          v.extraction_status === 'DONE' ? 'Read' : 'No text',
          v.confirmed_json ? 'Yes' : 'No',
          html`<a href="/admin/documents/${doc.id}/file/${v.version}">Download</a>`,
        ]),
      )}

      ${canReview
        ? html`<h2>Decision</h2>
          <p class="muted">Verify only when the file matches the confirmed details. Send it back with a clear note if anything is wrong. A note is required when sending back.</p>
          <form class="form" method="post" action="/admin/documents/${doc.id}/review">
            <input type="hidden" name="_csrf" value="${r.csrf}">
            <div class="field">
              <label for="f-note">Note for the member or the record</label>
              <textarea id="f-note" name="note" rows="2" maxlength="300"></textarea>
            </div>
            <div class="actions">
              <button type="submit" name="decision" value="VERIFIED" data-confirm="Verify this document? It will be marked as checked.">Verify</button>
              <button type="submit" name="decision" value="REJECTED" class="secondary">Send back for changes</button>
            </div>
          </form>`
        : ''}
    `,
  });
}

function reviewRoute(r) {
  requireUser(r, 'document.review');
  const { db } = r.c;
  const id = idParam(r.params.id);
  const decision = text(r.fields.decision, 12);
  if (!['VERIFIED', 'REJECTED'].includes(decision)) throw new UserError('Choose verify or send back.');
  const note = text(r.fields.note, 300);
  const doc = one(db, 'SELECT id, scope FROM documents WHERE id = ?', id);
  if (!doc) throw new HttpError(404, 'Document not found');
  if (decision === 'REJECTED' && note.length < 5) throw new UserError('Say what is wrong, so the member knows what to fix.');
  if (decision === 'VERIFIED' && doc.scope !== 'SOCIETY') {
    const version = one(db, 'SELECT d.current_version AS v, dv.confirmed_json AS c FROM documents d JOIN document_versions dv ON dv.document_id = d.id AND dv.version = d.current_version WHERE d.id = ?', id);
    if (!version?.c) throw new UserError('The member has not confirmed the details yet. Ask them to confirm, or send the document back.');
  }
  reviewDocument({ db, documentId: id, reviewerId: r.user.id, decision, note });
  flashRedirect(r, `/admin/documents/${id}`, 'ok', decision === 'VERIFIED' ? 'Verified.' : 'Sent back to the member.');
}

async function downloadDocument(r) {
  requireUser(r, 'document.review');
  const { db, vault } = r.c;
  const documentId = idParam(r.params.id);
  const version = idParam(r.params.version);
  let file;
  try {
    file = await readDocument({ db, vault, documentId, version });
  } catch (err) {
    if (/not found/i.test(err.message)) throw new HttpError(404, 'Version not found');
    throw err;
  }
  appendAudit(db, { actorId: r.user.id, action: 'DOCUMENT_DOWNLOADED', entity: 'documents', entityId: documentId, payload: { version, by: 'office' } });
  sendDownload(r.res, { buffer: file.buffer, contentType: file.mime, filename: file.filename });
}

function compliancePage(r) {
  requireUser(r, 'admin.view');
  const { db, rules } = r.c;
  const today = istDate();
  const fy = fyOf(today, rules.fy_start_month ?? 4);
  const startYear = Number(fy.slice(0, 4));
  const nextFy = `${startYear + 1}-${pad((startYear + 2) % 100)}`;
  const items = many(db, 'SELECT * FROM compliance_items WHERE fy IN (?, ?) ORDER BY due_on, code', fy, nextFy);
  const canUpdate = can(r.user, 'compliance.update');

  const statusCell = (it) => {
    if (it.status === 'DONE') return badge(`Done ${it.done_on ? fmtDate(it.done_on) : ''}`.trim(), 'good');
    if (it.status === 'NOT_APPLICABLE') return badge('Not applicable', 'muted');
    if (/VERIFY|UNVERIFIED|PARTLY/i.test(it.source ?? '')) return badge('Verify date & applicability', 'warn');
    const days = daysBetween(today, it.due_on);
    const [label, tone] = days < 0 ? SEVERITY.CRITICAL : days <= 7 ? SEVERITY.WARNING : SEVERITY.INFO;
    return badge(label, tone);
  };

  const updateCell = (it) => {
    if (!canUpdate) return '';
    return html`<details class="inline-details"><summary>Update</summary>
      <form class="form" method="post" action="/admin/compliance/${it.id}/done">
        <input type="hidden" name="_csrf" value="${r.csrf}">
        <div class="field"><label for="d-${it.id}">Date done</label><input id="d-${it.id}" type="date" name="done_on" value="${today}"></div>
        <div class="field"><label for="e-${it.id}">What was done, or where the evidence is kept</label><input id="e-${it.id}" name="evidence" required minlength="3" maxlength="300" autocomplete="off"></div>
        <div class="actions">
          <button type="submit" name="status" value="DONE">Mark done</button>
          <button type="submit" name="status" value="NOT_APPLICABLE" class="secondary">Not applicable</button>
        </div>
      </form>
    </details>`;
  };

  render(r, {
    title: 'Compliance',
    body: html`
      <h1>Compliance calendar</h1>
      <p class="notice">${badge('Verify', 'warn')} Dates and rules here come from third-party summaries and from config/rules.json. A CA or advocate must confirm each date and rule before anyone relies on it. Items show their source.</p>
      <p class="muted">Showing ${fy} and ${nextFy}. Each item stays open until someone marks it done, with the evidence.</p>
      ${canUpdate
        ? form({ action: '/admin/compliance/sync', csrf: r.csrf, submit: 'Refresh the calendar from the rules', className: 'inline', body: '' })
        : ''}
      ${canUpdate
        ? html`<h2>Add a society-specific obligation</h2>
          <p class="muted">Add recurring or one-off tasks such as fire equipment checks, lift AMC renewals, audit follow-ups or AGM actions. This is a tracking register, not legal advice; verify the requirement and deadline before relying on it.</p>
          ${form({
            action: '/admin/compliance/custom',
            csrf: r.csrf,
            submit: 'Add to calendar',
            body: html`
              ${field({ label: 'Obligation / task', name: 'title', required: true, autocomplete: 'off', help: 'Use a clear action, not just a broad topic.' })}
              ${field({ label: 'Category', name: 'category', required: true, autocomplete: 'off', placeholder: 'e.g. Fire safety, Accounts, Governance' })}
              ${field({ label: 'Financial year (YYYY-YY)', name: 'fy', required: true, value: fy, help: 'Example: 2026-27.' })}
              ${field({ label: 'Due date', name: 'due_on', type: 'date', required: true })}
              ${field({ label: 'Source / reference (optional)', name: 'source', autocomplete: 'off', help: 'Circular, AGM resolution, vendor contract or CA/advocate confirmation.' })}`,
          })}`
        : ''}
      ${table(
        [{ label: 'Due' }, { label: 'Item' }, { label: 'Category' }, { label: 'Source' }, { label: 'Status' }, { label: 'Evidence' }, { label: '' }],
        items.map((it) => [
          fmtDate(it.due_on),
          it.title,
          it.category,
          html`${/VERIFY|UNVERIFIED|PARTLY/i.test(it.source ?? '') ? badge('Verify', 'warn') : ''} <small class="muted">${it.source ?? ''}</small>`,
          statusCell(it),
          it.evidence ?? '—',
          updateCell(it),
        ]),
        { empty: 'No calendar items yet. Refresh the calendar.' },
      )}
    `,
  });
}

function syncCalendarRoute(r) {
  requireUser(r, 'compliance.update');
  const result = syncComplianceCalendar(r.c, istDate());
  flashRedirect(r, '/admin/compliance', 'ok', `Calendar refreshed for ${result.fy}. ${result.inserted} new item(s) added.`);
}

function createComplianceObligation(r) {
  requireUser(r, 'compliance.update');
  const { db } = r.c;
  const title = text(r.fields.title, 120);
  const category = text(r.fields.category, 60);
  const fy = text(r.fields.fy, 7);
  const dueOn = optionalDate(r.fields.due_on, 'Due date');
  const source = text(r.fields.source, 180) || 'Committee-created item — verify applicability';
  if (title.length < 3) throw new UserError('Give this obligation a clear title.');
  if (category.length < 2) throw new UserError('Enter a category, such as Fire safety, Accounts or Governance.');
  if (!/^\d{4}-\d{2}$/.test(fy) || Number(fy.slice(5)) !== (Number(fy.slice(0, 4)) + 1) % 100) {
    throw new UserError('Enter a financial year in YYYY-YY format, for example 2026-27.');
  }
  if (!dueOn) throw new UserError('Choose a due date.');
  const code = `CUSTOM-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  transaction(db, () => {
    const { lastId } = run(db, "INSERT INTO compliance_items (code, fy, title, category, due_on, status, source) VALUES (?, ?, ?, ?, ?, 'OPEN', ?)", code, fy, title, category, dueOn, source);
    appendAudit(db, { actorId: r.user.id, action: 'COMPLIANCE_OBLIGATION_CREATED', entity: 'compliance_items', entityId: lastId, payload: { code, fy, title, category, dueOn, source } });
  });
  flashRedirect(r, '/admin/compliance', 'ok', 'Obligation added to the compliance calendar. Confirm applicability and the due date with your CA or advocate.');
}
function markCompliance(r) {
  requireUser(r, 'compliance.update');
  const { db } = r.c;
  const id = idParam(r.params.id);
  const status = text(r.fields.status, 20);
  if (!['DONE', 'NOT_APPLICABLE'].includes(status)) throw new UserError('Choose Mark done or Not applicable.');
  const evidence = text(r.fields.evidence, 300);
  if (evidence.length < 3) throw new UserError('Say what was done, or where the evidence is kept.');
  const doneOn = status === 'DONE' ? optionalDate(r.fields.done_on, 'Date done') ?? istDate() : null;
  transaction(db, () => {
    const { changes } = run(db, 'UPDATE compliance_items SET status = ?, done_on = ?, evidence = ? WHERE id = ?', status, doneOn, evidence, id);
    if (changes !== 1) throw new HttpError(404, 'Item not found');
    appendAudit(db, { actorId: r.user.id, action: 'COMPLIANCE_UPDATED', entity: 'compliance_items', entityId: id, payload: { status, doneOn } });
  });
  flashRedirect(r, '/admin/compliance', 'ok', 'Updated.');
}

/** Who a notice reaches. Committee notices go to office holders, never to members. */
function recipientsFor(db, audience) {
  if (audience === 'COMMITTEE') return many(db, "SELECT id, email, phone FROM users WHERE active = 1 AND role != 'MEMBER'");
  if (audience === 'OWNERS') {
    return many(db, "SELECT id, email, phone FROM users WHERE active = 1 AND role = 'MEMBER' AND relation IN ('OWNER', 'CO_OWNER')");
  }
  return many(db, "SELECT id, email, phone FROM users WHERE active = 1 AND role = 'MEMBER'");
}

function noticesPage(r) {
  requireUser(r, 'admin.view');
  const { db, society } = r.c;
  const notices = many(
    db,
    `SELECT n.*, u.name AS publisher,
        (SELECT COUNT(*) FROM notifications x WHERE x.idempotency_key LIKE 'notice:' || n.id || ':%') AS messages
       FROM notices n LEFT JOIN users u ON u.id = n.published_by
      ORDER BY n.id DESC LIMIT 50`,
  ).map((n) => {
    const counts = one(db, `SELECT COUNT(*) AS eligible,
        SUM(CASE WHEN a.user_id IS NOT NULL THEN 1 ELSE 0 END) AS acknowledged
      FROM users recipient
      LEFT JOIN notice_acknowledgements a ON a.notice_id = ? AND a.user_id = recipient.id
      WHERE recipient.active = 1 AND (
        (? = 'ALL' AND recipient.role = 'MEMBER') OR
        (? = 'OWNERS' AND recipient.role = 'MEMBER' AND recipient.relation IN ('OWNER','CO_OWNER')) OR
        (? = 'COMMITTEE' AND recipient.role != 'MEMBER')
      )`, n.id, n.audience, n.audience, n.audience);
    const acknowledged = counts?.acknowledged ?? 0;
    const eligible = counts?.eligible ?? 0;
    return { ...n, eligible, acknowledged, pending: Math.max(0, eligible - acknowledged) };
  });
  const canPublish = can(r.user, 'notice.publish');
  const audienceLabel = (a) => labelOf(Object.fromEntries(NOTICE_AUDIENCES), a);
  render(r, {
    title: 'Notices',
    body: html`
      <h1>Notices</h1>
      <p class="muted">Notices appear in the member portal. Acknowledgement counts show explicit in-app responses from eligible active accounts; pending means no acknowledgement is recorded. These counts are not proof of legal service or that a person read or understood the notice. Tick the box to also send a short message with the title; the notice text itself stays in the portal.</p>
      ${table(
        [{ label: 'Published' }, { label: 'Title' }, { label: 'Audience' }, { label: 'By' }, { label: 'Acknowledged', align: 'right' }, { label: 'Pending', align: 'right' }, { label: 'Messages', align: 'right' }],
        notices.map((n) => [fmtDateTime(n.published_at), n.title, audienceLabel(n.audience), n.publisher ?? '—', `${n.acknowledged} / ${n.eligible}`, String(n.pending), String(n.messages)]),
        { empty: 'No notices yet.' },
      )}
      ${canPublish
        ? html`<h2>Publish a notice</h2>
          ${form({
            action: '/admin/notices',
            csrf: r.csrf,
            submit: 'Publish',
            body: html`
              ${field({ label: 'Title', name: 'title', required: true, autocomplete: 'off' })}
              ${field({ label: 'Notice', name: 'body', type: 'textarea', rows: 6, required: true, help: 'Up to 2,000 characters. Do not include bank, Aadhaar or PAN numbers.' })}
              ${field({ label: 'Who should see it', name: 'audience', type: 'select', required: true, value: 'ALL', options: NOTICE_AUDIENCES.map(([v, l]) => ({ value: v, label: l })) })}
              ${field({ label: `Also send a short message to those people (${society.name})`, name: 'notify', type: 'checkbox' })}`,
          })}`
        : ''}
    `,
  });
}

async function publishNotice(r) {
  requireUser(r, 'notice.publish');
  const { db, notifier, society } = r.c;
  const title = text(r.fields.title, 120);
  if (title.length < 3) throw new UserError('Give the notice a title.');
  const body = text(r.fields.body, 2001);
  if (body.length < 10) throw new UserError('Write the notice in at least 10 characters.');
  if (body.length > 2000) throw new UserError('Keep the notice under 2,000 characters.');
  const audience = text(r.fields.audience, 20);
  if (!NOTICE_AUDIENCES.some(([k]) => k === audience)) throw new UserError('Choose who should see it.');
  const alsoSend = r.fields.notify === '1';
  const id = transaction(db, () => {
    const { lastId } = run(
      db,
      'INSERT INTO notices (title, body, audience, published_by, published_at) VALUES (?, ?, ?, ?, ?)',
      title,
      body,
      audience,
      r.user.id,
      new Date().toISOString(),
    );
    appendAudit(db, { actorId: r.user.id, action: 'NOTICE_PUBLISHED', entity: 'notices', entityId: lastId, payload: { audience, alsoSend } });
    return lastId;
  });
  let handled = 0;
  if (alsoSend) {
    for (const u of recipientsFor(db, audience)) {
      const to = u.email || u.phone;
      if (!to) continue;
      const result = await notifier.send({
        key: `notice:${id}:${u.id}`,
        channel: u.email ? 'email' : 'sms',
        to,
        template: 'notice',
        subject: `${society.name}: ${title}`,
        body: `${society.name}: ${title}. Log in to the member portal to read the notice.`,
      });
      if (result.status === 'SENT' || result.status === 'DRY_RUN') handled += 1;
    }
  }
  flashRedirect(r, '/admin/notices', 'ok', alsoSend ? `Notice published. ${handled} message(s) handled by the notifier.` : 'Notice published.');
}

async function backupPage(r) {
  requireUser(r, 'backup.run');
  const status = systemStatus(r.c);
  const files = await listStoredBackups(r.c);
  const canDownload = can(r.user, 'backup.download');
  render(r, {
    title: 'Backups',
    body: html`
      <h1>Backups</h1>
      <p class="muted">Every backup is encrypted with BACKUP_PASSPHRASE, checked by opening it, and kept as a file on this server. Keep a second copy somewhere else. Set HSMS_BACKUP_MIRROR_DIR to a folder on another disk, or a synced drive, to have one made automatically.</p>
      <dl class="kv">
        <dt>Last verified backup</dt><dd>${status.backupLast ? `${status.backupLast.name} · ${fmtDateTime(status.backupLast.at)}` : 'None yet'}</dd>
        <dt>Passphrase</dt><dd>${status.passphraseSet ? badge('Set', 'good') : badge('Not set. Backups are off.', 'bad')}</dd>
        <dt>Second copy folder</dt><dd>${r.c.config.backupMirrorDir ? badge('Set', 'good') : badge('Not set', 'warn')}</dd>
        <dt>Automatic backup</dt><dd>Every night at 02:00 (IST), kept 30 days daily and 12 months monthly</dd>
      </dl>
      ${status.backupError ? html`<p class="flash flash-error">The last automatic backup failed: ${status.backupError.message}</p>` : ''}
      ${status.passphraseSet
        ? form({ action: '/admin/backup/run', csrf: r.csrf, submit: 'Make a backup now', body: '' })
        : ''}

      <h2>Stored backups</h2>
      ${table(
        [{ label: 'File' }, { label: 'Size', align: 'right' }, { label: 'Made' }, { label: '' }],
        files.map((f) => [
          f.name,
          bytesLabel(f.bytes),
          fmtDateTime(f.modified),
          html`${form({
            action: '/admin/backup/check',
            csrf: r.csrf,
            className: 'inline',
            submit: 'Check',
            body: html`<input type="hidden" name="name" value="${f.name}">`,
          })}${canDownload ? html` <a href="/admin/backup/file/${f.name}">Download</a>` : ''}`,
        ]),
        { empty: 'No backups yet.' },
      )}

      <h2>Restoring</h2>
      <p class="muted">A restore replaces every live record, so it is done from the server, with the application stopped, and only after a check in a scratch folder. The steps are in docs/operations.md.</p>
    `,
  });
}

async function runBackup(r) {
  requireUser(r, 'backup.run');
  const result = await attemptAsync(() => makeBackup(r.c, { reason: 'manual', actorId: r.user.id }));
  flashRedirect(r, '/admin/backup', 'ok', `Backup made and checked: ${result.name} (${bytesLabel(result.bytes)}). Older backups removed: ${result.pruned}.`);
}

async function checkBackup(r) {
  requireUser(r, 'backup.run');
  const name = text(r.fields.name, 80);
  const result = await attemptAsync(() => checkStoredBackup(r.c, name, { actorId: r.user.id }));
  if (result.ok) flashRedirect(r, '/admin/backup', 'ok', `${name} passed the check: it opens, its files match the manifest, and the database is intact.`);
  else flashRedirect(r, '/admin/backup', 'error', `${name} failed the check: ${result.errors.slice(0, 3).join('; ')}`);
}

async function downloadBackup(r) {
  requireUser(r, 'backup.download');
  const { db, config } = r.c;
  const name = r.params.name;
  if (!BACKUP_NAME.test(name)) throw new HttpError(404, 'Backup not found');
  const path = join(config.backupDir, name);
  const info = await stat(path).catch(() => null);
  if (!info?.isFile()) throw new HttpError(404, 'Backup not found');
  appendAudit(db, { actorId: r.user.id, action: 'BACKUP_DOWNLOADED', entity: 'backups', entityId: name, payload: { bytes: info.size } });
  // Backups can be large, so they stream from disk rather than being read into memory.
  r.res.writeHead(200, {
    'Content-Type': 'application/octet-stream',
    'Content-Length': info.size,
    'Content-Disposition': `attachment; filename="${name}"`,
    'Cache-Control': 'private, no-store',
  });
  // Wait for the copy to finish: the router ends any response whose handler returns early.
  await pipeline(createReadStream(path), r.res);
}

export function adminDocsRoutes(router) {
  router
    .get('/admin/documents', documentsPage)
    .post('/admin/documents', uploadSociety, { back: '/admin/documents' })
    .get('/admin/documents/:id', documentDetail)
    .post('/admin/documents/:id/review', reviewRoute, { back: (p) => `/admin/documents/${p.id}` })
    .get('/admin/documents/:id/file/:version', downloadDocument)
    .get('/admin/compliance', compliancePage)
    .post('/admin/compliance/sync', syncCalendarRoute, { back: '/admin/compliance' })
    .post('/admin/compliance/custom', createComplianceObligation, { back: '/admin/compliance' })
    .post('/admin/compliance/:id/done', markCompliance, { back: '/admin/compliance' })
    .get('/admin/notices', noticesPage)
    .post('/admin/notices', publishNotice, { back: '/admin/notices' })
    .get('/admin/backup', backupPage)
    .post('/admin/backup/run', runBackup, { back: '/admin/backup' })
    .post('/admin/backup/check', checkBackup, { back: '/admin/backup' })
    .get('/admin/backup/file/:name', downloadBackup);
}
