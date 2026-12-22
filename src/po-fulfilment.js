import { appendAudit } from './audit.js';
import { can } from './auth.js';
import { many, one, nextCounter, run, transaction } from './db.js';
import { badge, card, field, fmtDate, form, html, inr, table } from './html.js';
import { flashRedirect, idParam, optionalDate, parseRupees, render, requireUser, text, UserError } from './pages/common.js';

const deliveryRef=n=>`DLV/${new Date().getFullYear()}/${String(n).padStart(4,'0')}`;

function fulfilmentPage(r){
  requireUser(r,'admin.view');
  const db=r.c.db;
  const orders=many(db,`SELECT po.*,p.request_no,p.title,v.name vendor_name,
    COALESCE((SELECT SUM(d.accepted_paise) FROM purchase_order_deliveries d WHERE d.purchase_order_id=po.id),0) accepted_total,
    COALESCE((SELECT SUM(i.total_paise) FROM vendor_invoices i WHERE i.purchase_order_id=po.id),0) invoiced_total
    FROM purchase_orders po JOIN procurement_requests p ON p.id=po.request_id JOIN vendors v ON v.id=po.vendor_id
    WHERE po.status!='CANCELLED' ORDER BY po.issued_at DESC LIMIT 200`);
  const deliveries=many(db,`SELECT d.*,po.po_no,v.name vendor_name,u.name receiver,iu.name inspector
    FROM purchase_order_deliveries d JOIN purchase_orders po ON po.id=d.purchase_order_id
    JOIN vendors v ON v.id=po.vendor_id JOIN users u ON u.id=d.received_by LEFT JOIN users iu ON iu.id=d.inspected_by
    ORDER BY d.delivered_on DESC,d.id DESC LIMIT 300`);
  const invoices=many(db,`SELECT i.*,po.po_no,v.name vendor_name,u.name maker,ru.name reviewer
    FROM vendor_invoices i JOIN purchase_orders po ON po.id=i.purchase_order_id
    JOIN vendors v ON v.id=i.vendor_id JOIN users u ON u.id=i.created_by LEFT JOIN users ru ON ru.id=i.reviewed_by
    ORDER BY i.invoice_date DESC,i.id DESC LIMIT 300`);
  const manageable=can(r.user,'procurement.delivery.manage'),verifier=can(r.user,'procurement.delivery.verify');
  const openOrders=orders.filter(o=>['ISSUED','ACKNOWLEDGED','IN_PROGRESS'].includes(o.status));
  render(r,{title:'PO delivery & invoice assurance',body:html`
    <header class="page-heading">
      <p class="eyebrow">AURA INTELLIGENCE · COMMITMENT TO ACCEPTANCE</p>
      <h1>Delivery, Quality & Invoice Assurance</h1>
      <p class="muted">Close the loop from purchase-order commitment to received work, independent inspection, accepted value and vendor invoice verification. No payment is initiated here.</p>
    </header>
    <section class="grid-cards">
      ${card('Open purchase orders',String(openOrders.length),'Awaiting completion')}
      ${card('Accepted value',inr(orders.reduce((n,o)=>n+o.accepted_total,0)),'Based on inspected delivery records')}
      ${card('Invoice value captured',inr(orders.reduce((n,o)=>n+o.invoiced_total,0)),'Includes pending and disputed invoices')}
      ${card('Pending inspections',String(deliveries.filter(d=>d.status==='RECEIVED').length),'Needs independent checker',deliveries.some(d=>d.status==='RECEIVED')?'warn':'good')}
    </section>
    <section class="panel">
      <h2>Purchase-order commitments & remaining acceptance</h2>
      ${table([{label:'PO / requirement'},{label:'Vendor'},{label:'Committed'},{label:'Accepted'},{label:'Invoice captured'},{label:'Balance to accept'},{label:'Status'}],
        orders.map(o=>[o.po_no+' · '+o.request_no+' '+o.title,o.vendor_name,inr(o.approved_amount_paise),inr(o.accepted_total),inr(o.invoiced_total),inr(Math.max(0,o.approved_amount_paise-o.accepted_total)),badge(o.status,o.status==='COMPLETED'?'good':'warn')]),
        {empty:'No purchase orders are available.'})}
    </section>
    <section class="panel">
      <h2>Goods / service receipt & inspection</h2>
      <p class="muted">Record each delivery, service visit or milestone separately. A receiver cannot inspect their own entry. Final acceptance must allocate the full received amount between accepted and rejected values and cite evidence.</p>
      ${table([{label:'Delivery'},{label:'PO / vendor'},{label:'Received'},{label:'Amount'},{label:'Inspection'},{label:'Receiver / checker'}],
        deliveries.map(d=>[d.delivery_ref+' · '+d.delivery_note,d.po_no+' · '+d.vendor_name,fmtDate(d.delivered_on),inr(d.received_paise),badge(d.status,d.status==='ACCEPTED'?'good':d.status==='RECEIVED'?'warn':d.status==='REJECTED'?'bad':'muted'),(d.receiver||'—')+' / '+(d.inspector||'Pending')]),
        {empty:'No delivery or service records yet.'})}
      ${manageable?html`<h3>Record a delivery / service milestone</h3>
        ${form({action:'/admin/po-fulfilment/deliveries',csrf:r.csrf,submit:'Record receipt for inspection',body:html`
          ${field({label:'Purchase order',name:'purchase_order_id',type:'select',required:true,options:[{value:'',label:'Choose open PO'},...openOrders.map(o=>({value:o.id,label:o.po_no+' · '+o.vendor_name+' · balance '+inr(Math.max(0,o.approved_amount_paise-o.accepted_total))}))]})}
          ${field({label:'Delivered / service date',name:'delivered_on',type:'date',required:true})}
          ${field({label:'Received value (₹)',name:'received',type:'number',min:'0.01',step:'0.01',required:true})}
          ${field({label:'Delivery note / milestone',name:'delivery_note',required:true,placeholder:'e.g. Q4 lift preventive service completed'})}
          ${field({label:'Delivery challan / service report reference',name:'evidence_reference',required:true,placeholder:'Document vault reference'})}
        `})}`:''}
      ${verifier?html`<h3>Independent inspection queue</h3>
        ${deliveries.filter(d=>d.status==='RECEIVED'&&d.received_by!==r.user.id).map(d=>html`<article class="signal-card">
          <strong>${d.delivery_ref} · ${d.po_no} · ${inr(d.received_paise)}</strong><p>${d.delivery_note} · received by ${d.receiver}</p>
          ${form({action:`/admin/po-fulfilment/deliveries/${d.id}/inspect`,csrf:r.csrf,submit:'Record independent inspection',body:html`
            ${field({label:'Decision',name:'decision',type:'select',options:[{value:'ACCEPTED',label:'Accept all'},{value:'PARTIALLY_ACCEPTED',label:'Partially accept'},{value:'REJECTED',label:'Reject all'}]})}
            ${field({label:'Accepted value (₹)',name:'accepted',type:'number',min:'0',step:'0.01',required:true,value:String((d.received_paise/100).toFixed(2))})}
            ${field({label:'Rejected value (₹)',name:'rejected',type:'number',min:'0',step:'0.01',required:true,value:'0'})}
            ${field({label:'Inspection findings / reason',name:'inspection_note',type:'textarea',required:true})}
            ${field({label:'Inspection evidence reference',name:'inspection_evidence',required:true})}
          `})}
        </article>`)}`:''}
    </section>
    <section class="panel">
      <h2>Vendor invoice register & independent review</h2>
      <p class="muted">Invoices can be recorded only against independently accepted value. Pending invoices reserve that value to prevent duplicate claims. Verification does not create a voucher or authorise payment.</p>
      ${table([{label:'Invoice'},{label:'PO / vendor'},{label:'Date'},{label:'Base + tax'},{label:'Total'},{label:'Evidence'},{label:'Status'},{label:'Maker / checker'}],
        invoices.map(i=>[i.invoice_ref,i.po_no+' · '+i.vendor_name,fmtDate(i.invoice_date),inr(i.base_paise)+' + '+inr(i.tax_paise),inr(i.total_paise),i.evidence_reference,badge(i.status,i.status==='VERIFIED'?'good':i.status==='DISPUTED'?'bad':'warn'),i.maker+' / '+(i.reviewer||'Pending')]),
        {empty:'No vendor invoices recorded.'})}
      ${manageable?html`<h3>Capture invoice against accepted work</h3>
        ${form({action:'/admin/po-fulfilment/invoices',csrf:r.csrf,submit:'Capture invoice for review',body:html`
          ${field({label:'Purchase order',name:'purchase_order_id',type:'select',required:true,options:[{value:'',label:'Choose PO with accepted balance'},...orders.filter(o=>o.accepted_total>o.invoiced_total).map(o=>({value:o.id,label:o.po_no+' · '+o.vendor_name+' · available accepted '+inr(o.accepted_total-o.invoiced_total)}))]})}
          ${field({label:'Vendor invoice number',name:'invoice_ref',required:true})}
          ${field({label:'Invoice date',name:'invoice_date',type:'date',required:true})}
          ${field({label:'Base amount (₹)',name:'base',type:'number',min:'0.01',step:'0.01',required:true})}
          ${field({label:'Tax (₹)',name:'tax',type:'number',min:'0',step:'0.01',value:'0'})}
          ${field({label:'Invoice document vault reference',name:'evidence_reference',required:true})}
        `})}`:''}
      ${verifier?html`<h3>Independent invoice review</h3>
        ${invoices.filter(i=>i.status==='PENDING_REVIEW'&&i.created_by!==r.user.id).map(i=>html`<article class="signal-card">
          <strong>${i.invoice_ref} · ${inr(i.total_paise)}</strong><p>${i.po_no} · ${i.vendor_name} · entered by ${i.maker}</p>
          ${form({action:`/admin/po-fulfilment/invoices/${i.id}/review`,csrf:r.csrf,submit:'Record invoice decision',body:html`
            ${field({label:'Decision',name:'decision',type:'select',options:[{value:'VERIFIED',label:'Verified against PO, acceptance and source invoice'},{value:'DISPUTED',label:'Disputed / return for correction'}]})}
            ${field({label:'Review note',name:'review_note',type:'textarea',required:true})}
          `})}
        </article>`)}`:''}
    </section>
    <p class="notice">Control boundary: receipt and inspection records are evidence references and internal approvals, not proof of legal title transfer or payment. Verify quantity, scope, tax invoice, GST treatment, warranty, contract terms and bank execution separately. This workflow does not create accounting vouchers, initiate payment or replace a professional audit.</p>
  `});
}

