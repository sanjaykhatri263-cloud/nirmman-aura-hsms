import { addDays, istDate } from './dates.js';
import { many, one } from './db.js';
import { badge, card, fmtDate, html, inr, table } from './html.js';
import { render, requireUser } from './pages/common.js';

/**
 * Society Intelligence Brain: a read-only operating picture joining member needs,
 * work execution, asset reliability, inventory readiness and contract obligations.
 * Signals describe recorded gaps; they are not predictions, ratings or findings of fault.
 */
export function societyBrainSnapshot(db, today = istDate()) {
  const horizon = addDays(today, 30);
  const counts = {
    openRequests: one(db, "SELECT COUNT(*) n FROM member_requests WHERE status='OPEN'").n,
    agedRequests: one(db, "SELECT COUNT(*) n FROM member_requests WHERE status='OPEN' AND date(created_at)<=date(?,'-7 day')", today).n,
    unassignedRequests: one(db, "SELECT COUNT(*) n FROM member_requests WHERE status='OPEN' AND assignee_user_id IS NULL").n,
    openWorkOrders: one(db, "SELECT COUNT(*) n FROM work_orders WHERE status IN ('OPEN','IN_PROGRESS')").n,
    overdueWorkOrders: one(db, "SELECT COUNT(*) n FROM work_orders WHERE status IN ('OPEN','IN_PROGRESS') AND due_on IS NOT NULL AND due_on<?", today).n,
    unassignedWorkOrders: one(db, "SELECT COUNT(*) n FROM work_orders WHERE status IN ('OPEN','IN_PROGRESS') AND assignee_user_id IS NULL").n,
    overdueActions: one(db, "SELECT COUNT(*) n FROM committee_actions WHERE status IN ('OPEN','IN_PROGRESS') AND due_on IS NOT NULL AND due_on<?", today).n,
    assetsDue: one(db, "SELECT COUNT(*) n FROM assets WHERE status!='RETIRED' AND next_service_on IS NOT NULL AND next_service_on<=?", horizon).n,
    unscheduledAssets: one(db, "SELECT COUNT(*) n FROM assets WHERE status!='RETIRED' AND next_service_on IS NULL").n,
    overdueObligations: one(db, "SELECT COUNT(*) n FROM contract_obligations WHERE status IN ('OPEN','IN_PROGRESS') AND due_on<?", today).n,
    lowStock: one(db, `SELECT COUNT(*) n FROM inventory_items i WHERE i.active=1 AND
      COALESCE((SELECT SUM(m.quantity_delta_milli) FROM inventory_movements m WHERE m.item_id=i.id),0)<i.minimum_stock_milli`).n,
  };

  const cases = many(db, `SELECT r.id,r.kind,r.body,r.status,r.created_at,r.assignee_user_id,
      f.wing,f.number,u.name AS officer,
      w.id AS work_order_id,w.title AS work_title,w.status AS work_status,w.priority AS work_priority,
      w.due_on AS work_due,v.name AS vendor_name,a.name AS asset_name,
      COALESCE((SELECT SUM(x.gross_paise) FROM voucher_work_order_links l JOIN vouchers x ON x.id=l.voucher_id
        WHERE l.work_order_id=w.id AND x.status='APPROVED'),0) AS approved_spend_paise,
      (SELECT COUNT(*) FROM inventory_movements m WHERE m.work_order_id=w.id AND m.movement_type='ISSUE') AS stock_issue_count,
      (SELECT COUNT(*) FROM asset_service_events e WHERE e.work_order_id=w.id) AS service_evidence_count
    FROM member_requests r LEFT JOIN flats f ON f.id=r.flat_id
    LEFT JOIN users u ON u.id=r.assignee_user_id
    LEFT JOIN work_orders w ON w.id=(SELECT MAX(w2.id) FROM work_orders w2 WHERE w2.member_request_id=r.id)
    LEFT JOIN vendors v ON v.id=w.vendor_id LEFT JOIN assets a ON a.id=w.asset_id
    WHERE r.status='OPEN' ORDER BY r.created_at ASC,r.id ASC LIMIT 60`);

  const workOrders = many(db, `SELECT w.id,w.title,w.status,w.priority,w.due_on,w.opened_on,w.estimated_cost_paise,
      u.name AS officer,v.name AS vendor_name,a.name AS asset_name,a.next_service_on,
      COALESCE((SELECT SUM(x.gross_paise) FROM voucher_work_order_links l JOIN vouchers x ON x.id=l.voucher_id
        WHERE l.work_order_id=w.id AND x.status='APPROVED'),0) AS approved_spend_paise,
      (SELECT COUNT(*) FROM inventory_movements m WHERE m.work_order_id=w.id AND m.movement_type='ISSUE') AS stock_issue_count,
      (SELECT COUNT(*) FROM asset_service_events e WHERE e.work_order_id=w.id) AS service_evidence_count
    FROM work_orders w LEFT JOIN users u ON u.id=w.assignee_user_id
    LEFT JOIN vendors v ON v.id=w.vendor_id LEFT JOIN assets a ON a.id=w.asset_id
    WHERE w.status IN ('OPEN','IN_PROGRESS','COMPLETED')
    ORDER BY CASE w.status WHEN 'OPEN' THEN 0 WHEN 'IN_PROGRESS' THEN 1 ELSE 2 END,
      CASE w.priority WHEN 'URGENT' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END,
      w.due_on,w.id DESC LIMIT 80`);

  const inventory = many(db, `SELECT i.id,i.item_code,i.name,i.category,i.unit,i.minimum_stock_milli,
      COALESCE(SUM(m.quantity_delta_milli),0) AS on_hand_milli
    FROM inventory_items i LEFT JOIN inventory_movements m ON m.item_id=i.id
    WHERE i.active=1 GROUP BY i.id
    HAVING COALESCE(SUM(m.quantity_delta_milli),0)<i.minimum_stock_milli
    ORDER BY (i.minimum_stock_milli-COALESCE(SUM(m.quantity_delta_milli),0)) DESC LIMIT 30`);

  const obligations = many(db, `SELECT o.id,o.title,o.due_on,o.status,c.contract_no,c.title AS contract_title,
      u.name AS officer,v.name AS vendor_name
    FROM contract_obligations o JOIN service_contracts c ON c.id=o.contract_id
    LEFT JOIN users u ON u.id=o.owner_user_id LEFT JOIN vendors v ON v.id=c.vendor_id
    WHERE o.status IN ('OPEN','IN_PROGRESS') AND o.due_on<=?
    ORDER BY o.due_on,o.id LIMIT 40`, horizon);

  const actions = many(db, `SELECT a.id,a.title,a.due_on,a.status,a.assigned_to,u.name AS officer
    FROM committee_actions a LEFT JOIN users u ON u.id=a.assignee_user_id
    WHERE a.status IN ('OPEN','IN_PROGRESS') AND a.due_on IS NOT NULL AND a.due_on<=?
    ORDER BY a.due_on,a.id LIMIT 40`, horizon);

  const assets = many(db, `SELECT a.id,a.name,a.category,a.status,a.next_service_on,a.warranty_until,v.name AS vendor_name
    FROM assets a LEFT JOIN vendors v ON v.id=a.vendor_id
    WHERE a.status!='RETIRED' AND (a.next_service_on IS NULL OR a.next_service_on<=?)
    ORDER BY CASE WHEN a.next_service_on IS NULL THEN 0 ELSE 1 END,a.next_service_on,a.name LIMIT 40`, horizon);

  const queue=[];
  const add=(priority,domain,title,detail,next,href)=>queue.push({priority,domain,title,detail,next,href});
  for(const x of cases){
    const age=Math.max(0,Math.floor((Date.parse(today+'T00:00:00Z')-Date.parse(x.created_at.slice(0,10)+'T00:00:00Z'))/86400000));
    if(!x.assignee_user_id) add('HIGH','Member service','Open request has no assigned officer',`#${x.id} · ${x.wing??'—'}-${x.number??'—'} · ${age} days open`,'Assign an accountable officer and confirm the next update to the member.','/admin/requests');
    if(age>=7) add('HIGH','Member service','Member request is ageing',`#${x.id} · ${x.wing??'—'}-${x.number??'—'} · ${age} days open`,'Review the reason for delay, set a realistic next update and record progress.','/admin/requests');
    if(x.work_order_id && x.work_status!=='COMPLETED' && x.work_due && x.work_due<today)
      add('HIGH','Work execution','Linked work order is overdue',`#${x.work_order_id} · ${x.work_title} · request #${x.id}`,'Confirm vendor/technician status, revised date and member communication.','/admin/work-orders');
    if(x.work_order_id && x.work_status==='COMPLETED' && x.asset_name && x.service_evidence_count===0)
      add('ATTENTION','Asset evidence','Completed linked work has no service event',`Work order #${x.work_order_id} · ${x.asset_name}`,'Check the service report and record an evidence-backed asset service event if applicable.','/admin/asset-lifecycle');
  }
  for(const x of workOrders){
    if(x.status!=='COMPLETED' && !x.officer) add('ATTENTION','Work execution','Active work order has no assigned officer',`#${x.id} · ${x.title}`,'Assign a committee officer to coordinate vendor delivery and close-out.','/admin/work-orders');
    if(x.status!=='COMPLETED' && x.due_on && x.due_on<today) add('HIGH','Work execution','Work order is past its due date',`#${x.id} · ${x.title} · due ${fmtDate(x.due_on)}`,'Review blocker, vendor commitment and revised completion date.','/admin/work-orders');
  }
  for(const x of obligations) add(x.due_on<today?'HIGH':'ATTENTION','Contract assurance',x.due_on<today?'Contract obligation is overdue':'Contract obligation due within 30 days',`${x.contract_no} · ${x.title} · ${x.vendor_name??'Vendor not linked'} · due ${fmtDate(x.due_on)}`,'Confirm delivery, owner and evidence or record a documented waiver.','/admin/contracts');
  for(const x of actions) add(x.due_on<today?'HIGH':'ATTENTION','Committee governance',x.due_on<today?'Committee action is overdue':'Committee action due within 30 days',`${x.title} · ${x.assigned_to} · due ${fmtDate(x.due_on)}`,'Confirm the accountable owner, progress and closure evidence.','/admin/actions');
  for(const x of assets) add(!x.next_service_on?'ATTENTION':x.next_service_on<today?'HIGH':'ATTENTION','Asset reliability',!x.next_service_on?'Asset has no next service date':x.next_service_on<today?'Preventive service is overdue':'Preventive service due within 30 days',`${x.name} · ${x.vendor_name??'No vendor linked'} · ${x.next_service_on?fmtDate(x.next_service_on):'date not recorded'}`,'Check service schedule, AMC coverage and last service evidence.','/admin/assets');
  for(const x of inventory) add('ATTENTION','Inventory readiness','Stock is below its minimum level',`${x.item_code} · ${x.name} · ${(x.on_hand_milli/1000).toFixed(3)} ${x.unit} on hand; minimum ${(x.minimum_stock_milli/1000).toFixed(3)}`,'Review upcoming work demand and raise a controlled replenishment request if required.','/admin/inventory');
  const rank={HIGH:0,ATTENTION:1,INFO:2};
  queue.sort((a,b)=>rank[a.priority]-rank[b.priority]||a.domain.localeCompare(b.domain));
  return {today,counts,cases,workOrders,inventory,obligations,actions,assets,queue};
}

