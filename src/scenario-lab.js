import { istDate } from './dates.js';
import { one } from './db.js';
import { html, inr } from './html.js';
import { render, requireUser } from './pages/common.js';

/** Read-only inputs for a maintenance affordability scenario; no ledger records are written. */
export function maintenanceScenarioSnapshot(db, today = istDate()) {
  const activeFlats = one(db, 'SELECT COUNT(*) AS n FROM flats WHERE active=1').n ?? 0;
  const spend = one(db, `SELECT COALESCE(SUM(gross_paise),0) AS total,
      COUNT(*) AS voucher_count,
      COUNT(DISTINCT substr(paid_on,1,7)) AS months_with_vouchers
    FROM vouchers
    WHERE status='APPROVED' AND paid_on>=date(?,'-12 months') AND paid_on<=date(?)`, today, today);
  return {
    today,
    activeFlats,
    approvedSpendPaise: spend.total ?? 0,
    approvedVoucherCount: spend.voucher_count ?? 0,
    monthsWithVouchers: spend.months_with_vouchers ?? 0,
  };
}

function barWidth(value, maximum) {
  return maximum > 0 ? Math.max(0, Math.min(100, (value / maximum) * 100)) : 0;
}

function scenarioLabPage(r) {
  requireUser(r, 'admin.view');
  const s = maintenanceScenarioSnapshot(r.c.db);
  const defaultCharge = 3500;
  const defaultFlats = s.activeFlats;
  const realization = 95;
  const cost = s.approvedSpendPaise / 100;
  const receipts = defaultCharge * defaultFlats * 12 * realization / 100;
  const balance = receipts - cost;
  const breakEven = defaultFlats > 0 ? cost / (defaultFlats * 12 * realization / 100) : null;
  const perFlat = defaultFlats > 0 ? cost / (defaultFlats * 12) : null;
  const maximum = Math.max(receipts, cost, 1);

  render(r, {
    title: 'Maintenance scenario lab',
    body: html`
      <header class="page-heading">
        <p class="eyebrow">AURA DECISION STUDIO · FINANCIAL SCENARIOS</p>
        <h1>Maintenance Sustainability Lab</h1>
        <p class="muted">Explore how monthly charges, contributing flats, collection realization and operating costs change the annual operating position. Adjust the assumptions and see the result immediately.</p>
        <p><a href="/admin/finance">Finance insights ↗</a> · <a href="/admin/finance-assurance">Financial control cockpit ↗</a> · <a href="/admin/society-brain">Society Intelligence Brain ↗</a> · <a href="/admin/decision-scenario-studio">Decision Scenario Studio ↗</a></p>
      </header>

      <section class="panel" data-scenario-lab>
        <div class="scenario-intro">
          <div>
            <h2>Set your assumptions</h2>
            <p class="muted">Starting point: ₹3,500 per contributing flat per month. Editable illustration, not a verified current bill rate.</p>
          </div>
          <span class="badge tone-info">What-if only · no ledger changes</span>
        </div>
        <div class="scenario-input-grid">
          <label class="scenario-field">
            <span>Monthly charge per contributing flat (₹)</span>
            <input type="number" min="0" max="100000" step="50" value="${defaultCharge}" data-scenario-input="charge">
            <small>Change this to test different charge levels.</small>
          </label>
          <label class="scenario-field">
            <span>Contributing flats</span>
            <input type="number" min="0" max="10000" step="1" value="${s.activeFlats}" data-scenario-input="flats">
            <small>${s.activeFlats} active flats in the register; verify the actual contribution base.</small>
          </label>
          <label class="scenario-field">
            <span>Collection realization (%)</span>
            <input type="number" min="0" max="100" step="1" value="${realization}" data-scenario-input="realization">
            <small>Expected share of billed maintenance actually collected.</small>
          </label>
          <label class="scenario-field">
            <span>Annual operating cost baseline (₹)</span>
            <input type="number" min="0" max="1000000000" step="10000" value="${Math.round(cost)}" data-scenario-input="cost">
            <small>Prefilled from ${s.approvedVoucherCount} approved vouchers across ${s.monthsWithVouchers} month(s) in the trailing 12 months. Edit to include missing or expected costs.</small>
          </label>
          <label class="scenario-field">
            <span>Cost increase / decrease (%)</span>
            <input type="number" min="-50" max="200" step="1" value="0" data-scenario-input="uplift">
            <small>Apply a change to the operating cost baseline.</small>
          </label>
          <label class="scenario-field">
            <span>Other annual income (₹)</span>
            <input type="number" min="0" max="1000000000" step="1000" value="0" data-scenario-input="other">
            <small>Optional interest or other verified income; do not include deposits.</small>
          </label>
        </div>

        <div class="scenario-results">
          <h2>Projected annual position</h2>
          <div class="scenario-output-grid">
            <article class="scenario-result">
              <span>Maintenance receipts</span>
              <strong data-scenario-output="receipts">${inr(Math.round(receipts * 100))}</strong>
              <div class="scenario-meter"><span data-scenario-bar="receipts" style="width:${barWidth(receipts,maximum)}%"></span></div>
            </article>
            <article class="scenario-result">
              <span>Projected operating cost</span>
              <strong data-scenario-output="cost">${inr(Math.round(cost * 100))}</strong>
              <div class="scenario-meter"><span data-scenario-bar="cost" style="width:${barWidth(cost,maximum)}%"></span></div>
            </article>
            <article class="scenario-result">
              <span>Other annual income</span>
              <strong data-scenario-output="other">${inr(0)}</strong>
            </article>
            <article class="scenario-result scenario-balance">
              <span>Net annual operating balance</span>
              <strong data-scenario-output="balance">${inr(Math.round(balance * 100))}</strong>
              <small data-scenario-status aria-live="polite">${balance >= 0 ? 'Illustrative surplus' : 'Illustrative funding gap'}</small>
            </article>
          </div>
          <div class="scenario-break-even">
            <div><span class="muted">Break-even monthly charge per contributing flat</span><strong data-scenario-output="breakEven">${breakEven === null ? '—' : inr(Math.round(breakEven * 100))}</strong></div>
            <div><span class="muted">Projected monthly cost per contributing flat</span><strong data-scenario-output="perFlat">${perFlat === null ? '—' : inr(Math.round(perFlat * 100))}</strong></div>
          </div>
        </div>
      </section>

      <section class="notice">
        <h2>Read the result responsibly</h2>
        <p>This is a scenario calculator, not a budget approval, demand notice, accounting entry or recommendation to increase or decrease charges. The voucher baseline includes only approved vouchers paid in the trailing 12 months; unpaid bills, unrecorded costs, deposits, capital expenditure and other missing items may not be represented. The month coverage shown above is a completeness prompt, not proof that the books are complete.</p>
        <p>Active flats are not automatically contributing flats. Verify the actual liable units and any builder-owned or unsold-flat obligations against the registered agreements, bye-laws and applicable law. Have the assumptions and treatment reviewed by the treasurer and the society's CA or legal adviser before a committee decision.</p>
      </section>
    `,
  });
}

export function scenarioLabRoutes(router) {
  router.get('/admin/scenario-lab', scenarioLabPage);
}
