import { appendAudit } from './audit.js';
import { istDate } from './dates.js';
import { many, one, run, transaction } from './db.js';
import { formatINR } from './money.js';
import { reversePayment } from './payments.js';

/**
 * Maker-checker. A request changes nothing until a different authorised officer approves it.
 * Approval applies the change in the same transaction as the decision, so a failed apply leaves
 * the request pending and the ledger untouched.
 */

export const APPROVAL_KINDS = ['PAYMENT_REVERSAL', 'DEPOSIT_REFUND', 'BILL_VOID', 'INTEREST_WAIVER', 'VOUCHER_PAYMENT'];

/**
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ kind: string, refId: number, amountPaise?: number, reason: string, makerId: number, now?: Date }} args
 */
export function requestApproval(db, { kind, refId, amountPaise = 0, reason, makerId, now = new Date() }) {
  if (!APPROVAL_KINDS.includes(kind)) throw new Error('Unknown request type');
  const id = Number(refId);
  if (!Number.isInteger(id) || id <= 0) throw new Error('Choose the item first');
  const text = String(reason ?? '').trim();
  if (text.length < 5) throw new Error('Give a reason of at least 5 characters');
  return transaction(db, () => {
    assertTarget(db, kind, id, amountPaise);
    if (one(db, "SELECT id FROM approvals WHERE kind = ? AND ref_id = ? AND status = 'PENDING'", kind, id)) {
      throw new Error('A request for this item is already waiting for approval');
    }
    const { lastId } = run(
      db,
      'INSERT INTO approvals (kind, ref_id, amount_paise, reason, maker_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      kind,
      id,
      amountPaise,
      text.slice(0, 500),
      makerId,
      'PENDING',
      now.toISOString(),
    );
    if (kind === 'DEPOSIT_REFUND') run(db, "UPDATE deposits SET status = 'REFUND_PENDING' WHERE id = ?", id);
    appendAudit(db, { actorId: makerId, action: 'APPROVAL_REQUESTED', entity: 'approvals', entityId: lastId, payload: { kind, refId: id, amountPaise } });
    return { approvalId: lastId };
  });
}

/**
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ approvalId: number, checkerId: number, decision: 'APPROVED'|'REJECTED', note?: string, now?: Date }} args
 */
export function decideApproval(db, { approvalId, checkerId, decision, note = '', now = new Date() }) {
  if (decision !== 'APPROVED' && decision !== 'REJECTED') throw new Error('Choose approve or reject');
  return transaction(db, () => {
    const a = one(db, 'SELECT * FROM approvals WHERE id = ?', approvalId);
    if (!a) throw new Error('Request not found');
    if (a.status !== 'PENDING') throw new Error('This request was already decided');
    if (a.maker_id === checkerId) throw new Error('The person who asked for this cannot approve it. Another authorised officer must.');
    if (decision === 'APPROVED') applyApproval(db, a, checkerId, now);
    else if (a.kind === 'DEPOSIT_REFUND') run(db, "UPDATE deposits SET status = 'HELD' WHERE id = ? AND status = 'REFUND_PENDING'", a.ref_id);
    else if (a.kind === 'VOUCHER_PAYMENT') run(db, "UPDATE vouchers SET status = 'REJECTED' WHERE id = ? AND status = 'PENDING_APPROVAL'", a.ref_id);
    run(db, 'UPDATE approvals SET status = ?, checker_id = ?, decided_at = ? WHERE id = ?', decision, checkerId, now.toISOString(), approvalId);
    appendAudit(db, {
      actorId: checkerId,
      action: `APPROVAL_${decision}`,
      entity: 'approvals',
      entityId: approvalId,
      payload: { kind: a.kind, refId: a.ref_id, note: String(note).slice(0, 300) },
    });
    return { approvalId, status: decision };
  });
}