function createDelivery(r){
  requireUser(r,'procurement.delivery.manage');
  const db=r.c.db,poId=idParam(r.fields.purchase_order_id),date=optionalDate(r.fields.delivered_on,'Delivery date');
  const received=parseRupees(r.fields.received),note=text(r.fields.delivery_note,500),evidence=text(r.fields.evidence_reference,200);
  const po=one(db,"SELECT * FROM purchase_orders WHERE id=? AND status IN ('ISSUED','ACKNOWLEDGED','IN_PROGRESS')",poId);
  if(!po||!date||!Number.isSafeInteger(received)||received<=0||!note||!evidence)throw new UserError('Check the open purchase order, date, received value, delivery note and evidence reference.');
  const accepted=one(db,'SELECT COALESCE(SUM(accepted_paise),0) AS n FROM purchase_order_deliveries WHERE purchase_order_id=?',poId).n;
  const pending=one(db,"SELECT COALESCE(SUM(received_paise),0) AS n FROM purchase_order_deliveries WHERE purchase_order_id=? AND status='RECEIVED'",poId).n;
  if(accepted+pending+received>po.approved_amount_paise)throw new UserError('This receipt would exceed the remaining PO commitment. Record a formal PO change through committee approval before accepting more value.');
  transaction(db,()=>{
    const n=nextCounter(db,'purchase_order_delivery'),ref=deliveryRef(n),now=new Date().toISOString();
    const saved=run(db,`INSERT INTO purchase_order_deliveries(delivery_ref,purchase_order_id,delivered_on,received_paise,delivery_note,evidence_reference,received_by,created_at)
      VALUES(?,?,?,?,?,?,?,?)`,ref,poId,date,received,note,evidence,r.user.id,now);
    run(db,"UPDATE purchase_orders SET status='IN_PROGRESS' WHERE id=? AND status IN ('ISSUED','ACKNOWLEDGED')",poId);
    appendAudit(db,{actorId:r.user.id,action:'PO_DELIVERY_RECORDED',entity:'purchase_order_deliveries',entityId:saved.lastId,payload:{delivery_ref:ref,purchase_order_id:poId,received_paise:received,evidence_reference:evidence}});
  });
  flashRedirect(r,'/admin/po-fulfilment','ok','Receipt recorded and sent to independent inspection.');
}

