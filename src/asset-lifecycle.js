import { appendAudit } from './audit.js';
import { can } from './auth.js';
import { addDays, istDate } from './dates.js';
import { many, one, run, transaction } from './db.js';
import { badge, card, field, fmtDate, form, html, inr, table, toneFor } from './html.js';
import { HttpError } from './http.js';
import { flashRedirect, idParam, optionalDate, parseRupees, render, requireUser, text, UserError } from './pages/common.js';

function monthsBetween(from, to) {
  if (!from) return null;
  const a = new Date(`${from}T00:00:00Z`);
  const b = new Date(`${to}T00:00:00Z`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null;
  return Math.max(0, (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth());
}

/**
 * Evidence-led asset lifecycle view. Costs are historical recorded service events only;
 * the 12-month baseline is not a quote, budget or prediction.
 */
export function assetLifecycleSnapshot(db, today = istDate()) {
  const horizon = addDays(today, 30);
  const rows = many(db, `SELECT a.*, v.name AS vendor_name,
    (SELECT MAX(e.service_on) FROM asset_service_events e WHERE e.asset_id=a.id) AS last_service_on,
    (SELECT COUNT(*) FROM asset_service_events e WHERE e.asset_id=a.id) AS event_count,
    (SELECT COALESCE(SUM(e.cost_paise),0) FROM asset_service_events e WHERE e.asset_id=a.id AND e.service_on>=date(?,'-365 day') AND e.service_on<=?) AS service_spend_12m,
    (SELECT COALESCE(SUM(e.downtime_hours),0) FROM asset_service_events e WHERE e.asset_id=a.id AND e.service_on>=date(?,'-365 day') AND e.service_on<=?) AS downtime_12m
    FROM assets a LEFT JOIN vendors v ON v.id=a.vendor_id
    WHERE a.status!='RETIRED'
    ORDER BY CASE WHEN a.next_service_on IS NOT NULL AND a.next_service_on<? THEN 0
      WHEN a.next_service_on<=? THEN 1 WHEN a.warranty_until<? THEN 2 ELSE 3 END,
      a.next_service_on IS NULL,a.next_service_on,a.name COLLATE NOCASE`,
  today, today, today, today, today, horizon, today);
  const summary = {
    assets: rows.length,
    overdue: rows.filter(x => x.next_service_on && x.next_service_on < today).length,
    due30: rows.filter(x => x.next_service_on && x.next_service_on >= today && x.next_service_on <= horizon).length,
    unscheduled: rows.filter(x => !x.next_service_on).length,
    warrantyExpired: rows.filter(x => x.warranty_until && x.warranty_until < today).length,
    serviceSpend12m: rows.reduce((n,x) => n + x.service_spend_12m, 0),
    downtime12m: rows.reduce((n,x) => n + x.downtime_12m, 0),
  };
  return { rows, summary, today, horizon };
}

function lifecyclePage(r) {
  requireUser(r, 'admin.view');
  const { rows, summary, today, horizon } = assetLifecycleSnapshot(r.c.db);
  const editable = can(r.user, 'maintenance.manage');
  const assets = many(r.c.db, "SELECT id,name FROM assets WHERE status!='RETIRED' ORDER BY name COLLATE NOCASE");
  const workOrders = many(r.c.db, "SELECT id,title,asset_id FROM work_orders WHERE status='COMPLETED' ORDER BY id DESC LIMIT 100");
  const events = many(r.c.db, `SELECT e.*,a.name AS asset_name,u.name AS recorder
    FROM asset_service_events e JOIN assets a ON a.id=e.asset_id
    LEFT JOIN users u ON u.id=e.recorded_by ORDER BY e.service_on DESC,e.id DESC LIMIT 100`);
  const spend = summary.serviceSpend12m;
  const baselineNote = rows.some(x => x.event_count > 0)
    ? 'Based on recorded service events in the trailing 365 days; incomplete history will understate cost.'
    : 'No service history recorded yet. Add verified events before using cost baselines.';
  render(r, { title: 'Asset lifecycle intelligence', body: html`
    <header class="page-heading">
      <p class="eyebrow">FACILITIES INTELLIGENCE · EVIDENCE-LED PLANNING</p>
      <h1>Asset lifecycle intelligence</h1>
      <p class="muted">Move from a simple equipment list to a traceable maintenance history, service-risk queue and cost baseline.</p>
      <p><a href="/admin/assets">Asset register</a> · <a href="/admin/work-orders">Work orders</a> · <a href="/admin/contracts">Vendor contracts & AMC</a> · <a href="/admin/intelligence">Society Intelligence Radar</a></p>
    </header>
    <section class="grid-cards">
      ${card('Active assets', String(summary.assets), 'Not retired')}
      ${card('Service overdue', String(summary.overdue), 'Needs scheduling', summary.overdue ? 'bad' : 'good')}
      ${card('Due within 30 days', String(summary.due30), `${fmtDate(today)} – ${fmtDate(horizon)}`, summary.due30 ? 'warn' : 'good')}
      ${card('No next-service date', String(summary.unscheduled), 'Data-quality gap', summary.unscheduled ? 'warn' : 'good')}
      ${card('Service spend · 365 days', inr(spend), 'Recorded events only')}
      ${card('Downtime · 365 days', `${summary.downtime12m.toFixed(1)} h`, 'Recorded downtime only')}
    </section>
    <section class="panel">
      <h2>Asset risk & planning queue</h2>
      <p class="muted">Priority is rule-based: overdue service, near-term service, expired warranty, then other active assets. A missing date is a data gap, not a claim that maintenance is unnecessary.</p>
      ${table([{label:'Asset'},{label:'Location / vendor'},{label:'Last service'},{label:'Next service'},{label:'Warranty'},{label:'Events'},{label:'Spend · 365d',align:'right'},{label:'Planning signal'}],
        rows.map(a => {
          const signal = a.next_service_on && a.next_service_on < today ? badge('OVERDUE','bad')
            : a.next_service_on && a.next_service_on <= horizon ? badge('DUE SOON','warn')
            : !a.next_service_on ? badge('UNSCHEDULED','warn')
            : a.warranty_until && a.warranty_until < today ? badge('WARRANTY EXPIRED','bad') : badge('TRACKED','good');
          return [html`<strong>${a.name}</strong><small class="muted"> · ${a.category}</small>`, [a.location,a.vendor_name].filter(Boolean).join(' · ') || '—',
            a.last_service_on ? fmtDate(a.last_service_on) : 'No history', a.next_service_on ? fmtDate(a.next_service_on) : 'Not scheduled',
            a.warranty_until ? fmtDate(a.warranty_until) : 'Not recorded', String(a.event_count), inr(a.service_spend_12m), signal];
        }), {empty:'No active assets have been registered.'})}
    </section>
    ${editable ? html`<section class="panel">
      <h2>Record a completed service / inspection</h2>
      <p class="muted">Record only work that has actually happened. Evidence reference is mandatory. This log does not create a voucher or confirm payment.</p>
      ${form({action:'/admin/asset-lifecycle/events',csrf:r.csrf,submit:'Save service history',body:html`
        ${field({label:'Asset',name:'asset_id',type:'select',required:true,options:[{value:'',label:'Choose asset'},...assets.map(a=>({value:a.id,label:a.name}))]})}
        ${field({label:'Service / inspection date',name:'service_on',type:'date',required:true,value:today})}
        ${field({label:'Service type',name:'service_type',required:true,placeholder:'Preventive maintenance, breakdown repair, safety inspection…'})}
        ${field({label:'Service cost (₹)',name:'cost_rupees',type:'number',min:'0',step:'0.01',value:'0',required:true})}
        ${field({label:'Downtime (hours)',name:'downtime_hours',type:'number',min:'0',step:'0.1',value:'0'})}
        ${field({label:'Next service due',name:'next_service_on',type:'date'})}
        ${field({label:'Completed work order (optional)',name:'work_order_id',type:'select',options:[{value:'',label:'Not linked'},...workOrders.map(w=>({value:w.id,label:`#${w.id} · ${w.title}`}))]})}
        ${field({label:'Evidence reference',name:'evidence_reference',required:true,placeholder:'Document vault ID / invoice / service report reference'})}
        ${field({label:'Outcome / notes',name:'notes',type:'textarea',rows:3})}
      `})}
    </section>` : ''}
    <section class="panel">
      <h2>Recent service history</h2>
      ${table([{label:'Date'},{label:'Asset'},{label:'Service'},{label:'Cost',align:'right'},{label:'Downtime'},{label:'Evidence'},{label:'Recorded by'}],
        events.map(e=>[fmtDate(e.service_on),e.asset_name,e.service_type,inr(e.cost_paise),`${Number(e.downtime_hours).toFixed(1)} h`,e.evidence_reference,e.recorder||'—']),
        {empty:'No service events recorded. Start building a verifiable history from the next completed visit.'})}
    </section>
    <p class="muted">${baselineNote} The dashboard does not infer remaining useful life, replacement dates, engineering condition or vendor performance. Those require verified asset specifications, inspection findings and complete records.</p>
  `});
}

function recordServiceEvent(r) {
  requireUser(r, 'maintenance.manage');
  const assetId = idParam(r.fields.asset_id);
  const asset = one(r.c.db, "SELECT id,name,status FROM assets WHERE id=? AND status!='RETIRED'", assetId);
  if (!asset) throw new UserError('Choose an active asset.');
  const serviceOn = optionalDate(r.fields.service_on, 'Service date');
  if (!serviceOn) throw new UserError('Enter the service date.');
  if (serviceOn > istDate()) throw new UserError('A completed service date cannot be in the future.');
  const serviceType = text(r.fields.service_type, 80);
  const evidence = text(r.fields.evidence_reference, 180);
  if (!serviceType || !evidence) throw new UserError('Service type and evidence reference are required.');
  const costRaw = String(r.fields.cost_rupees ?? '').trim();
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(costRaw)) throw new UserError('Enter a valid service cost, including 0 if no charge.');
  const costPaise = Math.round(Number(costRaw) * 100);
  if (!Number.isSafeInteger(costPaise)) throw new UserError('Service cost is too large.');
  const downtimeRaw = String(r.fields.downtime_hours ?? '0').trim();
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(downtimeRaw)) throw new UserError('Enter valid downtime hours.');
  const downtime = Number(downtimeRaw);
  const nextService = optionalDate(r.fields.next_service_on, 'Next service date');
  if (nextService && nextService <= serviceOn) throw new UserError('Next service date must be after the completed service date.');
  const workOrderIdRaw = String(r.fields.work_order_id ?? '').trim();
  const workOrderId = workOrderIdRaw ? idParam(workOrderIdRaw) : null;
  if (workOrderId && !one(r.c.db, "SELECT id FROM work_orders WHERE id=? AND asset_id=? AND status='COMPLETED'", workOrderId, assetId)) {
    throw new UserError('The linked work order must be completed and belong to this asset.');
  }
  const notes = text(r.fields.notes, 1000);
  transaction(r.c.db, () => {
    const saved = run(r.c.db, `INSERT INTO asset_service_events
      (asset_id,work_order_id,service_on,service_type,cost_paise,downtime_hours,next_service_on,evidence_reference,notes,recorded_by,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`, assetId, workOrderId, serviceOn, serviceType, costPaise, downtime, nextService, evidence, notes || null, r.user.id, new Date().toISOString());
    if (nextService) run(r.c.db, 'UPDATE assets SET next_service_on=?,updated_at=? WHERE id=?', nextService, new Date().toISOString(), assetId);
    appendAudit(r.c.db, {actorId:r.user.id,action:'ASSET_SERVICE_EVENT_RECORDED',entity:'asset_service_events',entityId:saved.lastId,
      payload:{assetId,workOrderId,serviceOn,serviceType,costPaise,hasEvidence:true,nextService}});
  });
  flashRedirect(r, '/admin/asset-lifecycle', 'ok', `Service history recorded for ${asset.name}.`);
}

export function assetLifecycleRoutes(router) {
  router.get('/admin/asset-lifecycle', lifecyclePage)
    .post('/admin/asset-lifecycle/events', recordServiceEvent, {back:'/admin/asset-lifecycle'});
}
