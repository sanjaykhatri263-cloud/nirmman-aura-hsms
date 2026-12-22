import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import { verifyAuditChain } from '../src/audit.js';
import { generateMonthlyBills } from '../src/billing.js';
import { many, one, run } from '../src/db.js';
import { recordPayment, reversePayment, statementFor } from '../src/payments.js';
import { receiptControlSnapshot } from '../src/receipt-control.js';
import { cashReceiptSnapshot } from '../src/cash-receipt-intelligence.js';
import { loadRules, makeTempDir, openTestDb, seedSociety } from './helpers.js';

/**
 * Ledger tests. Flat A-304 (512 sq ft, owner-occupied) and flat A-305 (400 sq ft, vacant).
 * Rates: maintenance Rs 2.50 per sq ft (GST-applicable), sinking fund Rs 300 flat (not GST).
 * Turnover Rs 30 lakh, above the Rs 20 lakh registration threshold, unless a test says otherwise.
 */

const TURNOVER_ABOVE = 300000000; // paise (Rs 30 lakh)
const TURNOVER_BELOW = 100000000; // paise (Rs 10 lakh)

async function fixture() {
  const dir = await makeTempDir();
  const db = openTestDb(dir);
  const { flatId, secretaryId, memberId } = seedSociety(db);
  const flat305 = run(db, "INSERT INTO flats (wing, number, floor, carpet_sqft, occupancy) VALUES ('A', '305', 3, 400, 'VACANT')").lastId;
  run(db, "INSERT INTO charge_rates (code, effective_from, label, basis, rate_paise, gst_applicable, active) VALUES ('MAINT', '2026-04-01', 'Maintenance per sq ft', 'SQFT', 250, 1, 1)");
  run(db, "INSERT INTO charge_rates (code, effective_from, label, basis, rate_paise, gst_applicable, active) VALUES ('SINK', '2026-04-01', 'Sinking fund', 'FLAT', 30000, 0, 1)");
  return {
    db,
    rules: loadRules(),
    flatId,
    flat305,
    secretaryId,
    memberId,
    close: async () => {
      db.close();
      await rm(dir, { recursive: true, force: true });
    },
  };
}

function runBilling(f, period, runOn, turnoverPaise = TURNOVER_ABOVE) {
  return generateMonthlyBills(f.db, { period, runOn, rules: f.rules, turnoverPaise, actorId: f.secretaryId });
}

function billFor(f, flatId, period) {
  return one(f.db, 'SELECT * FROM bills WHERE flat_id = ? AND period = ?', flatId, period);
}

test('monthly billing creates one bill per flat with the right lines, and a second run creates nothing', async () => {
  const f = await fixture();
  try {
    const r = runBilling(f, '2026-10', '2026-10-01');
    assert.equal(r.created, 2);
    assert.equal(r.skipped, 0);
    assert.equal(r.dueOn, '2026-10-10');

    const bill = billFor(f, f.flatId, '2026-10');
    assert.equal(bill.bill_no, 'BILL/2026-27/2026-10/A-304');
    assert.equal(bill.charges_paise, 158000, 'Rs 1,280 maintenance (512 sq ft x Rs 2.50) plus Rs 300 sinking fund');
    assert.equal(bill.gst_paise, 0, 'under the Rs 7,500 exemption limit, so no GST');
    assert.equal(bill.total_paise, 158000);
    assert.equal(bill.status, 'OPEN');

    const lines = many(f.db, 'SELECT code, amount_paise, kind FROM bill_lines WHERE bill_id = ? ORDER BY code', bill.id).map((l) => ({ ...l }));
    assert.deepEqual(lines, [
      { code: 'MAINT', amount_paise: 128000, kind: 'CHARGE' },
      { code: 'SINK', amount_paise: 30000, kind: 'CHARGE' },
    ]);

    const again = runBilling(f, '2026-10', '2026-10-01');
    assert.equal(again.created, 0);
    assert.equal(again.skipped, 2);
    assert.equal(one(f.db, 'SELECT COUNT(*) AS n FROM bills').n, 2);
  } finally {
    await f.close();
  }
});

