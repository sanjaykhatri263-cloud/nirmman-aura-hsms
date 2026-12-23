import { addDays, istDate } from './dates.js';
import { many } from './db.js';
import { badge, card, fmtDate, html, inr, table } from './html.js';
import { render, requireUser } from './pages/common.js';

const PRIORITY={BLOCKER:0,HIGH:1,REVIEW:2,INFO:3};

/**
 * Read-only, source-linked procurement assurance snapshot.
 * Signals are deterministic review prompts from recorded fields, not legal or fraud findings.
 */
export function procurementAssuranceSnapshot(db,today=istDate()){
  const rows=many(db,`SELECT p.*,
      x.resolution_no,x.outcome AS resolution_outcome,
      (SELECT COUNT(*) FROM procurement_quotes q0 WHERE q0.request_id=p.id) AS quote_count,
      q.quote_ref,q.vendor_id AS quote_vendor_id,q.amount_paise AS quote_amount_paise,
      q.tax_paise AS quote_tax_paise,q.validity_until AS quote_validity_until,
      q.evidence_reference AS quote_evidence_reference,
      po.id AS po_id,po.po_no,po.vendor_id AS po_vendor_id,
      po.approved_amount_paise,po.status AS po_status,
      COALESCE((SELECT SUM(d.received_paise) FROM purchase_order_deliveries d WHERE d.purchase_order_id=po.id),0) AS received_paise,
      COALESCE((SELECT SUM(d.accepted_paise) FROM purchase_order_deliveries d WHERE d.purchase_order_id=po.id),0) AS accepted_paise,
      COALESCE((SELECT SUM(d.rejected_paise) FROM purchase_order_deliveries d WHERE d.purchase_order_id=po.id),0) AS rejected_paise,
      (SELECT COUNT(*) FROM purchase_order_deliveries d WHERE d.purchase_order_id=po.id AND d.status='RECEIVED') AS pending_inspections,
      COALESCE((SELECT SUM(i.total_paise) FROM vendor_invoices i WHERE i.purchase_order_id=po.id),0) AS invoice_total_paise,
      COALESCE((SELECT SUM(i.total_paise) FROM vendor_invoices i WHERE i.purchase_order_id=po.id AND i.status='VERIFIED'),0) AS verified_invoice_paise,
      (SELECT COUNT(*) FROM vendor_invoices i WHERE i.purchase_order_id=po.id AND i.status='PENDING_REVIEW') AS pending_invoice_reviews
    FROM procurement_requests p
    LEFT JOIN meeting_resolutions x ON x.id=p.resolution_id
    LEFT JOIN procurement_quotes q ON q.id=p.awarded_quote_id
    LEFT JOIN purchase_orders po ON po.request_id=p.id
    WHERE p.status!='CANCELLED'
    ORDER BY CASE p.status WHEN 'AWARDED' THEN 0 ELSE 1 END,p.created_at DESC,p.id DESC LIMIT 500`);
  const signals=[];
  const add=(row,code,severity,title,detail,next,amount=null)=>signals.push({
    code,severity,requestId:row.id,requestNo:row.request_no,title:row.title,
    poNo:row.po_no||null,detail,next,amountPaise:amount
  });
  for(const row of rows){
    const awarded=row.status==='AWARDED';
    if(awarded && row.resolution_id==null)
      add(row,'AUTHORITY_NOT_LINKED','REVIEW','Award source authority is not linked in this register','No committee resolution is linked. Another valid authority may exist outside this register; verify and attach its source reference through the approved process.','Review the award authority and preserve the source record.');
    if(awarded && row.resolution_id!=null && row.resolution_outcome!=='PASSED')
      add(row,'SOURCE_RESOLUTION_NOT_PASSED','BLOCKER','Linked source resolution is not recorded as PASSED',`Recorded outcome: ${row.resolution_outcome||'missing'}.`,'Stop downstream reliance and have the authorised governance owner review the source decision.');
    if(awarded && !row.po_id)
      add(row,'AWARD_WITHOUT_PO','HIGH','Awarded requirement has no purchase order','The requisition is marked AWARDED but no linked purchase order was found.','Review the award record and create or reconcile the authorised commitment record.');
    if(awarded && row.quote_count<3)
      add(row,'LIMITED_QUOTATION_SET','REVIEW','Limited quotation set',`${row.quote_count} quotation(s) are recorded. This is a review prompt, not a universal minimum-quote rule.`,'Confirm the applicable procurement policy and record any approved single-source or limited-competition rationale.');
    if(awarded && row.po_id && !String(row.quote_evidence_reference||'').trim())
      add(row,'AWARD_QUOTE_EVIDENCE_MISSING','HIGH','Selected quotation has no evidence reference','The awarded quote has no recorded document-vault reference.','Attach and verify the original vendor quotation before relying on the award.');
    if(awarded && row.quote_validity_until && row.awarded_at && row.quote_validity_until<row.awarded_at.slice(0,10))
      add(row,'QUOTE_EXPIRED_AT_AWARD','HIGH','Selected quotation had expired by award date',`Quote validity ended ${fmtDate(row.quote_validity_until)}; award recorded ${fmtDate(row.awarded_at.slice(0,10))}.`,'Verify vendor revalidation or a documented extension; do not infer acceptance from the expired quote.');
    if(row.po_id){
      const quoteTotal=(row.quote_amount_paise||0)+(row.quote_tax_paise||0);
      if(row.po_vendor_id!==row.quote_vendor_id)
        add(row,'PO_VENDOR_QUOTE_MISMATCH','BLOCKER','Purchase-order vendor differs from selected quotation','The PO vendor ID does not match the vendor on the selected quote.','Freeze further processing and reconcile the authorised award and PO source records.');
      if(row.approved_amount_paise>row.budget_paise)
        add(row,'PO_EXCEEDS_BUDGET','BLOCKER','Purchase order exceeds recorded budget ceiling',`PO ${inr(row.approved_amount_paise)} · budget ${inr(row.budget_paise)}.`,'Obtain and verify the required budget variation authority before further commitment.',row.approved_amount_paise-row.budget_paise);
      if(quoteTotal>0 && row.approved_amount_paise!==quoteTotal)
        add(row,'PO_QUOTE_VALUE_VARIANCE','REVIEW','Purchase-order value differs from selected quotation',`PO ${inr(row.approved_amount_paise)} · selected quote total ${inr(quoteTotal)}.`,'Reconcile taxes, scope, arithmetic and approved variations against source documents.',row.approved_amount_paise-quoteTotal);
      if(row.accepted_paise>row.approved_amount_paise)
        add(row,'ACCEPTANCE_EXCEEDS_PO','BLOCKER','Accepted value exceeds purchase-order commitment',`Accepted ${inr(row.accepted_paise)} · PO ${inr(row.approved_amount_paise)}.`,'Stop acceptance/payment processing and investigate the commitment and receipt records.',row.accepted_paise-row.approved_amount_paise);
      if(row.pending_inspections>0)
        add(row,'RECEIPT_AWAITING_INSPECTION','HIGH','Receipt is awaiting independent inspection',`${row.pending_inspections} delivery record(s) remain in RECEIVED status.`,'Assign an eligible independent inspector; do not treat receipt as accepted.');
      if(row.invoice_total_paise>row.accepted_paise)
        add(row,'INVOICES_EXCEED_ACCEPTED','BLOCKER','Captured invoice total exceeds independently accepted value',`Invoices ${inr(row.invoice_total_paise)} · accepted ${inr(row.accepted_paise)}.`,'Hold invoice progression and reconcile invoice lines against inspected acceptance.',row.invoice_total_paise-row.accepted_paise);
      if(row.verified_invoice_paise>row.accepted_paise)
        add(row,'VERIFIED_INVOICES_EXCEED_ACCEPTED','BLOCKER','Verified invoice total exceeds accepted value',`Verified invoices ${inr(row.verified_invoice_paise)} · accepted ${inr(row.accepted_paise)}.`,'Escalate to the independent finance reviewer; reconcile the underlying invoice and acceptance records.',row.verified_invoice_paise-row.accepted_paise);
      if(row.pending_invoice_reviews>0)
        add(row,'INVOICE_REVIEW_PENDING','REVIEW','Vendor invoice awaits independent review',`${row.pending_invoice_reviews} invoice(s) are awaiting review.`,'Complete maker-checker review against PO, accepted delivery and original tax invoice.');
      if(row.required_by && row.required_by<today && !['COMPLETED','CANCELLED'].includes(row.po_status))
        add(row,'DELIVERY_DATE_PASSED','REVIEW','Required-by date has passed while PO remains open',`Required by ${fmtDate(row.required_by)} · PO status ${row.po_status}.`,'Record the vendor update, revised milestone authority and accountable follow-up.');
    }
  }
  signals.sort((a,b)=>PRIORITY[a.severity]-PRIORITY[b.severity]||a.requestNo.localeCompare(b.requestNo)||a.code.localeCompare(b.code));
  const counts={BLOCKER:0,HIGH:0,REVIEW:0,INFO:0};
  for(const signal of signals)counts[signal.severity]++;
  return Object.freeze({
    asOf:today,
    requestCount:rows.length,
    awardedCount:rows.filter(x=>x.status==='AWARDED').length,
    purchaseOrderCount:rows.filter(x=>x.po_id!=null).length,
    openInspectionCount:rows.reduce((n,x)=>n+x.pending_inspections,0),
    pendingInvoiceReviewCount:rows.reduce((n,x)=>n+x.pending_invoice_reviews,0),
    committedPaise:rows.reduce((n,x)=>n+(x.approved_amount_paise||0),0),
    acceptedPaise:rows.reduce((n,x)=>n+x.accepted_paise,0),
    invoicedPaise:rows.reduce((n,x)=>n+x.invoice_total_paise,0),
    counts:Object.freeze(counts),
    signals:Object.freeze(signals.map(x=>Object.freeze(x))),
    rows:Object.freeze(rows.map(x=>Object.freeze({
      id:x.id,requestNo:x.request_no,title:x.title,status:x.status,budgetPaise:x.budget_paise,
      resolutionNo:x.resolution_no||null,resolutionOutcome:x.resolution_outcome||null,
      quoteCount:x.quote_count,poNo:x.po_no||null,poStatus:x.po_status||null,
      committedPaise:x.approved_amount_paise||0,receivedPaise:x.received_paise,
      acceptedPaise:x.accepted_paise,rejectedPaise:x.rejected_paise,
      invoicePaise:x.invoice_total_paise,verifiedInvoicePaise:x.verified_invoice_paise
    })))
  });
}

