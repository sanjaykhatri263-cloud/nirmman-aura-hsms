import { appendAudit } from './audit.js';
import { addDays, daysBetween, endOfPeriod, fyOf } from './dates.js';
import { many, one, run, transaction } from './db.js';
import { percentOf } from './money.js';
import { allocateCredits } from './payments.js';

/**
 * Monthly billing engine. Pure functions (computeGst, accrueSimpleInterest, buildChargeLines)
 * hold the legal logic and are unit-tested. generateMonthlyBills() writes the results.
 */

/**
 * GST on RWA-type maintenance charges, per the rule set in config/rules.json.
 * Exemption: a member's monthly contribution up to the limit is exempt. Above the limit, the
 * configured treatment decides what is taxable. GST applies only when turnover is above the
 * registration threshold. The default follows CBIC Circular 109/28/2019-GST. This is contested.
 * @param {{ servicePaise: number, turnoverPaise: number, gstRules: object }} args
 * @returns {{ taxablePaise: number, gstPaise: number, cgstPaise: number, sgstPaise: number, basis: string }}
 */
export function computeGst({ servicePaise, turnoverPaise, gstRules }) {
  const none = { taxablePaise: 0, gstPaise: 0, cgstPaise: 0, sgstPaise: 0, basis: 'NOT_TAXABLE' };
  if (!gstRules.enabled || turnoverPaise <= gstRules.registration_threshold_paise) return none;
  const limit = gstRules.member_exemption_limit_paise;
  if (servicePaise <= limit) return { ...none, basis: 'WITHIN_EXEMPTION_LIMIT' };
  const taxablePaise = gstRules.treatment === 'MADRAS_HC_EXCESS_ONLY' ? servicePaise - limit : servicePaise;
  const gstPaise = percentOf(taxablePaise, gstRules.rate_pct);
  const cgstPaise = percentOf(taxablePaise, gstRules.cgst_pct);
  return { taxablePaise, gstPaise, cgstPaise, sgstPaise: gstPaise - cgstPaise, basis: gstRules.treatment };
}

/**
 * Simple (not compounded) interest on a base amount between two calendar dates. The base falls
 * by each payment on or after fromOn. A payment on day d stops interest from day d.
 * Interest = base x days x rate / (100 x 365), rounded once at the end.
 * @param {{ baseOutstanding: number, fromOn: string, toOn: string, ratePct: number, payments?: { on: string, paise: number }[] }} args
 * @returns {number} interest in paise
 */
export function accrueSimpleInterest({ baseOutstanding, fromOn, toOn, ratePct, payments = [] }) {
  if (toOn <= fromOn || baseOutstanding <= 0 || ratePct <= 0) return 0;
  const events = payments.filter((p) => p.on > fromOn && p.on < toOn).sort((a, b) => a.on.localeCompare(b.on));
  let outstanding = baseOutstanding;
  let cursor = fromOn;
  let weighted = 0;
  for (const event of events) {
    weighted += outstanding * daysBetween(cursor, event.on);
    outstanding = Math.max(0, outstanding - event.paise);
    cursor = event.on;
  }
  weighted += outstanding * daysBetween(cursor, toOn);
  return Math.round((weighted * ratePct) / (100 * 365));
}

/**
 * Turns a flat and the rate card into bill lines, plus the GST that applies.
 * @param {{ flat: object, rateCard: object[], rules: object, turnoverPaise: number }} args
 * @returns {{ lines: object[], chargesPaise: number, gst: object }}
 */