function societyBrainPage(r){
  requireUser(r,'admin.view');
  const s=societyBrainSnapshot(r.c.db);
  const c=s.counts;
  render(r,{title:'Society Intelligence Brain',body:html`
    <header class="page-heading">
      <p class="eyebrow">AURA INTELLIGENCE · OPERATIONS, PEOPLE & ASSETS</p>
      <h1>Society Intelligence Brain</h1>
      <p class="muted">A connected operating picture: member request → accountable officer → work order → vendor / asset → stock → service evidence → approved expense. It highlights what needs attention; it never silently changes records or predicts outcomes.</p>
      <p><a href="/admin/today">Today’s brief</a> · <a href="/admin/intelligence">Intelligence radar</a> · <a href="/admin/control-room">Executive control room</a> · <a href="/admin/finance-assurance">Financial control cockpit</a></p>
    </header>
    <section class="grid-cards">
      ${card('Open member requests',String(c.openRequests),c.agedRequests+' aged over 7 days',c.agedRequests?'warn':'good')}
      ${card('Open work orders',String(c.openWorkOrders),c.overdueWorkOrders+' overdue',c.overdueWorkOrders?'warn':'good')}
      ${card('Unassigned work',String(c.unassignedRequests+c.unassignedWorkOrders),c.unassignedRequests+' requests · '+c.unassignedWorkOrders+' work orders',c.unassignedRequests+c.unassignedWorkOrders?'warn':'good')}
      ${card('Committee actions overdue',String(c.overdueActions),'Open or in progress',c.overdueActions?'warn':'good')}
      ${card('Asset services due',String(c.assetsDue),'Next 30 days',c.assetsDue?'warn':'good')}
      ${card('Stock below minimum',String(c.lowStock),'Active inventory items',c.lowStock?'warn':'good')}
      ${card('Contract obligations overdue',String(c.overdueObligations),'Open or in progress',c.overdueObligations?'warn':'good')}
      ${card('Assets without service date',String(c.unscheduledAssets),'Preventive schedule blind spot',c.unscheduledAssets?'warn':'good')}
    </section>
    <section class="panel">
      <h2>Priority action queue</h2>
      <p class="muted">Each item is based on recorded dates, assignments and links. Priority is a review order—not an automated judgement. Confirm the source record before acting.</p>
      ${table([{label:'Priority'},{label:'Domain'},{label:'What needs attention'},{label:'Suggested next step'},{label:'Open'}],
        s.queue.slice(0,60).map(x=>[badge(x.priority,x.priority==='HIGH'?'bad':'warn'),x.domain,html`<strong>${x.title}</strong><small class="muted">${x.detail}</small>`,x.next,html`<a href="${x.href}">Open register</a>`]),
        {empty:'No attention items were detected in the records currently captured.'})}
      ${s.queue.length>60?html`<p class="muted">Showing 60 of ${s.queue.length} items. Open the source registers for the complete list.</p>`:''}
    </section>
    <section class="panel">
      <h2>Member-to-resolution journey</h2>
      <p class="muted">Open member requests are shown with their latest linked work order, assigned officer, vendor, asset, approved voucher spend and stock/service evidence. A missing link is a prompt to check the record—not proof that work was not done.</p>
      ${table([{label:'Request / flat'},{label:'Age / owner'},{label:'Work order'},{label:'Vendor / asset'},{label:'Approved spend'},{label:'Stock issues'},{label:'Service evidence'}],
        s.cases.map(x=>[html`<strong>#${x.id} · ${x.kind}</strong><small class="muted">${x.wing??'—'}-${x.number??'—'} · ${x.body}</small>`,html`${Math.max(0,Math.floor((Date.parse(s.today+'T00:00:00Z')-Date.parse(x.created_at.slice(0,10)+'T00:00:00Z'))/86400000))} days<small class="muted">${x.officer??'Unassigned'}</small>`,x.work_order_id?html`<strong>#${x.work_order_id}</strong><small class="muted">${x.work_title} · ${x.work_status}</small>`:'Not linked',html`${x.vendor_name??'—'}<small class="muted">${x.asset_name??'—'}</small>`,inr(x.approved_spend_paise),String(x.stock_issue_count??0),String(x.service_evidence_count??0)]),
        {empty:'No open member requests.'})}
    </section>
    <section class="panel">
      <h2>Work delivery and resource trail</h2>
      <p class="muted">Approved voucher spend is the gross amount of approved vouchers linked to each work order. Stock issue count is not stock valuation. Service evidence count is not a quality rating.</p>
      ${table([{label:'Work order'},{label:'Status / priority'},{label:'Officer'},{label:'Vendor / asset'},{label:'Due'},{label:'Estimate'},{label:'Approved spend'},{label:'Stock / service records'}],
        s.workOrders.map(x=>[html`<strong>#${x.id} · ${x.title}</strong>`,badge(x.status,x.status==='COMPLETED'?'good':x.priority==='URGENT'?'bad':'warn')+' '+x.priority,x.officer??'Unassigned',html`${x.vendor_name??'—'}<small class="muted">${x.asset_name??'—'}</small>`,x.due_on?fmtDate(x.due_on):'—',x.estimated_cost_paise===null?'—':inr(x.estimated_cost_paise),inr(x.approved_spend_paise),String(x.stock_issue_count)+' / '+String(x.service_evidence_count)]),
        {empty:'No work orders recorded.'})}
    </section>
    <section class="panel">
      <h2>Inventory below minimum</h2>
      ${table([{label:'Item'},{label:'Category'},{label:'On hand'},{label:'Minimum'}],
        s.inventory.map(x=>[x.item_code+' · '+x.name,x.category,(x.on_hand_milli/1000).toFixed(3)+' '+x.unit,(x.minimum_stock_milli/1000).toFixed(3)+' '+x.unit]),
        {empty:'No active inventory items are below their recorded minimum.'})}
    </section>
    <p class="notice">This page is read-only operational intelligence. It does not assign people, create purchase requests, change due dates, close complaints, certify vendor performance or decide statutory compliance. Dates and links depend on the completeness of records entered by authorised users.</p>
  `});
}

export function societyBrainRoutes(router){
  router.get('/admin/society-brain',societyBrainPage);
}