/** Checks that the request makes sense before it is recorded, so the checker is not asked to approve nonsense. */
export function assertTarget(db, kind, refId, amountPaise) {
  if (kind === 'PAYMENT_REVERSAL') {
    const p = one(db, 'SELECT * FROM payments WHERE id = ?', refId);
    if (!p) throw new Error('Payment not found');
    if (p.status !== 'CLEARED') throw new Error('This payment is already marked as bounced');
    if (p.purpose !== 'MAINTENANCE') throw new Error('Only maintenance payments are reversed here. Deposits are refunded from the Deposits page.');
  } else if (kind === 'DEPOSIT_REFUND') {
    const d = one(db, 'SELECT * FROM deposits WHERE id = ?', refId);
    if (!d) throw new Error('Deposit not found');
    if (d.status !== 'HELD') throw new Error('Only a held deposit can be refunded');
  } else if (kind === 'BILL_VOID') {
    const b = one(db, 'SELECT * FROM bills WHERE id = ?', refId);
    if (!b) throw new Error('Bill not found');
    if (b.status === 'VOID') throw new Error('This bill is already void');
    if (b.paid_paise > 0) throw new Error('Reverse the payments on this bill before voiding it');
    if (one(db, 'SELECT COUNT(*) AS n FROM interest_postings WHERE source_bill_id = ?', refId).n > 0) {
      throw new Error("This bill's interest has been carried to later bills. Waive that interest first.");
    }
  } else if (kind === 'VOUCHER_PAYMENT') {
    const v = one(db, 'SELECT status, gross_paise FROM vouchers WHERE id = ?', refId);
    if (!v) throw new Error('Voucher not found');
    if (v.status !== 'PENDING_APPROVAL') throw new Error('This voucher is no longer waiting for approval');
    if (amountPaise !== v.gross_paise) throw new Error('The approval amount does not match the voucher');
  } else if (kind === 'INTEREST_WAIVER') {
    const b = one(db, 'SELECT * FROM bills WHERE id = ?', refId);
    if (!b || b.status === 'VOID') throw new Error('Bill not found');
    if (!(amountPaise > 0)) throw new Error('Enter the amount to waive');
    if (amountPaise > b.interest_paise) throw new Error(`Only ${formatINR(b.interest_paise)} of interest is on this bill`);
    if (b.paid_paise > b.total_paise - amountPaise) throw new Error('The bill is already paid beyond the reduced amount. Reverse a payment first.');
  }
}

function applyApproval(db, a, checkerId, now) {
  if (a.kind === 'PAYMENT_REVERSAL') {
    reversePayment(db, a.ref_id, { actorId: checkerId, reason: `Approved reversal: ${a.reason}` });
  } else if (a.kind === 'DEPOSIT_REFUND') {
    const d = one(db, 'SELECT status FROM deposits WHERE id = ?', a.ref_id);
    if (!d || d.status !== 'REFUND_PENDING') throw new Error('The deposit is no longer waiting for a refund');
    run(db, "UPDATE deposits SET status = 'REFUNDED', refunded_on = ? WHERE id = ?", istDate(now), a.ref_id);
  } else if (a.kind === 'BILL_VOID') {
    const result = run(db, "UPDATE bills SET status = 'VOID' WHERE id = ? AND paid_paise = 0 AND status != 'VOID'", a.ref_id);
    if (result.changes !== 1) throw new Error('The bill can no longer be voided');
  } else if (a.kind === 'VOUCHER_PAYMENT') {
    const result = run(db, "UPDATE vouchers SET status = 'APPROVED' WHERE id = ? AND status = 'PENDING_APPROVAL'", a.ref_id);
    if (result.changes !== 1) throw new Error('The voucher is no longer waiting for approval');
  } else if (a.kind === 'INTEREST_WAIVER') {
    waiveInterest(db, a.ref_id, a.amount_paise, a.reason);
  }
}

/**
 * Removes part of the interest on a bill. The waiver is a negative bill line, so the bill still
 * shows what was charged and what was waived.
 */
export function waiveInterest(db, billId, amountPaise, reason) {
  const b = one(db, 'SELECT * FROM bills WHERE id = ?', billId);
  if (!b || b.status === 'VOID') throw new Error('Bill not found');
  if (!(amountPaise > 0) || amountPaise > b.interest_paise) throw new Error(`Only ${formatINR(b.interest_paise)} of interest is on this bill`);
  if (b.paid_paise > b.total_paise - amountPaise) throw new Error('The bill is already paid beyond the reduced amount. Reverse a payment first.');
  const total = b.total_paise - amountPaise;
  run(
    db,
    'INSERT INTO bill_lines (bill_id, code, label, amount_paise, kind) VALUES (?, ?, ?, ?, ?)',
    billId,
    'WAIVER',
    `Interest waived: ${String(reason).slice(0, 180)}`,
    -amountPaise,
    'ADJUSTMENT',
  );
  const status = total - b.paid_paise === 0 ? 'PAID' : b.paid_paise > 0 ? 'PARTIAL' : 'OPEN';
  run(db, 'UPDATE bills SET interest_paise = ?, total_paise = ?, status = ? WHERE id = ?', b.interest_paise - amountPaise, total, status, billId);
  return { billId, waivedPaise: amountPaise };
}

export function listApprovals(db, limit = 200) {
  return many(
    db,
    `SELECT a.*, m.name AS maker_name, k.name AS checker_name
       FROM approvals a
       JOIN users m ON m.id = a.maker_id
       LEFT JOIN users k ON k.id = a.checker_id
      ORDER BY a.id DESC LIMIT ?`,
    limit,
  );
}