export function buildChargeLines({ flat, rateCard, rules, turnoverPaise }) {
  const lines = [];
  for (const rate of rateCard) {
    if (rate.basis === 'SQFT' && !(Number(flat.carpet_sqft) > 0)) {
      throw new Error(`Flat ${flat.wing}-${flat.number} has no carpet area, so the ${rate.code} charge cannot be worked out. Enter the carpet area on the flat's page, then run billing again.`);
    }
    const amount = rate.basis === 'SQFT' ? Math.round(flat.carpet_sqft * rate.rate_paise) : rate.rate_paise;
    if (amount > 0) lines.push({ code: rate.code, label: rate.label, amount, gstApplicable: Boolean(rate.gst_applicable) });
  }
  const nonOccupancy = rules.billing.non_occupancy_charge;
  if (flat.occupancy === 'VACANT' && nonOccupancy?.rate_pct != null) {
    const maintenance = lines.filter((l) => l.code === 'MAINT').reduce((s, l) => s + l.amount, 0);
    const amount = percentOf(maintenance, nonOccupancy.rate_pct);
    if (amount > 0) lines.push({ code: 'NONOCC', label: `Non-occupancy charge (${nonOccupancy.rate_pct}%)`, amount, gstApplicable: false });
  }
  const servicePaise = lines.filter((l) => l.gstApplicable).reduce((s, l) => s + l.amount, 0);
  const gst = computeGst({ servicePaise, turnoverPaise, gstRules: rules.gst });
  return { lines, chargesPaise: lines.reduce((s, l) => s + l.amount, 0), gst };
}

/**
 * Active rate card as of a date: the latest effective row per charge code.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {string} asOf ISO date
 */
export function rateCardFor(db, asOf) {
  return many(
    db,
    `SELECT r.* FROM charge_rates r
       JOIN (SELECT code, MAX(effective_from) AS eff FROM charge_rates WHERE effective_from <= ? GROUP BY code) m
         ON r.code = m.code AND r.effective_from = m.eff
      WHERE r.active = 1
      ORDER BY r.code`,
    asOf,
  );
}

/**
 * Due date for a billing period: the configured day of that month (capped at month end).
 * @param {string} period 'YYYY-MM'
 * @param {number} dueDay
 * @returns {string}
 */
export function dueDateFor(period, dueDay) {
  const last = endOfPeriod(period);
  const day = Math.min(dueDay, Number(last.slice(8, 10)));
  return `${period}-${String(day).padStart(2, '0')}`;
}

/**
 * Interest owed on a flat's open bills as of runOn, not yet posted. Each bill accrues from its
 * due date plus grace days, and accrual resumes from the last posted date.
 * @returns {{ amount: number, postings: { sourceBillId: number, fromOn: string, throughOn: string, amount: number }[] }}
 */
export function interestDueForFlat(db, flatId, runOn, rules) {
  const ratePct = rules.billing.interest.annual_rate_pct;
  const grace = rules.billing.grace_days;
  const openBills = many(db, "SELECT * FROM bills WHERE flat_id = ? AND status IN ('OPEN','PARTIAL') ORDER BY due_on, id", flatId);
  const postings = [];
  let amount = 0;
  for (const bill of openBills) {
    const graceEnds = addDays(bill.due_on, grace);
    const lastPosted = one(db, 'SELECT MAX(through_on) AS d FROM interest_postings WHERE source_bill_id = ?', bill.id)?.d;
    const fromOn = lastPosted && lastPosted > graceEnds ? lastPosted : graceEnds;
    if (runOn <= fromOn) continue;
    const allocations = many(db, 'SELECT allocated_on AS allocatedOn, amount_paise AS paise FROM allocations WHERE bill_id = ?', bill.id)
      .map((a) => ({ on: a.allocatedOn, paise: a.paise }));
    const paidBefore = allocations.filter((a) => a.on <= fromOn).reduce((s, a) => s + a.paise, 0);
    const base = Math.max(0, bill.charges_paise + bill.gst_paise - paidBefore);
    const interest = accrueSimpleInterest({ baseOutstanding: base, fromOn, toOn: runOn, ratePct, payments: allocations });
    if (interest > 0) {
      postings.push({ sourceBillId: bill.id, fromOn, throughOn: runOn, amount: interest });
      amount += interest;
    }
  }
  return { amount, postings };
}

