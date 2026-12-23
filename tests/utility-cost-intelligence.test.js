import test from 'node:test';
import assert from 'node:assert/strict';
import { utilityCostSnapshot } from '../src/utility-cost-intelligence.js';
import { run } from '../src/db.js';
import { makeTempDir, openTestDb, seedSociety } from './helpers.js';

function voucher(db, { category='WATER', paidOn, gross, status='APPROVED', vendor='Water Supplier' }) {
  return run(db, `INSERT INTO vouchers
    (voucher_no,vendor_name,payee_type,gross_paise,tds_paise,net_paise,description,paid_on,mode,expense_category,status,created_at)
    VALUES (?,?, 'OTHER', ?,0, ?, 'Utility expense', ?, 'NEFT', ?, ?, ?)`,
  `UT-${paidOn}-${status}-${gross}`,vendor,gross,gross,paidOn,category,status,`${paidOn}T12:00:00.000Z`).lastId;
}

test('utility snapshot includes approved vouchers only and separates paid-date trend from consumption', async () => {
  const dir=await makeTempDir('hsms-utility-cost-');
  const db=openTestDb(dir);
  try {
    seedSociety(db);
    for (const date of ['2026-08-10','2026-09-10','2026-10-10']) voucher(db,{paidOn:date,gross:1000000});
    voucher(db,{paidOn:'2026-11-10',gross:2000000});
    voucher(db,{paidOn:'2026-12-10',gross:300000});
    voucher(db,{paidOn:'2026-12-11',gross:9000000,status:'PENDING_APPROVAL'});
    run(db,`INSERT INTO expense_budgets (financial_year,category,budget_paise,note,updated_at)
      VALUES ('2026-27','WATER',1500000,'Approved sample budget','2026-04-01T00:00:00.000Z')`);
    const s=utilityCostSnapshot(db,'2026-12-23');
    assert.equal(s.totalGross,5300000);
    assert.equal(s.totalVouchers,5);
    assert.equal(s.monthly.length,12);
    assert.equal(s.monthly.at(-1).month,'2026-12');
    assert.equal(s.monthly.at(-1).gross_paise,300000);
    assert.equal(s.monthly.at(-2).month,'2026-11');
    assert.equal(s.monthly.at(-2).gross_paise,2000000);
    assert.equal(s.financialYear,'2026-27');
    assert.equal(s.costPerActiveFlat,5300000);
    assert.equal(s.budgetRows.find(x=>x.category==='WATER').spend,5300000);
    assert.equal(s.budgetRows.find(x=>x.category==='WATER').budget,1500000);
    assert.ok(s.signals.some(x=>x.title.includes('Water and tankers') && x.detail.includes('Nov 2026')));
    assert.equal(s.vendorRows[0].gross_paise,5300000);
  } finally { db.close(); }
});

test('utility snapshot does not flag a cost movement when no three-month baseline exists', async () => {
  const dir=await makeTempDir('hsms-utility-cost-baseline-');
  const db=openTestDb(dir);
  try {
    seedSociety(db);
    voucher(db,{paidOn:'2026-11-10',gross:3000000});
    const s=utilityCostSnapshot(db,'2026-12-23');
    assert.equal(s.totalGross,3000000);
    assert.equal(s.signals.some(x=>x.level==='Review'),false);
    assert.equal(s.previousCompletedMonth,'2026-11');
  } finally { db.close(); }
});