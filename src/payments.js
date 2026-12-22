import { appendAudit } from './audit.js';
import { daysBetween, fyOf } from './dates.js';
import { many, nextCounter, one, run, transaction } from './db.js';

/**
 * Payments, allocation and statements. Maintenance money is applied first-in, first-out to the
 * oldest open bill. Any excess stays as an advance and is applied when the next bill is raised.
 * Deposit money is not applied to bills. It becomes a HELD deposit instead.
 */

const MODES = ['UPI', 'NEFT', 'RTGS', 'IMPS', 'CHEQUE', 'CASH', 'DD', 'OTHER'];

/**
 * Records a payment with a gapless receipt number per financial year.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ flatId: number, amountPaise: number, mode: string, reference?: string|null, receivedOn: string, purpose?: 'MAINTENANCE'|'DEPOSIT'|'OTHER', depositKind?: string, recordedBy?: number|null, notes?: string|null, fyStartMonth?: number }} p
 * @returns {{ paymentId: number, receiptNo: string }}
 */
export function recordPayment(db, p) {
  const { flatId, amountPaise, mode, receivedOn, reference = null, purpose = 'MAINTENANCE', recordedBy = null, notes = null, fyStartMonth = 4 } = p;
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) throw new Error('Amount must be a positive whole number of paise');
  if (!MODES.includes(mode)) throw new Error(`Unknown payment mode: ${mode}`);
  return transaction(db, () => {
    const fy = fyOf(receivedOn, fyStartMonth);
    const receiptNo = `RCP/${fy}/${String(nextCounter(db, `RCP:${fy}`)).padStart(5, '0')}`;
    const unallocated = purpose === 'MAINTENANCE' ? amountPaise : 0;
    const { lastId: paymentId } = run(
      db,
      `INSERT INTO payments (receipt_no, flat_id, amount_paise, unallocated_paise, mode, reference, received_on, purpose, status, recorded_by, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'CLEARED', ?, ?, ?)`,
      receiptNo, flatId, amountPaise, unallocated, mode, reference, receivedOn, purpose, recordedBy, notes, new Date().toISOString(),
    );
    if (purpose === 'DEPOSIT') {
      run(
        db,
        `INSERT INTO deposits (flat_id, kind, amount_paise, received_on, payment_id, status, notes, created_at)
         VALUES (?, ?, ?, ?, ?, 'HELD', ?, ?)`,
        flatId, p.depositKind ?? 'OTHER', amountPaise, receivedOn, paymentId, notes, new Date().toISOString(),
      );
    } else {
      allocateCredits(db, flatId);
    }
    appendAudit(db, { actorId: recordedBy, action: 'PAYMENT_RECORDED', entity: 'payments', entityId: paymentId, payload: { receiptNo, flatId, amountPaise, mode, purpose } });
    return { paymentId, receiptNo };
  });
}

/**
 * Applies every unallocated maintenance payment of a flat to its open bills, oldest first.
 * Does not open a transaction of its own, so callers can run it inside theirs.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {number} flatId
 */
export function allocateCredits(db, flatId) {
  const payments = many(
    db,
    "SELECT id FROM payments WHERE flat_id = ? AND status = 'CLEARED' AND purpose = 'MAINTENANCE' AND unallocated_paise > 0 ORDER BY received_on, id",
    flatId,
  );
  for (const p of payments) allocatePayment(db, p.id);
}

/**
 * Allocates one payment's remaining amount to open bills, oldest first.
 * The allocation date is the payment's received date, so interest accrual stays exact.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {number} paymentId
 * @returns {number} paise allocated in this call
 */
export function allocatePayment(db, paymentId) {
  const payment = one(db, 'SELECT * FROM payments WHERE id = ?', paymentId);
  let remaining = payment.unallocated_paise;
  const start = remaining;
  const bills = many(
    db,
    "SELECT id, total_paise, paid_paise FROM bills WHERE flat_id = ? AND status IN ('OPEN','PARTIAL') ORDER BY due_on, id",
    payment.flat_id,
  );
  for (const bill of bills) {
    if (remaining <= 0) break;
    const outstanding = bill.total_paise - bill.paid_paise;
    if (outstanding <= 0) continue;
    const take = Math.min(outstanding, remaining);
    run(db, 'INSERT INTO allocations (payment_id, bill_id, amount_paise, allocated_on) VALUES (?, ?, ?, ?)', paymentId, bill.id, take, payment.received_on);
    setBillPaid(db, bill.id, bill.paid_paise + take);
    remaining -= take;
  }
  run(db, 'UPDATE payments SET unallocated_paise = ? WHERE id = ?', remaining, paymentId);
  return start - remaining;
}

