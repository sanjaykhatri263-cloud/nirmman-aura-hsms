import { addDays, istDate } from './dates.js';
import { many } from './db.js';
import { badge, card, fmtDate, html, inr, table } from './html.js';
import { render, requireUser } from './pages/common.js';

/**
 * Portfolio lens over the existing procurement -> PO -> delivery -> invoice -> contract chain.
 * A procurement requirement is used as the project anchor; no new project records are inferred.
 * Read-only by design: source registers remain authoritative.
 */
function projectLifecyclePage(r) {
  requireUser(r, 'admin.view');
  const db = r.c.db;
  const today = istDate();
  const soon = addDays(today, 30);
  const projects = many(db, `SELECT p.id,p.request_no,p.title,p.scope,p.budget_paise,p.required_by,p.status,p.created_at,
      (SELECT COUNT(*) FROM procurement_quotes q WHERE q.request_id=p.id) quote_count,
      po.id po_id,po.po_no,po.status po_status,po.approved_amount_paise,po.issued_at,
      v.name vendor_name,
      (SELECT COALESCE(SUM(d.received_paise),0) FROM purchase_order_deliveries d WHERE d.purchase_order_id=po.id) received_paise,
      (SELECT COALESCE(SUM(d.accepted_paise),0) FROM purchase_order_deliveries d WHERE d.purchase_order_id=po.id) accepted_paise,
      (SELECT COUNT(*) FROM purchase_order_deliveries d WHERE d.purchase_order_id=po.id) delivery_count,
      (SELECT COUNT(*) FROM purchase_order_deliveries d WHERE d.purchase_order_id=po.id AND d.status='RECEIVED') uninspected_count,
      (SELECT COALESCE(SUM(i.total_paise),0) FROM vendor_invoices i WHERE i.purchase_order_id=po.id) invoiced_paise,
      (SELECT COALESCE(SUM(i.total_paise),0) FROM vendor_invoices i WHERE i.purchase_order_id=po.id AND i.status='VERIFIED') verified_invoice_paise,
      (SELECT COUNT(*) FROM vendor_invoices i WHERE i.purchase_order_id=po.id AND i.status='PENDING_REVIEW') pending_invoice_count,
      (SELECT COUNT(*) FROM vendor_invoices i WHERE i.purchase_order_id=po.id AND i.status='DISPUTED') disputed_invoice_count,
      (SELECT COUNT(*) FROM service_contracts c WHERE c.purchase_order_id=po.id) contract_count,
      (SELECT COUNT(*) FROM service_contracts c JOIN contract_obligations o ON o.contract_id=c.id
        WHERE c.purchase_order_id=po.id AND o.status IN ('OPEN','IN_PROGRESS') AND o.due_on < ?) overdue_obligations,
      (SELECT COUNT(*) FROM service_contracts c JOIN contract_obligations o ON o.contract_id=c.id
        WHERE c.purchase_order_id=po.id AND o.status IN ('OPEN','IN_PROGRESS') AND o.due_on BETWEEN ? AND ?) due_soon_obligations
    FROM procurement_requests p
    LEFT JOIN purchase_orders po ON po.request_id=p.id AND po.status!='CANCELLED'
    LEFT JOIN vendors v ON v.id=po.vendor_id
    ORDER BY CASE WHEN p.status='OPEN' THEN 0 WHEN po.status IN ('ISSUED','ACKNOWLEDGED','IN_PROGRESS') THEN 1 ELSE 2 END,
      p.created_at DESC LIMIT 300`, today, today, soon);

  const active = projects.filter(p => p.status !== 'CANCELLED' && p.po_status !== 'COMPLETED');
  const committed = projects.reduce((n,p)=>n+(p.approved_amount_paise||0),0);
  const accepted = projects.reduce((n,p)=>n+(p.accepted_paise||0),0);
  const verified = projects.reduce((n,p)=>n+(p.verified_invoice_paise||0),0);
  const openSourcing = projects.filter(p=>p.status==='OPEN').length;
  const exceptions = [];
  for (const p of projects) {
    if (p.status==='OPEN' && (Date.now()-Date.parse(p.created_at))>30*86400000) exceptions.push({tone:'warn',title:p.title,reason:'Sourcing requirement has been open for over 30 days',next:'Review quotations, ownership and the next committee decision.'});
    if (p.po_id && ['ISSUED','ACKNOWLEDGED','IN_PROGRESS'].includes(p.po_status) && !p.delivery_count) exceptions.push({tone:'warn',title:p.title,reason:'Purchase order has no delivery record yet',next:'Confirm vendor schedule and record delivery only when received.'});
    if (p.uninspected_count) exceptions.push({tone:'warn',title:p.title,reason:`${p.uninspected_count} delivery record(s) await inspection`,next:'Arrange an independent inspection and record accepted or rejected quantities.'});
    if (p.pending_invoice_count) exceptions.push({tone:'warn',title:p.title,reason:`${p.pending_invoice_count} invoice(s) await independent review`,next:'Review invoice against accepted delivery and supporting evidence.'});
    if (p.disputed_invoice_count) exceptions.push({tone:'bad',title:p.title,reason:`${p.disputed_invoice_count} invoice(s) are disputed`,next:'Resolve the dispute through the invoice assurance register.'});
    if (p.overdue_obligations) exceptions.push({tone:'bad',title:p.title,reason:`${p.overdue_obligations} linked contract obligation(s) are overdue`,next:'Contact the obligation owner and review service evidence.'});
    if (p.due_soon_obligations) exceptions.push({tone:'warn',title:p.title,reason:`${p.due_soon_obligations} linked contract obligation(s) due within 30 days`,next:'Plan vendor visit and evidence collection before the due date.'});
    if (p.po_id && p.approved_amount_paise>p.budget_paise) exceptions.push({tone:'bad',title:p.title,reason:'Approved purchase order exceeds the recorded requirement ceiling',next:'Review the approved scope, budget and resolution before further commitment.'});
  }
  const stage = p => p.status==='CANCELLED'?'Cancelled':!p.po_id?'Sourcing':p.disputed_invoice_count?'Invoice dispute':p.uninspected_count?'Inspection pending':p.pending_invoice_count?'Invoice review':p.po_status==='COMPLETED'?'PO completed':p.accepted_paise>0?'Delivery in progress':'Vendor commitment';
  const rows = projects.map(p=>[
    html`<strong>${p.request_no} · ${p.title}</strong><br><small>${p.required_by?`Required by ${fmtDate(p.required_by)}`:'No required-by date recorded'}</small>`,
    p.vendor_name||'Not yet awarded',
    p.po_id?badge(stage(p),p.disputed_invoice_count?'bad':p.uninspected_count||p.pending_invoice_count?'warn':p.po_status==='COMPLETED'?'good':'muted'):badge(stage(p),'warn'),
    inr(p.budget_paise),
    p.approved_amount_paise?inr(p.approved_amount_paise):'—',
    p.po_id?inr(p.accepted_paise):'—',
    p.po_id?inr(p.verified_invoice_paise):'—',
    p.po_id?html`<a href="/admin/po-fulfilment">Review delivery & invoice →</a>`:html`<a href="/admin/procurement">Review sourcing →</a>`
  ]);
  const attentionRows=exceptions.slice(0,40).map(x=>[html`<strong>${x.title}</strong><br>${badge(x.tone==='bad'?'Priority':'Review',x.tone)}`,x.reason,x.next]);
  render(r,{title:'Society project lifecycle intelligence',body:html`
    <header class="page-heading">
      <p class="eyebrow">PORTFOLIO INTELLIGENCE · DELIVERY · FINANCIAL CONTROL</p>
      <h1>Society Project & Lifecycle Intelligence</h1>
      <p class="muted">A single oversight lens across sourcing, approved purchase orders, delivery acceptance, invoice review and linked service-contract obligations. Start with the exception queue; open source registers when a decision or update is needed.</p>
    </header>
    <section class="grid-cards">
      ${card('Portfolio records',String(projects.length),'Procurement-led project anchors')}
      ${card('Open sourcing',String(openSourcing),'Requirements awaiting award')}
      ${card('Open delivery',String(active.length),'Not cancelled or marked PO complete')}
      ${card('Priority signals',String(exceptions.length),'Workflow checks needing attention',exceptions.length?'warn':'good')}
      ${card('Approved commitments',inr(committed),'Purchase orders, not cash paid')}
      ${card('Accepted delivery',inr(accepted),'Inspected accepted value')}
      ${card('Verified invoices',inr(verified),'Invoice review status only')}
    </section>
    <section class="panel">
      <h2>Project attention radar</h2>
      <p class="muted">Prioritised prompts based on recorded fields. They are not proof of vendor failure, loss, misconduct or legal non-compliance.</p>
      ${attentionRows.length?table([{label:'Project'},{label:'Signal'},{label:'Recommended next step'}],attentionRows):html`<div class="notice">No project lifecycle exceptions were found in the current records. This is not a completeness certificate.</div>`}
    </section>
    <section class="panel">
      <h2>Project portfolio</h2>
      <p class="muted">Each row starts from a procurement requirement. A project without a purchase order remains in sourcing. Amounts are shown as distinct control stages and must not be added together.</p>
      ${table([{label:'Project / requirement'},{label:'Vendor'},{label:'Current stage'},{label:'Budget ceiling'},{label:'PO commitment'},{label:'Accepted delivery'},{label:'Verified invoices'},{label:'Next register'}],rows,{empty:'No procurement-led project records yet. Start in Procurement Intelligence.'})}
      <p><a href="/admin/procurement">Procurement & quotations →</a> · <a href="/admin/po-fulfilment">Delivery & invoice assurance →</a> · <a href="/admin/contracts">Contracts & obligations →</a></p>
    </section>
    <section class="panel">
      <h2>Lifecycle control gates</h2>
      <div class="grid-cards">
        ${card('01 · Decide','Governance','Confirm the minutes, resolution and authority in the governance register.')}
        ${card('02 · Source','Procurement','Compare quotations, declarations, scope and budget.')}
        ${card('03 · Commit','Purchase order','Review the approved vendor and recorded commitment.')}
        ${card('04 · Accept','Delivery','Record receipt, independent inspection and accepted value.')}
        ${card('05 · Verify','Invoice','Check invoice values against accepted delivery and evidence.')}
        ${card('06 · Sustain','Contracts','Track service visits, obligations, renewals and asset history.')}
      </div>
    </section>
    <p class="notice">Coverage boundary: this portfolio uses procurement requirements as project anchors. Routine repairs, self-managed projects and work orders without a procurement link may not appear as projects here. Approved PO commitment, accepted delivery and verified invoice totals are different measures; none is a bank-payment or final-cost certificate. No records are changed by this dashboard.</p>
  `});
}

export function projectLifecycleRoutes(router) {
  router.get('/admin/project-lifecycle', projectLifecyclePage);
}
