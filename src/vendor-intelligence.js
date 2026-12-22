import { many } from './db.js';
import { badge, card, fmtDate, html, inr, table } from './html.js';
import { render, requireUser } from './pages/common.js';

export function vendorIntelligenceSnapshot(db, asOf=new Date().toISOString().slice(0,10)) {
  const since=new Date(new Date(asOf+'T00:00:00Z').getTime()-365*86400000).toISOString().slice(0,10);
  const rows=many(db,`SELECT v.id,v.name,v.category,v.active,
    (SELECT COUNT(*) FROM purchase_orders po WHERE po.vendor_id=v.id AND substr(po.issued_at,1,10) BETWEEN ? AND ?) po_count_365,
    (SELECT COALESCE(SUM(po.approved_amount_paise),0) FROM purchase_orders po WHERE po.vendor_id=v.id AND substr(po.issued_at,1,10) BETWEEN ? AND ?) committed_paise_365,
    (SELECT COALESCE(SUM(d.accepted_paise),0) FROM purchase_order_deliveries d JOIN purchase_orders po ON po.id=d.purchase_order_id
      WHERE po.vendor_id=v.id AND d.delivered_on BETWEEN ? AND ?) accepted_paise_365,
    (SELECT COALESCE(SUM(d.rejected_paise),0) FROM purchase_order_deliveries d JOIN purchase_orders po ON po.id=d.purchase_order_id
      WHERE po.vendor_id=v.id AND d.delivered_on BETWEEN ? AND ?) rejected_paise_365,
    (SELECT COALESCE(SUM(d.received_paise),0) FROM purchase_order_deliveries d JOIN purchase_orders po ON po.id=d.purchase_order_id
      WHERE po.vendor_id=v.id AND d.status='RECEIVED' AND d.delivered_on BETWEEN ? AND ?) pending_inspection_paise_365,
    (SELECT COUNT(*) FROM purchase_order_deliveries d JOIN purchase_orders po ON po.id=d.purchase_order_id
      WHERE po.vendor_id=v.id AND d.status='RECEIVED' AND d.delivered_on BETWEEN ? AND ?) pending_inspections_365,
    (SELECT COUNT(*) FROM vendor_invoices i WHERE i.vendor_id=v.id AND i.invoice_date BETWEEN ? AND ?) invoice_count_365,
    (SELECT COALESCE(SUM(i.total_paise),0) FROM vendor_invoices i WHERE i.vendor_id=v.id AND i.status='VERIFIED' AND i.invoice_date BETWEEN ? AND ?) verified_invoice_paise_365,
    (SELECT COALESCE(SUM(i.total_paise),0) FROM vendor_invoices i WHERE i.vendor_id=v.id AND i.status='PENDING_REVIEW' AND i.invoice_date BETWEEN ? AND ?) pending_invoice_paise_365,
    (SELECT COUNT(*) FROM vendor_invoices i WHERE i.vendor_id=v.id AND i.status='PENDING_REVIEW' AND i.invoice_date BETWEEN ? AND ?) pending_invoice_count_365,
    (SELECT COALESCE(SUM(i.total_paise),0) FROM vendor_invoices i WHERE i.vendor_id=v.id AND i.status='DISPUTED' AND i.invoice_date BETWEEN ? AND ?) disputed_invoice_paise_365,
    (SELECT COUNT(*) FROM vendor_invoices i WHERE i.vendor_id=v.id AND i.status='DISPUTED' AND i.invoice_date BETWEEN ? AND ?) disputed_invoice_count_365,
    (SELECT COUNT(*) FROM service_contracts c WHERE c.vendor_id=v.id AND c.status='ACTIVE' AND c.start_on<=? AND c.end_on>=?) active_contracts,
    (SELECT COALESCE(SUM(c.value_paise),0) FROM service_contracts c WHERE c.vendor_id=v.id AND c.status='ACTIVE' AND c.start_on<=? AND c.end_on>=?) active_contract_value_paise,
    (SELECT COUNT(*) FROM contract_service_visits sv JOIN service_contracts c ON c.id=sv.contract_id
      WHERE c.vendor_id=v.id AND sv.service_on BETWEEN ? AND ?) visits_365,
    (SELECT COUNT(*) FROM contract_service_visits sv JOIN service_contracts c ON c.id=sv.contract_id
      WHERE c.vendor_id=v.id AND sv.result!='COMPLETED' AND sv.service_on BETWEEN ? AND ?) noncompleted_visits_365,
    (SELECT COUNT(*) FROM assets a WHERE a.vendor_id=v.id AND a.status!='RETIRED') assigned_assets,
    (SELECT COUNT(*) FROM vouchers x WHERE x.vendor_id=v.id AND x.status='APPROVED'
      AND x.paid_on BETWEEN ? AND ?) linked_vouchers_365,
    (SELECT COALESCE(SUM(x.gross_paise),0) FROM vouchers x WHERE x.vendor_id=v.id
      AND x.status='APPROVED' AND x.paid_on BETWEEN ? AND ?) linked_voucher_gross_paise_365,
    (SELECT COUNT(*) FROM vouchers x WHERE x.vendor_id IS NULL AND lower(trim(x.vendor_name))=lower(trim(v.name))
      AND x.status='APPROVED' AND x.paid_on BETWEEN ? AND ?) legacy_name_matched_vouchers_365,
    (SELECT COALESCE(SUM(x.gross_paise),0) FROM vouchers x WHERE x.vendor_id IS NULL AND lower(trim(x.vendor_name))=lower(trim(v.name))
      AND x.status='APPROVED' AND x.paid_on BETWEEN ? AND ?) legacy_name_matched_voucher_gross_paise_365
    FROM vendors v ORDER BY v.active DESC,v.name COLLATE NOCASE`,
    since,asOf,since,asOf,since,asOf,since,asOf,since,asOf,since,asOf,since,asOf,since,asOf,
    since,asOf,since,asOf,since,asOf,since,asOf,asOf,asOf,asOf,asOf,
    since,asOf,since,asOf,since,asOf,since,asOf,since,asOf,since,asOf);
  const summary={
    vendors:rows.length,
    activeVendors:rows.filter(x=>x.active).length,
    committed:rows.reduce((n,x)=>n+x.committed_paise_365,0),
    accepted:rows.reduce((n,x)=>n+x.accepted_paise_365,0),
    rejected:rows.reduce((n,x)=>n+x.rejected_paise_365,0),
    pendingInspection:rows.reduce((n,x)=>n+x.pending_inspection_paise_365,0),
    pendingInvoices:rows.reduce((n,x)=>n+x.pending_invoice_paise_365,0),
    disputedInvoices:rows.reduce((n,x)=>n+x.disputed_invoice_paise_365,0),
    verifiedInvoices:rows.reduce((n,x)=>n+x.verified_invoice_paise_365,0),
    noncompletedVisits:rows.reduce((n,x)=>n+x.noncompleted_visits_365,0),
  };
  return {rows,summary,since,asOf};
}

