import { appendAudit } from '../audit.js';
import { can } from '../auth.js';
import { addDays, fyOf, istDate } from '../dates.js';
import { getMeta, many, nextCounter, one, run, setMeta, transaction } from '../db.js';
import { generateMonthlyBills, rateCardFor } from '../billing.js';
import { badge, card, field, fmtDate, fmtDateTime, fmtPeriod, form, html, inr, table, toneFor } from '../html.js';
import { HttpError, sendDownload } from '../http.js';
import { maskRecipient } from '../notify.js';
import { decideApproval, listApprovals, requestApproval } from '../approvals.js';
import { recordPayment } from '../payments.js';
import { computeTds, quarterlySummary } from '../tax.js';
import { receiptView } from './member.js';
import {
  APPROVAL_LABELS,
  attempt,
  DEPOSIT_KINDS,
  depositKindLabel,
  depositStatusLabel,
  flashRedirect,
  idParam,
  labelOf,
  maskPhone,
  PAYMENT_MODES,
  PAYMENT_STATUS,
  paiseToRupeesText,
  parseCount,
  parseRupees,
  purposeLabel,
  render,
  requireUser,
  text,
  toCsv,
  UserError,
  validDate,
} from './common.js';

/** Money pages: billing and rates, payments and receipts, deposits, approvals, vouchers with TDS, exports. */

const pad = (n) => String(n).padStart(2, '0');

const EXPENSE_CATEGORIES = {
  SECURITY: 'Security', HOUSEKEEPING: 'Housekeeping', ELECTRICITY: 'Common electricity', WATER: 'Water and tankers', LIFT: 'Lift and AMC', REPAIRS: 'Repairs and plumbing', GARDEN: 'Garden and amenities', DIESEL: 'DG and diesel', ADMIN: 'Administration', INSURANCE: 'Insurance and taxes', OTHER: 'Other expenses',
};

function expenseCategoryRows(db) {
  return many(db, 'SELECT code, label FROM expense_categories WHERE active = 1 ORDER BY label COLLATE NOCASE');
}

function categoryCode(label) {
  return String(label ?? '').trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);
}

function saveExpenseCategory(db, label, actorId) {
  const clean = text(label, 80).trim().replace(/\s+/g, ' ');
  if (clean.length < 3) throw new UserError('Enter an expense category name with at least 3 characters.');
  const code = categoryCode(clean);
  if (!code || code.length < 2) throw new UserError('Use letters or numbers for the category name.');
  const existing = one(db, 'SELECT code, label FROM expense_categories WHERE code = ? OR label = ? COLLATE NOCASE', code, clean);
  if (existing) return existing.code;
  run(db, 'INSERT INTO expense_categories (code, label, created_by, created_at) VALUES (?, ?, ?, ?)', code, clean, actorId, new Date().toISOString());
  appendAudit(db, { actorId, action: 'EXPENSE_CATEGORY_CREATED', entity: 'expense_categories', entityId: code, payload: { label: clean } });
  return code;
}

function reasonForm(r, action, submit, label, confirm) {
  return form({
    action,
    csrf: r.csrf,
    submit,
    confirm,
    body: field({ label, name: 'reason', required: true, help: 'At least 5 characters. Say why, for the approver.' }),
  });
}

function billingPage(r) {
  requireUser(r, 'admin.view');
  const { db, rules } = r.c;
  const today = istDate();
  const turnover = getMeta(db, 'turnover_paise');
  const turnoverRs = turnover ? String(Math.round(Number(turnover) / 100)) : '';
  const rates = rateCardFor(db, today);
  const runs = many(
    db,
    "SELECT period, COUNT(*) AS n, COALESCE(SUM(total_paise), 0) AS total, COALESCE(SUM(paid_paise), 0) AS paid FROM bills WHERE status != 'VOID' GROUP BY period ORDER BY period DESC LIMIT 24",
  );
  const canRun = can(r.user, 'billing.run');
  render(r, {
    title: 'Billing',
    body: html`
      <h1>Billing</h1>
      <p class="muted">Bills are raised once a month for every active flat. A flat that already has a bill for the month is skipped, so running billing twice is safe. Bills fall due on day ${rules.billing.due_day_of_month}. A grace period of ${rules.billing.grace_days} days applies, then simple interest at ${rules.billing.interest.annual_rate_pct}% a year. ${badge('Verify', 'warn')} Confirm these rules with the society's advocate or CA.</p>

      <h2>Current rates</h2>
      ${table(
        [{ label: 'Code' }, { label: 'Charge' }, { label: 'Rate', align: 'right' }, { label: 'Charged' }, { label: 'GST' }, { label: 'From' }],
        rates.map((x) => [x.code, x.label, inr(x.rate_paise), x.basis === 'SQFT' ? 'per sq ft per month' : 'per flat per month', x.gst_applicable ? 'Applies' : 'No', fmtDate(x.effective_from)]),
        { empty: 'No rates yet. Add the maintenance and sinking fund rates before running billing.' },
      )}

      ${canRun
        ? html`<h2>Add or change a rate</h2>
          <p class="muted">A new rate applies to bills raised on or after its start date. Earlier bills keep the rate they were raised with.</p>
          ${form({
            action: '/admin/billing/rates',
            csrf: r.csrf,
            submit: 'Save rate',
            body: html`
              ${field({ label: 'Short code', name: 'code', required: true, placeholder: 'MAINT', help: '2 to 12 capital letters or digits.' })}
              ${field({ label: 'Charge name', name: 'label', required: true, placeholder: 'Maintenance' })}
              ${field({ label: 'Charged per', name: 'basis', type: 'select', required: true, options: [{ value: 'FLAT', label: 'Flat, per month' }, { value: 'SQFT', label: 'Square foot, per month' }] })}
              ${field({ label: 'Rate in rupees', name: 'rate', required: true, placeholder: '2.50', help: 'For example 2.50 per square foot, or 300 per flat.' })}
              ${field({ label: 'GST applies to this charge', name: 'gst_applicable', type: 'checkbox' })}
              ${field({ label: 'Starts on', name: 'effective_from', type: 'date', required: true, value: today })}`,
          })}`
        : ''}

      <h2>Run billing</h2>
      ${canRun
        ? form({
            action: '/admin/billing/run',
            csrf: r.csrf,
            submit: 'Run billing',
            confirm: 'Create bills for every active flat for this month?',
            body: html`
              ${field({ label: 'Billing month', name: 'period', type: 'month', required: true, value: today.slice(0, 7) })}
              ${field({ label: 'Bills raised on', name: 'run_on', type: 'date', required: true, value: today })}
              ${field({
                label: 'Society turnover in rupees (optional)',
                name: 'turnover',
                placeholder: 'From the last audited accounts',
                value: turnoverRs,
                help: 'Used only for GST. GST applies above ₹20 lakh turnover. Leave blank to keep the last figure entered.',
              })}`,
          })
        : html`<p class="muted">Only the chairman, secretary or treasurer can run billing.</p>`}

      <h2>Bill runs</h2>
      ${table(
        [{ label: 'Month' }, { label: 'Bills', align: 'right' }, { label: 'Billed', align: 'right' }, { label: 'Paid', align: 'right' }, { label: 'Outstanding', align: 'right' }],
        runs.map((x) => [fmtPeriod(x.period), String(x.n), inr(x.total), inr(x.paid), inr(x.total - x.paid)]),
        { empty: 'No bills yet.' },
      )}
    `,
  });
}

function runBilling(r) {
  requireUser(r, 'billing.run');
  const { db, rules } = r.c;
  const period = text(r.fields.period, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new UserError('Choose the billing month.');
  const runOn = validDate(r.fields.run_on);
  if (!runOn) throw new UserError('Choose the date the bills are raised.');
  const enteredTurnover = String(r.fields.turnover ?? '').trim();
  const turnoverPaise = enteredTurnover ? parseRupees(enteredTurnover) : Number(getMeta(db, 'turnover_paise') ?? 0);
  if (turnoverPaise === null) throw new UserError('Enter the turnover in rupees, for example 2500000.');
  if (rateCardFor(db, runOn).length === 0) throw new UserError('Add the rates first. Billing needs at least one rate.');
  const result = attempt(() =>
    transaction(db, () => {
      if (enteredTurnover) {
        setMeta(db, 'turnover_paise', String(turnoverPaise));
        appendAudit(db, { actorId: r.user.id, action: 'TURNOVER_SET', entity: 'settings', entityId: 'turnover_paise', payload: { turnoverPaise } });
      }
      return generateMonthlyBills(db, { period, runOn, rules, turnoverPaise, actorId: r.user.id });
    }),
  );
  const interest = result.interestPosted ? ` Interest carried forward on ${result.interestPosted} bills.` : '';
  flashRedirect(
    r,
    '/admin/billing',
    'ok',
    `${fmtPeriod(period)}: ${result.created} bills created, ${result.skipped} already existed. Due ${fmtDate(result.dueOn)}.${interest}`,
  );
}

function saveRate(r) {
  requireUser(r, 'billing.run');
  const { db } = r.c;
  const code = text(r.fields.code, 12).toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{1,11}$/.test(code)) throw new UserError('Short code: 2 to 12 capital letters or digits, for example MAINT.');
  const label = text(r.fields.label, 80);
  if (label.length < 3) throw new UserError('Give the charge a name, for example Maintenance.');
  const basis = text(r.fields.basis, 10);
  if (!['FLAT', 'SQFT'].includes(basis)) throw new UserError('Choose whether the rate is per flat or per square foot.');
  const ratePaise = parseRupees(r.fields.rate);
  if (ratePaise === null) throw new UserError('Enter the rate in rupees, for example 2.50 or 300.');
  const effective = validDate(r.fields.effective_from);
  if (!effective) throw new UserError('Choose the date the rate starts.');
  const gst = r.fields.gst_applicable ? 1 : 0;
  transaction(db, () => {
    if (one(db, 'SELECT code FROM charge_rates WHERE code = ? AND effective_from = ?', code, effective)) {
      throw new UserError('A rate for this charge already starts on that date.');
    }
    run(db, 'INSERT INTO charge_rates (code, effective_from, label, basis, rate_paise, gst_applicable, active) VALUES (?, ?, ?, ?, ?, ?, 1)', code, effective, label, basis, ratePaise, gst);
    appendAudit(db, { actorId: r.user.id, action: 'RATE_SAVED', entity: 'charge_rates', entityId: code, payload: { effective, basis, ratePaise, gst: gst === 1 } });
  });
  flashRedirect(r, '/admin/billing', 'ok', `Rate saved for ${code}, from ${fmtDate(effective)}.`);
}