function inspectDelivery(r){
  requireUser(r,'procurement.delivery.verify');
  const db=r.c.db,id=idParam(r.params.id),decision=text(r.fields.decision,30);
  const accepted=parseRupees(r.fields.accepted),rejected=parseRupees(r.fields.rejected);
  const note=text(r.fields.inspection_note,2000),evidence=text(r.fields.inspection_evidence,200);
  const d=one(db,'SELECT * FROM purchase_order_deliveries WHERE id=?',id);
  if(!d||d.status!=='RECEIVED')throw new UserError('This delivery is not awaiting inspection.');
  if(d.received_by===r.user.id)throw new UserError('The receiver cannot inspect their own delivery.');
  if(!['ACCEPTED','PARTIALLY_ACCEPTED','REJECTED'].includes(decision)||!Number.isSafeInteger(accepted)||!Number.isSafeInteger(rejected)||accepted<0||rejected<0||accepted+rejected!==d.received_paise||!note||!evidence)throw new UserError('Inspection values must add up exactly to the received value, with findings and evidence.');
  if((decision==='ACCEPTED'&&(accepted!==d.received_paise||rejected!==0))||(decision==='PARTIALLY_ACCEPTED'&&(accepted<=0||rejected<=0))||(decision==='REJECTED'&&(accepted!==0||rejected!==d.received_paise)))throw new UserError('Accepted and rejected amounts do not match the selected inspection decision.');
  transaction(db,()=>{
    const total=one(db,'SELECT COALESCE(SUM(accepted_paise),0) AS n FROM purchase_order_deliveries WHERE purchase_order_id=?',d.purchase_order_id).n;
    const po=one(db,'SELECT * FROM purchase_orders WHERE id=?',d.purchase_order_id);
    if(total+accepted>po.approved_amount_paise)throw new UserError('Accepted value would exceed the PO commitment.');
    const now=new Date().toISOString();
    run(db,'UPDATE purchase_order_deliveries SET accepted_paise=?,rejected_paise=?,status=?,inspected_by=?,inspected_at=?,inspection_note=? WHERE id=?',accepted,rejected,decision,r.user.id,now,note,id);
    const newTotal=total+accepted;
    run(db,"UPDATE purchase_orders SET status=? WHERE id=?",newTotal>=po.approved_amount_paise?'COMPLETED':'IN_PROGRESS',d.purchase_order_id);
    appendAudit(db,{actorId:r.user.id,action:'PO_DELIVERY_INSPECTED',entity:'purchase_order_deliveries',entityId:id,payload:{purchase_order_id:d.purchase_order_id,decision,accepted_paise:accepted,rejected_paise:rejected,evidence_reference:evidence,inspection_note:note}});
  });
  flashRedirect(r,'/admin/po-fulfilment','ok','Independent delivery inspection recorded.');
}