/**
 * Reverses a bounced maintenance payment and reopens the bills it settled.
 * Interest already posted on later bills is NOT recalculated automatically. The committee must
 * review it (see docs/regulations.md, bounced cheques).
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {number} paymentId
 * @param {{ actorId?: number|null, reason: string }} opts
 */
export function reversePayment(db, paymentId, { actorId = null, reason }) {
  return transaction(db, () => {
    const payment = one(db, 'SELECT * FROM payments WHERE id = ?', paymentId);
    if (!payment) throw new Error('Payment not found');
    if (payment.status === 'BOUNCED') throw new Error('Payment is already reversed');
    if (payment.purpose !== 'MAINTENANCE') throw new Error('Only maintenance payments are reversed here');
    for (const a of many(db, 'SELECT * FROM allocations WHERE payment_id = ?', paymentId)) {
      const bill = one(db, 'SELECT * FROM bills WHERE id = ?', a.bill_id);
      setBillPaid(db, bill.id, bill.paid_paise - a.amount_paise);
    }
    run(db, 'DELETE FROM allocations WHERE payment_id = ?', paymentId);
    run(db, "UPDATE payments SET status = 'BOUNCED', unallocated_paise = 0, notes = ? WHERE id = ?", `Reversed: ${reason}`, paymentId);
    appendAudit(db, { actorId, action: 'PAYMENT_REVERSED', entity: 'payments', entityId: paymentId, payload: { reason, amountPaise: payment.amount_paise } });
    return { paymentId, reversedPaise: payment.amount_paise };
  });
}

/**
 * Member statement as of a date: bills with status and ageing, payments, deposits and totals.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {number} flatId
 * @param {string} asOf ISO date
 */
export function statementFor(db, flatId, asOf) {
  const bills = many(db, 'SELECT * FROM bills WHERE flat_id = ? ORDER BY due_on DESC, id DESC', flatId).map((b) => {
    const outstanding = b.status === 'VOID' ? 0 : b.total_paise - b.paid_paise;
    const overdueDays = outstanding > 0 && b.due_on < asOf ? daysBetween(b.due_on, asOf) : 0;
    return { ...b, outstanding_paise: outstanding, overdue_days: overdueDays, bucket: ageBucket(outstanding, overdueDays) };
  });
  const payments = many(db, 'SELECT * FROM payments WHERE flat_id = ? ORDER BY received_on DESC, id DESC', flatId);
  const deposits = many(db, 'SELECT * FROM deposits WHERE flat_id = ? ORDER BY received_on DESC, id DESC', flatId);
  const live = bills.filter((b) => b.status !== 'VOID');
  const aging = { current: 0, d1_30: 0, d31_90: 0, d90_plus: 0 };
  for (const b of bills) aging[b.bucket] = (aging[b.bucket] ?? 0) + b.outstanding_paise;
  const totals = {
    billedPaise: live.reduce((s, b) => s + b.total_paise, 0),
    paidPaise: live.reduce((s, b) => s + b.paid_paise, 0),
    outstandingPaise: bills.reduce((s, b) => s + b.outstanding_paise, 0),
    overduePaise: bills.filter((b) => b.overdue_days > 0).reduce((s, b) => s + b.outstanding_paise, 0),
    advancePaise: payments.filter((p) => p.status === 'CLEARED' && p.purpose === 'MAINTENANCE').reduce((s, p) => s + p.unallocated_paise, 0),
    depositsHeldPaise: deposits.filter((d) => d.status === 'HELD').reduce((s, d) => s + d.amount_paise, 0),
  };
  const nextDue = bills.filter((b) => b.outstanding_paise > 0).sort((a, b) => a.due_on.localeCompare(b.due_on))[0] ?? null;
  return { bills, payments, deposits, totals, aging, nextDue };
}

function setBillPaid(db, billId, paid) {
  const bill = one(db, 'SELECT total_paise FROM bills WHERE id = ?', billId);
  const status = paid <= 0 ? 'OPEN' : paid >= bill.total_paise ? 'PAID' : 'PARTIAL';
  run(db, 'UPDATE bills SET paid_paise = ?, status = ? WHERE id = ?', paid, status, billId);
}

function ageBucket(outstanding, overdueDays) {
  if (outstanding <= 0) return 'current';
  if (overdueDays <= 0) return 'current';
  if (overdueDays <= 30) return 'd1_30';
  if (overdueDays <= 90) return 'd31_90';
  return 'd90_plus';
}

export { MODES as PAYMENT_MODES };