function paymentsPage(r) {
  requireUser(r, 'admin.view');
  const { db } = r.c;
  const flats = many(db, 'SELECT id, wing, number FROM flats WHERE active = 1 ORDER BY wing, length(number), number');
  const payments = many(db, 'SELECT p.*, f.wing, f.number FROM payments p JOIN flats f ON f.id = p.flat_id ORDER BY p.id DESC LIMIT 100');
  const waiting = new Set(many(db, "SELECT ref_id FROM approvals WHERE kind = 'PAYMENT_REVERSAL' AND status = 'PENDING'").map((x) => x.ref_id));
  const canRecord = can(r.user, 'payment.record');
  const canRequest = can(r.user, 'approval.request');

  const actionFor = (p) => {
    if (p.status !== 'CLEARED' || p.purpose !== 'MAINTENANCE') return p.purpose === 'DEPOSIT' ? html`<span class="muted">Refund on Deposits</span>` : '';
    if (waiting.has(p.id)) return badge('Reversal waiting', 'warn');
    if (!canRequest) return '';
    return html`<details class="inline-details"><summary>Request reversal</summary>
      ${reasonForm(r, `/admin/payments/${p.id}/reverse-request`, 'Send for approval', 'Why did this payment bounce or fail?', 'Send this payment for reversal approval?')}
    </details>`;
  };

  render(r, {
    title: 'Payments',
    body: html`
      <h1>Payments</h1>
      <p class="muted">Record each payment when it arrives. A receipt number is issued at once. A bounced cheque is reversed through an approval, never by deleting the payment.</p>

      ${canRecord
        ? html`<h2>Record a payment</h2>
          ${form({
            action: '/admin/payments',
            csrf: r.csrf,
            submit: 'Record payment',
            body: html`
              ${field({ label: 'Flat', name: 'flat_id', type: 'select', required: true, options: [{ value: '', label: 'Choose…' }, ...flats.map((f) => ({ value: f.id, label: `${f.wing}-${f.number}` }))] })}
              ${field({ label: 'Amount received in rupees', name: 'amount', required: true, placeholder: '1,280.00' })}
              ${field({ label: 'Mode', name: 'mode', type: 'select', required: true, value: 'UPI', options: PAYMENT_MODES.map((m) => ({ value: m, label: m })) })}
              ${field({ label: 'Reference (UTR, cheque number)', name: 'reference', placeholder: 'Optional', autocomplete: 'off' })}
              ${field({ label: 'Date received', name: 'received_on', type: 'date', required: true, value: istDate() })}
              ${field({ label: 'Towards', name: 'purpose', type: 'select', required: true, value: 'MAINTENANCE', options: [{ value: 'MAINTENANCE', label: 'Maintenance' }, { value: 'DEPOSIT', label: 'Deposit' }, { value: 'OTHER', label: 'Other charges' }] })}
              ${field({ label: 'Kind of deposit (only for deposits)', name: 'deposit_kind', type: 'select', options: [{ value: '', label: 'Not a deposit' }, ...DEPOSIT_KINDS.map((k) => ({ value: k, label: depositKindLabel(k) }))] })}
              ${field({ label: 'Notes', name: 'notes', type: 'textarea', rows: 2 })}`,
          })}`
        : ''}

      <h2>Recent payments</h2>
      ${table(
        [{ label: 'Receipt' }, { label: 'Flat' }, { label: 'Date' }, { label: 'Amount', align: 'right' }, { label: 'Mode' }, { label: 'Towards' }, { label: 'Status' }, { label: '' }],
        payments.map((p) => [
          html`<a href="/admin/payments/${p.id}/receipt">${p.receipt_no}</a>`,
          `${p.wing}-${p.number}`,
          fmtDate(p.received_on),
          inr(p.amount_paise),
          p.mode,
          purposeLabel(p.purpose),
          badge(labelOf(PAYMENT_STATUS, p.status), toneFor(p.status === 'CLEARED' ? 'CLEARED' : 'BOUNCED')),
          actionFor(p),
        ]),
        { empty: 'No payments recorded yet.' },
      )}
    `,
  });
}

function recordPaymentRoute(r) {
  requireUser(r, 'payment.record');
  const { db, rules } = r.c;
  const flatId = parseCount(r.fields.flat_id);
  const flat = flatId ? one(db, 'SELECT id FROM flats WHERE id = ? AND active = 1', flatId) : null;
  if (!flat) throw new UserError('Choose the flat.');
  const amountPaise = parseRupees(r.fields.amount);
  if (!amountPaise) throw new UserError('Enter the amount received in rupees, for example 1,280.');
  const mode = text(r.fields.mode, 10);
  if (!PAYMENT_MODES.includes(mode)) throw new UserError('Choose how the money was paid.');
  const receivedOn = validDate(r.fields.received_on);
  if (!receivedOn) throw new UserError('Enter the date the money was received.');
  if (receivedOn > istDate()) throw new UserError('The date received cannot be in the future.');
  const purpose = text(r.fields.purpose, 12);
  if (!['MAINTENANCE', 'DEPOSIT', 'OTHER'].includes(purpose)) throw new UserError('Choose what the payment is for.');
  let depositKind = 'OTHER';
  if (purpose === 'DEPOSIT') {
    depositKind = text(r.fields.deposit_kind, 40);
    if (!DEPOSIT_KINDS.includes(depositKind)) throw new UserError('Choose the kind of deposit.');
  }
  const reference = text(r.fields.reference, 60) || null;
  const notes = text(r.fields.notes, 300) || null;
  const result = attempt(() =>
    recordPayment(db, {
      flatId,
      amountPaise,
      mode,
      reference,
      receivedOn,
      purpose,
      depositKind,
      recordedBy: r.user.id,
      notes,
      fyStartMonth: rules.fy_start_month,
    }),
  );
  flashRedirect(r, `/admin/payments/${result.paymentId}/receipt`, 'ok', `Recorded ${result.receiptNo}.`);
}

function receiptRoute(r) {
  requireUser(r, 'admin.view');
  const p = one(r.c.db, 'SELECT * FROM payments WHERE id = ?', idParam(r.params.id));
  if (!p) throw new HttpError(404, 'Receipt not found');
  render(r, { title: `Receipt ${p.receipt_no}`, body: receiptView(r, p) });
}

function requestReversal(r) {
  requireUser(r, 'approval.request');
  const { db } = r.c;
  const id = idParam(r.params.id);
  const p = one(db, 'SELECT id, amount_paise FROM payments WHERE id = ?', id);
  if (!p) throw new HttpError(404, 'Payment not found');
  const reason = text(r.fields.reason, 500);
  attempt(() => requestApproval(db, { kind: 'PAYMENT_REVERSAL', refId: id, amountPaise: p.amount_paise, reason, makerId: r.user.id }));
  flashRedirect(r, '/admin/approvals', 'ok', 'Sent for approval. Another authorised officer must approve the reversal.');
}

function depositsPage(r) {
  requireUser(r, 'admin.view');
  const { db } = r.c;
  const deposits = many(db, 'SELECT d.*, f.wing, f.number FROM deposits d JOIN flats f ON f.id = d.flat_id ORDER BY d.id DESC LIMIT 300');
  const held = one(db, "SELECT COALESCE(SUM(amount_paise), 0) AS v FROM deposits WHERE status = 'HELD'").v;
  const canRequest = can(r.user, 'approval.request');
  render(r, {
    title: 'Deposits',
    body: html`
      <h1>Deposits</h1>
      <p class="muted">Deposits are held, not billed. A refund needs approval by a second officer, and the refund date is recorded when it is approved.</p>
      <section class="grid-cards">${card('Held by the society', inr(held))}</section>
      ${table(
        [{ label: 'Flat' }, { label: 'Kind' }, { label: 'Received' }, { label: 'Amount', align: 'right' }, { label: 'Status' }, { label: 'Refunded on' }, { label: '' }],
        deposits.map((d) => [
          `${d.wing}-${d.number}`,
          depositKindLabel(d.kind),
          fmtDate(d.received_on),
          inr(d.amount_paise),
          badge(depositStatusLabel(d.status), toneFor(d.status)),
          d.refunded_on ? fmtDate(d.refunded_on) : '—',
          d.status === 'HELD' && canRequest
            ? html`<details class="inline-details"><summary>Request refund</summary>
                ${reasonForm(r, `/admin/deposits/${d.id}/refund-request`, 'Send for approval', 'Why is this deposit being refunded?', 'Send this refund for approval?')}
              </details>`
            : '',
        ]),
        { empty: 'No deposits recorded.' },
      )}
    `,
  });
}

function requestRefund(r) {
  requireUser(r, 'approval.request');
  const { db } = r.c;
  const id = idParam(r.params.id);
  const d = one(db, 'SELECT id, amount_paise FROM deposits WHERE id = ?', id);
  if (!d) throw new HttpError(404, 'Deposit not found');
  const reason = text(r.fields.reason, 500);
  attempt(() => requestApproval(db, { kind: 'DEPOSIT_REFUND', refId: id, amountPaise: d.amount_paise, reason, makerId: r.user.id }));
  flashRedirect(r, '/admin/approvals', 'ok', 'Refund sent for approval.');
}