function createInvoice(r){
  requireUser(r,'procurement.delivery.manage');
  const db=r.c.db,poId=idParam(r.fields.purchase_order_id),invoiceRef=text(r.fields.invoice_ref,120);
  const date=optionalDate(r.fields.invoice_date,'Invoice date'),base=parseRupees(r.fields.base),tax=parseRupees(r.fields.tax||'0');
  const evidence=text(r.fields.evidence_reference,200);
  const po=one(db,'SELECT * FROM purchase_orders WHERE id=? AND status IN (\'IN_PROGRESS\',\'COMPLETED\')',poId);
  if(!po||!invoiceRef||!date||!Number.isSafeInteger(base)||base<=0||!Number.isSafeInteger(tax)||tax<0||!evidence)throw new UserError('Check the PO, invoice reference, date, positive base amount, tax and evidence.');
  const total=base+tax;
  if(!Number.isSafeInteger(total))throw new UserError('Invoice total is outside the supported range.');
  const accepted=one(db,'SELECT COALESCE(SUM(accepted_paise),0) AS n FROM purchase_order_deliveries WHERE purchase_order_id=?',poId).n;
  const invoiced=one(db,'SELECT COALESCE(SUM(total_paise),0) AS n FROM vendor_invoices WHERE purchase_order_id=?',poId).n;
  if(total>accepted-invoiced)throw new UserError('Invoice total exceeds the independently accepted value not already covered by another invoice.');
  transaction(db,()=>{
    const saved=run(db,'INSERT INTO vendor_invoices(purchase_order_id,vendor_id,invoice_ref,invoice_date,base_paise,tax_paise,total_paise,evidence_reference,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
      poId,po.vendor_id,invoiceRef,date,base,tax,total,evidence,r.user.id,new Date().toISOString());
    appendAudit(db,{actorId:r.user.id,action:'VENDOR_INVOICE_CAPTURED',entity:'vendor_invoices',entityId:saved.lastId,payload:{purchase_order_id:poId,total_paise:total,evidence_reference:evidence}});
  });
  flashRedirect(r,'/admin/po-fulfilment','ok','Invoice captured and reserved against accepted value for independent review.');
}