test('arrears earn simple interest from due date plus grace; it is posted on the next bill and never counted twice', async () => {
  const f = await fixture();
  try {
    runBilling(f, '2026-10', '2026-10-01');
    runBilling(f, '2026-12', '2026-12-01');

    // Due 10 Oct, grace 15 days, so accrual starts 25 Oct. To 1 Dec is 37 days.
    // 158000 x 37 x 21 / 36500 = 3363.45, rounded to 3363. Flat 305: 130000 gives 2767.40, so 2767.
    const dec304 = billFor(f, f.flatId, '2026-12');
    assert.equal(dec304.interest_paise, 3363);
    assert.equal(dec304.total_paise, 158000 + 3363);
    assert.equal(billFor(f, f.flat305, '2026-12').interest_paise, 2767);

    assert.equal(billFor(f, f.flatId, '2026-10').interest_paise, 0, 'the old bill itself is not changed');
    const posting = one(f.db, 'SELECT * FROM interest_postings WHERE target_bill_id = ?', dec304.id);
    assert.equal(posting.amount_paise, 3363);
    assert.equal(posting.from_on, '2026-10-25');
    assert.equal(posting.through_on, '2026-12-01');

    // Next run, a month later. Interest on the October bill restarts from 1 Dec, not from 25 Oct.
    // 158000 x 31 x 21 / 36500 = 2817.8, so 2818. December bill: from 25 Dec, 7 days, 636.3, so 636.
    runBilling(f, '2027-01', '2027-01-01');
    assert.equal(billFor(f, f.flatId, '2027-01').interest_paise, 2818 + 636);
  } finally {
    await f.close();
  }
});

test('payments settle the oldest bill first; a bounced cheque reopens what it settled; a second reversal is refused', async () => {
  const f = await fixture();
  try {
    runBilling(f, '2026-10', '2026-10-01');
    runBilling(f, '2026-12', '2026-12-01');
    const oct = () => billFor(f, f.flatId, '2026-10');
    const dec = () => billFor(f, f.flatId, '2026-12');

    const a = recordPayment(f.db, { flatId: f.flatId, amountPaise: 50000, mode: 'UPI', reference: 'UPI-TEST-1', receivedOn: '2026-11-20', recordedBy: f.secretaryId });
    assert.equal(a.receiptNo, 'RCP/2026-27/00001');
    assert.equal(oct().paid_paise, 50000);
    assert.equal(oct().status, 'PARTIAL');

    const b = recordPayment(f.db, { flatId: f.flatId, amountPaise: 120000, mode: 'CHEQUE', reference: '123456', receivedOn: '2026-12-05', recordedBy: f.secretaryId });
    assert.equal(b.receiptNo, 'RCP/2026-27/00002');
    assert.equal(oct().paid_paise, 158000);
    assert.equal(oct().status, 'PAID');
    assert.equal(dec().paid_paise, 12000, 'the rest goes to the December bill');
    assert.equal(dec().status, 'PARTIAL');

    reversePayment(f.db, b.paymentId, { actorId: f.secretaryId, reason: 'Cheque 123456 returned unpaid' });
    assert.equal(oct().paid_paise, 50000);
    assert.equal(oct().status, 'PARTIAL');
    assert.equal(dec().paid_paise, 0);
    assert.equal(dec().status, 'OPEN');
    const bounced = one(f.db, 'SELECT status, unallocated_paise FROM payments WHERE id = ?', b.paymentId);
    assert.equal(bounced.status, 'BOUNCED');
    assert.equal(bounced.unallocated_paise, 0);
    assert.throws(() => reversePayment(f.db, b.paymentId, { reason: 'again' }), /already reversed/);

    // Ageing at 19 Dec. October is 70 days past due, in the 31-90 bucket. December is 9 days past due, in 1-30.
    const st = statementFor(f.db, f.flatId, '2026-12-19');
    assert.equal(st.totals.outstandingPaise, 108000 + 161363);
    assert.equal(st.aging.d31_90, 108000);
    assert.equal(st.aging.d1_30, 161363);
    assert.equal(st.nextDue.period, '2026-10');
    assert.equal(verifyAuditChain(f.db).ok, true);
  } finally {
    await f.close();
  }
});

