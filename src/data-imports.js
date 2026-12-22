import { createHash } from 'node:crypto';
import { appendAudit } from './audit.js';
import { many, run, transaction } from './db.js';
import { html, table, badge } from './html.js';
import { HttpError, sendDownload } from './http.js';
import { flashRedirect, render, requireUser, text, UserError } from './pages/common.js';

/**
 * Controlled CSV intake for the vendor master. Import is deliberately narrow:
 * financial ledgers and member identities are never bulk-written by a generic importer.
 * The upload is validated in memory, then committed as one transaction.
 */
const MAX_CSV_BYTES = 2 * 1024 * 1024;
const HEADERS = ['name', 'category', 'contact_person', 'phone', 'email', 'notes'];

function parseCsv(source) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') {
      if (cell.length) throw new UserError('CSV has a quote in the middle of a field. Use standard CSV quoting.');
      quoted = true;
    } else if (ch === ',') {
      row.push(cell); cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') i += 1;
      row.push(cell); cell = '';
      if (row.some((v) => v.trim() !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (quoted) throw new UserError('CSV has an unclosed quoted field.');
  row.push(cell);
  if (row.some((v) => v.trim() !== '')) rows.push(row);
  return rows;
}

function csvCell(value) {
  const s = String(value ?? '');
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function template(r) {
  requireUser(r, 'maintenance.manage');
  const sample = [
    HEADERS,
    ['ABC Lift Services', 'Lift AMC', 'Demo Contact', '9000000001', 'vendor@example.invalid', 'Sample only'],
    ['Green Garden Care', 'Gardening', '', '', '', ''],
  ].map((row) => row.map(csvCell).join(',')).join('\r\n');
  sendDownload(r.res, { buffer: Buffer.from('\uFEFF' + sample, 'utf8'), contentType: 'text/csv; charset=utf-8', filename: 'aura-vendor-import-template.csv' });
}

function vendorsCsv(r) {
  requireUser(r, 'export.view');
  const rows = many(r.c.db, 'SELECT name, category, contact_person, phone, email, notes, active, created_at FROM vendors ORDER BY name COLLATE NOCASE');
  const lines = [ [...HEADERS, 'active', 'created_at'].join(',') ];
  for (const row of rows) lines.push([...HEADERS.map((key) => row[key] ?? ''), row.active ? 'yes' : 'no', row.created_at].map(csvCell).join(','));
  appendAudit(r.c.db, { actorId: r.user.id, action: 'EXPORT', entity: 'exports', entityId: 'vendors_master', payload: { rows: rows.length } });
  sendDownload(r.res, { buffer: Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf8'), contentType: 'text/csv; charset=utf-8', filename: 'aura-vendors-' + new Date().toISOString().slice(0, 10) + '.csv' });
}

function importPage(r) {
  requireUser(r, 'maintenance.manage');
  const count = many(r.c.db, 'SELECT COUNT(*) AS n FROM vendors')[0].n;
  render(r, { title: 'Data import centre', body: html`
    <h1>Data import centre</h1>
    <p class="muted">Controlled intake for the vendor master. Download the template, fill it in Excel, save as CSV UTF-8, then upload. Imports are validated and recorded in the audit trail.</p>
    <section class="grid-cards">
      <article class="card"><strong>${count}</strong><span>Vendor records</span></article>
      <article class="card"><strong>2 MB</strong><span>Maximum CSV size</span></article>
      <article class="card"><strong>Atomic</strong><span>All valid new rows or none</span></article>
    </section>
    <h2>1 · Prepare your file</h2>
    <p><a href="/admin/data-import/template">Download vendor CSV template</a> · <a href="/admin/data-import/vendors.csv">Download current vendor master</a></p>
    <p class="muted">Required columns: <code>name</code>, <code>category</code>. Optional: <code>contact_person</code>, <code>phone</code>, <code>email</code>, <code>notes</code>. Existing vendor names are skipped as duplicates. No bank account, Aadhaar, PAN or payment credentials should be uploaded.</p>
    <h2>2 · Upload CSV</h2>
    <form method="post" action="/admin/data-import/vendors" enctype="multipart/form-data" class="form">
      <input type="hidden" name="_csrf" value="${r.csrf}">
      <label for="vendor-csv">Vendor CSV file</label>
      <input id="vendor-csv" name="csv" type="file" accept=".csv,text/csv" required>
      <button type="submit">Validate and import</button>
    </form>
    <h2>Import controls</h2>
    <ul class="checklist">
      <li>UTF-8 CSV only; spreadsheet formulas are not executed.</li>
      <li>Duplicate names are skipped, not overwritten.</li>
      <li>Any invalid row blocks the complete import; correct the file and retry.</li>
      <li>Each successful batch records the operator, filename, count and SHA-256 fingerprint in the audit log.</li>
    </ul>
    <p class="notice">This first importer handles vendor master data only. Do not import member, bank, receipt or voucher data through this screen. Dedicated migration workflows with reconciliation are required for those records.</p>
  ` });
}

function importVendors(r) {
  requireUser(r, 'maintenance.manage');
  const file = r.files.csv;
  if (!file || !file.data?.length) throw new UserError('Choose a CSV file first.');
  if (file.data.length > MAX_CSV_BYTES) throw new HttpError(413, 'The CSV file is larger than 2 MB.');
  if (file.contentType && !['text/csv', 'application/vnd.ms-excel', 'application/octet-stream', 'text/plain'].includes(file.contentType)) {
    throw new HttpError(415, 'Upload a CSV file, not an Excel workbook or another file type.');
  }
  const filename = String(file.filename || '').replace(/[\\/]/g, '').slice(0, 100) || 'vendors.csv';
  if (!/\.csv$/i.test(filename)) throw new UserError('The file name must end in .csv. Save your spreadsheet as CSV UTF-8.');
  const source = file.data.toString('utf8').replace(/^\uFEFF/, '');
  if (source.includes('\u0000')) throw new UserError('The file does not look like a UTF-8 CSV. Re-save it as CSV UTF-8.');
  const parsed = parseCsv(source);
  if (parsed.length < 2) throw new UserError('The CSV needs a header row and at least one vendor.');
  const headers = parsed[0].map((h) => h.trim().toLowerCase());
  if (new Set(headers).size !== headers.length) throw new UserError('The CSV contains duplicate column headings.');
  if (!headers.includes('name') || !headers.includes('category')) throw new UserError('Required headings are name and category. Download the template to see the exact format.');
  const unexpected = headers.filter((h) => !HEADERS.includes(h));
  if (unexpected.length) throw new UserError('Unknown columns: ' + unexpected.join(', ') + '. Use the supplied template.');
  const issues = [], candidates = [];
  for (let i = 1; i < parsed.length; i += 1) {
    const values = parsed[i];
    if (values.length !== headers.length) { issues.push('Row ' + (i + 1) + ': column count does not match the header.'); continue; }
    const item = Object.fromEntries(headers.map((h, j) => [h, String(values[j] ?? '').trim()]));
    item.name = text(item.name, 120); item.category = text(item.category, 80);
    item.contact_person = text(item.contact_person, 100); item.phone = text(item.phone, 30);
    item.email = text(item.email, 254).toLowerCase(); item.notes = text(item.notes, 1000);
    if (!item.name || !item.category) issues.push('Row ' + (i + 1) + ': name and category are required.');
    else if (item.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.email)) issues.push('Row ' + (i + 1) + ': email address is invalid.');
    else candidates.push({ ...item, row: i + 1 });
  }
  if (issues.length) throw new UserError('Import stopped; no records were changed. ' + issues.slice(0, 8).join(' ') + (issues.length > 8 ? ' Fix the remaining errors too.' : ''));
  if (!candidates.length) throw new UserError('No vendor rows were found.');
  const seen = new Set();
  const unique = candidates.filter((v) => {
    const key = v.name.toLocaleLowerCase('en');
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
  const fingerprint = (awaitHash(file.data));
  let inserted = 0, duplicates = candidates.length - unique.length;
  transaction(r.c.db, () => {
    for (const v of unique) {
      const exists = many(r.c.db, 'SELECT id FROM vendors WHERE name = ? COLLATE NOCASE LIMIT 1', v.name)[0];
      if (exists) { duplicates += 1; continue; }
      run(r.c.db, 'INSERT INTO vendors (name, category, contact_person, phone, email, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        v.name, v.category, v.contact_person || null, v.phone || null, v.email || null, v.notes || null, new Date().toISOString());
      inserted += 1;
    }
    appendAudit(r.c.db, { actorId: r.user.id, action: 'VENDOR_CSV_IMPORTED', entity: 'vendors', entityId: fingerprint.slice(0, 16), payload: { filename, sha256: fingerprint, rows: candidates.length, inserted, duplicates, parser: 'vendor-csv-v1' } });
  });
  flashRedirect(r, '/admin/data-import', 'ok', 'Import complete: ' + inserted + ' added, ' + duplicates + ' duplicates skipped. Audit reference ' + fingerprint.slice(0, 12) + '.');
}

function awaitHash(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

export function adminDataImportRoutes(router) {
  router
    .get('/admin/data-import', importPage)
    .get('/admin/data-import/template', template)
    .get('/admin/data-import/vendors.csv', vendorsCsv)
    .post('/admin/data-import/vendors', importVendors, { back: '/admin/data-import' });
}
