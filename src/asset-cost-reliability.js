import { many } from './db.js';
import { badge, card, fmtDate, html, inr, table } from './html.js';
import { render, requireUser } from './pages/common.js';

export function assetCostReliabilitySnapshot(db, asOf=new Date().toISOString().slice(0,10)) {
  const since=new Date(new Date(asOf+'T00:00:00Z').getTime()-365*86400000).toISOString().slice(0,10);
  const rows=many(db,`WITH bounds AS (SELECT ? AS start_on, ? AS end_on)
    SELECT a.id,a.name,a.category,a.status,a.next_service_on,
      (SELECT COUNT(*) FROM work_orders w,bounds b WHERE w.asset_id=a.id AND w.opened_on BETWEEN b.start_on AND b.end_on) work_orders_365,
      (SELECT COUNT(*) FROM work_orders w WHERE w.asset_id=a.id AND w.status IN ('OPEN','IN_PROGRESS')) open_work_orders,
      (SELECT COALESCE(SUM(v.gross_paise),0) FROM voucher_work_order_links l JOIN work_orders w ON w.id=l.work_order_id
        JOIN vouchers v ON v.id=l.voucher_id,bounds b WHERE w.asset_id=a.id AND v.status='APPROVED' AND v.paid_on BETWEEN b.start_on AND b.end_on) approved_voucher_gross_365,
      (SELECT COUNT(*) FROM voucher_work_order_links l JOIN work_orders w ON w.id=l.work_order_id
        JOIN vouchers v ON v.id=l.voucher_id,bounds b WHERE w.asset_id=a.id AND v.status='APPROVED' AND v.paid_on BETWEEN b.start_on AND b.end_on) approved_vouchers_365,
      (SELECT COALESCE(SUM(e.cost_paise),0) FROM asset_service_events e,bounds b WHERE e.asset_id=a.id AND e.service_on BETWEEN b.start_on AND b.end_on) service_event_cost_365,
      (SELECT COUNT(*) FROM asset_service_events e,bounds b WHERE e.asset_id=a.id AND e.service_on BETWEEN b.start_on AND b.end_on
        AND (lower(e.service_type) LIKE '%breakdown%' OR lower(e.service_type) LIKE '%repair%')) breakdown_events_365,
      (SELECT COALESCE(SUM(e.downtime_hours),0) FROM asset_service_events e,bounds b WHERE e.asset_id=a.id AND e.service_on BETWEEN b.start_on AND b.end_on) downtime_hours_365,
      (SELECT COUNT(*) FROM contract_service_visits sv JOIN service_contracts c ON c.id=sv.contract_id,bounds b
        WHERE c.asset_id=a.id AND sv.service_on BETWEEN b.start_on AND b.end_on) contract_visits_365,
      (SELECT COUNT(*) FROM contract_service_visits sv JOIN service_contracts c ON c.id=sv.contract_id,bounds b
        WHERE c.asset_id=a.id AND sv.service_on BETWEEN b.start_on AND b.end_on AND sv.result!='COMPLETED') noncompleted_visits_365,
      (SELECT COUNT(*) FROM inventory_movements m JOIN work_orders w ON w.id=m.work_order_id,bounds b
        WHERE w.asset_id=a.id AND m.movement_type='ISSUE' AND substr(m.created_at,1,10) BETWEEN b.start_on AND b.end_on) stock_issue_lines_365,
      (SELECT COALESCE(SUM(-m.quantity_delta_milli),0) FROM inventory_movements m JOIN work_orders w ON w.id=m.work_order_id,bounds b
        WHERE w.asset_id=a.id AND m.movement_type='ISSUE' AND substr(m.created_at,1,10) BETWEEN b.start_on AND b.end_on) stock_issued_milli_365
    FROM assets a WHERE a.status!='RETIRED' ORDER BY a.name COLLATE NOCASE`,since,asOf);
  const summary={
    assets:rows.length,
    openWorkOrders:rows.reduce((n,x)=>n+x.open_work_orders,0),
    approvedVoucherGross:rows.reduce((n,x)=>n+x.approved_voucher_gross_365,0),
    serviceEventCost:rows.reduce((n,x)=>n+x.service_event_cost_365,0),
    breakdownEvents:rows.reduce((n,x)=>n+x.breakdown_events_365,0),
    downtimeHours:rows.reduce((n,x)=>n+x.downtime_hours_365,0),
    noncompletedVisits:rows.reduce((n,x)=>n+x.noncompleted_visits_365,0),
  };
  return {rows,summary,since,asOf};
}