test('an advance is applied to the next bill when it is raised; a deposit is held and never applied to bills', async () => {
  const f = await fixture();
  try {
    runBilling(f, '2026-10', '2026-10-01');
    runBilling(f, '2026-12', '2026-12-01');

    const dep = recordPayment(f.db, {
      flatId: f.flatId,
      amountPaise: 3000000,
      mode: 'NEFT',
      reference: 'NEFT-DEP-1',
      receivedOn: '2026-06-01',
      purpose: 'DEPOSIT',
      depositKind: 'MAINTENANCE_DEPOSIT',
      recordedBy: f.secretaryId,
    });
    assert.equal(dep.receiptNo, 'RCP/2026-27/00001');
    const deposit = one(f.db, 'SELECT * FROM deposits WHERE payment_id = ?', dep.paymentId);
    assert.equal(deposit.status, 'HELD');
    assert.equal(deposit.amount_paise, 3000000);

    // Flat 305 owes 130000 (October) and 132767 (December). Paying 400000 leaves 137233 as an advance.
    recordPayment(f.db, { flatId: f.flat305, amountPaise: 400000, mode: 'IMPS', receivedOn: '2026-12-15', recordedBy: f.secretaryId });
    const before = statementFor(f.db, f.flat305, '2026-12-19');
    assert.equal(before.totals.outstandingPaise, 0);
    assert.equal(before.totals.advancePaise, 137233);

    // The January bill is 130000. The advance covers it, and 7233 remains.
    runBilling(f, '2027-01', '2027-01-01');
    const jan305 = billFor(f, f.flat305, '2027-01');
    assert.equal(jan305.total_paise, 130000);
    assert.equal(jan305.paid_paise, 130000);
    assert.equal(jan305.status, 'PAID');
    assert.equal(statementFor(f.db, f.flat305, '2027-01-05').totals.advancePaise, 7233);

    const s304 = statementFor(f.db, f.flatId, '2026-12-19');
    assert.equal(s304.totals.depositsHeldPaise, 3000000);
    assert.equal(s304.totals.paidPaise, 0, 'the deposit is not applied to any bill');
    assert.equal(verifyAuditChain(f.db).ok, true);
  } finally {
    await f.close();
  }
});

test('GST: within Rs 7,500 a month it is exempt; above it, CBIC treatment taxes the whole amount when turnover is over Rs 20 lakh', async () => {
  const f = await fixture();
  try {
    // Raise the sinking fund to Rs 9,000 from 1 Nov 2026 and make it GST-applicable, so the service total is Rs 10,280.
    run(f.db, "INSERT INTO charge_rates (code, effective_from, label, basis, rate_paise, gst_applicable, active) VALUES ('SINK', '2026-11-01', 'Sinking fund (revised)', 'FLAT', 900000, 1, 1)");
    runBilling(f, '2026-11', '2026-11-01', TURNOVER_ABOVE);
    const nov = billFor(f, f.flatId, '2026-11');
    assert.equal(nov.charges_paise, 1028000);
    assert.equal(nov.gst_paise, 185040, '18% of Rs 10,280');
    assert.equal(nov.total_paise, 1213040);
    const gstLines = many(f.db, "SELECT kind, amount_paise FROM bill_lines WHERE bill_id = ? AND kind LIKE 'GST%' ORDER BY kind", nov.id).map((l) => ({ ...l }));
    assert.deepEqual(gstLines, [
      { kind: 'GST_CGST', amount_paise: 92520 },
      { kind: 'GST_SGST', amount_paise: 92520 },
    ]);
  } finally {
    await f.close();
  }
});

test('GST: no GST when turnover is at or below the Rs 20 lakh registration threshold', async () => {
  const f = await fixture();
  try {
    run(f.db, "INSERT INTO charge_rates (code, effective_from, label, basis, rate_paise, gst_applicable, active) VALUES ('SINK', '2026-11-01', 'Sinking fund (revised)', 'FLAT', 900000, 1, 1)");
    runBilling(f, '2026-11', '2026-11-01', TURNOVER_BELOW);
    const nov = billFor(f, f.flatId, '2026-11');
    assert.equal(nov.gst_paise, 0);
    assert.equal(nov.total_paise, 1028000);
  } finally {
    await f.close();
  }
});