function procurementAssurancePage(r){
  requireUser(r,'admin.view');
  const snapshot=procurementAssuranceSnapshot(r.c.db);
  const severityTone={BLOCKER:'bad',HIGH:'warn',REVIEW:'warn',INFO:'muted'};
  const signalRows=snapshot.signals.map(s=>[
    html`<strong>${s.title}</strong><br><small>${s.requestNo}${s.poNo?' · '+s.poNo:''} · ${s.code}</small>`,
    badge(s.severity,severityTone[s.severity]),
    s.detail,
    s.next,
    s.amountPaise==null?'—':inr(s.amountPaise)
  ]);
  const chainRows=snapshot.rows.map(x=>[
    html`<strong>${x.requestNo}</strong><br>${x.title}`,
    x.resolutionNo?html`${x.resolutionNo}<br><small>${x.resolutionOutcome||'Outcome unavailable'}</small>`:'Not linked',
    x.quoteCount,
    x.poNo||'No PO',
    x.poStatus||'—',
    inr(x.committedPaise),
    inr(x.acceptedPaise),
    inr(x.invoicePaise)
  ]);
  render(r,{title:'Procurement assurance radar',body:html`
    <header class="page-heading">
      <p class="eyebrow">CLEARBLOCK INTELLIGENCE · COMMITMENT-TO-EVIDENCE</p>
      <h1>Procurement Assurance Radar</h1>
      <p class="muted">One read-only view across requisition, committee authority, quotation, purchase order, independent receipt inspection and invoice review. Every signal points back to source registers; nothing is automatically approved, changed or paid.</p>
      <p><a href="/admin/procurement">Open procurement register →</a> · <a href="/admin/po-fulfilment">Open delivery & invoice assurance →</a> · <a href="/admin/contracts">Open contract lifecycle →</a></p>
    </header>
    <section class="grid-cards">
      ${card('Recorded requirements',String(snapshot.requestCount),'Non-cancelled requisitions')}
      ${card('Awarded',String(snapshot.awardedCount),'Recorded as awarded')}
      ${card('Committed value',inr(snapshot.committedPaise),'Purchase orders in current register')}
      ${card('Accepted value',inr(snapshot.acceptedPaise),'Independent inspection records')}
      ${card('Captured invoices',inr(snapshot.invoicedPaise),'Includes pending and disputed')}
      ${card('Pending inspections',String(snapshot.openInspectionCount),'Receipt not yet inspected',snapshot.openInspectionCount?'warn':'good')}
    </section>
    <section class="panel">
      <h2>Decision & delivery exception queue</h2>
      <p class="muted">As of ${fmtDate(snapshot.asOf)}. These are deterministic record-based review prompts, not findings of fraud, legal non-compliance or vendor misconduct. A missing link may mean evidence exists elsewhere; verify before drawing conclusions.</p>
      <div class="grid-cards">
        ${card('Blockers',String(snapshot.counts.BLOCKER),'Stop and reconcile',snapshot.counts.BLOCKER?'bad':'good')}
        ${card('High priority',String(snapshot.counts.HIGH),'Human intervention needed',snapshot.counts.HIGH?'warn':'good')}
        ${card('Review prompts',String(snapshot.counts.REVIEW),'Confirm policy and source')}
      </div>
      ${table([{label:'Signal / source'},{label:'Priority'},{label:'Why surfaced'},{label:'Suggested human action'},{label:'Variance'}],signalRows,{empty:'No signals were generated from the currently recorded procurement fields. This is not a completeness or compliance certificate.'})}
    </section>
    <section class="panel">
      <h2>End-to-end commitment ledger</h2>
      <p class="muted">The amounts are deliberately separated: commitment is not receipt, receipt is not acceptance, and acceptance is not invoice approval or payment.</p>
      ${table([{label:'Requirement'},{label:'Committee authority'},{label:'Quotes'},{label:'PO'},{label:'PO state'},{label:'Committed'},{label:'Accepted'},{label:'Invoiced'}],chainRows,{empty:'No procurement requirements recorded.'})}
    </section>
    <p class="notice">This radar reads the current application records only. It does not verify source documents, determine legal authority, assess GST/TDS treatment, certify vendor performance, create vouchers, authorise bank transactions or replace independent professional review. Confirm coverage and source evidence before relying on a clear or empty dashboard.</p>
  `});
}

export function procurementAssuranceRoutes(router){
  router.get('/admin/procurement-assurance',procurementAssurancePage);
}