function vendorIntelligencePage(r) {
  requireUser(r,'admin.view');
  const {rows,summary,since,asOf}=vendorIntelligenceSnapshot(r.c.db);
  const flagged=rows.filter(v=>v.pending_inspections_365||v.pending_invoice_count_365||v.disputed_invoice_count_365||v.noncompleted_visits_365);
  render(r,{title:'Vendor intelligence & assurance',body:html`
    <header class="page-heading">
      <p class="eyebrow">NIRMMAN INTELLIGENCE · THIRD-PARTY ASSURANCE</p>
      <h1>Vendor intelligence & assurance</h1>
      <p class="muted">One evidence-led view across procurement, delivery inspection, invoices, AMC service visits, asset relationships and approved voucher history. This page does not produce an opaque vendor score or recommend awards automatically.</p>
      <p><a href="/admin/vendors">Vendor register</a> · <a href="/admin/procurement">Procurement</a> · <a href="/admin/po-fulfilment">Delivery & invoice assurance</a> · <a href="/admin/contracts">AMC & contracts</a> · <a href="/admin/finance">Finance</a></p>
    </header>
    <section class="grid-cards">
      ${card('Vendors in register',String(summary.vendors),summary.activeVendors+' active')}
      ${card('PO commitments',inr(summary.committed),'Issued in trailing 365 days')}
      ${card('Accepted delivery value',inr(summary.accepted),'Independent inspection records')}
      ${card('Rejected delivery value',inr(summary.rejected),'Inspection records',summary.rejected?'warn':'good')}
      ${card('Awaiting inspection',inr(summary.pendingInspection),'Received, not yet inspected',summary.pendingInspection?'warn':'good')}
      ${card('Verified invoices',inr(summary.verifiedInvoices),'Independently reviewed')}
      ${card('Invoices pending review',inr(summary.pendingInvoices),'Not payment approval',summary.pendingInvoices?'warn':'good')}
      ${card('Disputed invoices',inr(summary.disputedInvoices),'Requires resolution',summary.disputedInvoices?'bad':'good')}
    </section>
    <section class="panel">
      <h2>Vendor relationship dossier</h2>
      <p class="muted">Period: ${fmtDate(since)} to ${fmtDate(asOf)}. Values are not added across commitments, accepted deliveries, invoices and vouchers because these are different lifecycle stages and can refer to the same underlying work.</p>
      ${table([{label:'Vendor'},{label:'PO commitments'},{label:'Delivery acceptance'},{label:'Invoice assurance'},{label:'AMC / service'},{label:'Assets'},{label:'Approved voucher history'}],
        rows.map(v=>[html`<strong>${v.name}</strong><small class="muted">${v.category} · ${v.active?'Active':'Inactive'}</small>`,
          html`${v.po_count_365} PO(s)<small class="muted">${inr(v.committed_paise_365)} committed</small>`,
          html`${inr(v.accepted_paise_365)} accepted<small class="muted">${inr(v.rejected_paise_365)} rejected · ${inr(v.pending_inspection_paise_365)} awaiting inspection</small>`,
          html`${inr(v.verified_invoice_paise_365)} verified<small class="muted">${inr(v.pending_invoice_paise_365)} pending · ${inr(v.disputed_invoice_paise_365)} disputed</small>`,
          html`${v.active_contracts} active contract(s)<small class="muted">${inr(v.active_contract_value_paise)} contract value · ${v.visits_365} visit(s), ${v.noncompleted_visits_365} not completed</small>`,
          String(v.assigned_assets),
          html`${inr(v.linked_voucher_gross_paise_365)} gross approved<small class="muted">${v.linked_vouchers_365} vendor-linked voucher(s)</small><small class="muted">${inr(v.legacy_name_matched_voucher_gross_paise_365)} legacy name-match · ${v.legacy_name_matched_vouchers_365} voucher(s)</small>`]),
        {empty:'No vendors are registered yet.'})}
    </section>
    <section class="panel">
      <h2>Vendor follow-up workbench</h2>
      <p class="muted">These are transparent queue triggers based on recorded states. They are not misconduct findings or a quality rating.</p>
      ${table([{label:'Vendor'},{label:'Evidence trigger'},{label:'Suggested committee follow-up'}],
        flagged.map(v=>[v.name,
          [v.pending_inspections_365?v.pending_inspections_365+' delivery inspection(s) pending':'',v.pending_invoice_count_365?v.pending_invoice_count_365+' invoice(s) pending review':'',v.disputed_invoice_count_365?v.disputed_invoice_count_365+' disputed invoice(s)':'',v.noncompleted_visits_365?v.noncompleted_visits_365+' non-completed AMC visit(s)':''].filter(Boolean).join(' · '),
          v.disputed_invoice_count_365?'Resolve dispute against PO, acceptance and original invoice before further processing.':v.pending_inspections_365?'Assign an independent inspector and capture findings/evidence.':v.pending_invoice_count_365?'Complete maker-checker invoice review; verification is not payment authorisation.':'Review AMC visit evidence and close or reschedule outstanding obligations.']),
        {empty:'No pending inspection, invoice or AMC visit flags from currently recorded data.'})}
    </section>
    <section class="panel">
      <h2>Interpretation and data quality</h2>
      <ul>
        <li><strong>Voucher attribution is now identity-aware:</strong> new vouchers can link directly to a registered vendor. Older vouchers are linked only when the migration finds one exact, unique vendor-name match. Remaining legacy name matches are shown separately as indicative, not verified attribution.</li>
        <li><strong>Delivery values, invoice values and vouchers are separate stages:</strong> do not sum them to estimate total vendor spend.</li>
        <li><strong>Contract value is not paid expenditure:</strong> it is the value recorded on active contracts at the review date.</li>
        <li><strong>Missing records are not proof of poor performance:</strong> review source documents, scope, dates and completeness before decisions.</li>
        <li>No automatic vendor ranking, blacklisting, payment hold, contract renewal or procurement award is performed.</li>
      </ul>
    </section>
    <p class="notice">Read-only committee decision support. Vendor performance conclusions require comparable service-level measures, complete evidence, context and a fair opportunity for vendor response. This is not a statutory audit, legal finding or automated procurement decision.</p>
  `});
}

export function vendorIntelligenceRoutes(router) {
  router.get('/admin/vendor-intelligence',vendorIntelligencePage);
}