test('receipts are gapless within a financial year and restart in the next; invalid amounts and modes leave no trace', async () => {
  const f = await fixture();
  try {
    assert.equal(recordPayment(f.db, { flatId: f.flatId, amountPaise: 1000, mode: 'CASH', receivedOn: '2026-03-31' }).receiptNo, 'RCP/2025-26/00001');
    assert.equal(recordPayment(f.db, { flatId: f.flatId, amountPaise: 1000, mode: 'CASH', receivedOn: '2026-04-01' }).receiptNo, 'RCP/2026-27/00001');
    assert.equal(recordPayment(f.db, { flatId: f.flatId, amountPaise: 1000, mode: 'CASH', receivedOn: '2026-04-02' }).receiptNo, 'RCP/2026-27/00002');

    assert.throws(() => recordPayment(f.db, { flatId: f.flatId, amountPaise: 0, mode: 'CASH', receivedOn: '2026-04-03' }), /positive whole number/);
    assert.throws(() => recordPayment(f.db, { flatId: f.flatId, amountPaise: 10.5, mode: 'CASH', receivedOn: '2026-04-03' }), /positive whole number/);
    assert.throws(() => recordPayment(f.db, { flatId: f.flatId, amountPaise: 1000, mode: 'BITCOIN', receivedOn: '2026-04-03' }), /Unknown payment mode/);
    assert.equal(one(f.db, 'SELECT COUNT(*) AS n FROM payments').n, 3);
  } finally {
    await f.close();
  }
});


test('receipt control snapshot separates valid advances from integrity exceptions and remains read-only', async () => {
  const f = await fixture();
  try {
    runBilling(f, '2026-10', '2026-10-01');
    recordPayment(f.db, { flatId:f.flatId, amountPaise:50000, mode:'UPI', receivedOn:'2026-10-12', recordedBy:f.secretaryId });
    recordPayment(f.db, { flatId:f.flatId, amountPaise:200000, mode:'NEFT', receivedOn:'2026-10-13', recordedBy:f.secretaryId });

    const receiptCount = one(f.db,'SELECT COUNT(*) AS n FROM payments').n;
    const allocationCount = one(f.db,'SELECT COUNT(*) AS n FROM allocations').n;
    const beforePaid = billFor(f,f.flatId,'2026-10').paid_paise;
    const snapshot = receiptControlSnapshot(f.db);
    assert.equal(snapshot.receipts,2);
    assert.equal(snapshot.allocatedPaise,158000);
    assert.equal(snapshot.unallocatedPaise,92000);
    assert.equal(snapshot.partial.length,1);
    assert.equal(snapshot.untouched.length,0);
    assert.equal(snapshot.receiptMismatches.length,0);
    assert.equal(snapshot.billMismatches.length,0);
    assert.equal(snapshot.crossFlat.length,0);
    assert.equal(one(f.db,'SELECT COUNT(*) AS n FROM payments').n,receiptCount);
    assert.equal(one(f.db,'SELECT COUNT(*) AS n FROM allocations').n,allocationCount);
    assert.equal(billFor(f,f.flatId,'2026-10').paid_paise,beforePaid);

    const batch = run(f.db,`INSERT INTO bank_statement_batches
      (account_label,filename,sha256,row_count,inserted_count,duplicate_count,imported_by,imported_at)
      VALUES ('Society current account','sample.csv',?,1,1,0,?,?)`,
      'a'.repeat(64),f.secretaryId,'2026-10-14T10:00:00.000Z');
    run(f.db,`INSERT INTO bank_statement_lines
      (batch_id,account_label,transaction_on,description,reference,debit_paise,credit_paise,fingerprint,created_at)
      VALUES (?,?,?,?,?,0,?,?,?)`,
      batch.lastId,'Society current account','2026-10-13','Sample UPI credit','UTR-SAMPLE-1',50000,
      'b'.repeat(64),'2026-10-14T10:00:00.000Z');
    const withBank = receiptControlSnapshot(f.db);
    assert.equal(withBank.unmatchedBankCredits.length,1);
    assert.equal(withBank.unmatchedBankCredits[0].credit_paise,50000);
    assert.equal(withBank.unmatchedReceipts.length,2,'an absent link is reported as an evidence gap, not missing cash');

    run(f.db,'UPDATE payments SET unallocated_paise=unallocated_paise-1 WHERE id=(SELECT MAX(id) FROM payments)');
    run(f.db,'UPDATE bills SET paid_paise=paid_paise+1000 WHERE flat_id=? AND period=?',f.flatId,'2026-10');
    const exceptions = receiptControlSnapshot(f.db);
    assert.equal(exceptions.receiptMismatches.length,1);
    assert.equal(exceptions.billMismatches.length,1);
  } finally {
    await f.close();
  }
});