function assetCostReliabilityPage(r) {
  requireUser(r,'admin.view');
  const {rows,summary,since,asOf}=assetCostReliabilitySnapshot(r.c.db);
  const repeat=rows.filter(x=>x.breakdown_events_365>=2);
  const attention=rows.filter(x=>x.open_work_orders>0||x.breakdown_events_365>=2||x.noncompleted_visits_365>0||(x.next_service_on&&x.next_service_on<asOf));
  render(r,{title:'Asset cost & reliability intelligence',body:html`
    <header class="page-heading">
      <p class="eyebrow">NIRMMAN INTELLIGENCE · FACILITIES ECONOMICS</p>
      <h1>Asset cost & reliability intelligence</h1>
      <p class="muted">Connect maintenance jobs, approved vouchers, service history, AMC visits and stores consumption. This is evidence-led review intelligence, not a prediction or accounting certification.</p>
      <p><a href="/admin/lifecycle-assurance">Lifecycle Assurance Radar ↗</a> · <a href="/admin/assets">Asset register</a> · <a href="/admin/work-orders">Work orders</a> · <a href="/admin/contracts">AMC & contracts</a> · <a href="/admin/inventory">Stores & inventory</a></p>
    </header>
    <section class="grid-cards">
      ${card('Assets in view',String(summary.assets),'Retired assets excluded')}
      ${card('Open work orders',String(summary.openWorkOrders),'Current workload',summary.openWorkOrders?'warn':'good')}
      ${card('Approved voucher gross',inr(summary.approvedVoucherGross),'Linked to asset work orders · 365 days')}
      ${card('Service-event cost',inr(summary.serviceEventCost),'Separate source; may overlap voucher amounts')}
      ${card('Breakdown / repair events',String(summary.breakdownEvents),'Recorded service labels',summary.breakdownEvents?'warn':'good')}
      ${card('Recorded downtime',summary.downtimeHours.toFixed(1)+' h','365 days')}
      ${card('Non-completed AMC visits',String(summary.noncompletedVisits),'Partial, failed or rescheduled',summary.noncompletedVisits?'warn':'good')}
    </section>
    <section class="panel">
      <h2>Asset reliability and cost register</h2>
      <p class="muted">Period: ${fmtDate(since)} to ${fmtDate(asOf)}. Approved voucher gross is counted once per linked voucher. Service-event cost is separate because it may describe the same work. Stock issues are quantities, not rupee valuations.</p>
      ${table([{label:'Asset'},{label:'Work orders'},{label:'Approved vouchers'},{label:'Service-event cost'},{label:'Breakdowns / downtime'},{label:'AMC visits'},{label:'Stock issues'},{label:'Next service'},{label:'Review'}],
        rows.map(x=>[html`<strong>${x.name}</strong><small class="muted">${x.category} · ${x.status}</small>`,
          html`${x.work_orders_365} in 365 days<small class="muted">${x.open_work_orders} currently open</small>`,
          html`${inr(x.approved_voucher_gross_365)}<small class="muted">${x.approved_vouchers_365} approved voucher(s)</small>`,
          inr(x.service_event_cost_365),
          html`${x.breakdown_events_365} event(s)<small class="muted">${Number(x.downtime_hours_365).toFixed(1)} h downtime</small>`,
          html`${x.contract_visits_365} visit(s)<small class="muted">${x.noncompleted_visits_365} not completed</small>`,
          html`${x.stock_issue_lines_365} issue line(s)<small class="muted">${(x.stock_issued_milli_365/1000).toLocaleString('en-IN',{maximumFractionDigits:3})} units</small>`,
          x.next_service_on?fmtDate(x.next_service_on):'Not scheduled',
          x.breakdown_events_365>=2?badge('Repeat breakdown','warn'):x.noncompleted_visits_365?badge('AMC follow-up','warn'):x.next_service_on&&x.next_service_on<asOf?badge('Service overdue','warn'):x.open_work_orders?badge('Open work','warn'):badge('No recorded flag','good')]),
        {empty:'No active assets are recorded yet.'})}
    </section>
    <section class="panel">
      <h2>Repeat-breakdown review queue</h2>
      <p class="muted">Two or more service-history events labelled breakdown or repair in the last 365 days. This is a review trigger, not a diagnosis of root cause.</p>
      ${table([{label:'Asset'},{label:'Events'},{label:'Downtime'},{label:'Open jobs'},{label:'Next service'}],
        repeat.map(x=>[x.name,String(x.breakdown_events_365),Number(x.downtime_hours_365).toFixed(1)+' h',String(x.open_work_orders),x.next_service_on?fmtDate(x.next_service_on):'Not scheduled']),
        {empty:'No asset currently meets the recorded repeat-breakdown threshold.'})}
    </section>
    <section class="panel">
      <h2>Next-best review actions</h2>
      ${table([{label:'Asset'},{label:'Why surfaced'},{label:'Suggested human review'}],
        attention.map(x=>[x.name,[x.open_work_orders?x.open_work_orders+' open work order(s)':'',x.breakdown_events_365>=2?x.breakdown_events_365+' breakdown/repair events':'',x.noncompleted_visits_365?x.noncompleted_visits_365+' non-completed AMC visit(s)':'',x.next_service_on&&x.next_service_on<asOf?'Next service date passed':''].filter(Boolean).join(' · '),
          x.breakdown_events_365>=2?'Review repeat faults, parts, vendor reports and asset condition.':x.noncompleted_visits_365?'Review visit evidence and schedule unresolved deliverables.':x.next_service_on&&x.next_service_on<asOf?'Confirm maintenance status and assign an owner.':'Review work-order ownership and closure evidence.']),
        {empty:'No attention flags from currently recorded data.'})}
    </section>
    <p class="notice">Read-only. Approved voucher gross, service-event cost, work-order estimates and inventory quantities are different measures and are not combined. Missing records do not prove work or spending did not occur. Not a statutory audit, asset valuation, vendor score or predictive-maintenance certification.</p>
  `});
}

export function assetCostReliabilityRoutes(router) {
  router.get('/admin/asset-intelligence',assetCostReliabilityPage);
}
