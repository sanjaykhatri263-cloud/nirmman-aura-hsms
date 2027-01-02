import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { rupeesToPaise, formatINR, percentOf } from '../src/money.js';
import { fyOf, addDays, daysBetween, endOfPeriod } from '../src/dates.js';
import { computeGst, accrueSimpleInterest, buildChargeLines, dueDateFor } from '../src/billing.js';
import { computeTds, quarterlySummary, quarterOf } from '../src/tax.js';
import { buildComplianceCalendar, syncCalendar, complianceAlerts } from '../src/compliance.js';
import { appendAudit, verifyAuditChain } from '../src/audit.js';
import { openDatabase, migrate } from '../src/db.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rules = JSON.parse(readFileSync(join(root, 'config', 'rules.json'), 'utf8'));

test('money: parses Indian-formatted amounts into integer paise', () => {
  assert.equal(rupeesToPaise('1,25,000.50'), 12500050);
  assert.equal(rupeesToPaise('₹500'), 50000);
  assert.equal(rupeesToPaise(1.005), 101, 'half-up rounding at paisa level');
  assert.throws(() => rupeesToPaise('abc'), TypeError);
});

test('money: formats Indian grouping and percentages', () => {
  assert.equal(formatINR(625000050), '₹62,50,000.50');
  assert.equal(formatINR(-150), '-₹1.50');
  assert.equal(formatINR(100000, { decimals: false }), '₹1,000');
  assert.equal(percentOf(100000, 18), 18000);
});

test('dates: financial years, date arithmetic and month ends', () => {
  assert.equal(fyOf('2026-04-01'), '2026-27');
  assert.equal(fyOf('2027-03-31'), '2026-27');
  assert.equal(fyOf('2027-04-01'), '2027-28');
  assert.equal(addDays('2026-02-27', 2), '2026-03-01');
  assert.equal(daysBetween('2026-01-01', '2026-01-31'), 30);
  assert.equal(endOfPeriod('2026-02'), '2026-02-28');
  assert.equal(dueDateFor('2026-02', 31), '2026-02-28', 'due day is capped at month end');
});

test('GST: exemption, turnover gate and both treatments', () => {
  const gstRules = rules.gst;
  const turnoverHigh = 250000000; // Rs 25,00,000
  const turnoverLow = 150000000; // Rs 15,00,000
  const within = computeGst({ servicePaise: 750000, turnoverPaise: turnoverHigh, gstRules });
  assert.equal(within.gstPaise, 0);
  assert.equal(within.basis, 'WITHIN_EXEMPTION_LIMIT');

  const cbic = computeGst({ servicePaise: 900000, turnoverPaise: turnoverHigh, gstRules });
  assert.equal(cbic.taxablePaise, 900000, 'whole amount is taxable above the limit');
  assert.equal(cbic.gstPaise, 162000);
  assert.equal(cbic.cgstPaise, 81000);
  assert.equal(cbic.sgstPaise, 81000);

  const madras = computeGst({ servicePaise: 900000, turnoverPaise: turnoverHigh, gstRules: { ...gstRules, treatment: 'MADRAS_HC_EXCESS_ONLY' } });
  assert.equal(madras.taxablePaise, 150000, 'only the excess over Rs 7,500 is taxable');
  assert.equal(madras.gstPaise, 27000);

  const belowThreshold = computeGst({ servicePaise: 900000, turnoverPaise: turnoverLow, gstRules });
  assert.equal(belowThreshold.gstPaise, 0);
  assert.equal(belowThreshold.basis, 'NOT_TAXABLE');
});

test('interest: simple, not compounded, and stops when a payment lands', () => {
  const plain = accrueSimpleInterest({ baseOutstanding: 10000000, fromOn: '2026-01-15', toOn: '2026-02-14', ratePct: 21 });
  assert.equal(plain, 172603, '30 days at 21% on Rs 1,00,000');
  const withPayment = accrueSimpleInterest({
    baseOutstanding: 10000000,
    fromOn: '2026-01-15',
    toOn: '2026-02-14',
    ratePct: 21,
    payments: [{ on: '2026-01-25', paise: 5000000 }],
  });
  assert.equal(withPayment, 115068, '10 days on Rs 1,00,000 then 20 days on Rs 50,000');
  assert.equal(accrueSimpleInterest({ baseOutstanding: 0, fromOn: '2026-01-01', toOn: '2026-03-01', ratePct: 21 }), 0);
});

test('bill lines: per-sq-ft and flat charges, and non-occupancy only when configured', () => {
  const rateCard = [
    { code: 'MAINT', label: 'Maintenance', basis: 'SQFT', rate_paise: 200, gst_applicable: 1 },
    { code: 'SINK', label: 'Sinking fund', basis: 'FLAT', rate_paise: 30000, gst_applicable: 0 },
  ];
  const owner = { carpet_sqft: 500, occupancy: 'OWNER_OCCUPIED' };
  const built = buildChargeLines({ flat: owner, rateCard, rules, turnoverPaise: 250000000 });
  assert.equal(built.chargesPaise, 130000);
  assert.equal(built.gst.gstPaise, 0, '₹1,000 service is within the exemption');

  const withNonOcc = { ...rules, billing: { ...rules.billing, non_occupancy_charge: { rate_pct: 10 } } };
  const vacant = buildChargeLines({ flat: { ...owner, occupancy: 'VACANT' }, rateCard, rules: withNonOcc, turnoverPaise: 0 });
  assert.ok(vacant.lines.some((l) => l.code === 'NONOCC' && l.amount === 10000));
});