/** A short description of what an approval request would change, for the approver to read. */
function describeTarget(db, a) {
  if (a.kind === 'PAYMENT_REVERSAL') {
    const p = one(db, 'SELECT p.receipt_no, p.received_on, f.wing, f.number FROM payments p JOIN flats f ON f.id = p.flat_id WHERE p.id = ?', a.ref_id);
    return p ? `${p.receipt_no} · ${p.wing}-${p.number} · received ${fmtDate(p.received_on)}` : `Payment ${a.ref_id}`;
  }
  if (a.kind === 'DEPOSIT_REFUND') {
    const d = one(db, 'SELECT d.kind, f.wing, f.number FROM deposits d JOIN flats f ON f.id = d.flat_id WHERE d.id = ?', a.ref_id);
    return d ? `${depositKindLabel(d.kind)} · ${d.wing}-${d.number}` : `Deposit ${a.ref_id}`;
  }
  if (a.kind === 'VOUCHER_PAYMENT') {
    const v = one(db, 'SELECT voucher_no, vendor_name, description FROM vouchers WHERE id = ?', a.ref_id);
    return v ? `${v.voucher_no} · ${v.vendor_name} · ${v.description}` : `Voucher ${a.ref_id}`;
  }
  const b = one(db, 'SELECT bill_no FROM bills WHERE id = ?', a.ref_id);
  return b ? b.bill_no : `Bill ${a.ref_id}`;
}

function approvalsPage(r) {
  requireUser(r, 'admin.view');
  const { db } = r.c;
  const all = listApprovals(db, 200);
  const pending = all.filter((a) => a.status === 'PENDING');
  const decided = all.filter((a) => a.status !== 'PENDING').slice(0, 50);
  const bills = many(
    db,
    `SELECT b.id, b.bill_no, b.total_paise, b.paid_paise FROM bills b
      WHERE b.status IN ('OPEN', 'PARTIAL') ORDER BY b.id DESC LIMIT 300`,
  );
  const canDecide = can(r.user, 'approval.decide');
  const canRequest = can(r.user, 'approval.request');

  const decisionFor = (a) => {
    if (!canDecide) return html`<span class="muted">Waiting</span>`;
    if (a.maker_id === r.user.id) return html`<span class="muted">You asked for this, so another officer must decide.</span>`;
    return html`<form class="inline-form" method="post" action="/admin/approvals/${a.id}/decide">
        <input type="hidden" name="_csrf" value="${r.csrf}">
        <input name="note" aria-label="Note for the record" placeholder="Note (optional)" maxlength="300" autocomplete="off">
        <button type="submit" name="decision" value="APPROVED" data-confirm="Approve this change? It takes effect immediately.">Approve</button>
        <button type="submit" name="decision" value="REJECTED" class="secondary">Reject</button>
      </form>`;
  };

  render(r, {
    title: 'Approvals',
    body: html`
      <h1>Approvals</h1>
      <p class="muted">A second authorised officer must approve each money-control request, including vendor vouchers. The maker cannot approve their own request. Voucher approval changes its control status; it does not initiate a bank transfer or prove that funds were paid.</p>

      <h2>Waiting for a decision</h2>
      ${table(
        [{ label: 'Requested' }, { label: 'Type' }, { label: 'Item' }, { label: 'Amount', align: 'right' }, { label: 'Reason' }, { label: 'Asked by' }, { label: 'Decide' }],
        pending.map((a) => [
          fmtDateTime(a.created_at),
          labelOf(APPROVAL_LABELS, a.kind),
          describeTarget(db, a),
          a.amount_paise > 0 ? inr(a.amount_paise) : '—',
          a.reason,
          a.maker_name,
          decisionFor(a),
        ]),
        { empty: 'Nothing is waiting for approval.' },
      )}

      ${canRequest
        ? html`<h2>Ask for a bill to be cancelled or interest waived</h2>
          ${form({
            action: '/admin/approvals',
            csrf: r.csrf,
            submit: 'Send for approval',
            body: html`
              ${field({ label: 'Request', name: 'kind', type: 'select', required: true, options: [{ value: 'INTEREST_WAIVER', label: 'Waive interest on a bill' }, { value: 'BILL_VOID', label: 'Cancel a bill (only if nothing is paid)' }] })}
              ${field({ label: 'Bill', name: 'bill_id', type: 'select', required: true, options: [{ value: '', label: 'Choose…' }, ...bills.map((b) => ({ value: b.id, label: `${b.bill_no} · outstanding ${inr(b.total_paise - b.paid_paise)}` }))] })}
              ${field({ label: 'Interest to waive in rupees (waivers only)', name: 'amount', placeholder: '0.00' })}
              ${field({ label: 'Reason', name: 'reason', required: true, help: 'At least 5 characters.' })}`,
          })}`
        : ''}

      <h2>Decided</h2>
      ${table(
        [{ label: 'Type' }, { label: 'Item' }, { label: 'Result' }, { label: 'Asked by' }, { label: 'Decided by' }, { label: 'Decided' }],
        decided.map((a) => [
          labelOf(APPROVAL_LABELS, a.kind),
          describeTarget(db, a),
          badge(a.status === 'APPROVED' ? 'Approved' : 'Rejected', a.status === 'APPROVED' ? 'good' : 'muted'),
          a.maker_name,
          a.checker_name ?? '—',
          a.decided_at ? fmtDateTime(a.decided_at) : '—',
        ]),
        { empty: 'No decisions yet.' },
      )}
    `,
  });
}

async function createApproval(r) {
  requireUser(r, 'approval.request');
  const { db } = r.c;
  const kind = text(r.fields.kind, 30);
  if (!['BILL_VOID', 'INTEREST_WAIVER'].includes(kind)) throw new UserError('Choose a request type.');
  const billId = parseCount(r.fields.bill_id);
  if (!billId) throw new UserError('Choose the bill.');
  const amountPaise = kind === 'INTEREST_WAIVER' ? parseRupees(r.fields.amount) : 0;
  if (kind === 'INTEREST_WAIVER' && !amountPaise) throw new UserError('Enter the interest amount to waive, in rupees.');
  const reason = text(r.fields.reason, 500);
  attempt(() => requestApproval(db, { kind, refId: billId, amountPaise, reason, makerId: r.user.id }));
  flashRedirect(r, '/admin/approvals', 'ok', 'Sent for approval. Another authorised officer must decide it.');
}

function decideRoute(r) {
  requireUser(r, 'approval.decide');
  const { db } = r.c;
  const id = idParam(r.params.id);
  const decision = text(r.fields.decision, 10);
  if (!['APPROVED', 'REJECTED'].includes(decision)) throw new UserError('Choose approve or reject.');
  const note = text(r.fields.note, 300);
  attempt(() => decideApproval(db, { approvalId: id, checkerId: r.user.id, decision, note }));
  flashRedirect(r, '/admin/approvals', 'ok', decision === 'APPROVED' ? 'Approved and applied.' : 'Rejected. Nothing was changed.');
}

/** Financial years offered on the vouchers page: the current one and the two before it. */
function fyChoices(today, m) {
  const current = fyOf(today, m);
  const start = Number(current.slice(0, 4));
  return [0, 1, 2].map((i) => `${start - i}-${pad((start - i + 1) % 100)}`);
}

