import { many, one } from './db.js';
import { badge, card, html, inr, table } from './html.js';
import { render, requireUser } from './pages/common.js';

/**
 * Read-only lifecycle assurance. Values at different stages are deliberately never summed:
 * a PO, accepted delivery, invoice, voucher and bank line can describe the same underlying work.
 */
export function financeAssuranceSnapshot(db) {
  const orders = many(db,`SELECT po.id,po.po_no,po.status,po.approved_amount_paise,po.issued_at,
      v.name AS vendor_name,p.title AS requirement,
      COALESCE((SELECT SUM(d.accepted_paise) FROM purchase_order_deliveries d
        WHERE d.purchase_order_id=po.id AND d.status IN ('ACCEPTED','PARTIALLY_ACCEPTED')),0) AS accepted_paise,
      COALESCE((SELECT SUM(d.received_paise) FROM purchase_order_deliveries d
        WHERE d.purchase_order_id=po.id AND d.status='RECEIVED'),0) AS awaiting_inspection_paise,
      COALESCE((SELECT SUM(i.total_paise) FROM vendor_invoices i WHERE i.purchase_order_id=po.id),0) AS invoiced_paise,
      COALESCE((SELECT SUM(i.total_paise) FROM vendor_invoices i WHERE i.purchase_order_id=po.id AND i.status='VERIFIED'),0) AS verified_invoice_paise,
      (SELECT COUNT(*) FROM vendor_invoices i WHERE i.purchase_order_id=po.id AND i.status='PENDING_REVIEW') AS pending_invoice_count,
      (SELECT COUNT(*) FROM vendor_invoices i WHERE i.purchase_order_id=po.id AND i.status='DISPUTED') AS disputed_invoice_count
    FROM purchase_orders po JOIN vendors v ON v.id=po.vendor_id
    JOIN procurement_requests p ON p.id=po.request_id
    WHERE po.status!='CANCELLED' ORDER BY po.issued_at DESC,po.id DESC`);

  const invoiceRows = many(db,`SELECT i.id,i.invoice_ref,i.invoice_date,i.total_paise,i.status,
      po.po_no,v.name AS vendor_name,
      COALESCE((SELECT SUM(l.allocated_paise) FROM vendor_invoice_voucher_links l
        JOIN vouchers x ON x.id=l.voucher_id WHERE l.vendor_invoice_id=i.id AND x.status='PENDING_APPROVAL'),0) AS pending_allocated_paise,
      COALESCE((SELECT SUM(l.allocated_paise) FROM vendor_invoice_voucher_links l
        JOIN vouchers x ON x.id=l.voucher_id WHERE l.vendor_invoice_id=i.id AND x.status='APPROVED'),0) AS approved_allocated_paise,
      COALESCE((SELECT SUM(l.allocated_paise) FROM vendor_invoice_voucher_links l
        JOIN vouchers x ON x.id=l.voucher_id WHERE l.vendor_invoice_id=i.id AND x.status='REJECTED'),0) AS rejected_allocated_paise,
      COALESCE((SELECT SUM(x.net_paise) FROM vendor_invoice_voucher_links l
        JOIN vouchers x ON x.id=l.voucher_id JOIN bank_statement_lines b ON b.match_type='VOUCHER' AND b.match_id=x.id
        WHERE l.vendor_invoice_id=i.id AND x.status='APPROVED'),0) AS bank_matched_net_paise
    FROM vendor_invoices i JOIN purchase_orders po ON po.id=i.purchase_order_id
    JOIN vendors v ON v.id=i.vendor_id ORDER BY i.invoice_date DESC,i.id DESC`);

  const voucherSummary = one(db,`SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN v.status='PENDING_APPROVAL' THEN 1 ELSE 0 END) AS pending_count,
      SUM(CASE WHEN v.status='APPROVED' THEN 1 ELSE 0 END) AS approved_count,
      SUM(CASE WHEN v.status='REJECTED' THEN 1 ELSE 0 END) AS rejected_count,
      COALESCE(SUM(CASE WHEN v.status='APPROVED' THEN v.gross_paise ELSE 0 END),0) AS approved_gross_paise,
      COALESCE(SUM(CASE WHEN v.status='APPROVED' THEN v.net_paise ELSE 0 END),0) AS approved_net_paise,
      SUM(CASE WHEN v.status='APPROVED' AND NOT EXISTS
        (SELECT 1 FROM bank_statement_lines b WHERE b.match_type='VOUCHER' AND b.match_id=v.id) THEN 1 ELSE 0 END) AS approved_unmatched_count,
      COALESCE(SUM(CASE WHEN v.status='APPROVED' AND NOT EXISTS
        (SELECT 1 FROM bank_statement_lines b WHERE b.match_type='VOUCHER' AND b.match_id=v.id) THEN v.net_paise ELSE 0 END),0) AS approved_unmatched_net_paise,
      SUM(CASE WHEN v.status='APPROVED' AND NOT EXISTS
        (SELECT 1 FROM vendor_invoice_voucher_links l WHERE l.voucher_id=v.id) THEN 1 ELSE 0 END) AS approved_without_invoice_count
    FROM vouchers v`);

  const bankSummary = one(db,`SELECT COUNT(*) AS line_count,
      SUM(CASE WHEN match_type IS NOT NULL THEN 1 ELSE 0 END) AS matched_count,
      SUM(CASE WHEN match_type IS NULL THEN 1 ELSE 0 END) AS unmatched_count,
      COALESCE(SUM(CASE WHEN match_type IS NULL THEN debit_paise ELSE 0 END),0) AS unmatched_debit_paise,
      COALESCE(SUM(CASE WHEN match_type IS NULL THEN credit_paise ELSE 0 END),0) AS unmatched_credit_paise,
      COALESCE(SUM(CASE WHEN match_type='VOUCHER' THEN debit_paise ELSE 0 END),0) AS matched_voucher_debit_paise
    FROM bank_statement_lines`);

  const totals = {
    committed: orders.reduce((n,x)=>n+x.approved_amount_paise,0),
    accepted: orders.reduce((n,x)=>n+x.accepted_paise,0),
    awaitingInspection: orders.reduce((n,x)=>n+x.awaiting_inspection_paise,0),
    invoiced: orders.reduce((n,x)=>n+x.invoiced_paise,0),
    verified: orders.reduce((n,x)=>n+x.verified_invoice_paise,0),
    pendingInvoices: invoiceRows.filter(x=>x.status==='PENDING_REVIEW').length,
    disputedInvoices: invoiceRows.filter(x=>x.status==='DISPUTED').length,
    invoiceBalance: invoiceRows.filter(x=>x.status==='VERIFIED').reduce((n,x)=>n+Math.max(0,x.total_paise-x.pending_allocated_paise-x.approved_allocated_paise),0),
    pendingVoucherAllocation: invoiceRows.reduce((n,x)=>n+x.pending_allocated_paise,0),
    approvedVoucherAllocation: invoiceRows.reduce((n,x)=>n+x.approved_allocated_paise,0),
    bankMatchedVoucherNet: invoiceRows.reduce((n,x)=>n+x.bank_matched_net_paise,0),
  };

  const exceptions=[];
  for(const po of orders){
    if(po.awaiting_inspection_paise>0) exceptions.push({severity:'warn',title:'Delivery inspection pending',detail:po.po_no+' · '+po.vendor_name+' · '+inr(po.awaiting_inspection_paise),action:'Assign an independent inspector and record the inspection result.',href:'/admin/po-fulfilment'});
    if(po.accepted_paise>po.approved_amount_paise) exceptions.push({severity:'bad',title:'Accepted value exceeds PO commitment',detail:po.po_no+' · '+po.vendor_name+' · '+inr(po.accepted_paise-po.approved_amount_paise)+' above commitment',action:'Check approved PO variation, inspection records and source evidence.',href:'/admin/po-fulfilment'});
    if(po.invoiced_paise>po.accepted_paise) exceptions.push({severity:'bad',title:'Invoice value exceeds accepted delivery value',detail:po.po_no+' · '+po.vendor_name+' · '+inr(po.invoiced_paise-po.accepted_paise)+' difference',action:'Review invoice scope, tax treatment and accepted milestone values; do not assume the difference is an error.',href:'/admin/po-fulfilment'});
    if(po.accepted_paise>po.invoiced_paise) exceptions.push({severity:'info',title:'Accepted work has no corresponding invoice value yet',detail:po.po_no+' · '+po.vendor_name+' · '+inr(po.accepted_paise-po.invoiced_paise)+' accepted not invoiced',action:'Check invoice submission terms and whether the vendor invoice is still awaited.',href:'/admin/po-fulfilment'});
    if(po.pending_invoice_count>0) exceptions.push({severity:'warn',title:'Invoice review pending',detail:po.po_no+' · '+po.vendor_name+' · '+po.pending_invoice_count+' invoice(s)',action:'A different authorised checker should review the source invoice and acceptance evidence.',href:'/admin/po-fulfilment'});
    if(po.disputed_invoice_count>0) exceptions.push({severity:'bad',title:'Disputed invoice requires resolution',detail:po.po_no+' · '+po.vendor_name+' · '+po.disputed_invoice_count+' invoice(s)',action:'Resolve the dispute against PO, inspection and source invoice before further processing.',href:'/admin/po-fulfilment'});
  }
  for(const invoice of invoiceRows){
    if(invoice.status==='VERIFIED' && invoice.approved_allocated_paise+invoice.pending_allocated_paise>invoice.total_paise)
      exceptions.push({severity:'bad',title:'Voucher allocations exceed invoice total',detail:invoice.invoice_ref+' · '+invoice.vendor_name,action:'Stop further processing and investigate the allocation ledger.',href:'/admin/po-fulfilment'});
    if(invoice.status==='VERIFIED' && invoice.approved_allocated_paise>invoice.bank_matched_net_paise)
      exceptions.push({severity:'warn',title:'Approved invoice-linked voucher has no complete bank evidence',detail:invoice.invoice_ref+' · '+invoice.vendor_name+' · approved allocation '+inr(invoice.approved_allocated_paise)+'; bank matched net '+inr(invoice.bank_matched_net_paise),action:'Review bank statement lines and match the approved voucher when the exact debit and supporting details agree.',href:'/admin/bank-reconciliation'});
  }
  if(voucherSummary.approved_unmatched_count>0) exceptions.push({severity:'warn',title:'Approved vouchers await bank matching',detail:voucherSummary.approved_unmatched_count+' voucher(s) · '+inr(voucherSummary.approved_unmatched_net_paise)+' net',action:'Compare statement debit, date, UTR and payee; match only after human verification.',href:'/admin/bank-reconciliation'});
  if(voucherSummary.approved_without_invoice_count>0) exceptions.push({severity:'info',title:'Approved vouchers are not linked to verified invoices',detail:voucherSummary.approved_without_invoice_count+' voucher(s)',action:'Check whether these are legitimate non-invoice expenses or legacy records; do not force a link.',href:'/admin/vouchers'});
  if(bankSummary.unmatched_count>0) exceptions.push({severity:'warn',title:'Bank statement lines remain unmatched',detail:bankSummary.unmatched_count+' line(s) · '+inr(bankSummary.unmatched_debit_paise)+' debits and '+inr(bankSummary.unmatched_credit_paise)+' credits',action:'Investigate unmatched lines. An exact amount alone is not sufficient to confirm a match.',href:'/admin/bank-reconciliation'});

  const severityRank={bad:0,warn:1,info:2};
  exceptions.sort((a,b)=>severityRank[a.severity]-severityRank[b.severity]);
  return {orders,invoiceRows,totals,voucherSummary,bankSummary,exceptions};
}