test('TDS: thresholds, rates and quarterly totals', () => {
  const base = { payeeType: 'OTHER', tdsRules: rules.tds };
  const big = computeTds({ ...base, section: '194C', grossPaise: 25000000 });
  assert.equal(big.applicable, true);
  assert.equal(big.tdsPaise, 500000, '2% of Rs 2,50,000');
  assert.equal(big.netPaise, 24500000);

  const small = computeTds({ ...base, section: '194C', grossPaise: 2000000 });
  assert.equal(small.applicable, false);
  assert.equal(small.tdsPaise, 0);

  const huf = computeTds({ ...base, payeeType: 'INDIVIDUAL_HUF', section: '194C', grossPaise: 25000000 });
  assert.equal(huf.tdsPaise, 250000, '1% when the payee is an individual or HUF');

  const prof = computeTds({ ...base, section: '194J', grossPaise: 4000000 });
  assert.equal(prof.tdsPaise, 400000, '10% once Rs 30,000 is crossed in the year');

  assert.equal(quarterOf('2026-08-15'), 'Q2');
  const summary = quarterlySummary(
    [
      { tds_section: '194C', gross_paise: 25000000, tds_paise: 500000, paid_on: '2026-08-10' },
      { tds_section: '194C', gross_paise: 5000000, tds_paise: 100000, paid_on: '2026-09-02' },
      { tds_section: null, gross_paise: 100, tds_paise: 0, paid_on: '2026-09-02' },
    ],
    '2026-27',
  );
  assert.equal(summary.quarters.Q2['194C'].count, 2);
  assert.equal(summary.totalTdsPaise, 600000);
});

test('compliance: AGM, TDS and GST due dates are computed from rules.json', () => {
  const items = buildComplianceCalendar({ fy: '2026-27', rules, gstEnabled: true });
  const byCode = Object.fromEntries(items.map((i) => [i.code, i]));
  assert.equal(byCode['AGM:2026-27'].dueOn, '2027-09-30');
  assert.equal(byCode['AGM_NOTICE:2026-27'].dueOn, '2027-09-16', '14 days before the AGM');
  assert.equal(byCode['TDS_DEPOSIT:2026-04'].dueOn, '2026-05-07');
  assert.equal(byCode['TDS_DEPOSIT:2027-03'].dueOn, '2027-04-30', 'March deductions are due 30 April');
  assert.equal(byCode['GSTR1:2026-04'].dueOn, '2026-05-11');
  assert.equal(byCode['GSTR3B:2026-04'].dueOn, '2026-05-20');
  assert.ok(!items.some((i) => i.code.startsWith('DPDP_MAIN')), 'DPDP milestone belongs to FY 2027-28');
  assert.ok(buildComplianceCalendar({ fy: '2027-28', rules }).some((i) => i.code === 'DPDP_MAIN:2027-05-13'));
});

test('compliance: alerts mark overdue items critical', () => {
  const db = openDatabase(':memory:');
  migrate(db);
  const items = buildComplianceCalendar({ fy: '2025-26', rules });
  syncCalendar(db, items);
  const alerts = complianceAlerts(db, '2026-12-19');
  const agm = alerts.find((a) => a.code === 'AGM:2025-26');
  assert.equal(agm.severity, 'VERIFY', 'unverified AGM date must not be shown as a confirmed overdue statutory deadline');
  assert.equal(agm.verificationRequired, true);
  assert.equal(agm.daysLeft, null, 'do not show overdue-day counts before the date is confirmed');
  db.close();
});

test('audit: hash chain verifies and detects an edited row', () => {
  const db = openDatabase(':memory:');
  migrate(db);
  appendAudit(db, { actorId: 1, action: 'A', entity: 'x', entityId: 1, payload: { n: 1 } });
  appendAudit(db, { actorId: 1, action: 'B', entity: 'x', entityId: 2, payload: { n: 2 } });
  appendAudit(db, { actorId: 2, action: 'C', entity: 'y', payload: {} });
  assert.equal(verifyAuditChain(db).ok, true);
  db.prepare('UPDATE audit_log SET payload = ? WHERE seq = 2').run('{"n":999}');
  const result = verifyAuditChain(db);
  assert.equal(result.ok, false);
  assert.equal(result.brokenAt, 2);
  db.close();
});

test('audit: deleting a middle row breaks the link', () => {
  const db = new DatabaseSync(':memory:');
  migrate(db);
  appendAudit(db, { action: 'A', entity: 'x' });
  appendAudit(db, { action: 'B', entity: 'x' });
  appendAudit(db, { action: 'C', entity: 'x' });
  db.prepare('DELETE FROM audit_log WHERE seq = 2').run();
  assert.equal(verifyAuditChain(db).ok, false);
  db.close();
});
