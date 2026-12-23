import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, test } from 'node:test';
import { migrate, run } from '../src/db.js';
import { assertStatementPeriodMutable, bankPeriodSnapshot } from '../src/bank-reconciliation.js';

let db;
afterEach(() => {
  db?.close();
  db = null;
});

function setup() {
  db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  migrate(db);
  const actor = run(db, "INSERT INTO users (name,role,active,created_at) VALUES ('Treasurer','TREASURER',1,'2026-12-23T00:00:00.000Z')").lastId;
  const batch = run(db, "INSERT INTO bank_statement_batches (account_label,filename,sha256,row_count,inserted_count,duplicate_count,imported_by,imported_at) VALUES ('Society current account','demo.csv','fingerprint-demo',2,2,0,?,'2026-12-23T00:00:00.000Z')", actor).lastId;
  const period = run(db, "INSERT INTO bank_statement_periods (account_label,from_on,to_on,opening_paise,closing_paise,evidence_reference,note,created_by,created_at) VALUES ('Society current account','2026-12-01','2026-12-31',100000,125000,'DOC-BANK-DEC-2026','December bank statement opening and closing balance control.',?,'2026-12-23T00:00:00.000Z')", actor).lastId;
  return { actor, batch, period };
}

test('bank statement period calculates closing balance from imported credits and debits', () => {
  const { batch, period } = setup();
  run(db, "INSERT INTO bank_statement_lines (batch_id,account_label,transaction_on,description,debit_paise,credit_paise,fingerprint,created_at) VALUES (?,?,?,?,?,?,?,?)", batch, 'Society current account', '2026-12-05', 'Member receipt', 0, 50000, 'line-credit', '2026-12-23T00:00:00.000Z');
  run(db, "INSERT INTO bank_statement_lines (batch_id,account_label,transaction_on,description,debit_paise,credit_paise,fingerprint,created_at) VALUES (?,?,?,?,?,?,?,?)", batch, 'Society current account', '2026-12-06', 'Security payment', 25000, 0, 'line-debit', '2026-12-23T00:00:00.000Z');
  const snapshot = bankPeriodSnapshot(db, period);
  assert.equal(snapshot.line_count, 2);
  assert.equal(snapshot.credits_paise, 50000);
  assert.equal(snapshot.debits_paise, 25000);
  assert.equal(snapshot.calculatedClosingPaise, 125000);
  assert.equal(snapshot.differencePaise, 0);
  assert.equal(snapshot.balanced, true);
  assert.equal(snapshot.unmatched_count, 2);
});

test('period is not balance-ready when imported lines do not reconcile to bank closing balance', () => {
  const { batch, period } = setup();
  run(db, "INSERT INTO bank_statement_lines (batch_id,account_label,transaction_on,description,debit_paise,credit_paise,fingerprint,created_at) VALUES (?,?,?,?,?,?,?,?)", batch, 'Society current account', '2026-12-05', 'Member receipt', 0, 40000, 'line-credit-2', '2026-12-23T00:00:00.000Z');
  const snapshot = bankPeriodSnapshot(db, period);
  assert.equal(snapshot.calculatedClosingPaise, 140000);
  assert.equal(snapshot.differencePaise, 15000);
  assert.equal(snapshot.balanced, false);
});

test('period with no imported lines is never considered balanced', () => {
  const { period } = setup();
  const snapshot = bankPeriodSnapshot(db, period);
  assert.equal(snapshot.line_count, 0);
  assert.equal(snapshot.balanced, false);
});

test('independently reviewed periods reject new imported rows but permit exact existing duplicates', () => {
  const { actor, batch, period } = setup();
  run(db, "INSERT INTO bank_statement_lines (batch_id,account_label,transaction_on,description,debit_paise,credit_paise,fingerprint,created_at) VALUES (?,?,?,?,?,?,?,?)", batch, 'Society current account', '2026-12-05', 'Member receipt', 0, 50000, 'frozen-line', '2026-12-23T00:00:00.000Z');
  run(db, "UPDATE bank_statement_periods SET reviewed_by=?,reviewed_at=? WHERE id=?", actor, '2026-12-23T01:00:00.000Z', period);
  assert.doesNotThrow(() => assertStatementPeriodMutable(db, 'Society current account', [{ date: '2026-12-05', fingerprint: 'frozen-line' }]));
  assert.throws(() => assertStatementPeriodMutable(db, 'Society current account', [{ date: '2026-12-08', fingerprint: 'new-line' }]), /independently reviewed statement period/);
});