/**
 * Generates one bill per active flat for a period. Idempotent: flats that already have a bill
 * for the period are skipped. Runs in one transaction, so a failed run leaves nothing behind.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ period: string, runOn: string, rules: object, turnoverPaise: number, actorId?: number|null }} args
 * @returns {{ period: string, dueOn: string, created: number, skipped: number, interestPosted: number }}
 */
export function generateMonthlyBills(db, { period, runOn, rules, turnoverPaise, actorId = null }) {
  const dueOn = dueDateFor(period, rules.billing.due_day_of_month);
  const fy = fyOf(runOn, rules.fy_start_month ?? 4);
  const flats = many(db, 'SELECT * FROM flats WHERE active = 1 ORDER BY wing, number');
  const rateCard = rateCardFor(db, runOn);
  if (rateCard.length === 0) {
    throw new Error('No charge rates are set for this date. Add the monthly rates on the Billing page, then run billing again.');
  }

  return transaction(db, () => {
    let created = 0;
    let skipped = 0;
    let interestPosted = 0;
    for (const flat of flats) {
      if (one(db, 'SELECT id FROM bills WHERE flat_id = ? AND period = ?', flat.id, period)) {
        skipped += 1;
        continue;
      }
      const charge = buildChargeLines({ flat, rateCard, rules, turnoverPaise });
      const interest = interestDueForFlat(db, flat.id, runOn, rules);
      const total = charge.chargesPaise + charge.gst.gstPaise + interest.amount;
      const billNo = `BILL/${fy}/${period}/${flat.wing}-${flat.number}`;
      const { lastId: billId } = run(
        db,
        `INSERT INTO bills (bill_no, flat_id, period, issued_on, due_on, charges_paise, gst_paise, interest_paise, total_paise, paid_paise, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'OPEN', ?)`,
        billNo,
        flat.id,
        period,
        runOn,
        dueOn,
        charge.chargesPaise,
        charge.gst.gstPaise,
        interest.amount,
        total,
        new Date().toISOString(),
      );
      for (const line of charge.lines) {
        run(db, 'INSERT INTO bill_lines (bill_id, code, label, amount_paise, kind) VALUES (?, ?, ?, ?, ?)', billId, line.code, line.label, line.amount, 'CHARGE');
      }
      if (charge.gst.gstPaise > 0) {
        run(db, 'INSERT INTO bill_lines (bill_id, code, label, amount_paise, kind) VALUES (?, ?, ?, ?, ?)', billId, 'GST', `CGST ${rules.gst.cgst_pct}%`, charge.gst.cgstPaise, 'GST_CGST');
        run(db, 'INSERT INTO bill_lines (bill_id, code, label, amount_paise, kind) VALUES (?, ?, ?, ?, ?)', billId, 'GST', `SGST ${rules.gst.sgst_pct}%`, charge.gst.sgstPaise, 'GST_SGST');
      }
      if (interest.amount > 0) {
        const label = `Interest on arrears to ${runOn} (${rules.billing.interest.annual_rate_pct}% p.a. simple)`;
        run(db, 'INSERT INTO bill_lines (bill_id, code, label, amount_paise, kind) VALUES (?, ?, ?, ?, ?)', billId, 'INTEREST', label, interest.amount, 'INTEREST');
        interestPosted += 1;
      }
      for (const p of interest.postings) {
        run(
          db,
          'INSERT INTO interest_postings (source_bill_id, target_bill_id, from_on, through_on, amount_paise) VALUES (?, ?, ?, ?, ?)',
          p.sourceBillId,
          billId,
          p.fromOn,
          p.throughOn,
          p.amount,
        );
      }
      allocateCredits(db, flat.id);
      created += 1;
    }
    appendAudit(db, { actorId, action: 'BILLING_RUN', entity: 'bills', entityId: period, payload: { period, runOn, dueOn, created, skipped, interestPosted } });
    return { period, dueOn, created, skipped, interestPosted };
  });
}
