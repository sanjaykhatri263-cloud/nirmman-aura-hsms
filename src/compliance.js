import { addDays, daysBetween, fyOf } from './dates.js';
import { many, run } from './db.js';

/**
 * Statutory compliance calendar and alerts. Due dates are computed from config/rules.json, so
 * when a deadline changes the committee edits one file and the calendar follows.
 */

/**
 * Builds the calendar items for one financial year (e.g. '2026-27').
 * @param {{ fy: string, rules: object, gstEnabled?: boolean }} args
 * @returns {{ code: string, fy: string, title: string, category: string, dueOn: string, source: string }[]}
 */
export function buildComplianceCalendar({ fy, rules, gstEnabled = false }) {
  const startYear = Number(fy.slice(0, 4));
  const agm = rules.statutory.agm;
  const agmDue = `${startYear + 1}-09-30`;
  const items = [
    item(`AGM:${fy}`, fy, `Hold the AGM for FY ${fy} (deadline 30 Sep ${startYear + 1})`, 'STATUTORY', agmDue, 'Maharashtra Co-operative Societies Act (summarised); PARTLY VERIFIED'),
    item(`AGM_NOTICE:${fy}`, fy, `Send AGM notice (${agm.notice_min_days} to ${agm.notice_max_days} days before the meeting)`, 'STATUTORY', addDays(agmDue, -agm.notice_min_days), 'Model bye-laws summary; PARTLY VERIFIED'),
    item(`AUDIT:${fy}`, fy, 'Finish the statutory audit and place audited accounts before the AGM notice', 'STATUTORY', addDays(agmDue, -21), 'Auditor appointment and timeline: VERIFY'),
    item(`REGISTERS:${fy}`, fy, 'Update statutory registers (members, nominations, share register, transfers)', 'STATUTORY', `${startYear + 1}-03-31`, 'MCS Rules 1961 registers; VERIFY form numbers'),
    item(`TDS_RETURN:${fy}:Q1`, fy, 'Quarterly TDS return, Q1 (Apr-Jun)', 'TAX', `${startYear}-07-31`, 'rules.json tds.return_due_dates; UNVERIFIED for ITA 2025'),
    item(`TDS_RETURN:${fy}:Q2`, fy, 'Quarterly TDS return, Q2 (Jul-Sep)', 'TAX', `${startYear}-10-31`, 'rules.json tds.return_due_dates; UNVERIFIED for ITA 2025'),
    item(`TDS_RETURN:${fy}:Q3`, fy, 'Quarterly TDS return, Q3 (Oct-Dec)', 'TAX', `${startYear + 1}-01-31`, 'rules.json tds.return_due_dates; UNVERIFIED for ITA 2025'),
    item(`TDS_RETURN:${fy}:Q4`, fy, 'Quarterly TDS return, Q4 (Jan-Mar)', 'TAX', `${startYear + 1}-05-15`, 'rules.json tds.return_due_dates; UNVERIFIED for ITA 2025'),
  ];
  for (let m = 0; m < 12; m += 1) {
    const period = addMonths(`${startYear}-04`, m);
    const next = addMonths(period, 1);
    const tdsDue = period.endsWith('-03') ? `${next}-30` : `${next}-07`;
    items.push(item(`TDS_DEPOSIT:${period}`, fy, `Deposit TDS deducted in ${period}`, 'TAX', tdsDue, 'rules.json tds.deposit_due; UNVERIFIED'));
    if (gstEnabled) {
      items.push(item(`GSTR1:${period}`, fy, `File GSTR-1 for ${period}`, 'TAX', `${next}-11`, 'GST return calendar; verify with CA'));
      items.push(item(`GSTR3B:${period}`, fy, `File GSTR-3B for ${period}`, 'TAX', `${next}-20`, 'GST return calendar; verify with CA'));
    }
  }
  const quarterEnds = [`${startYear}-06-30`, `${startYear}-09-30`, `${startYear}-12-31`, `${startYear + 1}-03-31`];
  quarterEnds.forEach((due, i) => {
    items.push(item(`RESTORE_DRILL:${fy}:Q${i + 1}`, fy, `Restore drill: restore last backup into a scratch folder and check it (Q${i + 1})`, 'OPERATIONS', due, 'Internal policy (docs/operations.md)'));
  });
  const dpdp = rules.dpdp.main_obligations_effective;
  if (fyOf(dpdp, rules.fy_start_month ?? 4) === fy) {
    items.push(item(`DPDP_MAIN:${dpdp}`, fy, 'DPDP Act: consent notices, rights requests and breach process live', 'DATA_PROTECTION', dpdp, 'DPDP Rules 2025 phased timeline (Rules 3, 5-16 from 13 May 2027)'));
  }
  return items;
}

/**
 * Inserts calendar items, leaving existing rows (and their DONE status) untouched.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {ReturnType<typeof buildComplianceCalendar>} items
 * @returns {number} rows inserted
 */
export function syncCalendar(db, items) {
  let inserted = 0;
  for (const it of items) {
    const { changes } = run(
      db,
      'INSERT OR IGNORE INTO compliance_items (code, fy, title, category, due_on, status, source) VALUES (?, ?, ?, ?, ?, ?, ?)',
      it.code, it.fy, it.title, it.category, it.dueOn, 'OPEN', it.source,
    );
    inserted += changes;
  }
  return inserted;
}

/**
 * Open items that are overdue or due within the window, most urgent first.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {string} today ISO date
 * @param {number} [windowDays=30]
 */
export function complianceAlerts(db, today, windowDays = 30) {
  const horizon = addDays(today, windowDays);
  return many(db, "SELECT * FROM compliance_items WHERE status = 'OPEN' AND due_on <= ? ORDER BY due_on", horizon).map((row) => {
    const days = daysBetween(today, row.due_on);
    const verificationRequired = /VERIFY|UNVERIFIED|PARTLY/i.test(row.source ?? '');
    return {
      ...row,
      daysLeft: verificationRequired ? null : days,
      verificationRequired,
      severity: verificationRequired ? 'VERIFY' : days < 0 ? 'CRITICAL' : days <= 7 ? 'WARNING' : 'INFO',
    };
  });
}

/**
 * Expiry radar: uploaded certificates and contracts whose expiry date is near or past.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {string} today ISO date
 */
export function expiryRadar(db, today) {
  const horizon = addDays(today, 90);
  return many(
    db,
    "SELECT id, title, doc_type, scope, flat_id, expiry_date FROM documents WHERE expiry_date IS NOT NULL AND status != 'REJECTED' AND expiry_date <= ? ORDER BY expiry_date",
    horizon,
  ).map((d) => {
    const days = daysBetween(today, d.expiry_date);
    return { ...d, daysLeft: days, severity: days < 0 ? 'CRITICAL' : days <= 30 ? 'WARNING' : 'INFO' };
  });
}

function item(code, fy, title, category, dueOn, source) {
  return { code, fy, title, category, dueOn, source };
}

function addMonths(period, n) {
  const [y, m] = period.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
