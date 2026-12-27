import { createHash } from 'node:crypto';
import { appendAudit } from './audit.js';
import { many, one, run, transaction } from './db.js';
import { html, table, card, badge, inr } from './html.js';
import { HttpError, sendDownload } from './http.js';
import { flashRedirect, render, requireUser, text, UserError, parseCount, parseRupees, validDate } from './pages/common.js';

/** Read-only comparison of adjacent, exactly contiguous statement periods per account.
 * Gaps are disclosed rather than bridged; no continuity claim is made across missing dates.
 */
export function bankPeriodContinuitySnapshot(db) {
  const periods = many(db, 'SELECT * FROM bank_statement_periods ORDER BY account_label COLLATE NOCASE, from_on, to_on, id');
  const byAccount = new Map();
  for (const period of periods) {
    if (!byAccount.has(period.account_label)) byAccount.set(period.account_label, []);
    byAccount.get(period.account_label).push(period);
  }
  const comparisons = [];
  for (const [accountLabel, rows] of byAccount) {
    for (let index = 1; index < rows.length; index += 1) {
      const previous = rows[index - 1], current = rows[index];
      const expectedStart = new Date(Date.parse(previous.to_on + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
      const contiguous = current.from_on === expectedStart;
      comparisons.push({
        accountLabel,
        previousPeriodId: previous.id,
        currentPeriodId: current.id,
        previousTo: previous.to_on,
        currentFrom: current.from_on,
        previousClosingPaise: previous.closing_paise,
        currentOpeningPaise: current.opening_paise,
        differencePaise: current.opening_paise - previous.closing_paise,
        status: !contiguous ? 'GAP' : current.opening_paise === previous.closing_paise ? 'CONTIGUOUS_MATCH' : 'CONTIGUOUS_DIFFERENCE',
      });
    }
  }
  return {
    comparisons,
    gaps: comparisons.filter((x) => x.status === 'GAP').length,
    differences: comparisons.filter((x) => x.status === 'CONTIGUOUS_DIFFERENCE').length,
    matches: comparisons.filter((x) => x.status === 'CONTIGUOUS_MATCH').length,
  };
}

const MAX_BYTES = 2 * 1024 * 1024;
const HEADERS = ['date', 'description', 'reference', 'debit', 'credit'];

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
      if (cell.length) throw new UserError('CSV has a quote in the middle of a field.');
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

const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const csvCell = (value) => {
  const s = String(value ?? '');
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

/** Statement-period arithmetic is a control calculation, not proof that the bank export is complete. */
export function bankPeriodSnapshot(db, periodId) {
  const period = one(db, 'SELECT * FROM bank_statement_periods WHERE id = ?', periodId);
  if (!period) return null;
  const totals = one(db, 'SELECT COUNT(*) AS line_count, COALESCE(SUM(debit_paise),0) AS debits_paise, COALESCE(SUM(credit_paise),0) AS credits_paise, SUM(CASE WHEN match_type IS NOT NULL THEN 1 ELSE 0 END) AS matched_count, SUM(CASE WHEN match_type IS NULL THEN 1 ELSE 0 END) AS unmatched_count FROM bank_statement_lines WHERE account_label = ? AND transaction_on >= ? AND transaction_on <= ?', period.account_label, period.from_on, period.to_on);
  const calculatedClosingPaise = period.opening_paise + totals.credits_paise - totals.debits_paise;
  return { period, ...totals, calculatedClosingPaise, differencePaise: calculatedClosingPaise - period.closing_paise, balanced: calculatedClosingPaise === period.closing_paise && totals.line_count > 0 };
}


/** Refuse new rows that would alter a period already independently reviewed. */
export function assertStatementPeriodMutable(db, accountLabel, rows) {
  for (const row of rows) {
    const frozen = one(db, `SELECT p.id FROM bank_statement_periods p
      WHERE p.account_label = ? AND p.reviewed_by IS NOT NULL
        AND p.from_on <= ? AND p.to_on >= ?
        AND NOT EXISTS (SELECT 1 FROM bank_statement_lines existing WHERE existing.fingerprint = ?)
      LIMIT 1`, accountLabel, row.date, row.date, row.fingerprint);
    if (frozen) throw new UserError('A new transaction cannot be imported into an independently reviewed statement period. The reviewed evidence is locked.');
  }
}

function createStatementPeriod(r) {
  requireUser(r, 'bank.reconcile');
  const account = text(r.fields.account_label, 60).replace(/\s+/g, ' ');
  const from = validDate(r.fields.from_on), to = validDate(r.fields.to_on);
  const opening = parseRupees(r.fields.opening_balance), closing = parseRupees(r.fields.closing_balance);
  const evidence = text(r.fields.evidence_reference, 120), note = text(r.fields.note, 500);
  if (account.length < 3 || !from || !to || to < from || opening === null || closing === null || opening < 0 || closing < 0 || evidence.length < 5 || note.length < 10) throw new UserError('Enter the account nickname, valid date range, opening and closing balances, statement evidence reference, and a short note.');
  const db = r.c.db;
  const imported = one(db, 'SELECT COUNT(*) AS n FROM bank_statement_lines WHERE account_label = ? AND transaction_on >= ? AND transaction_on <= ?', account, from, to).n;
  if (!imported) throw new UserError('Import statement transactions for this account and date range before recording its balance control.');
  const overlap = one(db, 'SELECT id FROM bank_statement_periods WHERE account_label = ? AND from_on <= ? AND to_on >= ? LIMIT 1', account, to, from);
  if (overlap) throw new UserError('This date range overlaps an existing statement period. Use non-overlapping periods or review the existing period.');
  transaction(db, () => {
    const saved = run(db, 'INSERT INTO bank_statement_periods (account_label,from_on,to_on,opening_paise,closing_paise,evidence_reference,note,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)', account, from, to, opening, closing, evidence, note, r.user.id, new Date().toISOString());
    appendAudit(db, { actorId: r.user.id, action: 'BANK_STATEMENT_PERIOD_RECORDED', entity: 'bank_statement_periods', entityId: saved.lastId, payload: { accountLabel: account, fromOn: from, toOn: to, openingPaise: opening, closingPaise: closing, evidenceReference: evidence } });
  });
  flashRedirect(r, '/admin/bank-reconciliation', 'ok', 'Statement period recorded. Review the calculated balance and ask a different authorised officer to verify it.');
}

function reviewStatementPeriod(r) {
  requireUser(r, 'bank.reconcile');
  const id = parseCount(r.params.id), note = text(r.fields.review_note, 500);
  if (!id || note.length < 10) throw new UserError('Enter a review note of at least 10 characters.');
  const db = r.c.db;
  transaction(db, () => {
    const period = one(db, 'SELECT * FROM bank_statement_periods WHERE id = ?', id);
    if (!period) throw new UserError('Statement period not found.');
    if (period.reviewed_by) throw new UserError('This statement period has already been independently reviewed.');
    if (period.created_by === r.user.id) throw new UserError('The person who recorded the period cannot independently review it.');
    const snapshot = bankPeriodSnapshot(db, id);
    if (!snapshot?.balanced) throw new UserError('The period cannot be verified until imported transactions calculate exactly to the recorded closing balance.');
    const changed = run(db, 'UPDATE bank_statement_periods SET reviewed_by=?,reviewed_at=?,review_note=? WHERE id=? AND reviewed_by IS NULL', r.user.id, new Date().toISOString(), note, id);
    if (changed.changes !== 1) throw new UserError('The period changed during review. Reload and try again.');
    appendAudit(db, { actorId: r.user.id, action: 'BANK_STATEMENT_PERIOD_INDEPENDENTLY_REVIEWED', entity: 'bank_statement_periods', entityId: id, payload: { accountLabel: period.account_label, fromOn: period.from_on, toOn: period.to_on, differencePaise: snapshot.differencePaise } });
  });
  flashRedirect(r, '/admin/bank-reconciliation', 'ok', 'Statement period independently reviewed. Unmatched lines remain visible for investigation.');
}


function template(r) {
  requireUser(r, 'bank.reconcile');
  const rows = [
    HEADERS,
    ['2026-12-01', 'SAMPLE UPI CREDIT', 'UTR-DEMO-001', '', '1250.00'],
    ['2026-12-02', 'SAMPLE SECURITY PAYMENT', 'NEFT-DEMO-002', '5000.00', ''],
  ].map((row) => row.map(csvCell).join(',')).join('\r\n');
  sendDownload(r.res, { buffer: Buffer.from('\uFEFF' + rows, 'utf8'), contentType: 'text/csv; charset=utf-8', filename: 'aura-bank-statement-template.csv' });
}

function candidatePayments(db, amount) {
  if (!amount) return [];
  return many(db, `SELECT p.id, p.receipt_no, p.received_on, p.amount_paise, f.wing, f.number
    FROM payments p JOIN flats f ON f.id = p.flat_id
    WHERE p.status = 'CLEARED' AND p.amount_paise = ?
      AND NOT EXISTS (SELECT 1 FROM bank_statement_lines x WHERE x.match_type = 'PAYMENT' AND x.match_id = p.id)
    ORDER BY p.id DESC LIMIT 100`, amount);
}

function candidateVouchers(db, amount) {
  if (!amount) return [];
  return many(db, `SELECT v.id, v.voucher_no, v.vendor_name, v.paid_on, v.net_paise
    FROM vouchers v
    WHERE v.status = 'APPROVED' AND v.net_paise = ?
      AND NOT EXISTS (SELECT 1 FROM bank_statement_lines x WHERE x.match_type = 'VOUCHER' AND x.match_id = v.id)
    ORDER BY v.id DESC LIMIT 100`, amount);
}

function matchForm(r, line) {
  if (line.match_type) return badge(line.match_type === 'PAYMENT' ? 'Matched receipt' : 'Matched voucher', 'good');
  const amount = line.credit_paise || line.debit_paise;
  const candidates = line.credit_paise ? candidatePayments(r.c.db, amount) : candidateVouchers(r.c.db, amount);
  if (!candidates.length) return html`<span class="muted">No exact amount candidate · investigate difference</span>`;
  const options = candidates.map((x) => html`<option value="${x.id}">${line.credit_paise ? `${x.receipt_no} · ${x.wing}-${x.number} · ${x.received_on}` : `${x.voucher_no} · ${x.vendor_name} · ${x.paid_on}`}</option>`);
  return html`<form method="post" action="/admin/bank-reconciliation/${line.id}/match" class="inline-form">
    <input type="hidden" name="_csrf" value="${r.csrf}">
    <input type="hidden" name="match_type" value="${line.credit_paise ? 'PAYMENT' : 'VOUCHER'}">
    <select name="match_id" aria-label="Choose exact matching ledger item" required>
      <option value="">Choose exact match…</option>${options}
    </select>
    <button type="submit" data-confirm="Link this bank line to the selected ledger entry?">Match</button>
  </form>`;
}

function reconciliationPage(r) {
  requireUser(r, 'admin.view');
  const { db } = r.c;
  const totals = one(db, `SELECT COUNT(*) AS lines,
    SUM(CASE WHEN match_type IS NOT NULL THEN 1 ELSE 0 END) AS matched,
    SUM(CASE WHEN match_type IS NULL AND credit_paise > 0 THEN 1 ELSE 0 END) AS unmatched_credits,
    SUM(CASE WHEN match_type IS NULL AND debit_paise > 0 THEN 1 ELSE 0 END) AS unmatched_debits
    FROM bank_statement_lines`);
  const batches = many(db, `SELECT b.*, u.name AS imported_name FROM bank_statement_batches b
    JOIN users u ON u.id = b.imported_by ORDER BY b.id DESC LIMIT 20`);
  const periods = many(db, 'SELECT p.*, creator.name AS creator_name, reviewer.name AS reviewer_name FROM bank_statement_periods p JOIN users creator ON creator.id=p.created_by LEFT JOIN users reviewer ON reviewer.id=p.reviewed_by ORDER BY p.from_on DESC,p.id DESC LIMIT 30');
  const continuity = bankPeriodContinuitySnapshot(db);
  const lines = many(db, `SELECT l.*, b.filename, u.name AS matcher_name FROM bank_statement_lines l
    JOIN bank_statement_batches b ON b.id = l.batch_id
    LEFT JOIN users u ON u.id = l.matched_by
    ORDER BY l.transaction_on DESC, l.id DESC LIMIT 200`);
  const canReconcile = r.user.role === 'CHAIRMAN' || r.user.role === 'TREASURER';

  render(r, {
    title: 'Bank reconciliation',
    body: html`
      <header class="page-heading">
        <p class="eyebrow">FINANCIAL CONTROL · STATEMENT-TO-LEDGER MATCHING</p>
        <h1>Bank reconciliation workbench</h1>
        <p class="muted">Import a bank statement, then match each credit to a cleared member receipt or each debit to an approved vendor voucher. Every match is exact-amount and one-to-one; unmatched lines remain visible for investigation.</p>
      </header>
      <section class="grid-cards">
        ${card('Statement lines', String(totals.lines ?? 0), 'Imported across batches')}
        ${card('Matched', String(totals.matched ?? 0), 'Linked to one ledger entry', 'good')}
        ${card('Unmatched credits', String(totals.unmatched_credits ?? 0), 'Bank money received', (totals.unmatched_credits ?? 0) ? 'warn' : 'good')}
        ${card('Unmatched debits', String(totals.unmatched_debits ?? 0), 'Bank money paid', (totals.unmatched_debits ?? 0) ? 'warn' : 'good')}
      </section>
      ${canReconcile ? html`
        <section class="panel">
          <h2>1 · Import statement CSV</h2>
          <p class="muted">Use a CSV UTF-8 export from your bank. Required columns: date, description, reference, debit, credit. Enter amounts in rupees; leave the unused debit or credit column blank. Do not upload passwords, OTPs, card data, full account numbers or credentials.</p>
          <p><a href="/admin/bank-reconciliation/template">Download CSV template</a></p>
          <form method="post" action="/admin/bank-reconciliation/import" enctype="multipart/form-data" class="form">
            <label for="bank-account-label">Account label (nickname only)</label>
            <input id="bank-account-label" name="account_label" maxlength="60" required placeholder="e.g. Society current account">
            <label for="bank-statement-csv">Bank statement CSV</label>
            <input id="bank-statement-csv" name="csv" type="file" accept=".csv,text/csv" required>
            <button type="submit">Validate and import statement</button>
          </form>
          <p class="muted">Maximum file size 2 MB. Exact file duplicates are refused; overlapping statement rows are fingerprinted and duplicate lines are skipped. Invalid rows stop the entire batch.</p>
        </section>` : ''}
      <section class="panel">
        <h2>2 · Statement period balance control</h2>
        <p class="muted">Record the bank's opening and closing balances for each imported date range. The system calculates opening + credits − debits. A different authorised officer may verify an exact match. This arithmetic does not prove that the bank export is complete.</p>
        ${canReconcile ? html`
          <form method="post" action="/admin/bank-reconciliation/periods" class="form">
            <input type="hidden" name="_csrf" value="${r.csrf}">
            <label>Account nickname (must match the import label)</label><input name="account_label" maxlength="60" required placeholder="Society current account">
            <div class="grid-cards">
              <div><label>Statement from</label><input type="date" name="from_on" required></div>
              <div><label>Statement to</label><input type="date" name="to_on" required></div>
              <div><label>Opening balance (₹)</label><input name="opening_balance" inputmode="decimal" required placeholder="0.00"></div>
              <div><label>Closing balance (₹)</label><input name="closing_balance" inputmode="decimal" required placeholder="0.00"></div>
            </div>
            <label>Statement evidence reference</label><input name="evidence_reference" maxlength="120" required placeholder="Vault document / bank statement reference">
            <label>Note</label><input name="note" maxlength="500" required placeholder="Statement source and context">
            <button type="submit">Record balance control</button>
          </form>` : ''}
        <h3>Adjacent-period continuity</h3>
        <p class="muted">For each account, the next period's opening balance is compared with the immediately preceding period's closing balance only when dates are consecutive. Gaps are shown separately; no balance is inferred across missing dates.</p>
        ${table(
          [{label:'Account'},{label:'Previous period ends'},{label:'Next period starts'},{label:'Previous close',align:'right'},{label:'Next opening',align:'right'},{label:'Difference',align:'right'},{label:'Continuity'}],
          continuity.comparisons.map((item) => [
            item.accountLabel, item.previousTo, item.currentFrom,
            inr(item.previousClosingPaise), inr(item.currentOpeningPaise),
            item.status === 'GAP' ? 'Not assessed' : inr(Math.abs(item.differencePaise)),
            item.status === 'CONTIGUOUS_MATCH' ? badge('Match','good') : item.status === 'GAP' ? badge('Date gap','warn') : badge('Difference','bad'),
          ]),
          {empty:'No adjacent statement periods to compare.'},
        )}
        ${table(
          [{label:'Account / period'},{label:'Opening'},{label:'Credits'},{label:'Debits'},{label:'Calculated close'},{label:'Bank close'},{label:'Difference'},{label:'Lines'},{label:'Independent review'}],
          periods.map((p) => {
            const snap = bankPeriodSnapshot(db, p.id), diff = snap.differencePaise;
            const status = p.reviewed_by ? badge('Independently reviewed','good') : (snap.balanced ? badge('Ready for review','warn') : badge('Difference / no lines','bad'));
            const review = p.reviewed_by
              ? html`${status}<small class="muted">By ${p.reviewer_name} · ${p.reviewed_at}<br>${p.review_note || ''}</small>`
              : (canReconcile && p.created_by !== r.user.id && snap.balanced
                ? html`<form method="post" action="/admin/bank-reconciliation/periods/${p.id}/review" class="inline-form"><input type="hidden" name="_csrf" value="${r.csrf}"><input name="review_note" required minlength="10" placeholder="Review note"><button type="submit">Verify</button></form>`
                : html`${status}<small class="muted">Recorded by ${p.creator_name}</small>`);
            return [
              html`<strong>${p.account_label}</strong><br><span class="muted">${p.from_on} – ${p.to_on}</span><br><small class="muted">${p.evidence_reference}</small>`,
              inr(p.opening_paise), inr(snap.credits_paise), inr(snap.debits_paise),
              inr(snap.calculatedClosingPaise), inr(p.closing_paise),
              diff === 0 ? badge('₹0','good') : badge(inr(Math.abs(diff)) + (diff > 0 ? ' excess' : ' short'),'bad'),
              html`${snap.line_count} total<br><small class="muted">${snap.matched_count || 0} matched · ${snap.unmatched_count || 0} unmatched</small>`,
              review,
            ];
          }),
          {empty:'No statement periods recorded yet.'},
        )}
      </section>
      <section class="panel">
        <h2>3 · Match and investigate</h2>
        <p class="muted">Credits can match cleared payment receipts. Debits can match approved voucher net amounts. A match is never inferred or posted automatically. Only the Chairman or Treasurer can import and match; Auditor access is read-only.</p>
        ${table(
          [{label:'Date'},{label:'Bank narrative / reference'},{label:'Debit',align:'right'},{label:'Credit',align:'right'},{label:'Account'},{label:'Match / action'}],
          lines.map((line) => [
            line.transaction_on,
            html`<strong>${line.description}</strong><br><span class="muted">${line.reference || 'No bank reference'} · ${line.filename}</span>`,
            line.debit_paise ? inr(line.debit_paise) : '—',
            line.credit_paise ? inr(line.credit_paise) : '—',
            line.account_label,
            line.match_type ? html`${matchForm(r,line)}<small class="muted">By ${line.matcher_name || 'officer'} · ${line.matched_at || ''}</small>` : matchForm(r,line),
          ]),
          {empty:'No statement lines imported yet.'},
        )}
      </section>
      <section class="panel">
        <h2>4 · Recent import batches</h2>
        ${table(
          [{label:'Imported'},{label:'Account'},{label:'File'},{label:'Rows'},{label:'Added'},{label:'Duplicates'},{label:'Operator'},{label:'Fingerprint'}],
          batches.map((b) => [b.imported_at, b.account_label, b.filename, String(b.row_count), String(b.inserted_count), String(b.duplicate_count), b.imported_name, b.sha256.slice(0,16)]),
          {empty:'No statement batches yet.'},
        )}
      </section>
      <p class="muted">Scope limitations: this workbench links statement lines to existing ledger entries; it does not create receipts or vouchers, calculate bank balances, reconcile opening/closing balances, or confirm completeness of a bank statement. Exact amount is necessary but not sufficient evidence—verify date, UTR/reference, payee and supporting documents. A CA should review reconciliation policy before live use.</p>
    `,
  });
}

async function importStatement(r) {
  requireUser(r, 'bank.reconcile');
  const file = r.files.csv;
  if (!file || !file.data?.length) throw new UserError('Choose a bank statement CSV file.');
  if (file.data.length > MAX_BYTES) throw new HttpError(413, 'The CSV file is larger than 2 MB.');
  if (file.contentType && !['text/csv','application/vnd.ms-excel','application/octet-stream','text/plain'].includes(file.contentType)) {
    throw new HttpError(415, 'Upload a CSV file, not an Excel workbook.');
  }
  const filename = String(file.filename || '').replace(/[\\/]/g, '').slice(0,100) || 'statement.csv';
  if (!/\.csv$/i.test(filename)) throw new UserError('Save the bank export as CSV UTF-8 with a .csv file name.');
  const account = text(r.fields.account_label, 60).replace(/\s+/g,' ');
  if (account.length < 3) throw new UserError('Enter a clear account nickname, not an account number.');
  const source = file.data.toString('utf8').replace(/^\uFEFF/,'');
  if (source.includes('\u0000')) throw new UserError('The file does not look like UTF-8 CSV.');
  const parsed = parseCsv(source);
  if (parsed.length > 10001) throw new UserError('The statement contains more than 10,000 rows. Split it into smaller date ranges.');
  if (parsed.length < 2) throw new UserError('The CSV needs a header and at least one transaction row.');
  const headers = parsed[0].map((x) => x.trim().toLowerCase());
  if (new Set(headers).size !== headers.length) throw new UserError('The CSV has duplicate column headings.');
  const missing = HEADERS.filter((x) => !headers.includes(x));
  const extra = headers.filter((x) => !HEADERS.includes(x));
  if (missing.length || extra.length) throw new UserError('Use the supplied template. Required columns: ' + HEADERS.join(', ') + '.');
  const issues = [], rows = [], occurrence = new Map();
  for (let i=1;i<parsed.length;i+=1) {
    const cells=parsed[i];
    if(cells.length!==headers.length){issues.push('Row '+(i+1)+': column count does not match.');continue;}
    const item=Object.fromEntries(headers.map((h,j)=>[h,String(cells[j]??'').trim()]));
    const date=validDate(item.date);
    const description=text(item.description,500);
    const reference=text(item.reference,120);
    const debit=item.debit ? parseRupees(item.debit) : 0;
    const credit=item.credit ? parseRupees(item.credit) : 0;
    if(!date) issues.push('Row '+(i+1)+': date must be YYYY-MM-DD.');
    else if(!description) issues.push('Row '+(i+1)+': description is required.');
    else if(debit===null || credit===null) issues.push('Row '+(i+1)+': debit and credit must be valid rupee amounts.');
    else if((debit>0)===(credit>0)) issues.push('Row '+(i+1)+': enter a positive amount in debit or credit, not both.');
    else {
      const key=[account,date,description,reference,debit,credit].join('|');
      const ordinal=(occurrence.get(key)??0)+1; occurrence.set(key,ordinal);
      rows.push({date,description,reference,debit,credit,fingerprint:sha256(key+'|'+ordinal)});
    }
  }
  if(issues.length) throw new UserError('Import stopped; no lines were changed. '+issues.slice(0,8).join(' ')+(issues.length>8?' Correct the remaining rows too.':''));
  if(!rows.length) throw new UserError('No valid transaction rows were found.');
  const fingerprint=sha256(Buffer.concat([Buffer.from(account + '|', 'utf8'), file.data]));
  const duplicateBatch=one(r.c.db,'SELECT id FROM bank_statement_batches WHERE sha256 = ?',fingerprint);
  if(duplicateBatch) throw new UserError('This exact statement file has already been imported. Check the existing batch before trying again.');
  let inserted=0, duplicates=0;
  transaction(r.c.db,()=>{
    assertStatementPeriodMutable(r.c.db, account, rows);
    const batch=run(r.c.db,`INSERT INTO bank_statement_batches (account_label,filename,sha256,row_count,inserted_count,duplicate_count,imported_by,imported_at)
      VALUES (?,?,?,?,?,?,?,?)`,account,filename,fingerprint,rows.length,0,0,r.user.id,new Date().toISOString());
    for(const line of rows){
      const result=run(r.c.db,`INSERT OR IGNORE INTO bank_statement_lines
        (batch_id,account_label,transaction_on,description,reference,debit_paise,credit_paise,fingerprint,created_at)
        VALUES (?,?,?,?,?,?,?,?,?)`,batch.lastId,account,line.date,line.description,line.reference||null,line.debit,line.credit,line.fingerprint,new Date().toISOString());
      if(result.changes) inserted+=1; else duplicates+=1;
    }
    run(r.c.db,'UPDATE bank_statement_batches SET inserted_count = ?, duplicate_count = ? WHERE id = ?',inserted,duplicates,batch.lastId);
    appendAudit(r.c.db,{actorId:r.user.id,action:'BANK_STATEMENT_IMPORTED',entity:'bank_statement_batches',entityId:batch.lastId,payload:{accountLabel:account,filename,sha256:fingerprint,rows:rows.length,inserted,duplicates}});
  });
  flashRedirect(r,'/admin/bank-reconciliation','ok',`Imported ${inserted} new lines; ${duplicates} duplicate lines skipped. Batch fingerprint ${fingerprint.slice(0,12)}.`);
}

function matchStatementLine(r) {
  requireUser(r,'bank.reconcile');
  const id=parseCount(r.params.id);
  if(!id) throw new UserError('Invalid statement line.');
  const type=text(r.fields.match_type,20);
  const matchId=parseCount(r.fields.match_id);
  if(!['PAYMENT','VOUCHER'].includes(type)||!matchId) throw new UserError('Choose a valid ledger entry.');
  const db=r.c.db;
  transaction(db,()=>{
    const line=one(db,'SELECT * FROM bank_statement_lines WHERE id = ?',id);
    if(!line) throw new UserError('Statement line not found.');
    if(line.match_type) throw new UserError('This bank line has already been matched.');
    if(type==='PAYMENT'){
      if(!line.credit_paise) throw new UserError('A bank debit cannot be matched to a member receipt.');
      const payment=one(db,`SELECT p.id,p.amount_paise,p.status FROM payments p
        WHERE p.id = ? AND p.status = 'CLEARED'
          AND NOT EXISTS (SELECT 1 FROM bank_statement_lines x WHERE x.match_type='PAYMENT' AND x.match_id=p.id)`,matchId);
      if(!payment) throw new UserError('That receipt is unavailable or already matched.');
      if(payment.amount_paise!==line.credit_paise) throw new UserError('The bank credit and receipt amount do not match exactly.');
    }else{
      if(!line.debit_paise) throw new UserError('A bank credit cannot be matched to a vendor voucher.');
      const voucher=one(db,`SELECT v.id,v.net_paise,v.status FROM vouchers v
        WHERE v.id = ? AND v.status = 'APPROVED'
          AND NOT EXISTS (SELECT 1 FROM bank_statement_lines x WHERE x.match_type='VOUCHER' AND x.match_id=v.id)`,matchId);
      if(!voucher) throw new UserError('That approved voucher is unavailable or already matched.');
      if(voucher.net_paise!==line.debit_paise) throw new UserError('The bank debit and voucher net amount do not match exactly.');
    }
    const result=run(db,`UPDATE bank_statement_lines SET match_type=?,match_id=?,matched_by=?,matched_at=?
      WHERE id=? AND match_type IS NULL`,type,matchId,r.user.id,new Date().toISOString(),id);
    if(result.changes!==1) throw new UserError('This line changed while you were reviewing it. Reload and try again.');
    appendAudit(db,{actorId:r.user.id,action:'BANK_STATEMENT_LINE_MATCHED',entity:'bank_statement_lines',entityId:id,payload:{matchType:type,matchId,amountPaise:line.credit_paise||line.debit_paise,transactionOn:line.transaction_on}});
  });
  flashRedirect(r,'/admin/bank-reconciliation','ok','Statement line matched. Review the next unmatched line.');
}

export function adminBankReconciliationRoutes(router) {
  router
    .get('/admin/bank-reconciliation',reconciliationPage)
    .get('/admin/bank-reconciliation/template',template)
    .post('/admin/bank-reconciliation/import',importStatement,{back:'/admin/bank-reconciliation'})
    .post('/admin/bank-reconciliation/periods',createStatementPeriod,{back:'/admin/bank-reconciliation'})
    .post('/admin/bank-reconciliation/periods/:id/review',reviewStatementPeriod,{back:'/admin/bank-reconciliation'})
    .post('/admin/bank-reconciliation/:id/match',matchStatementLine,{back:'/admin/bank-reconciliation'});
}