function reviewInvoice(r){
  requireUser(r,'procurement.delivery.verify');
  const db=r.c.db,id=idParam(r.params.id),decision=text(r.fields.decision,20),note=text(r.fields.review_note,1500);
  const invoice=one(db,'SELECT * FROM vendor_invoices WHERE id=?',id);
  if(!invoice||invoice.status!=='PENDING_REVIEW')throw new UserError('This invoice is not awaiting review.');
  if(invoice.created_by===r.user.id)throw new UserError('The invoice maker cannot verify their own invoice.');
  if(!['VERIFIED','DISPUTED'].includes(decision)||!note)throw new UserError('Choose a decision and enter the review note.');
  transaction(db,()=>{
    const now=new Date().toISOString();
    run(db,'UPDATE vendor_invoices SET status=?,reviewed_by=?,reviewed_at=?,review_note=? WHERE id=?',decision,r.user.id,now,note,id);
    appendAudit(db,{actorId:r.user.id,action:'VENDOR_INVOICE_REVIEWED',entity:'vendor_invoices',entityId:id,payload:{decision,review_note:note,purchase_order_id:invoice.purchase_order_id,total_paise:invoice.total_paise}});
  });
  flashRedirect(r,'/admin/po-fulfilment','ok','Invoice review decision recorded. No payment was initiated.');
}

export function poFulfilmentRoutes(router){
  router.get('/admin/po-fulfilment',fulfilmentPage)
    .post('/admin/po-fulfilment/deliveries',createDelivery,{back:'/admin/po-fulfilment'})
    .post('/admin/po-fulfilment/deliveries/:id/inspect',inspectDelivery,{back:'/admin/po-fulfilment'})
    .post('/admin/po-fulfilment/invoices',createInvoice,{back:'/admin/po-fulfilment'})
    .post('/admin/po-fulfilment/invoices/:id/review',reviewInvoice,{back:'/admin/po-fulfilment'});
}
