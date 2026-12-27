import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, test } from 'node:test';
import { migrate, run } from '../src/db.js';
import { assertStatementPeriodMutable, bankPeriodSnapshot } from '../src/bank-reconciliation.js';
import { assessBankYearCoverage, parseDeclaredBankAccounts } from '../src/financial-close.js';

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


test('zero-activity statement period is balance-ready only when opening equals closing', () => {
  const { period } = setup();
  run(db, 'UPDATE bank_statement_periods SET closing_paise=opening_paise WHERE id=?', period);
  const snapshot = bankPeriodSnapshot(db, period);
  assert.equal(snapshot.line_count, 0);
  assert.equal(snapshot.balanced, true);
});

test('annual bank control does not pass when account inventory evidence is missing', () => {
  const result = assessBankYearCoverage({
    from_on: '2026-04-01', to_on: '2027-03-31',
    accounts: ['Current account'],
    periods: [{account_label:'Current account',from_on:'2026-04-01',to_on:'2027-03-31',opening_paise:100,closing_paise:100,debits_paise:0,credits_paise:0,line_count:0,unmatched_count:0,reviewed_by:2}],
    scopeEvidenceRecorded: false
  });
  assert.equal(result.status, 'EXCEPTION');
  assert.match(result.issues.join(' '), /inventory evidence/);
});

test('annual bank control requires continuous, balanced and independently reviewed periods', () => {
  const common = {account_label:'Current account',opening_paise:100,closing_paise:100,debits_paise:0,credits_paise:0,line_count:0,unmatched_count:0,reviewed_by:2};
  const full = assessBankYearCoverage({
    from_on:'2026-04-01',to_on:'2027-03-31',accounts:['Current account'],
    periods:[{...common,from_on:'2026-04-01',to_on:'2026-09-30'},{...common,from_on:'2026-10-01',to_on:'2027-03-31'}],
    scopeEvidenceRecorded:true
  });
  assert.equal(full.status,'PASS');
  const gap = assessBankYearCoverage({
    from_on:'2026-04-01',to_on:'2027-03-31',accounts:['Current account'],
    periods:[{...common,from_on:'2026-04-01',to_on:'2026-09-30'},{...common,from_on:'2026-10-02',to_on:'2027-03-31'}],
    scopeEvidenceRecorded:true
  });
  assert.equal(gap.status,'EXCEPTION');
  assert.match(gap.issues.join(' '),/coverage gap/);
  const unreviewed = assessBankYearCoverage({
    from_on:'2026-04-01',to_on:'2027-03-31',accounts:['Current account'],
    periods:[{...common,reviewed_by:null,from_on:'2026-04-01',to_on:'2027-03-31'}],
    scopeEvidenceRecorded:true
  });
  assert.equal(unreviewed.status,'EXCEPTION');
  assert.match(unreviewed.issues.join(' '),/independent review is pending/);
});

test('bank account scope is explicit, de-duplicated and compared with recorded accounts', () => {
  assert.deepEqual(parseDeclaredBankAccounts('Accounts: Current account; Reserve account; Current account'), ['Current account','Reserve account']);
  const result = assessBankYearCoverage({
    from_on:'2026-04-01',to_on:'2027-03-31',
    accounts:['Current account','Reserve account'],
    observedAccounts:['Current account'],
    periods:[{account_label:'Current account',from_on:'2026-04-01',to_on:'2027-03-31',opening_paise:100,closing_paise:100,debits_paise:0,credits_paise:0,line_count:0,unmatched_count:0,reviewed_by:2}],
    scopeEvidenceRecorded:true
  });
  assert.equal(result.status,'EXCEPTION');
  assert.match(result.issues.join(' '),/Reserve account: no statement periods recorded/);
});


test('account inventory parsing normalizes tabs and repeated whitespace', () => {
  assert.deepEqual(parseDeclaredBankAccounts('Accounts:\tCurrent   account; Reserve account'), ['Current account', 'Reserve account']);
});

