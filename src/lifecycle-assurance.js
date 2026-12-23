import { assetCostReliabilitySnapshot } from './asset-cost-reliability.js';
import { assetLifecycleSnapshot } from './asset-lifecycle.js';
import { badge, card, fmtDate, html, inr, table } from './html.js';
import { render, requireUser } from './pages/common.js';

const RULES = Object.freeze({
  overdue: { band:'REVIEW_NOW', title:'Scheduled service is overdue', next:'Confirm present condition and safety status; assign an owner and record the vendor/service plan.' },
  repeat: { band:'REVIEW_NOW', title:'Two or more breakdown / repair events in 365 days', next:'Review fault reports, parts replaced and repeat causes; obtain an independent technical view before choosing repair or replacement.' },
  amc: { band:'FOLLOW_UP', title:'One or more AMC visits were not completed', next:'Check the contract obligation, visit report and evidence; assign follow-up and record the actual outcome.' },
  work: { band:'FOLLOW_UP', title:'Open work order(s) exist', next:'Confirm the accountable owner, service impact, vendor commitment and closure evidence.' },
  due: { band:'FOLLOW_UP', title:'Preventive service due within 30 days', next:'Schedule the visit before the due date and verify the scope against the active contract.' },
  warranty: { band:'FOLLOW_UP', title:'Recorded warranty end date has passed', next:'Check warranty terms, exclusions and any extension before approving chargeable repair.' },
  schedule: { band:'DATA_GAP', title:'No next-service date recorded', next:'Confirm the manufacturer / engineer schedule and update the asset register.' },
  history: { band:'DATA_GAP', title:'No service event history recorded', next:'Reconcile available work orders, AMC reports and invoices; absence of records is not proof that service did not occur.' },
  cost: { band:'DATA_GAP', title:'Fewer than two positive cost records in the trailing year', next:'Improve evidence-linked service cost capture before using a historical cost baseline.' },
});
const BAND_ORDER = Object.freeze({ REVIEW_NOW:0, FOLLOW_UP:1, DATA_GAP:2, NO_RECORDED_FLAG:3 });

/**
 * Joins two existing read-only source snapshots by asset ID.
 * No source values are added together and no opaque risk score is produced.
 */
export function buildLifecycleAssurance({ lifecycleRows, reliabilityRows, today, dueHorizon }) {
  const reliabilityById = new Map(reliabilityRows.map(row => [row.id,row]));
  const rows = lifecycleRows.map(asset => {
    const reliability = reliabilityById.get(asset.id) ?? {};
    const reasons = [];
    if (asset.next_service_on && asset.next_service_on < today) reasons.push({ code:'overdue',...RULES.overdue });
    if (Number(reliability.breakdown_events_365 || 0) >= 2) reasons.push({ code:'repeat',...RULES.repeat });
    if (Number(reliability.noncompleted_visits_365 || 0) > 0) reasons.push({ code:'amc',...RULES.amc });
    if (Number(reliability.open_work_orders || 0) > 0) reasons.push({ code:'work',...RULES.work });
    if (asset.next_service_on && asset.next_service_on >= today && asset.next_service_on <= dueHorizon) reasons.push({ code:'due',...RULES.due });
    if (asset.warranty_until && asset.warranty_until < today) reasons.push({ code:'warranty',...RULES.warranty });
    if (!asset.next_service_on) reasons.push({ code:'schedule',...RULES.schedule });
    if (!asset.last_service_on) reasons.push({ code:'history',...RULES.history });
    if (Number(asset.cost_events_12m || 0) < 2) reasons.push({ code:'cost',...RULES.cost });

    const band = reasons.some(x => x.band === 'REVIEW_NOW') ? 'REVIEW_NOW'
      : reasons.some(x => x.band === 'FOLLOW_UP') ? 'FOLLOW_UP'
      : reasons.length ? 'DATA_GAP' : 'NO_RECORDED_FLAG';
    return Object.freeze({
      id:asset.id, name:asset.name, category:asset.category, status:asset.status,
      vendorName:asset.vendor_name || reliability.vendor_name || null,
      nextServiceOn:asset.next_service_on || null,
      warrantyUntil:asset.warranty_until || null,
      lastServiceOn:asset.last_service_on || null,
      workOrders:Number(reliability.open_work_orders || 0),
      breakdownEvents:Number(reliability.breakdown_events_365 || 0),
      downtimeHours:Number(reliability.downtime_hours_365 || 0),
      noncompletedVisits:Number(reliability.noncompleted_visits_365 || 0),
      serviceCostPaise:Number(asset.service_spend_12m || 0),
      serviceCostEvents:Number(asset.cost_events_12m || 0),
      band,
      reasons:Object.freeze(reasons.map(x=>Object.freeze(x))),
    });
  });
  rows.sort((a,b)=>BAND_ORDER[a.band]-BAND_ORDER[b.band] || a.name.localeCompare(b.name));
  const summary = {
    assets:rows.length,
    reviewNow:rows.filter(x=>x.band==='REVIEW_NOW').length,
    followUp:rows.filter(x=>x.band==='FOLLOW_UP').length,
    dataGaps:rows.filter(x=>x.band==='DATA_GAP').length,
    noRecordedFlag:rows.filter(x=>x.band==='NO_RECORDED_FLAG').length,
    repeatBreakdownAssets:rows.filter(x=>x.breakdownEvents>=2).length,
    openWorkOrders:rows.reduce((n,x)=>n+x.workOrders,0),
    noncompletedVisits:rows.reduce((n,x)=>n+x.noncompletedVisits,0),
  };
  return Object.freeze({rows:Object.freeze(rows),summary:Object.freeze(summary),today,dueHorizon});
}

