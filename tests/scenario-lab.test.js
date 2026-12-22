import test from 'node:test';
import assert from 'node:assert/strict';
import { maintenanceScenarioSnapshot } from '../src/scenario-lab.js';
import { run } from '../src/db.js';
import { makeTempDir, openTestDb, seedSociety } from './helpers.js';

test('maintenance scenario baseline includes active flats and only approved vouchers paid in trailing twelve months', async () => {
  const dir = await makeTempDir('hsms-scenario-lab-');
  const db = openTestDb(dir);
  try {
    const { flatId, secretaryId } = seedSociety(db);
    run(db, "INSERT INTO flats (wing,number,active,carpet_sqft) VALUES ('A','305',1,500)");
    run(db, "INSERT INTO flats (wing,number,active,carpet_sqft) VALUES ('A','306',0,500)");
    const insert = (voucherNo, paidOn, status, amount) => run(db, `INSERT INTO vouchers
      (voucher_no,vendor_name,payee_type,gross_paise,tds_paise,net_paise,description,paid_on,mode,status,created_at)
      VALUES (?, 'Scenario Vendor','OTHER',?,0,?,'Scenario test expense',?,'NEFT',?,'2026-12-22T00:00:00.000Z')`,
      voucherNo, amount, amount, paidOn, status);
    insert('SCENARIO-OLD','2025-01-01','APPROVED',900000);
    insert('SCENARIO-APPROVED-A','2026-06-10','APPROVED',120000);
    insert('SCENARIO-PENDING','2026-11-01','PENDING_APPROVAL',700000);
    insert('SCENARIO-APPROVED-B','2026-12-21','APPROVED',80000);

    const snapshot = maintenanceScenarioSnapshot(db, '2026-12-22');
    assert.equal(snapshot.activeFlats, 2);
    assert.equal(snapshot.approvedSpendPaise, 200000);
    assert.equal(snapshot.approvedVoucherCount, 2);
    assert.equal(snapshot.monthsWithVouchers, 2);
  } finally {
    db.close();
  }
});