function vouchersPage(r) {
  requireUser(r, 'voucher.manage');
  const { db, rules } = r.c;
  const m = rules.fy_start_month ?? 4;
  const today = istDate();
  const requested = String(r.url.searchParams.get('fy') ?? '');
  const fy = fyChoices(today, m).includes(requested) ? requested : fyOf(today, m);
  const startYear = Number(fy.slice(0, 4));
  const fyFrom = `${startYear}-${pad(m)}-01`;
  const fyTo = addDays(`${startYear + 1}-${pad(m)}-01`, -1);
  const workOrders = many(db, `SELECT w.id,w.title,w.status,v.name AS vendor_name FROM work_orders w LEFT JOIN vendors v ON v.id=w.vendor_id WHERE w.status!='CANCELLED' ORDER BY w.id DESC LIMIT 300`);
  const registeredVendors = many(db, 'SELECT id,name,category FROM vendors WHERE active=1 ORDER BY name COLLATE NOCASE');
  const verifiedInvoices = many(db,`SELECT i.id,i.invoice_ref,i.invoice_date,i.total_paise,v.name vendor_name,
      i.total_paise-COALESCE(SUM(CASE WHEN p.status IN ('PENDING_APPROVAL','APPROVED') THEN l.allocated_paise ELSE 0 END),0) remaining_paise
    FROM vendor_invoices i JOIN vendors v ON v.id=i.vendor_id
    LEFT JOIN vendor_invoice_voucher_links l ON l.vendor_invoice_id=i.id
    LEFT JOIN vouchers p ON p.id=l.voucher_id
    WHERE i.status='VERIFIED'
    GROUP BY i.id HAVING remaining_paise>0
    ORDER BY i.invoice_date DESC,i.id DESC LIMIT 200`);
  const requestedWorkOrderRaw = String(r.url.searchParams.get('work_order_id') ?? '').trim();
  if (requestedWorkOrderRaw && !/^\d+$/.test(requestedWorkOrderRaw)) throw new UserError('Choose a valid maintenance work order.');
  const requestedWorkOrderId = requestedWorkOrderRaw ? Number(requestedWorkOrderRaw) : null;
  const requestedWorkOrder = requestedWorkOrderId ? workOrders.find(w => w.id === requestedWorkOrderId) : null;
  if (requestedWorkOrderId && !requestedWorkOrder) throw new HttpError(404, 'Maintenance work order not found or cancelled.');
  const vouchers = many(db, `SELECT v.*,l.work_order_id,w.title AS work_order_title,vi.invoice_ref AS linked_invoice_ref FROM vouchers v
    LEFT JOIN voucher_work_order_links l ON l.voucher_id=v.id LEFT JOIN work_orders w ON w.id=l.work_order_id
    LEFT JOIN vendor_invoice_voucher_links vil ON vil.voucher_id=v.id LEFT JOIN vendor_invoices vi ON vi.id=vil.vendor_invoice_id
    WHERE v.paid_on >= ? AND v.paid_on <= ? ORDER BY v.paid_on, v.id`, fyFrom, fyTo);
  const summary = quarterlySummary(vouchers.filter((v) => v.status === 'APPROVED'), fy);
  const sections = Object.keys(rules.tds.sections);
  const expenseCategories = expenseCategoryRows(db);
  const sectionLabel = (s) => (s ? `${s} · ${rules.tds.sections[s]?.label ?? ''}` : 'No TDS');

  render(r, {
    title: 'Vouchers and TDS',
    body: html`
      <h1>Vouchers and TDS</h1>
      <p class="muted">Record what the society pays vendors. TDS is worked out when you save, using the rate and threshold in config/rules.json. ${badge('Unverified', 'warn')} Those figures are not yet checked against the Income-tax Act 2025. A CA must confirm them before any return is filed.</p>

      <form method="get" action="/admin/vouchers" class="inline-form">
        <label for="f-fy">Financial year</label>
        <select id="f-fy" name="fy">${fyChoices(today, m).map((x) => html`<option value="${x}" ${x === fy ? 'selected' : ''}>${x}</option>`)}</select>
        <button type="submit" class="secondary">Show</button>
      </form>

      ${can(r.user, 'voucher.manage')
        ? html`<h2>Submit a vendor payment voucher</h2>
          <p class="muted">Every new voucher enters a pending queue. A different authorised officer must approve it before it appears in approved-spend reports. Approval does not send money or replace bank verification.</p>
          ${form({
            action: '/admin/vouchers',
            csrf: r.csrf,
            submit: 'Submit for second-officer approval',
            body: html`
              ${field({ label: 'Registered vendor (recommended)', name: 'vendor_id', type: 'select', options: [{ value: '', label: 'Not in register / one-off payee' }, ...registeredVendors.map(v => ({ value: v.id, label: v.name+' · '+v.category }))], help: 'Linking a registered vendor improves vendor history and avoids name-based matching.' })}
              ${field({ label: 'Vendor name (for unregistered payees)', name: 'vendor_name', autocomplete: 'off', help: 'Required only when you choose Not in register / one-off payee.' })}
              ${field({ label: 'Verified supplier invoice (optional)', name: 'vendor_invoice_id', type: 'select', options: [{ value: '', label: 'No verified invoice link' }, ...verifiedInvoices.map(i => ({ value: i.id, label: i.invoice_ref+' · '+i.vendor_name+' · remaining '+inr(i.remaining_paise) }))], help: 'Link a verified invoice. The voucher amount reserves part of its balance while awaiting approval; a rejected voucher releases it.' })}
              ${field({ label: 'Vendor is', name: 'payee_type', type: 'select', required: true, options: [{ value: 'INDIVIDUAL_HUF', label: 'An individual or HUF' }, { value: 'OTHER', label: 'A company, firm or other' }] })}
              ${field({ label: 'TDS section', name: 'tds_section', type: 'select', options: [{ value: '', label: 'No TDS' }, ...sections.map((s) => ({ value: s, label: sectionLabel(s) }))] })}
              ${field({ label: 'Gross amount in rupees (before TDS)', name: 'gross', required: true, placeholder: '25,000.00' })}
              ${field({ label: 'Expense category', name: 'expense_category', type: 'select', options: expenseCategories.map((x) => ({ value: x.code, label: x.label })) })}
              ${field({ label: 'Or add a new category', name: 'new_expense_category', placeholder: 'e.g. Fire safety inspection', help: 'If filled, this creates a new category and uses it for this voucher.' })}
              ${field({ label: 'Related maintenance work order (optional)', name: 'work_order_id', type: 'select', value: requestedWorkOrderId ?? '', options: [{ value: '', label: 'Not linked to a work order' }, ...workOrders.map(w => ({ value: w.id, label: `#${w.id} · ${w.title} · ${w.status}` }))], help: 'Link this voucher to the job it relates to. This does not mark the invoice as paid or approve it.' })}
              ${field({ label: 'What it was for', name: 'description', required: true })}
              ${field({ label: 'Invoice number', name: 'invoice_no', autocomplete: 'off' })}
              ${field({ label: 'Payment date entered in voucher', name: 'paid_on', type: 'date', required: true, value: today })}
              ${field({ label: 'Mode', name: 'mode', type: 'select', required: true, value: 'NEFT', options: PAYMENT_MODES.map((x) => ({ value: x, label: x })) })}`,
          })}`
        : ''}

      ${requestedWorkOrder ? html`<p class="notice">Creating a voucher linked to work order #${requestedWorkOrder.id}: <strong>${requestedWorkOrder.title}</strong>. The voucher still requires independent approval.</p>` : ''}
      <h2>Vouchers in ${fy}</h2>
      ${table(
        [{ label: 'Voucher' }, { label: 'Status' }, { label: 'Date' }, { label: 'Vendor' }, { label: 'Verified invoice' }, { label: 'Work order' }, { label: 'Section' }, { label: 'Amount', align: 'right' }, { label: 'TDS', align: 'right' }, { label: 'Net', align: 'right' }, { label: 'For' }],
        vouchers.map((v) => [
          v.voucher_no,
          badge(v.status === 'APPROVED' ? 'Approved' : v.status === 'PENDING_APPROVAL' ? 'Awaiting approval' : 'Rejected', v.status === 'APPROVED' ? 'good' : v.status === 'PENDING_APPROVAL' ? 'warn' : 'muted'),
          fmtDate(v.paid_on),
          v.vendor_name,
          v.linked_invoice_ref ?? '—',
          v.work_order_id ? html`<a href="/admin/work-orders">#${v.work_order_id} · ${v.work_order_title || 'Maintenance job'}</a>` : '—',
          v.tds_section ?? '—',
          inr(v.gross_paise),
          inr(v.tds_paise),
          inr(v.net_paise),
          v.description,
        ]),
        { empty: 'No vouchers in this year.' },
      )}

      <h2>TDS by quarter</h2>
      ${table(
        [{ label: 'Section' }, { label: 'Q1 Apr–Jun', align: 'right' }, { label: 'Q2 Jul–Sep', align: 'right' }, { label: 'Q3 Oct–Dec', align: 'right' }, { label: 'Q4 Jan–Mar', align: 'right' }, { label: 'Total', align: 'right' }],
        sections.map((s) => {
          const perQuarter = ['Q1', 'Q2', 'Q3', 'Q4'].map((q) => summary.quarters[q][s]?.tdsPaise ?? 0);
          return [s, ...perQuarter.map((x) => inr(x)), inr(perQuarter.reduce((a, b) => a + b, 0))];
        }),
        { empty: 'No TDS sections are configured.' },
      )}
      <p class="muted">Total TDS for ${fy}: ${inr(summary.totalTdsPaise)}. Return due dates are in config/rules.json and the compliance calendar.</p>
    `,
  });
}


function financePage(r) {
  requireUser(r, 'admin.view');
  const { db, rules } = r.c;
  const m = rules.fy_start_month ?? 4;
  const today = istDate();
  const requested = String(r.url.searchParams.get('fy') ?? '');
  const fy = fyChoices(today, m).includes(requested) ? requested : fyOf(today, m);
  const startYear = Number(fy.slice(0, 4));
  const from = `${startYear}-${pad(m)}-01`;
  const to = addDays(`${startYear + 1}-${pad(m)}-01`, -1);
  const budgets = many(db, 'SELECT * FROM expense_budgets WHERE financial_year = ?', fy);
  const budgetByCategory = new Map(budgets.map((b) => [b.category, b]));
  const actuals = many(db, "SELECT expense_category AS category, COALESCE(SUM(gross_paise),0) AS actual, COUNT(*) AS count FROM vouchers WHERE status = 'APPROVED' AND paid_on >= ? AND paid_on <= ? GROUP BY expense_category", from, to);
  const actualByCategory = new Map(actuals.map((a) => [a.category, a]));
  const categories = expenseCategoryRows(db);
  const categoryRows = categories.map(({ code: key, label }) => {
    const budget = budgetByCategory.get(key)?.budget_paise ?? 0;
    const actual = actualByCategory.get(key)?.actual ?? 0;
    const variance = budget - actual;
    return [label, inr(budget), inr(actual), budget ? badge(variance >= 0 ? `Under by ${inr(variance)}` : `Over by ${inr(-variance)}`, variance >= 0 ? 'good' : 'bad') : badge('Budget not set', 'warn')];
  });
  const budgetTotal = budgets.reduce((sum, b) => sum + b.budget_paise, 0);
  const actualTotal = actuals.reduce((sum, a) => sum + a.actual, 0);
  const monthly = many(db, "SELECT substr(paid_on,1,7) AS month, SUM(gross_paise) AS total, COUNT(*) AS count FROM vouchers WHERE status = 'APPROVED' AND paid_on >= ? AND paid_on <= ? GROUP BY substr(paid_on,1,7) ORDER BY month", from, to);
  const vendors = many(db, "SELECT vendor_name, SUM(gross_paise) AS total, COUNT(*) AS count FROM vouchers WHERE status = 'APPROVED' AND paid_on >= ? AND paid_on <= ? GROUP BY vendor_name COLLATE NOCASE ORDER BY total DESC LIMIT 20", from, to);
  render(r, {
    title: 'Financial transparency',
    body: html`
      <h1>Financial transparency</h1>
      <p class="muted">Budget versus actual spending, monthly trends and vendor-wise payments. Actual expenses come only from recorded vouchers (gross amount before TDS); this is not a substitute for bank reconciliation or a statutory audit.</p>
      <form method="get" action="/admin/finance" class="inline-form">
        <label for="finance-fy">Financial year</label>
        <select id="finance-fy" name="fy">${fyChoices(today, m).map((x) => html`<option value="${x}" ${x === fy ? 'selected' : ''}>${x}</option>`)}</select>
        <button type="submit" class="secondary">Show</button>
      </form>
      <section class="grid-cards" aria-label="Financial summary">
        ${card('Total budget', inr(budgetTotal), 'Configured categories')}
        ${card('Actual voucher spend', inr(actualTotal), 'Gross paid, before TDS')}
        ${card('Budget balance', inr(budgetTotal - actualTotal), budgetTotal ? (actualTotal > budgetTotal ? 'Over budget' : 'Budget remaining') : 'Set category budgets', actualTotal > budgetTotal ? 'bad' : 'good')}
        ${card('Recorded vouchers', String(actuals.reduce((sum, a) => sum + a.count, 0)), 'In selected financial year')}
      </section>
      <h2>Budget versus actual · ${fy}</h2>
      <p class="muted">Enter approved annual category budgets below. A zero or missing budget is shown as “Budget not set”, not as unlimited spending.</p>
      ${table([{label:'Expense category'},{label:'Budget',align:'right'},{label:'Actual',align:'right'},{label:'Variance'}], categoryRows, {empty:'No categories.'})}
      ${can(r.user, 'voucher.manage') ? html`<h3>Set or update a category budget</h3>
        ${form({action:'/admin/finance/budget',csrf:r.csrf,submit:'Save budget',body:html`
          ${field({label:'Category',name:'category',type:'select',required:true,options:categories.map((x)=>({value:x.code,label:x.label}))})}
          ${field({label:'Or add a new category',name:'new_category',placeholder:'e.g. Fire safety inspection',help:'A new category is added to the society master list.'})}
          ${field({label:'Approved annual budget (₹)',name:'budget',required:true,placeholder:'e.g. 120000'})}
          ${field({label:'Note / approval reference',name:'note',placeholder:'AGM date or resolution number'})}
          <input type="hidden" name="financial_year" value="${fy}">
        `})}` : ''}
      <h2>Monthly spending trend</h2>
      ${table([{label:'Month'},{label:'Vouchers',align:'right'},{label:'Gross spend',align:'right'}], monthly.map(x=>[x.month,String(x.count),inr(x.total)]), {empty:'No vouchers recorded in this financial year.'})}
      <h2>Vendor-wise spending</h2>
      ${table([{label:'Vendor'},{label:'Vouchers',align:'right'},{label:'Gross paid',align:'right'}], vendors.map(x=>[x.vendor_name,String(x.count),inr(x.total)]), {empty:'No vendor payments recorded.'})}
      <p class="muted">Important: this report includes voucher entries only. Maintenance receipts, deposits held, unpaid bills and unrecorded cash/bank transactions are not expenses and are intentionally excluded. Confirm categorisation and opening balances with the society accountant.</p>
    `,
  });
}

function saveBudget(r) {
  requireUser(r, 'voucher.manage');
  const { db, rules } = r.c;
  const categoryInput = text(r.fields.new_category, 80);
  const category = text(r.fields.category, 30);
  if (!category && !categoryInput) throw new UserError('Choose an expense category or enter a new one.');
  const amount = parseRupees(r.fields.budget);
  if (amount === null || amount < 0) throw new UserError('Enter a valid budget amount in rupees.');
  const fy = text(r.fields.financial_year, 9);
  if (!/^\d{4}-\d{2}$/.test(fy) || !fyChoices(istDate(), rules.fy_start_month ?? 4).includes(fy)) throw new UserError('Choose a valid financial year.');
  const note = text(r.fields.note, 300);
  transaction(db, () => {
    const categoryCodeValue = categoryInput ? saveExpenseCategory(db, categoryInput, r.user.id) : category;
    if (!one(db, 'SELECT code FROM expense_categories WHERE code = ? AND active = 1', categoryCodeValue)) throw new UserError('Choose an active expense category.');
    run(db, `INSERT INTO expense_budgets (financial_year, category, budget_paise, note, updated_by, updated_at)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(financial_year, category) DO UPDATE SET
      budget_paise = excluded.budget_paise, note = excluded.note, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    fy, categoryCodeValue, amount, note, r.user.id, new Date().toISOString());
    appendAudit(db, {actorId:r.user.id, action:'EXPENSE_BUDGET_UPDATED', entity:'expense_budgets', entityId:`${fy}:${categoryCodeValue}`, payload:{financialYear:fy,category:categoryCodeValue,budgetPaise:amount}});
  });
  flashRedirect(r, `/admin/finance?fy=${fy}`, 'ok', 'Budget saved.');
}

function saveVoucher(r) {
  requireUser(r, 'voucher.manage');
  const { db, rules } = r.c;
  const m = rules.fy_start_month ?? 4;
  const invoiceIdRaw = String(r.fields.vendor_invoice_id ?? '').trim();
  if (invoiceIdRaw && !/^[0-9]+$/.test(invoiceIdRaw)) throw new UserError('Choose a valid verified supplier invoice.');
  const vendorInvoiceId = invoiceIdRaw ? Number(invoiceIdRaw) : null;
  const linkedInvoice = vendorInvoiceId ? one(db, "SELECT i.*,v.name AS vendor_name FROM vendor_invoices i JOIN vendors v ON v.id=i.vendor_id WHERE i.id=? AND i.status='VERIFIED'", vendorInvoiceId) : null;
  if (vendorInvoiceId && !linkedInvoice) throw new UserError('Only an independently verified supplier invoice can be linked to a payment voucher.');
  const vendorIdRaw = String(r.fields.vendor_id ?? '').trim();
  if (vendorIdRaw && !/^[0-9]+$/.test(vendorIdRaw)) throw new UserError('Choose a valid registered vendor.');
  const selectedVendorId = vendorIdRaw ? Number(vendorIdRaw) : null;
  if (selectedVendorId && !one(db, 'SELECT id FROM vendors WHERE id=? AND active=1', selectedVendorId)) throw new UserError('Choose an active vendor from the register.');
  if (linkedInvoice && selectedVendorId && selectedVendorId !== linkedInvoice.vendor_id) throw new UserError('The selected vendor does not match the verified invoice vendor.');
  const vendorId = linkedInvoice?.vendor_id ?? selectedVendorId;
  const registeredVendor = vendorId ? one(db, linkedInvoice ? 'SELECT id,name FROM vendors WHERE id=?' : 'SELECT id,name FROM vendors WHERE id=? AND active=1', vendorId) : null;
  if (vendorId && !registeredVendor) throw new UserError('Choose an active vendor from the register.');
  const enteredVendorName = text(r.fields.vendor_name, 120);
  const vendor = registeredVendor?.name ?? enteredVendorName;
  if (vendor.length < 2) throw new UserError('Choose a registered vendor or enter the name of the unregistered payee.');
  const payeeType = text(r.fields.payee_type, 20);
  if (!['INDIVIDUAL_HUF', 'OTHER'].includes(payeeType)) throw new UserError('Choose what kind of payee this is.');
  const section = text(r.fields.tds_section, 30);
  if (section && !rules.tds.sections[section]) throw new UserError('That TDS section is not configured.');
  const gross = parseRupees(r.fields.gross);
  if (!gross) throw new UserError('Enter the amount paid in rupees.');
  const description = text(r.fields.description, 300);
  if (description.length < 3) throw new UserError('Say what the payment was for.');
  const paidOn = validDate(r.fields.paid_on);
  if (!paidOn) throw new UserError('Enter the date paid.');
  if (paidOn > istDate()) throw new UserError('The date paid cannot be in the future.');
  const mode = text(r.fields.mode, 10);
  if (!PAYMENT_MODES.includes(mode)) throw new UserError('Choose how it was paid.');
  const invoice = linkedInvoice ? linkedInvoice.invoice_ref : (text(r.fields.invoice_no, 60) || null);
  const workOrderRaw = String(r.fields.work_order_id ?? '').trim();
  if (workOrderRaw && !/^\d+$/.test(workOrderRaw)) throw new UserError('Choose a valid maintenance work order.');
  const workOrderId = workOrderRaw ? Number(workOrderRaw) : null;
  const linkedWorkOrder = workOrderId ? one(db, 'SELECT w.id,w.status,v.name AS assigned_vendor FROM work_orders w LEFT JOIN vendors v ON v.id=w.vendor_id WHERE w.id=?', workOrderId) : null;
  if (workOrderId && (!linkedWorkOrder || linkedWorkOrder.status === 'CANCELLED')) throw new UserError('Choose an existing work order that has not been cancelled.');
  if (linkedWorkOrder?.assigned_vendor && linkedWorkOrder.assigned_vendor.trim().toLowerCase() !== vendor.trim().toLowerCase()) throw new UserError('The voucher vendor must match the vendor assigned to the selected work order.');
  const selectedCategory = text(r.fields.expense_category, 30);
  const newCategory = text(r.fields.new_expense_category, 80);
  if (!selectedCategory && !newCategory) throw new UserError('Choose an expense category or enter a new one.');
  const fy = fyOf(paidOn, m);
  const startYear = Number(fy.slice(0, 4));
  const fyFrom = `${startYear}-${pad(m)}-01`;
  const fyTo = addDays(`${startYear + 1}-${pad(m)}-01`, -1);

  let voucherNo;
  transaction(db, () => {
    const expenseCategory = newCategory ? saveExpenseCategory(db, newCategory, r.user.id) : selectedCategory;
    if (linkedInvoice) {
      const remaining = one(db,`SELECT i.total_paise-COALESCE(SUM(CASE WHEN v.status IN ('PENDING_APPROVAL','APPROVED') THEN l.allocated_paise ELSE 0 END),0) AS remaining_paise
        FROM vendor_invoices i LEFT JOIN vendor_invoice_voucher_links l ON l.vendor_invoice_id=i.id
        LEFT JOIN vouchers v ON v.id=l.voucher_id WHERE i.id=? AND i.status='VERIFIED' GROUP BY i.id`,vendorInvoiceId);
      if (!remaining || gross > remaining.remaining_paise) throw new UserError('This voucher amount exceeds the remaining balance of the verified invoice. Check pending and approved voucher allocations.');
    }
    if (!one(db, 'SELECT code FROM expense_categories WHERE code = ? AND active = 1', expenseCategory)) throw new UserError('Choose an active expense category.');
    let tds = { tdsPaise: 0, netPaise: gross, reason: 'No TDS section chosen' };
    if (section) {
      // Earlier payments to the same vendor in the same section and year count towards the thresholds.
      const prior = (vendorId
        ? many(db, "SELECT gross_paise FROM vouchers WHERE tds_section = ? AND (vendor_id = ? OR (vendor_id IS NULL AND vendor_name = ? COLLATE NOCASE)) AND paid_on >= ? AND paid_on <= ? AND status IN ('APPROVED','PENDING_APPROVAL')", section, vendorId, vendor, fyFrom, fyTo)
        : many(db, "SELECT gross_paise FROM vouchers WHERE tds_section = ? AND vendor_id IS NULL AND vendor_name = ? COLLATE NOCASE AND paid_on >= ? AND paid_on <= ? AND status IN ('APPROVED','PENDING_APPROVAL')", section, vendor, fyFrom, fyTo)
      ).reduce((sum, v) => sum + v.gross_paise, 0);
      tds = computeTds({ section, grossPaise: gross, payeeType, cumulativeBeforePaise: prior, tdsRules: rules.tds });
    }
    const seq = nextCounter(db, `VCH:${fy}`);
    voucherNo = `VCH/${fy}/${String(seq).padStart(4, '0')}`;
    const { lastId } = run(
      db,
      `INSERT INTO vouchers (voucher_no, vendor_name, vendor_id, payee_type, tds_section, gross_paise, tds_paise, net_paise, description, invoice_no, paid_on, mode, expense_category, status, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_APPROVAL', ?, ?)`,
      voucherNo,
      vendor,
      vendorId,
      payeeType,
      section || null,
      gross,
      tds.tdsPaise,
      gross - tds.tdsPaise,
      description,
      invoice,
      paidOn,
      mode,
      expenseCategory,
      r.user.id,
      new Date().toISOString(),
    );
    if (workOrderId) run(db, 'INSERT INTO voucher_work_order_links (voucher_id,work_order_id,linked_by,created_at) VALUES (?,?,?,?)', lastId, workOrderId, r.user.id, new Date().toISOString());
    if (vendorInvoiceId) {
      run(db,'INSERT INTO vendor_invoice_voucher_links(vendor_invoice_id,voucher_id,allocated_paise,created_by,created_at) VALUES(?,?,?,?,?)',vendorInvoiceId,lastId,gross,r.user.id,new Date().toISOString());
      appendAudit(db,{actorId:r.user.id,action:'VERIFIED_INVOICE_LINKED_TO_VOUCHER',entity:'vendor_invoice_voucher_links',entityId:lastId,payload:{vendorInvoiceId,voucherId:lastId,allocatedPaise:gross}});
    }
    requestApproval(db, { kind: 'VOUCHER_PAYMENT', refId: lastId, amountPaise: gross, reason: `Voucher ${voucherNo}: ${description}`, makerId: r.user.id });
    appendAudit(db, {
      actorId: r.user.id,
      action: 'VOUCHER_SUBMITTED_FOR_APPROVAL',
      entity: 'vouchers',
      entityId: lastId,
      payload: { voucherNo, vendorId, vendorInvoiceId, section: section || null, grossPaise: gross, tdsPaise: tds.tdsPaise, workOrderId },
    });
  });
  flashRedirect(r, `/admin/vouchers?fy=${fy}`, 'ok', `Submitted ${voucherNo} for approval. A different authorised officer must review it.`);
}


/**
 * Collection performance command centre. Read-only operational MIS:
 * bill issuance, cleared maintenance receipts and unpaid-bill ageing retain
 * their own definitions; receipts are not allocated to bill cohorts here.
 */
function collectionPerformancePage(r) {
  requireUser(r, 'export.view');
  const { db, rules } = r.c;
  const period = monthlyMisPeriod(r);
  const today = istDate();
  const billed = one(db, "SELECT COALESCE(SUM(total_paise),0) AS v, COUNT(*) AS n FROM bills WHERE status <> 'VOID' AND issued_on >= ? AND issued_on <= ?", period.from, period.to);
  const receipts = one(db, "SELECT COALESCE(SUM(amount_paise),0) AS v, COUNT(*) AS n FROM payments WHERE status='CLEARED' AND purpose='MAINTENANCE' AND received_on >= ? AND received_on <= ?", period.from, period.to);
  const open = one(db, "SELECT COALESCE(SUM(total_paise-paid_paise),0) AS v, COUNT(*) AS n FROM bills WHERE status IN ('OPEN','PARTIAL')");
  const overdue = one(db, "SELECT COALESCE(SUM(total_paise-paid_paise),0) AS v, COUNT(*) AS n FROM bills WHERE status IN ('OPEN','PARTIAL') AND due_on < ?", today);
  const ageing = many(db, [
    "SELECT CASE WHEN julianday(?) - julianday(due_on) <= 30 THEN '1–30 days'",
    "WHEN julianday(?) - julianday(due_on) <= 60 THEN '31–60 days'",
    "WHEN julianday(?) - julianday(due_on) <= 90 THEN '61–90 days' ELSE 'Over 90 days' END AS bucket,",
    "CASE WHEN julianday(?) - julianday(due_on) <= 30 THEN 1 WHEN julianday(?) - julianday(due_on) <= 60 THEN 2",
    "WHEN julianday(?) - julianday(due_on) <= 90 THEN 3 ELSE 4 END AS sort_order,",
    "SUM(total_paise-paid_paise) AS balance, COUNT(*) AS bills FROM bills",
    "WHERE status IN ('OPEN','PARTIAL') AND due_on < ? GROUP BY bucket, sort_order ORDER BY sort_order"
  ].join(' '), today, today, today, today, today, today, today);
  const wings = many(db, [
    "SELECT f.wing, COUNT(DISTINCT f.id) AS flats,",
    "COALESCE(SUM(CASE WHEN b.status <> 'VOID' THEN b.total_paise ELSE 0 END),0) AS billed,",
    "COALESCE(SUM(CASE WHEN b.status IN ('OPEN','PARTIAL') THEN b.total_paise-b.paid_paise ELSE 0 END),0) AS outstanding,",
    "COALESCE(SUM(CASE WHEN b.status IN ('OPEN','PARTIAL') AND b.due_on < ? THEN b.total_paise-b.paid_paise ELSE 0 END),0) AS overdue",
    "FROM flats f LEFT JOIN bills b ON b.flat_id=f.id WHERE f.active=1 GROUP BY f.wing ORDER BY f.wing"
  ].join(' '), today);
  const trend = many(db, [
    "SELECT month, SUM(billed) AS billed, SUM(receipts) AS receipts FROM (",
    "SELECT substr(issued_on,1,7) AS month, total_paise AS billed, 0 AS receipts FROM bills",
    "WHERE status <> 'VOID' AND issued_on >= ? AND issued_on <= ? UNION ALL",
    "SELECT substr(received_on,1,7), 0, amount_paise FROM payments",
    "WHERE status='CLEARED' AND purpose='MAINTENANCE' AND received_on >= ? AND received_on <= ?",
    ") activity GROUP BY month ORDER BY month"
  ].join(' '), period.from, period.to, period.from, period.to);
  const maximum = Math.max(1, ...trend.flatMap((x) => [x.billed, x.receipts]));
  const barHeight = (value) => Math.max(3, Math.min(100, maximum > 0 ? (value / maximum) * 100 : 3));
  const ratio = billed.v > 0 ? Math.round((receipts.v / billed.v) * 100) : null;
  render(r, {
    title: 'Collection performance',
    body: html`
      <h1>Collection performance</h1>
      <p class="muted">A practical view of billing activity, cleared maintenance receipts and unpaid-bill ageing. Every measure keeps its source date and definition.</p>
      <form method="get" action="/admin/collection-performance" class="filter-form">
        <label for="collection-fy">Financial year</label>
        <select id="collection-fy" name="fy">
          ${period.years.map((year) => html`<option value="${year}" ${year === period.fy ? 'selected' : ''}>${year}</option>`)}
        </select>
        <button type="submit">Apply</button>
      </form>
      <p class="muted">Selected period: ${period.from} to ${period.to} · Position date: ${fmtDate(today)}</p>
      <section class="grid-cards" aria-label="Collection performance key figures">
        ${card('Bills raised', inr(billed.v), `${billed.n} non-void bills · issued in selected FY`)}
        ${card('Maintenance receipts', inr(receipts.v), `${receipts.n} cleared receipts · received in selected FY`, 'good')}
        ${card('Outstanding bills', inr(open.v), `${open.n} open or part-paid bills`, open.v > 0 ? 'warn' : 'good')}
        ${card('Overdue balance', inr(overdue.v), `${overdue.n} bills past due date`, overdue.v > 0 ? 'bad' : 'good')}
      </section>
      <section class="panel cb-chart-panel">
        <div class="cb-chart-heading"><div><p class="eyebrow">FINANCIAL YEAR · MONTHLY ACTIVITY</p><h2>Billing and cash received</h2><p class="muted">Monthly bill issue totals compared with maintenance receipts cleared in the same month.</p></div></div>
        <div class="cb-chart-legend"><span><i class="cb-dot cb-dot-billed"></i>Bills issued</span><span><i class="cb-dot cb-dot-collected"></i>Receipts cleared</span></div>
        ${trend.length ? html`<div class="cb-trend-chart" role="img" aria-label="Monthly bills issued and maintenance receipts cleared">
          ${trend.map((item) => html`<div class="cb-trend-month"><div class="cb-trend-bars">
            <div class="cb-trend-bar cb-bar-billed" style="height:${barHeight(item.billed)}%" title="Bills issued: ${inr(item.billed)}"><span>${inr(item.billed)}</span></div>
            <div class="cb-trend-bar cb-bar-collected" style="height:${barHeight(item.receipts)}%" title="Receipts cleared: ${inr(item.receipts)}"><span>${inr(item.receipts)}</span></div>
          </div><strong>${item.month}</strong></div>`)}
        </div>` : html`<p class="muted">No bill or maintenance receipt activity in this financial year.</p>`}
        <p class="cb-chart-footnote">${ratio === null ? 'The receipt-to-billing ratio is unavailable because no bills were issued.' : `The same-period receipts-to-bills activity ratio is ${ratio}%.`} This is not a cohort collection rate: receipts are not matched to the month in which each bill was raised.</p>
      </section>
      <h2>Overdue ageing · current position</h2>
      <p class="muted">Unpaid balance is grouped by days past each bill's due date. Not-yet-due bills are excluded.</p>
      ${table([{label:'Ageing bucket'},{label:'Bills',align:'right'},{label:'Unpaid balance',align:'right'}],
        ageing.map((x) => [x.bucket, String(x.bills), inr(x.balance)]),
        {empty:'No overdue bill balances are recorded.'})}
      <h2>Wing-wise receivables</h2>
      ${table([{label:'Wing'},{label:'Active flats',align:'right'},{label:'Bills raised · selected FY',align:'right'},{label:'Outstanding now',align:'right'},{label:'Overdue now',align:'right'}],
        wings.map((x) => [x.wing, String(x.flats), inr(x.billed), inr(x.outstanding), inr(x.overdue)]),
        {empty:'No active flats are recorded.'})}
      <p class="notice">Control note: the selected financial year applies to bills raised and receipts received. Outstanding and overdue balances are the current position across all open bills, not restricted to that financial year. Cleared receipts are not proof of bank reconciliation. This report is an operational MIS, not a member ledger, balance sheet or audit opinion.</p>
      <p><a href="/admin/monthly-mis">Open full monthly MIS</a> · <a href="/admin/exports/bills">Download bill register CSV</a> · <a href="/admin/exports/payments">Download receipt register CSV</a></p>
    `,
  });
}

/** Read-only monthly activity totals. Each measure keeps its own source date and meaning. */
function monthlyMisFinancialYears(db, fyStartMonth) {
  const dates = many(db, `
    SELECT issued_on AS activity_date FROM bills WHERE status <> 'VOID' AND issued_on IS NOT NULL
    UNION
    SELECT received_on AS activity_date FROM payments WHERE status = 'CLEARED' AND received_on IS NOT NULL
    UNION
    SELECT paid_on AS activity_date FROM vouchers WHERE status = 'APPROVED' AND paid_on IS NOT NULL
  `);
  return [...new Set([fyOf(istDate(), fyStartMonth), ...dates
    .filter((x) => /^\\d{4}-\\d{2}-\\d{2}$/.test(x.activity_date ?? ''))
    .map((x) => fyOf(x.activity_date, fyStartMonth))])]
    .sort((a, b) => Number(b.slice(0, 4)) - Number(a.slice(0, 4)));
}

function monthlyMisPeriod(r) {
  const fyStartMonth = r.c.rules.fy_start_month ?? 4;
  const years = monthlyMisFinancialYears(r.c.db, fyStartMonth);
  const requested = String(r.url.searchParams.get('fy') ?? '');
  const fy = years.includes(requested) ? requested : years[0];
  const startYear = Number(fy.slice(0, 4));
  return {
    fy,
    years,
    from: `${fy.slice(0, 4)}-${pad(fyStartMonth)}-01`,
    to: addDays(`${startYear + 1}-${pad(fyStartMonth)}-01`, -1),
  };
}

function monthlyMisData(db, from, to) {
  return many(db, `
    SELECT month,
           SUM(billed) AS billed,
           SUM(maintenance_receipts) AS maintenance_receipts,
           SUM(deposit_receipts) AS deposit_receipts,
           SUM(other_receipts) AS other_receipts,
           SUM(expenses) AS expenses,
           SUM(bill_count) AS bill_count,
           SUM(maintenance_receipt_count) AS maintenance_receipt_count,
           SUM(deposit_receipt_count) AS deposit_receipt_count,
           SUM(other_receipt_count) AS other_receipt_count,
           SUM(voucher_count) AS voucher_count
      FROM (
        SELECT substr(issued_on, 1, 7) AS month, total_paise AS billed,
               0 AS maintenance_receipts, 0 AS deposit_receipts, 0 AS other_receipts, 0 AS expenses,
               1 AS bill_count, 0 AS maintenance_receipt_count, 0 AS deposit_receipt_count,
               0 AS other_receipt_count, 0 AS voucher_count
          FROM bills WHERE status <> 'VOID' AND issued_on >= ? AND issued_on <= ?
        UNION ALL
        SELECT substr(received_on, 1, 7), 0,
               CASE WHEN purpose = 'MAINTENANCE' THEN amount_paise ELSE 0 END,
               CASE WHEN purpose = 'DEPOSIT' THEN amount_paise ELSE 0 END,
               CASE WHEN purpose = 'OTHER' THEN amount_paise ELSE 0 END,
               0, 0,
               CASE WHEN purpose = 'MAINTENANCE' THEN 1 ELSE 0 END,
               CASE WHEN purpose = 'DEPOSIT' THEN 1 ELSE 0 END,
               CASE WHEN purpose = 'OTHER' THEN 1 ELSE 0 END,
               0
          FROM payments WHERE status = 'CLEARED' AND received_on >= ? AND received_on <= ?
        UNION ALL
        SELECT substr(paid_on, 1, 7), 0, 0, 0, 0, gross_paise, 0, 0, 0, 0, 1
          FROM vouchers WHERE status = 'APPROVED' AND paid_on >= ? AND paid_on <= ?
      ) activity
     GROUP BY month ORDER BY month
  `, from, to, from, to, from, to);
}

function monthlyMisPage(r) {
  requireUser(r, 'export.view');
  const period = monthlyMisPeriod(r);
  const rows = monthlyMisData(r.c.db, period.from, period.to);
  const totals = rows.reduce((sum, row) => ({
    billed: sum.billed + row.billed,
    maintenance: sum.maintenance + row.maintenance_receipts,
    deposits: sum.deposits + row.deposit_receipts,
    other: sum.other + row.other_receipts,
    spend: sum.spend + row.expenses,
    bills: sum.bills + row.bill_count,
    receipts: sum.receipts + row.maintenance_receipt_count + row.deposit_receipt_count + row.other_receipt_count,
    vouchers: sum.vouchers + row.voucher_count,
  }), { billed: 0, maintenance: 0, deposits: 0, other: 0, spend: 0, bills: 0, receipts: 0, vouchers: 0 });
  render(r, {
    title: 'Monthly MIS',
    body: html`
      <h1>Monthly MIS</h1>
      <p class="muted">A source-based monthly activity view for bills raised, cleared receipts and approved vendor vouchers. Values are grouped by each source record's own date.</p>
      <form method="get" action="/admin/monthly-mis" class="filter-form">
        <label for="mis-fy">Financial year</label>
        <select id="mis-fy" name="fy">
          ${period.years.map((year) => html`<option value="${year}" ${year === period.fy ? 'selected' : ''}>${year}</option>`)}
        </select>
        <button type="submit">Apply</button>
      </form>
      <p class="muted">Showing ${period.from} to ${period.to} · ${period.fy}</p>
      <p><a class="button secondary" href="/admin/exports/monthly_mis?fy=${encodeURIComponent(period.fy)}">Download this financial year's CSV ↗</a></p>
      <section class="grid-cards" aria-label="Monthly MIS totals">
        ${card('Bills raised', inr(totals.billed), `${totals.bills} non-void bills · issued date`)}
        ${card('Maintenance receipts', inr(totals.maintenance), 'Cleared payments · received date')}
        ${card('Deposit receipts', inr(totals.deposits), 'Shown separately from maintenance')}
        ${card('Other receipts', inr(totals.other), 'Cleared payments · received date')}
        ${card('Approved vendor vouchers', inr(totals.spend), `${totals.vouchers} vouchers · gross before TDS`)}
      </section>
      <h2>Month-by-month activity</h2>
      ${table([
        {label:'Month'}, {label:'Bills raised',align:'right'}, {label:'Maintenance receipts',align:'right'},
        {label:'Deposit receipts',align:'right'}, {label:'Other receipts',align:'right'},
        {label:'Approved voucher spend',align:'right'}, {label:'Bills',align:'right'},
        {label:'Receipts',align:'right'}, {label:'Vouchers',align:'right'}
      ], rows.map((row) => [
        row.month, inr(row.billed), inr(row.maintenance_receipts), inr(row.deposit_receipts),
        inr(row.other_receipts), inr(row.expenses), String(row.bill_count),
        String(row.maintenance_receipt_count + row.deposit_receipt_count + row.other_receipt_count),
        String(row.voucher_count)
      ]), {empty:'No bill, receipt or approved voucher activity has been recorded for this financial year.'})}
      <p class="notice">Interpretation limits: bills raised are not collections; cleared receipts are not a bank reconciliation; deposit receipts are not maintenance income; approved voucher gross amounts are not independently confirmed bank outflows. This MIS excludes unpaid bills, unrecorded transactions, deposit refunds/adjustments, bank fees, interest and other ledger adjustments. It is an operational summary, not a balance sheet, income-and-expenditure statement or audit opinion.</p>
      <p><a href="/admin/exports">Back to all exports</a></p>
    `,
  });
}

/** CSV exports. Contacts are masked. Amounts are rupees with two decimals for spreadsheets. */
const EXPORTS = {
  payments: {
    label: 'Payments and receipts',
    headers: ['Receipt', 'Flat', 'Received on', 'Amount (Rs)', 'Mode', 'Reference', 'Towards', 'Status'],
    rows: (db) =>
      many(db, 'SELECT p.receipt_no, f.wing, f.number, p.received_on, p.amount_paise, p.mode, p.reference, p.purpose, p.status FROM payments p JOIN flats f ON f.id = p.flat_id ORDER BY p.id').map((p) => [
        p.receipt_no,
        `${p.wing}-${p.number}`,
        p.received_on,
        paiseToRupeesText(p.amount_paise),
        p.mode,
        p.reference ?? '',
        p.purpose,
        p.status,
      ]),
  },
  bills: {
    label: 'Bills',
    headers: ['Bill', 'Flat', 'Period', 'Issued on', 'Due on', 'Charges (Rs)', 'GST (Rs)', 'Interest (Rs)', 'Total (Rs)', 'Paid (Rs)', 'Outstanding (Rs)', 'Status'],
    rows: (db) =>
      many(db, 'SELECT b.*, f.wing, f.number FROM bills b JOIN flats f ON f.id = b.flat_id ORDER BY b.id').map((b) => [
        b.bill_no,
        `${b.wing}-${b.number}`,
        b.period,
        b.issued_on,
        b.due_on,
        paiseToRupeesText(b.charges_paise),
        paiseToRupeesText(b.gst_paise),
        paiseToRupeesText(b.interest_paise),
        paiseToRupeesText(b.total_paise),
        paiseToRupeesText(b.paid_paise),
        paiseToRupeesText(b.status === 'VOID' ? 0 : b.total_paise - b.paid_paise),
        b.status,
      ]),
  },
  deposits: {
    label: 'Deposits',
    headers: ['Flat', 'Kind', 'Received on', 'Amount (Rs)', 'Status', 'Refunded on'],
    rows: (db) =>
      many(db, 'SELECT d.*, f.wing, f.number FROM deposits d JOIN flats f ON f.id = d.flat_id ORDER BY d.id').map((d) => [
        `${d.wing}-${d.number}`,
        d.kind,
        d.received_on,
        paiseToRupeesText(d.amount_paise),
        d.status,
        d.refunded_on ?? '',
      ]),
  },
  flats: {
    label: 'Flats register',
    headers: ['Wing', 'Flat', 'Floor', 'Carpet area (sq ft)', 'Occupancy', 'Share numbers from', 'Share numbers to', 'Share certificate', 'Nominee', 'Active'],
    rows: (db) =>
      many(db, 'SELECT * FROM flats ORDER BY wing, length(number), number').map((f) => [
        f.wing,
        f.number,
        f.floor ?? '',
        f.carpet_sqft,
        f.occupancy,
        f.share_from ?? '',
        f.share_to ?? '',
        f.share_cert_no ?? '',
        f.nominee_name ?? '',
        f.active ? 'Yes' : 'No',
      ]),
  },
  members: {
    label: 'Members and logins (contacts masked)',
    headers: ['Name', 'Role', 'Relation', 'Flat', 'Contact', 'Active'],
    rows: (db) =>
      many(db, 'SELECT u.*, f.wing, f.number FROM users u LEFT JOIN flats f ON f.id = u.flat_id ORDER BY u.role, u.name').map((u) => [
        u.name,
        u.role,
        u.relation ?? '',
        u.wing ? `${u.wing}-${u.number}` : '',
        u.phone ? maskPhone(u.phone) : u.email ? maskRecipient(u.email) : '',
        u.active ? 'Yes' : 'No',
      ]),
  },
  vouchers: {
    label: 'Vouchers and TDS',
    headers: ['Voucher', 'Status', 'Date', 'Vendor', 'Work order', 'Payee type', 'TDS section', 'Amount (Rs)', 'TDS (Rs)', 'Net (Rs)', 'Mode', 'Invoice', 'For'],
    rows: (db) =>
      many(db, 'SELECT v.*, l.work_order_id FROM vouchers v LEFT JOIN voucher_work_order_links l ON l.voucher_id=v.id ORDER BY v.id').map((v) => [
        v.voucher_no,
        v.status,
        v.paid_on,
        v.vendor_name,
        v.work_order_id ?? '',
        v.payee_type,
        v.tds_section ?? '',
        paiseToRupeesText(v.gross_paise),
        paiseToRupeesText(v.tds_paise),
        paiseToRupeesText(v.net_paise),
        v.mode,
        v.invoice_no ?? '',
        v.description,
      ]),
  },
  audit_observations: {
    label: 'Audit observations and remediation register',
    headers: ['Reference', 'Title', 'Severity', 'Area', 'Finding', 'Source reference', 'Owner', 'Due date', 'Status', 'Management response', 'Corrective action', 'Evidence reference', 'Raised by', 'Raised on', 'Verified by', 'Verified on', 'Closure note'],
    rows: (db) => many(db, `
      SELECT o.*, creator.name AS creator_name, owner.name AS owner_name, verifier.name AS verifier_name
        FROM audit_observations o
        JOIN users creator ON creator.id = o.created_by
        LEFT JOIN users owner ON owner.id = o.owner_user_id
        LEFT JOIN users verifier ON verifier.id = o.verified_by
       ORDER BY o.id
    `).map((o) => [
      o.reference_no, o.title, o.severity, o.area, o.finding, o.source_reference ?? '',
      o.owner_name ?? '', o.due_on ?? '', o.status, o.management_response ?? '',
      o.corrective_action ?? '', o.evidence_reference ?? '', o.creator_name, o.created_at,
      o.verifier_name ?? '', o.verified_at ?? '', o.closure_note ?? '',
    ]),
  },
  monthly_mis: {
    label: 'Monthly MIS · bills, receipts and vendor spend',
    headers: [
      'Month', 'Bills raised (Rs)', 'Maintenance receipts (Rs)', 'Deposit receipts (Rs)',
      'Other receipts (Rs)', 'Approved vendor vouchers (Rs)', 'Bills raised (count)',
      'Maintenance receipts (count)', 'Deposit receipts (count)', 'Other receipts (count)',
      'Approved vouchers (count)',
    ],
    rows: (db, r) => { const period = monthlyMisPeriod(r); return monthlyMisData(db, period.from, period.to).map((x) => [
      x.month,
      paiseToRupeesText(x.billed),
      paiseToRupeesText(x.maintenance_receipts),
      paiseToRupeesText(x.deposit_receipts),
      paiseToRupeesText(x.other_receipts),
      paiseToRupeesText(x.expenses),
      x.bill_count,
      x.maintenance_receipt_count,
      x.deposit_receipt_count,
      x.other_receipt_count,
      x.voucher_count,
    ]); },
  }
};

function exportsPage(r) {
  requireUser(r, 'export.view');
  render(r, {
    title: 'Exports',
    body: html`
      <h1>Exports</h1>
      <p><a href="/admin/monthly-mis">Open monthly MIS dashboard ↗</a></p>
      <p class="muted">Spreadsheet files (CSV) for the auditor, the CA and the bank reconciliation. Each download is recorded in the audit log.</p>
      <ul class="checklist">
        ${Object.entries(EXPORTS).map(([key, x]) => html`<li><a href="/admin/exports/${key}">${x.label}</a></li>`)}
      </ul>`,
  });
}

function exportCsv(r) {
  requireUser(r, 'export.view');
  const { db } = r.c;
  const spec = Object.hasOwn(EXPORTS, r.params.name) ? EXPORTS[r.params.name] : null;
  if (!spec) throw new HttpError(404, 'Export not found');
  const rows = spec.rows(db, r);
  appendAudit(db, { actorId: r.user.id, action: 'EXPORT', entity: 'exports', entityId: r.params.name, payload: { rows: rows.length } });
  // A byte-order mark lets spreadsheet programs read rupee signs and names correctly.
  const csv = `\uFEFF${toCsv(spec.headers, rows)}`;
  sendDownload(r.res, { buffer: Buffer.from(csv, 'utf8'), contentType: 'text/csv; charset=utf-8', filename: `${r.params.name}-${istDate()}.csv` });
}

export function adminMoneyRoutes(router) {
  router
    .get('/admin/billing', billingPage)
    .post('/admin/billing/run', runBilling, { back: '/admin/billing' })
    .post('/admin/billing/rates', saveRate, { back: '/admin/billing' })
    .get('/admin/payments', paymentsPage)
    .post('/admin/payments', recordPaymentRoute, { back: '/admin/payments' })
    .get('/admin/payments/:id/receipt', receiptRoute)
    .post('/admin/payments/:id/reverse-request', requestReversal, { back: '/admin/payments' })
    .get('/admin/deposits', depositsPage)
    .post('/admin/deposits/:id/refund-request', requestRefund, { back: '/admin/deposits' })
    .get('/admin/approvals', approvalsPage)
    .post('/admin/approvals', createApproval, { back: '/admin/approvals' })
    .post('/admin/approvals/:id/decide', decideRoute, { back: '/admin/approvals' })
    .get('/admin/vouchers', vouchersPage)
    .post('/admin/vouchers', saveVoucher, { back: '/admin/vouchers' })
    .get('/admin/finance', financePage)
    .get('/admin/monthly-mis', monthlyMisPage)
    .get('/admin/collection-performance', collectionPerformancePage)
    .post('/admin/finance/budget', saveBudget, { back: '/admin/finance' })
    .get('/admin/exports', exportsPage)
    .get('/admin/exports/:name', exportCsv);
}