test('account inventory parsing accepts indented and repeated declarations case-insensitively', () => {
  assert.deepEqual(
    parseDeclaredBankAccounts('  accounts: Current account; Reserve account\\n\\tACCOUNTS: Reserve account; Deposit account'),
    ['Current account', 'Reserve account', 'Deposit account']
  );
});

test('annual bank control rejects overlapping statement periods even when one spans the full year', () => {
  const common = {account_label:'Current account',opening_paise:100,closing_paise:100,debits_paise:0,credits_paise:0,line_count:0,unmatched_count:0,reviewed_by:2,created_by:1};
  const result = assessBankYearCoverage({
    from_on:'2026-04-01',to_on:'2027-03-31',accounts:['Current account'],
    periods:[
      {...common,from_on:'2026-04-01',to_on:'2027-03-31'},
      {...common,from_on:'2026-12-01',to_on:'2027-01-31'}
    ],
    scopeEvidenceRecorded:true
  });
  assert.equal(result.status,'EXCEPTION');
  assert.match(result.issues.join(' '),/overlapping statement periods/);
});

test('annual bank control rejects maker self-review even when the period is balanced', () => {
  const result = assessBankYearCoverage({
    from_on:'2026-04-01',to_on:'2027-03-31',accounts:['Current account'],
    periods:[{account_label:'Current account',from_on:'2026-04-01',to_on:'2027-03-31',opening_paise:100,closing_paise:100,debits_paise:0,credits_paise:0,line_count:0,unmatched_count:0,created_by:7,reviewed_by:7}],
    scopeEvidenceRecorded:true
  });
  assert.equal(result.status,'EXCEPTION');
  assert.match(result.issues.join(' '),/performed by the period maker/);
});

test('annual bank control rejects observed activity outside the declared account inventory', () => {
  const result = assessBankYearCoverage({
    from_on:'2026-04-01',to_on:'2027-03-31',accounts:['Current account'],
    observedAccounts:['Current account','Unlisted reserve account'],
    periods:[{account_label:'Current account',from_on:'2026-04-01',to_on:'2027-03-31',opening_paise:100,closing_paise:100,debits_paise:0,credits_paise:0,line_count:0,unmatched_count:0,created_by:1,reviewed_by:2}],
    scopeEvidenceRecorded:true
  });
  assert.equal(result.status,'EXCEPTION');
  assert.match(result.issues.join(' '),/not included in the declared account inventory/);
});


test('annual bank control rejects a next-period opening that differs from prior closing', () => {
  const common = {account_label:'Current account',debits_paise:0,credits_paise:50,line_count:1,unmatched_count:0,reviewed_by:2,created_by:1};
  const result = assessBankYearCoverage({
    from_on:'2026-04-01',to_on:'2027-03-31',accounts:['Current account'],
    periods:[
      {...common,from_on:'2026-04-01',to_on:'2026-09-30',opening_paise:100,closing_paise:150},
      {...common,line_count:0,credits_paise:0,from_on:'2026-10-01',to_on:'2027-03-31',opening_paise:250,closing_paise:250}
    ],
    scopeEvidenceRecorded:true
  });
  assert.equal(result.status,'EXCEPTION');
  assert.match(result.issues.join(' '),/opening balance.*previous period closing/i);
});

test('annual bank control accepts adjacent periods when next opening equals prior closing', () => {
  const common = {account_label:'Current account',debits_paise:0,credits_paise:50,line_count:1,unmatched_count:0,reviewed_by:2,created_by:1};
  const result = assessBankYearCoverage({
    from_on:'2026-04-01',to_on:'2027-03-31',accounts:['Current account'],
    periods:[
      {...common,from_on:'2026-04-01',to_on:'2026-09-30',opening_paise:100,closing_paise:150},
      {...common,line_count:0,credits_paise:0,from_on:'2026-10-01',to_on:'2027-03-31',opening_paise:150,closing_paise:150}
    ],
    scopeEvidenceRecorded:true
  });
  assert.equal(result.status,'PASS');
});