test('cash receipt timing separates maintenance from deposits and never mutates the ledger', async () => {
  const f = await fixture();
  try {
    const maintenance = recordPayment(f.db,{flatId:f.flatId,amountPaise:50000,mode:'UPI',receivedOn:'2026-10-15',recordedBy:f.secretaryId});
    recordPayment(f.db,{flatId:f.flatId,amountPaise:300000,mode:'NEFT',receivedOn:'2026-11-10',purpose:'DEPOSIT',depositKind:'SECURITY_DEPOSIT',recordedBy:f.secretaryId});
    const beforePayments=one(f.db,'SELECT COUNT(*) AS n FROM payments').n;
    const beforeDeposits=one(f.db,'SELECT COUNT(*) AS n FROM deposits').n;

    const noBank=cashReceiptSnapshot(f.db);
    assert.equal(noBank.totals.maintenance_paise,50000);
    assert.equal(noBank.totals.deposit_paise,300000);
    assert.equal(noBank.totals.maintenance_count,1);
    assert.equal(noBank.totals.deposit_count,1);
    assert.equal(noBank.totals.maintenance_advance_paise,50000);
    assert.equal(noBank.monthly.find(x=>x.purpose==='MAINTENANCE').period,'2026-10');
    assert.equal(noBank.monthly.find(x=>x.purpose==='DEPOSIT').period,'2026-11');
    assert.equal(noBank.bankCoverage,0);
    assert.equal(noBank.receiptsWithoutBankLink.length,0,'no imported statement coverage means no missing-link inference');

    const batch=run(f.db,`INSERT INTO bank_statement_batches
      (account_label,filename,sha256,row_count,inserted_count,duplicate_count,imported_by,imported_at)
      VALUES ('Society account','cash.csv',?,1,1,0,?,?)`,
      'c'.repeat(64),f.secretaryId,'2026-11-12T10:00:00.000Z');
    run(f.db,`INSERT INTO bank_statement_lines
      (batch_id,account_label,transaction_on,description,reference,debit_paise,credit_paise,fingerprint,created_at)
      VALUES (?,?,?,?,?,0,?,?,?)`,
      batch.lastId,'Society account','2026-10-15','Sample UPI credit','UTR-CASH-1',50000,
      'd'.repeat(64),'2026-11-12T10:00:00.000Z');
    const withUnmatchedLine=cashReceiptSnapshot(f.db);
    assert.equal(withUnmatchedLine.receiptsWithoutBankLink.length,1);
    assert.equal(withUnmatchedLine.receiptsWithoutBankLink[0].receipt_no,maintenance.receiptNo);

    run(f.db,`UPDATE bank_statement_lines SET match_type='PAYMENT',match_id=?,matched_by=?,matched_at=?
      WHERE batch_id=?`,maintenance.paymentId,f.secretaryId,'2026-11-12T10:05:00.000Z',batch.lastId);
    const linked=cashReceiptSnapshot(f.db);
    assert.equal(linked.monthly.find(x=>x.purpose==='MAINTENANCE').bank_linked_count,1);
    assert.equal(linked.receiptsWithoutBankLink.length,0);
    assert.equal(one(f.db,'SELECT COUNT(*) AS n FROM payments').n,beforePayments);
    assert.equal(one(f.db,'SELECT COUNT(*) AS n FROM deposits').n,beforeDeposits);
  } finally {
    await f.close();
  }
});
