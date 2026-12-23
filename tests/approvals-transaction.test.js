import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { verifyAuditChain } from '../src/audit.js';
import { requestApproval, decideApproval } from '../src/approvals.js';
import { openDatabase, migrate, one, run } from '../src/db.js';
import { seedSociety } from './helpers.js';

let db;
afterEach(() => { if (db) { db.close(); db = null; } });

function fixture() {
  db = openDatabase(':memory:');
  migrate(db);
  const people = seedSociety(db);
  const depositId = run(db, `INSERT INTO deposits
    (flat_id,kind,amount_paise,received_on,status,notes,created_at)
    VALUES (?,'SECURITY_DEPOSIT',250000,'2026-04-01','HELD','Fabricated approval test deposit','2026-04-01T00:00:00.000Z')`,
    people.flatId).lastId;
  return { ...people, depositId };
}

test('maker-checker approval rejects self-approval and records a clean rejection without refunding', () => {
  const f = fixture();
  const { approvalId } = requestApproval(db, {
    kind: 'DEPOSIT_REFUND', refId: f.depositId, reason: 'Refund after verified handover',
    makerId: f.secretaryId, now: new Date('2026-12-23T10:00:00.000Z'),
  });

  assert.equal(one(db, 'SELECT status FROM deposits WHERE id=?', f.depositId).status, 'REFUND_PENDING');
  assert.throws(() => decideApproval(db, {
    approvalId, checkerId: f.secretaryId, decision: 'APPROVED',
    now: new Date('2026-12-23T10:01:00.000Z'),
  }), /cannot approve it/);
  assert.equal(one(db, 'SELECT status FROM approvals WHERE id=?', approvalId).status, 'PENDING');

  const rejected = decideApproval(db, {
    approvalId, checkerId: f.memberId, decision: 'REJECTED', note: 'Handover evidence incomplete',
    now: new Date('2026-12-23T10:02:00.000Z'),
  });
  assert.equal(rejected.status, 'REJECTED');
  assert.equal(one(db, 'SELECT status FROM deposits WHERE id=?', f.depositId).status, 'HELD');
  assert.equal(one(db, 'SELECT checker_id FROM approvals WHERE id=?', approvalId).checker_id, f.memberId);
  assert.equal(one(db, "SELECT COUNT(*) n FROM audit_log WHERE action='APPROVAL_REJECTED' AND entity_id=?", String(approvalId)).n, 1);
  assert.equal(verifyAuditChain(db).ok, true);
  assert.throws(() => decideApproval(db, {
    approvalId, checkerId: f.memberId, decision: 'APPROVED',
  }), /already decided/);
  assert.equal(verifyAuditChain(db).ok, true);
});

test('approved deposit refund is applied once, by a different checker, in the same transaction as the decision', () => {
  const f = fixture();
  const { approvalId } = requestApproval(db, {
    kind: 'DEPOSIT_REFUND', refId: f.depositId, reason: 'Refund approved after documented handover',
    makerId: f.secretaryId, now: new Date('2026-12-23T11:00:00.000Z'),
  });

  const result = decideApproval(db, {
    approvalId, checkerId: f.memberId, decision: 'APPROVED',
    now: new Date('2026-12-23T11:05:00.000Z'),
  });
  assert.deepEqual(result, { approvalId, status: 'APPROVED' });
  const deposit = one(db, 'SELECT status, refunded_on FROM deposits WHERE id=?', f.depositId);
  assert.equal(deposit.status, 'REFUNDED');
  assert.equal(deposit.refunded_on, '2026-12-23');
  const approval = one(db, 'SELECT status, maker_id, checker_id FROM approvals WHERE id=?', approvalId);
  assert.equal(approval.status, 'APPROVED');
  assert.notEqual(approval.maker_id, approval.checker_id);
  assert.equal(one(db, "SELECT COUNT(*) n FROM audit_log WHERE action='APPROVAL_APPROVED' AND entity_id=?", String(approvalId)).n, 1);
  assert.equal(verifyAuditChain(db).ok, true);
  assert.throws(() => decideApproval(db, {
    approvalId, checkerId: f.secretaryId, decision: 'APPROVED',
  }), /already decided/);
  assert.equal(one(db, 'SELECT status FROM deposits WHERE id=?', f.depositId).status, 'REFUNDED');
  assert.equal(verifyAuditChain(db).ok, true);
});

test('stale approval target rolls back the decision and audit event instead of approving an obsolete refund', () => {
  const f = fixture();
  const { approvalId } = requestApproval(db, {
    kind: 'DEPOSIT_REFUND', refId: f.depositId, reason: 'Refund requested with handover evidence',
    makerId: f.secretaryId, now: new Date('2026-12-23T12:00:00.000Z'),
  });

  // Simulate an independent workflow changing the target after the request was made.
  run(db, "UPDATE deposits SET status='ADJUSTED' WHERE id=?", f.depositId);
  assert.throws(() => decideApproval(db, {
    approvalId, checkerId: f.memberId, decision: 'APPROVED',
    now: new Date('2026-12-23T12:05:00.000Z'),
  }), /no longer waiting for a refund/);

  assert.equal(one(db, 'SELECT status FROM deposits WHERE id=?', f.depositId).status, 'ADJUSTED');
  assert.equal(one(db, 'SELECT status FROM approvals WHERE id=?', approvalId).status, 'PENDING');
  assert.equal(one(db, "SELECT COUNT(*) n FROM audit_log WHERE action='APPROVAL_APPROVED' AND entity_id=?", String(approvalId)).n, 0);
  assert.equal(verifyAuditChain(db).ok, true);
});