function lifecycleAssurancePage(r) {
  requireUser(r,'admin.view');
  const today = new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});
  const lifecycle = assetLifecycleSnapshot(r.c.db,today);
  const reliability = assetCostReliabilitySnapshot(r.c.db,today);
  const snapshot = buildLifecycleAssurance({
    lifecycleRows:lifecycle.rows,
    reliabilityRows:reliability.rows,
    today,
    dueHorizon:lifecycle.horizon,
  });
  const bandBadge = band => band==='REVIEW_NOW'?badge('Review now','bad')
    : band==='FOLLOW_UP'?badge('Follow up','warn')
    : band==='DATA_GAP'?badge('Evidence gap','muted'):badge('No recorded flag','good');
  const assetRows = snapshot.rows.map(asset => [
    html`<strong>${asset.name}</strong><small class="muted">${asset.category} · ${asset.vendorName||'Vendor not linked'}</small>`,
    bandBadge(asset.band),
    asset.reasons.length?html`<ul>${asset.reasons.map(reason=>html`<li>${reason.title}</li>`)}</ul>`: 'No current rule-based flag',
    asset.nextServiceOn?fmtDate(asset.nextServiceOn):'Not recorded',
    asset.warrantyUntil?fmtDate(asset.warrantyUntil):'Not recorded',
    html`${asset.breakdownEvents} breakdown / repair event(s)<small class="muted">${asset.downtimeHours.toFixed(1)} h recorded downtime · 365 days</small>`,
    html`${asset.workOrders} open work order(s)<small class="muted">${asset.noncompletedVisits} non-completed AMC visit(s)</small>`,
    html`${inr(asset.serviceCostPaise)} recorded service-event cost<small class="muted">${asset.serviceCostEvents} positive cost record(s) · 365 days</small>`,
  ]);
  const actionRows = snapshot.rows.flatMap(asset=>asset.reasons.map(reason=>[
    html`<strong>${asset.name}</strong><small class="muted">${bandBadge(reason.band)}</small>`,
    reason.title,
    reason.next,
    html`<a href="/admin/decision-scenario-studio">Compare lifecycle options ↗</a> · <a href="/admin/asset-lifecycle">Asset record ↗</a>`
  ]));
  render(r,{title:'Lifecycle assurance radar',body:html`
    <header class="page-heading">
      <p class="eyebrow">CLEARBLOCK · ITERATION 19 · ASSET DECISION ASSURANCE</p>
      <h1>Lifecycle Assurance Radar</h1>
      <p class="muted">एका ठिकाणी मालमत्तेची देखभाल, बिघाड, AMC, हमी आणि नोंदीतील उणिवा तपासा. Connect asset history, open work, warranty and service obligations before a repair / replace decision.</p>
      <p><a href="/admin/asset-intelligence">Asset cost & reliability ↗</a> · <a href="/admin/asset-lifecycle">Asset lifecycle ↗</a> · <a href="/admin/decision-scenario-studio">Decision Scenario Studio ↗</a> · <a href="/admin/decision-dossiers">Evidence-led dossiers ↗</a></p>
    </header>
    <section class="grid-cards">
      ${card('Assets in view',String(snapshot.summary.assets),'Retired assets excluded')}
      ${card('Review now',String(snapshot.summary.reviewNow),'Overdue service or repeat breakdown rules',snapshot.summary.reviewNow?'bad':'good')}
      ${card('Follow up',String(snapshot.summary.followUp),'Open work, AMC, due service or warranty',snapshot.summary.followUp?'warn':'good')}
      ${card('Evidence gaps',String(snapshot.summary.dataGaps),'Schedule, history or cost-record gaps',snapshot.summary.dataGaps?'warn':'good')}
      ${card('Open work orders',String(snapshot.summary.openWorkOrders),'Current recorded work')}
      ${card('AMC visit follow-ups',String(snapshot.summary.noncompletedVisits),'Non-completed visit records')}
    </section>
    <section class="notice">
      <h2>How the radar works · हे कसे काम करते?</h2>
      <p>This is a transparent rule-based review queue, not an AI risk score. "Review now" means a recorded overdue service date or at least two recorded breakdown / repair events in the trailing 365 days. "Follow up" means a recorded open work order, non-completed AMC visit, service due within 30 days or expired warranty date. "Evidence gap" means missing service scheduling/history or fewer than two positive cost records.</p>
      <p>No flag does not mean safe, compliant or problem-free. The radar does not infer root cause, remaining useful life, future failure probability, vendor fault or financial loss.</p>
    </section>
    <section class="panel">
      <h2>Asset-by-asset assurance view</h2>
      <p class="muted">As of ${fmtDate(today)}. Historical service-event costs are displayed separately from approved vouchers and procurement commitments; these measures can overlap and must not be added together.</p>
      ${table([{label:'Asset / vendor'},{label:'Review band'},{label:'Why surfaced'},{label:'Next service'},{label:'Warranty end'},{label:'Breakdown / downtime'},{label:'Work / AMC'},{label:'Recorded service cost'}],assetRows,{empty:'No active assets are registered yet.'})}
    </section>
    <section class="panel">
      <h2>Next-best human review actions</h2>
      <p class="muted">Each action is linked to a source-based reason. Multiple flags on the same asset are deliberately preserved.</p>
      ${table([{label:'Asset'},{label:'Evidence trigger'},{label:'Suggested next action'},{label:'Workspace'}],actionRows,{empty:'No current rule-based action prompts. Continue routine inspections and keep source records current.'})}
    </section>
    <section class="panel">
      <h2>Cost-of-delay: do not invent a rupee figure</h2>
      <p>ClearBlock currently records historical downtime, but does not have a verified per-hour operational impact for every asset. Therefore this radar does not manufacture a cost-of-delay number. If the committee can evidence an impact assumption, enter it in the Decision Scenario Studio and retain the source and approver in the dossier.</p>
      <p><a class="button" href="/admin/decision-scenario-studio">Open transparent what-if comparison ↗</a></p>
    </section>
    <p class="notice">Read-only joined snapshot. No source records are changed. Rule triggers are operational prompts, not engineering certification, statutory inspection, safety clearance, audit opinion or an automatic repair / replacement recommendation.</p>
  `});
}

export function lifecycleAssuranceRoutes(router) {
  router.get('/admin/lifecycle-assurance',lifecycleAssurancePage);
}