function financeAssurancePage(r){
  requireUser(r,'admin.view');
  const s=financeAssuranceSnapshot(r.c.db);
  const {totals:t,voucherSummary:v,bankSummary:b}=s;
  const exceptionRows=s.exceptions.slice(0,40);
  render(r,{title:'Financial control cockpit',body:html`
    <header class="page-heading">
      <p class="eyebrow">AURA INTELLIGENCE · CONNECTED FINANCIAL CONTROL</p>
      <h1>Financial control cockpit</h1>
      <p class="muted">One view from approved commitment to accepted work, verified invoice, voucher approval and bank evidence. Each amount stays in its own lifecycle stage—never add these columns together.</p>
      <p><a href="/admin/procurement">Procurement</a> · <a href="/admin/po-fulfilment">Delivery & invoice assurance</a> · <a href="/admin/vouchers">Vouchers</a> · <a href="/admin/bank-reconciliation">Bank reconciliation</a> · <a href="/admin/finance">Budget vs actual</a></p>
    </header>
    <section class="grid-cards">
      ${card('PO commitments',inr(t.committed),'Issued, excluding cancelled')}
      ${card('Accepted work',inr(t.accepted),'Independently inspected')}
      ${card('Awaiting inspection',inr(t.awaitingInspection),'Received, not accepted',t.awaitingInspection?'warn':'good')}
      ${card('Invoices captured',inr(t.invoiced),'All invoice review states')}
      ${card('Verified invoices',inr(t.verified),'Independent invoice review')}
      ${card('Approved voucher net',inr(v.approved_net_paise),'Approved ledger net; not bank-confirmed')}
      ${card('Bank-matched voucher debits',inr(b.matched_voucher_debit_paise),'Matched statement lines')}
      ${card('Open exceptions',String(s.exceptions.length),'Evidence-led follow-up queue',s.exceptions.length?'warn':'good')}
    </section>
    <section class="panel">
      <h2>Committee action queue</h2>
      <p class="muted">Sorted with higher-risk evidence differences first. Each item explains what was found and the next sensible action. This is a review queue, not an automated finding of wrongdoing.</p>
      ${table([{label:'Priority'},{label:'What needs attention'},{label:'Why it matters / next action'},{label:'Open register'}],
        exceptionRows.map(x=>[badge(x.severity==='bad'?'High':x.severity==='warn'?'Review':'Follow-up',x.severity),html`<strong>${x.title}</strong><small class="muted">${x.detail}</small>`,x.action,html`<a href="${x.href}">Open source</a>`]),
        {empty:'No exceptions were detected in the records currently captured.'})}
      ${s.exceptions.length>40?html`<p class="muted">Showing the first 40 of ${s.exceptions.length} findings. Review the source registers for the complete record set.</p>`:''}
    </section>
    <section class="panel">
      <h2>Purchase order lifecycle</h2>
      <p class="muted">PO commitment, inspected acceptance and invoice capture are separate stages. Invoice amounts include recorded tax; compare scope and tax treatment before treating a difference as an exception.</p>
      ${table([{label:'PO / requirement'},{label:'Vendor'},{label:'Committed'},{label:'Accepted'},{label:'Awaiting inspection'},{label:'Invoice captured'},{label:'Verified'}],
        s.orders.map(x=>[html`<strong>${x.po_no}</strong><small class="muted">${x.requirement} · ${x.status}</small>`,x.vendor_name,inr(x.approved_amount_paise),inr(x.accepted_paise),inr(x.awaiting_inspection_paise),inr(x.invoiced_paise),inr(x.verified_invoice_paise)]),
        {empty:'No purchase orders have been recorded.'})}
    </section>
    <section class="panel">
      <h2>Verified invoice settlement bridge</h2>
      <p class="muted">Pending voucher allocations reserve invoice balance; approved allocations remain linked until rejected or corrected. Bank-matched net is shown separately because voucher gross, TDS and net payment are different amounts.</p>
      ${table([{label:'Invoice / vendor'},{label:'Status'},{label:'Invoice total'},{label:'Pending voucher allocation'},{label:'Approved allocation'},{label:'Bank-matched net'},{label:'Evidence'}],
        s.invoiceRows.map(x=>[html`<strong>${x.invoice_ref}</strong><small class="muted">${x.po_no} · ${x.vendor_name}</small>`,badge(x.status,x.status==='VERIFIED'?'good':x.status==='DISPUTED'?'bad':'warn'),inr(x.total_paise),inr(x.pending_allocated_paise),inr(x.approved_allocated_paise),inr(x.bank_matched_net_paise),x.id?'Invoice #'+x.id:'—']),
        {empty:'No vendor invoices have been captured.'})}
    </section>
    <section class="panel">
      <h2>Payment & bank control</h2>
      <div class="grid-cards">
        ${card('Vouchers awaiting approval',String(v.pending_count??0),'Maker-checker queue',(v.pending_count??0)?'warn':'good')}
        ${card('Approved vouchers without bank match',String(v.approved_unmatched_count??0),inr(v.approved_unmatched_net_paise)+' net',(v.approved_unmatched_count??0)?'warn':'good')}
        ${card('Unmatched bank statement lines',String(b.unmatched_count??0),inr(b.unmatched_debit_paise)+' debits · '+inr(b.unmatched_credit_paise)+' credits',(b.unmatched_count??0)?'warn':'good')}
        ${card('Approved vouchers without invoice link',String(v.approved_without_invoice_count??0),'May be valid non-invoice expenses',(v.approved_without_invoice_count??0)?'info':'good')}
      </div>
    </section>
    <section class="panel">
      <h2>How to read this cockpit</h2>
      <ul>
        <li><strong>Committed:</strong> approved PO amount, excluding cancelled POs.</li>
        <li><strong>Accepted:</strong> amounts recorded on independently inspected accepted or partially accepted delivery records.</li>
        <li><strong>Invoice captured:</strong> total of all invoice states, including pending and disputed. Verified invoices are a separate subset.</li>
        <li><strong>Voucher allocation:</strong> amounts allocated to invoices through pending or approved vouchers. It is not proof of bank payment.</li>
        <li><strong>Bank matched:</strong> debit lines manually matched to approved vouchers. A match is not a complete bank reconciliation or bank-balance certification.</li>
        <li><strong>Legacy / non-invoice vouchers:</strong> an unlinked voucher may be a valid expense; do not assume missing invoice linkage is an error.</li>
      </ul>
    </section>
    <p class="notice">Read-only decision support. No invoice, voucher, payment, bank match or accounting entry is created or altered here. Amount differences can arise from tax, retention, milestone terms, credit notes or incomplete records. Verify source documents and obtain CA review before accounting or statutory conclusions.</p>
  `});
}

export function financeAssuranceRoutes(router){
  router.get('/admin/finance-assurance',financeAssurancePage);
}
