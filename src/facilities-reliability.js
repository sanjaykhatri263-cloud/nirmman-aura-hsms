import { addDays, istDate } from './dates.js';
import { many } from './db.js';
import { badge, card, fmtDate, html, inr, table } from './html.js';
import { render, requireUser } from './pages/common.js';

/**
 * Evidence-led facilities reliability cockpit. It joins existing registers but never
 * infers engineering condition, mandatory AMC coverage, vendor fault or spare compatibility.
 */
function facilitiesReliabilityPage(r) {
  requireUser(r, 'admin.view');
  const db = r.c.db;
  const today = istDate();
  const horizon = addDays(today, 30);
  const assets = many(db, `SELECT a.*, v.name AS asset_vendor,
      (SELECT MAX(e.service_on) FROM asset_service_events e WHERE e.asset_id=a.id) AS last_service_on,
      (SELECT COUNT(*) FROM asset_service_events e WHERE e.asset_id=a.id) AS service_event_count,
      (SELECT COUNT(*) FROM work_orders w WHERE w.asset_id=a.id AND w.status IN ('OPEN','IN_PROGRESS')) AS open_work_count,
      (SELECT COUNT(*) FROM work_orders w WHERE w.asset_id=a.id AND w.status IN ('OPEN','IN_PROGRESS') AND w.assignee_user_id IS NULL) AS unassigned_work_count,
      (SELECT MIN(w.due_on) FROM work_orders w WHERE w.asset_id=a.id AND w.status IN ('OPEN','IN_PROGRESS')) AS next_work_due,
      (SELECT COUNT(*) FROM work_orders w WHERE w.asset_id=a.id AND w.status IN ('OPEN','IN_PROGRESS') AND w.due_on IS NOT NULL AND w.due_on<?) AS overdue_work_count,
      (SELECT COUNT(*) FROM service_contracts c WHERE c.asset_id=a.id AND c.status='ACTIVE' AND c.end_on>=?) AS active_contract_count,
      (SELECT MIN(c.end_on) FROM service_contracts c WHERE c.asset_id=a.id AND c.status='ACTIVE' AND c.end_on>=?) AS active_contract_end,
      (SELECT COUNT(*) FROM service_contracts c WHERE c.asset_id=a.id AND c.status='ACTIVE' AND c.end_on<?) AS expired_contract_count,
      (SELECT COUNT(*) FROM contract_service_visits sv JOIN service_contracts c ON c.id=sv.contract_id WHERE c.asset_id=a.id) AS contract_visit_count,
      (SELECT MAX(sv.service_on) FROM contract_service_visits sv JOIN service_contracts c ON c.id=sv.contract_id WHERE c.asset_id=a.id) AS last_contract_visit,
      (SELECT COUNT(*) FROM contract_obligations o JOIN service_contracts c ON c.id=o.contract_id WHERE c.asset_id=a.id AND o.status IN ('OPEN','IN_PROGRESS') AND o.due_on<?) AS overdue_obligation_count
    FROM assets a LEFT JOIN vendors v ON v.id=a.vendor_id
    WHERE a.status!='RETIRED'
    ORDER BY CASE WHEN a.next_service_on IS NOT NULL AND a.next_service_on<? THEN 0
      WHEN a.status='UNDER_REPAIR' THEN 1
      WHEN a.next_service_on<=? THEN 2 ELSE 3 END,
      a.next_service_on IS NULL,a.next_service_on,a.name COLLATE NOCASE LIMIT 500`,
    today,today,today,today,today,today,horizon);
  const openWork = many(db, `SELECT w.id,w.title,w.priority,w.status,w.due_on,w.asset_id,a.name AS asset_name,
      v.name AS vendor_name,u.name AS assignee
    FROM work_orders w LEFT JOIN assets a ON a.id=w.asset_id
    LEFT JOIN vendors v ON v.id=w.vendor_id LEFT JOIN users u ON u.id=w.assignee_user_id
    WHERE w.status IN ('OPEN','IN_PROGRESS')
    ORDER BY CASE w.priority WHEN 'URGENT' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END,
      w.due_on IS NULL,w.due_on,w.id LIMIT 200`);
  const memberRequests = many(db, `SELECT q.id,q.kind,q.created_at,q.updated_at,q.progress_note,q.assignee_user_id,
      f.wing,f.number,u.name AS officer,
      (SELECT COUNT(*) FROM work_orders w WHERE w.member_request_id=q.id) AS job_count,
      (SELECT GROUP_CONCAT(w.id || ':' || w.status, ', ') FROM work_orders w WHERE w.member_request_id=q.id) AS jobs
    FROM member_requests q
    LEFT JOIN flats f ON f.id=q.flat_id
    LEFT JOIN users u ON u.id=q.assignee_user_id
    WHERE q.status='OPEN'
    ORDER BY q.created_at ASC,q.id ASC LIMIT 100`);
  const lowStock = many(db, `SELECT i.item_code,i.name,i.unit,i.minimum_stock_milli,
      COALESCE(SUM(m.quantity_delta_milli),0) AS on_hand_milli
    FROM inventory_items i LEFT JOIN inventory_movements m ON m.item_id=i.id
    WHERE i.active=1 GROUP BY i.id
    HAVING COALESCE(SUM(m.quantity_delta_milli),0)<=i.minimum_stock_milli
    ORDER BY i.category COLLATE NOCASE,i.name COLLATE NOCASE LIMIT 100`);
  const overdueObligations = many(db, `SELECT o.id,o.title,o.due_on,c.contract_no,c.title AS contract_title,
      a.name AS asset_name,v.name AS vendor_name
    FROM contract_obligations o JOIN service_contracts c ON c.id=o.contract_id
    LEFT JOIN assets a ON a.id=c.asset_id LEFT JOIN vendors v ON v.id=c.vendor_id
    WHERE o.status IN ('OPEN','IN_PROGRESS') AND o.due_on<?
    ORDER BY o.due_on LIMIT 100`, today);
  const summary = {
    assets:assets.length,
    overdueService:assets.filter(a=>a.next_service_on&&a.next_service_on<today).length,
    dueSoon:assets.filter(a=>a.next_service_on&&a.next_service_on>=today&&a.next_service_on<=horizon).length,
    dueWithoutWork:assets.filter(a=>a.next_service_on&&a.next_service_on<=horizon&&a.open_work_count===0).length,
    underRepair:assets.filter(a=>a.status==='UNDER_REPAIR').length,
    expiredContracts:assets.reduce((n,a)=>n+a.expired_contract_count,0),
    overdueWork:openWork.filter(w=>w.due_on&&w.due_on<today).length,
    unassignedWork:openWork.filter(w=>!w.assignee).length,
    lowStock:lowStock.length,
    openMemberRequests:memberRequests.length,
    unassignedMemberRequests:memberRequests.filter(q=>!q.assignee_user_id).length,
    maintenanceRequestsWithoutJob:memberRequests.filter(q=>q.kind==='MAINTENANCE'&&!q.job_count).length,
    overdueObligations:overdueObligations.length,
  };
  const attention = [];
  for (const a of assets) {
    if (a.next_service_on && a.next_service_on < today && !a.open_work_count) attention.push({
      level:'Action',asset:a.name,issue:`Service due ${fmtDate(a.next_service_on)}; no open work order is linked.`,
      next:'Check service requirement, then create or link an authorised work order.',href:'/admin/asset-lifecycle',link:'Review asset schedule'
    });
    else if (a.next_service_on && a.next_service_on <= horizon && !a.open_work_count) attention.push({
      level:'Plan',asset:a.name,issue:`Service due by ${fmtDate(a.next_service_on)}; no open work order is linked.`,
      next:'Plan access, vendor availability and approval lead time.',href:'/admin/asset-lifecycle',link:'Review asset schedule'
    });
    if (a.status==='UNDER_REPAIR' && !a.open_work_count) attention.push({
      level:'Review',asset:a.name,issue:'Asset is marked under repair but has no open linked work order.',
      next:'Confirm whether repair is complete or a work order needs linking.',href:'/admin/assets',link:'Open asset register'
    });
    if (a.expired_contract_count) attention.push({
      level:'Review',asset:a.name,issue:`${a.expired_contract_count} linked active contract record(s) have passed their recorded end date.`,
      next:'Check signed extension, replacement or closure evidence.',href:'/admin/contracts',link:'Review contracts'
    });
    if (a.unassigned_work_count) attention.push({
      level:'Assign',asset:a.name,issue:`${a.unassigned_work_count} open linked work order(s) have no committee assignee.`,
      next:'Confirm accountable internal owner; vendor and committee assignee are different roles.',href:'/admin/work-orders',link:'Review work orders'
    });
    if (a.overdue_obligation_count) attention.push({
      level:'Overdue',asset:a.name,issue:`${a.overdue_obligation_count} linked contract obligation(s) are overdue.`,
      next:'Review the obligation, owner and service evidence.',href:'/admin/contracts',link:'Review obligations'
    });
  }
  for (const q of memberRequests) {
    const ageDays = Math.max(0, Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${String(q.created_at||'').slice(0,10)}T00:00:00Z`)) / 86400000));
    if (!q.assignee_user_id) attention.push({
      level:'Assign',asset:q.wing?`Request #${q.id} · ${q.wing}-${q.number}`:`Request #${q.id}`,
      issue:'Resident request is open without a recorded accountable officer.',
      next:'Review the source request, confirm its category and assign an authorised owner.',
      href:`/admin/service-cases/${q.id}`,link:'Open service case'
    });
    if (q.kind==='MAINTENANCE' && !q.job_count) attention.push({
      level:ageDays>=7?'Action':'Plan',asset:q.wing?`Request #${q.id} · ${q.wing}-${q.number}`:`Request #${q.id}`,
      issue:`Maintenance request has no linked work order${ageDays>=7?` and is ${ageDays} days old`:''}.`,
      next:'Inspect the request and asset context; create a work order only if physical maintenance is required.',
      href:`/admin/service-cases/${q.id}`,link:'Review service case'
    });
    if (ageDays>=7 && q.progress_note && q.updated_at && q.updated_at.slice(0,10)<today) attention.push({
      level:'Review',asset:`Request #${q.id}`,
      issue:`Last recorded update is dated ${q.updated_at.slice(0,10)}; confirm the resident has a current progress update.`,
      next:'Check the case record and publish a member-visible update if appropriate.',
      href:`/admin/service-cases/${q.id}`,link:'Review service case'
    });
  }
  for (const w of openWork.filter(x=>x.due_on&&x.due_on<today)) attention.push({
    level:'Overdue',asset:w.asset_name||'General work order',issue:`Work order #${w.id} · ${w.title} is overdue.`,
    next:'Confirm status, revised target and member / committee update.',href:'/admin/work-orders',link:'Open work order'
  });
  for (const o of overdueObligations) attention.push({
    level:'Overdue',asset:o.asset_name||o.contract_title,issue:`${o.title} · ${o.contract_no} due ${fmtDate(o.due_on)}.`,
    next:'Review contractor delivery and evidence before recording fulfilment.',href:'/admin/contracts',link:'Open contract'
  });
  const levelOrder={Action:0,Overdue:1,Review:2,Assign:3,Plan:4};
  attention.sort((a,b)=>(levelOrder[a.level]??9)-(levelOrder[b.level]??9));
  const rows=attention.slice(0,150).map(x=>[
    badge(x.level,x.level==='Action'||x.level==='Overdue'?'bad':x.level==='Plan'?'warn':'muted'),
    html`<strong>${x.asset}</strong><small class="muted">${x.issue}</small>`,
    x.next,
    html`<a href="${x.href}">${x.link} →</a>`
  ]);
  render(r,{title:'Facilities reliability intelligence',body:html`
    <header class="page-heading">
      <p class="eyebrow">FACILITIES · SERVICE CONTINUITY · EVIDENCE & ACCOUNTABILITY</p>
      <h1>Facilities Reliability Intelligence</h1>
      <p class="muted">One operational view connecting asset schedules, service jobs, committee ownership, contractor agreements, service visits, obligations and stores attention.</p>
      <p><a href="/admin/asset-lifecycle">Asset lifecycle</a> · <a href="/admin/work-orders">Work orders</a> · <a href="/admin/contracts">Contracts & AMC</a> · <a href="/admin/inventory">Stores & inventory</a> · <a href="/admin/society-brain">Society Intelligence Brain</a></p>
    </header>
    <section class="grid-cards">
      ${card('Active assets',String(summary.assets),'Retired assets excluded')}
      ${card('Service overdue',String(summary.overdueService),'Recorded next-service dates',summary.overdueService?'bad':'good')}
      ${card('Due within 30 days',String(summary.dueSoon),'Plan access and vendor lead time',summary.dueSoon?'warn':'good')}
      ${card('Due without a job',String(summary.dueWithoutWork),'No open linked work order',summary.dueWithoutWork?'warn':'good')}
      ${card('Assets under repair',String(summary.underRepair),'Recorded asset status',summary.underRepair?'warn':'good')}
      ${card('Overdue work orders',String(summary.overdueWork),'Open / in-progress jobs',summary.overdueWork?'bad':'good')}
      ${card('Unassigned jobs',String(summary.unassignedWork),'Committee accountability gap',summary.unassignedWork?'warn':'good')}
      ${card('Low-stock items',String(summary.lowStock),'At or below configured minimum',summary.lowStock?'warn':'good')}
      ${card('Open resident requests',String(summary.openMemberRequests),'Visible in the service case queue',summary.openMemberRequests?'warn':'good')}
      ${card('Requests needing an owner',String(summary.unassignedMemberRequests),'No accountable officer recorded',summary.unassignedMemberRequests?'warn':'good')}
      ${card('Maintenance requests without a job',String(summary.maintenanceRequestsWithoutJob),'Review whether physical work is required',summary.maintenanceRequestsWithoutJob?'warn':'good')}
    </section>
    <section class="panel">
      <h2>Next best operational review</h2>
      <p class="muted">Rule-based prompts from recorded facts, not automated diagnoses or fault findings. Each item links to the register authorised to make the change.</p>
      ${rows.length?table([{label:'Priority'},{label:'Asset / recorded signal'},{label:'Suggested next step'},{label:'Source register'}],rows):html`<div class="notice">No exceptions were found in the checks displayed. Missing or unlinked records may still exist.</div>`}
    </section>
    <section class="panel">
      <h2>Resident request → accountable service delivery</h2>
      <p class="muted">This queue brings resident-reported issues into the facilities view. Open the internal case file to inspect the original request, accountable officer, linked work orders, progress, feedback and traceable event references. A missing work order is a review prompt—not an instruction to create one for every request.</p>
      ${table([{label:'Request / flat'},{label:'Received'},{label:'Age'},{label:'Accountable officer'},{label:'Linked work'},{label:'Member update'},{label:'Case file'}],
        memberRequests.map(q=>{
          const ageDays=Math.max(0,Math.floor((Date.parse(`${today}T00:00:00Z`)-Date.parse(`${String(q.created_at||'').slice(0,10)}T00:00:00Z`))/86400000));
          return [
            html`<strong>#${q.id} · ${q.wing?`${q.wing}-${q.number}`:'Flat not linked'}</strong><small class="muted">${q.kind}</small>`,
            fmtDate(String(q.created_at||'').slice(0,10)),
            ageDays>=30?badge(`${ageDays} days`,'bad'):ageDays>=7?badge(`${ageDays} days`,'warn'):`${ageDays} days`,
            q.officer||badge('NEEDS OWNER','warn'),
            q.job_count?`${q.job_count} · ${q.jobs||'linked'}`:q.kind==='MAINTENANCE'?badge('NO WORK ORDER','warn'):'Not required / not linked',
            q.progress_note?html`<span class="muted">${q.updated_at?fmtDate(String(q.updated_at).slice(0,10)):'Update recorded'}</span>`:'No member-visible update',
            html`<a href="/admin/service-cases/${q.id}">Open case file →</a>`
          ];
        }),{empty:'No open resident service requests.'})}
      <p><a href="/admin/requests">Open the full service desk →</a> · <a href="/admin/service-experience">Review resident service experience →</a></p>
    </section>
    <section class="panel">
      <h2>Asset-to-service continuity map</h2>
      <p class="muted">A single row shows whether an asset has a service schedule, an open job, a linked active contract and recorded contractor visits. No active contract is shown as a data point, not proof that an AMC is legally or technically required.</p>
      ${table([{label:'Asset / location'},{label:'Schedule'},{label:'Open jobs'},{label:'Contract cover recorded'},{label:'Contract visits'},{label:'Service history'}],
        assets.map(a=>[
          html`<strong>${a.name}</strong><small class="muted">${a.category} · ${a.location||'Location not recorded'}</small>`,
          a.next_service_on?html`${fmtDate(a.next_service_on)} ${a.next_service_on<today?badge('OVERDUE','bad'):a.next_service_on<=horizon?badge('DUE SOON','warn'):badge('SCHEDULED','good')}`:badge('NO DATE','warn'),
          a.open_work_count?html`${a.open_work_count} open · ${a.unassigned_work_count} unassigned`:badge('NO OPEN JOB','muted'),
          a.active_contract_count?html`${a.active_contract_count} active · next end ${a.active_contract_end?fmtDate(a.active_contract_end):'—'}`:a.expired_contract_count?badge('EXPIRED RECORD','bad'):'No active linked record',
          String(a.contract_visit_count)+(a.last_contract_visit?` · last ${fmtDate(a.last_contract_visit)}`: ''),
          String(a.service_event_count)+(a.last_service_on?` · last ${fmtDate(a.last_service_on)}`:' · no event')
        ]),{empty:'No active assets recorded.'})}
    </section>
    <section class="panel">
      <h2>Open work orders — delivery and ownership</h2>
      ${table([{label:'Job'},{label:'Asset'},{label:'Priority / status'},{label:'Due'},{label:'Internal owner'},{label:'Vendor'}],
        openWork.map(w=>[
          html`<a href="/admin/work-orders">#${w.id} · ${w.title}</a>`,w.asset_name||'General / unlinked',
          html`${badge(w.priority,w.priority==='URGENT'||w.priority==='HIGH'?'bad':'muted')} ${badge(w.status,'muted')}`,
          w.due_on?fmtDate(w.due_on):'No due date',w.assignee||badge('UNASSIGNED','warn'),w.vendor_name||'Not linked'
        ]),{empty:'No open work orders.'})}
    </section>
    <section class="panel">
      <h2>Stores watchlist</h2>
      <p class="muted">These items are below or equal to their configured minimum. The system does not assume which asset uses a part; confirm compatibility and quantity before any purchase.</p>
      ${table([{label:'Item'},{label:'Available'},{label:'Minimum'}],lowStock.map(i=>[
        html`<strong>${i.name}</strong><small class="muted">${i.item_code}</small>`,
        (i.on_hand_milli/1000).toFixed(3).replace(/\.?0+$/,'')+' '+i.unit,
        (i.minimum_stock_milli/1000).toFixed(3).replace(/\.?0+$/,'')+' '+i.unit
      ]),{empty:'No low-stock items against configured minimums.'})}
    </section>
    <section class="panel">
      <h2>Overdue contract obligations</h2>
      ${table([{label:'Asset / contract'},{label:'Obligation'},{label:'Due'},{label:'Vendor'}],overdueObligations.map(o=>[
        o.asset_name||o.contract_title,html`<strong>${o.title}</strong><small class="muted">${o.contract_no}</small>`,fmtDate(o.due_on),o.vendor_name||'—'
      ]),{empty:'No overdue linked contract obligations.'})}
    </section>
    <p class="notice">Boundaries: this page does not diagnose asset condition, determine statutory inspection frequency, certify AMC necessity, prove contractor performance, infer spare-part compatibility, approve work, issue purchase orders or post payments. It is a decision-support view over recorded data. Source registers and signed evidence remain authoritative.</p>
  `});
}

export function facilitiesReliabilityRoutes(router) {
  router.get('/admin/facilities-reliability', facilitiesReliabilityPage);
}
