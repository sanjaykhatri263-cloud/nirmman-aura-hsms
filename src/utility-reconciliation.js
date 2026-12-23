import { many } from './db.js';
import { badge, card, html, inr, table, fmtDate } from './html.js';
import { render, requireUser } from './pages/common.js';

/**
 * Evidence bridge between physical utility records and the financial voucher register.
 * It deliberately reports linkage and source-data conflicts, not consumption cost rates:
 * vouchers do not currently carry a controlled service period or billed quantity.
 */
export function utilityReconciliationSnapshot(db) {
  const rows = many(db, `SELECT r.id,r.record_type,r.utility_type,r.record_on,r.quantity_milli,r.unit,
      r.record_reference,r.evidence_reference,r.status,
      m.meter_code,m.location,
      rv.name AS record_vendor_name,rv.id AS record_vendor_id,
      v.id AS linked_voucher_id,v.voucher_no,v.vendor_name AS voucher_vendor_name,
      v.vendor_id AS voucher_vendor_id,v.invoice_no,v.paid_on,v.gross_paise,v.net_paise,
      v.expense_category,v.status AS voucher_status,
      vv.name AS voucher_directory_vendor_name
    FROM utility_records r
    LEFT JOIN utility_meters m ON m.id=r.meter_id
    LEFT JOIN vendors rv ON rv.id=r.vendor_id
    LEFT JOIN vouchers v ON v.id=r.voucher_id
    LEFT JOIN vendors vv ON vv.id=v.vendor_id
    ORDER BY r.record_on DESC,r.id DESC`);
  const valid = rows.filter(x => x.status === 'VALID');
  const linked = valid.filter(x => x.linked_voucher_id !== null);
  const approved = linked.filter(x => x.voucher_status === 'APPROVED');
  const unlinked = valid.filter(x => x.linked_voucher_id === null);
  const notApproved = linked.filter(x => x.voucher_status !== 'APPROVED');
  const supplierMismatch = linked.filter(x => x.record_vendor_id !== null && x.voucher_vendor_id !== null && x.record_vendor_id !== x.voucher_vendor_id);
  const missingInvoice = approved.filter(x => !String(x.invoice_no || '').trim());
  const utilityVouchers = many(db, `SELECT v.id,v.voucher_no,v.vendor_name,v.vendor_id,v.invoice_no,v.paid_on,
      v.gross_paise,v.expense_category,v.status,vd.name AS directory_vendor_name
    FROM vouchers v LEFT JOIN vendors vd ON vd.id=v.vendor_id
    WHERE v.status='APPROVED' AND v.expense_category IN ('WATER','ELECTRICITY')
    ORDER BY v.paid_on DESC,v.id DESC`);
  const linkedVoucherIds = new Set(linked.map(x => x.linked_voucher_id));
  const vouchersWithoutEvidence = utilityVouchers.filter(x => !linkedVoucherIds.has(x.id));
  const uniqueApproved = new Map();
  for (const row of approved) uniqueApproved.set(row.linked_voucher_id, row);
  const linkedApprovedGross = [...uniqueApproved.values()].reduce((sum,x) => sum + (x.gross_paise || 0),0);
  return {
    rows: valid,
    validCount: valid.length,
    tankerCount: valid.filter(x => x.record_type === 'TANKER_DELIVERY').length,
    meterReadingCount: valid.filter(x => x.record_type === 'METER_READING').length,
    linkedCount: linked.length,
    approvedLinkedCount: approved.length,
    unlinkedCount: unlinked.length,
    notApprovedCount: notApproved.length,
    supplierMismatchCount: supplierMismatch.length,
    missingInvoiceCount: missingInvoice.length,
    vouchersWithoutEvidence,
    vouchersWithoutEvidenceCount: vouchersWithoutEvidence.length,
    linkedApprovedGross,
    linkedApprovedVoucherCount: uniqueApproved.size,
    unlinked,
    notApproved,
    supplierMismatch,
    missingInvoice,
  };
}

function utilityReconciliationPage(r) {
  requireUser(r,'admin.view');
  const s = utilityReconciliationSnapshot(r.c.db);
  const attention = [
    ...s.unlinked.map(x => ({kind:'No voucher linked',ref:x.record_reference,detail:'Physical utility evidence has no linked voucher. It may be legitimate, unpaid or recorded elsewhere; review the source documents.',href:'/admin/utility-register'})),
    ...s.notApproved.map(x => ({kind:'Voucher not approved',ref:x.record_reference,detail:`Linked voucher ${x.voucher_no || '—'} is ${x.voucher_status}. Do not treat it as approved spend.`,href:'/admin/vouchers'})),
    ...s.supplierMismatch.map(x => ({kind:'Supplier directory mismatch',ref:x.record_reference,detail:`Utility record supplier: ${x.record_vendor_name || '—'}; voucher supplier: ${x.voucher_directory_vendor_name || x.voucher_vendor_name || '—'}.`,href:'/admin/utility-register'})),
    ...s.missingInvoice.map(x => ({kind:'Invoice reference missing',ref:x.voucher_no,detail:'Approved linked voucher has no invoice number recorded. Check the original invoice and document-vault reference.',href:'/admin/vouchers'})),
    ...s.vouchersWithoutEvidence.map(x => ({kind:'Utility voucher has no linked resource evidence',ref:x.voucher_no,detail:`${x.expense_category} · ${x.vendor_name} · ${inr(x.gross_paise)}. Check whether a tanker challan, meter/bill evidence or other source record should be linked.`,href:'/admin/vouchers'})),
  ];
  const rowCells = s.rows.map(x => [
    fmtDate(x.record_on),
    x.record_type === 'TANKER_DELIVERY' ? 'Water tanker' : `Meter · ${x.utility_type}`,
    x.meter_code || x.location || '—',
    `${(x.quantity_milli/1000).toLocaleString('en-IN',{maximumFractionDigits:3})} ${x.unit}`,
    x.record_reference,
    x.record_vendor_name || 'Not linked',
    x.linked_voucher_id ? html`<strong>${x.voucher_no}</strong><small class="muted">${x.invoice_no || 'No invoice no.'} · ${x.voucher_vendor_name || '—'}</small>` : badge('No voucher link','muted'),
    x.linked_voucher_id ? (x.voucher_status === 'APPROVED' ? badge('Approved','good') : badge(x.voucher_status || 'Missing','warn')) : '—',
    x.linked_voucher_id ? inr(x.gross_paise || 0) : '—',
  ]);
  const attentionRows = attention.map(x => [
    badge(x.kind,x.kind.includes('mismatch') || x.kind.includes('not approved') ? 'warn':'info'),
    html`<strong>${x.ref}</strong><small class="muted">${x.detail}</small>`,
    html`<a href="${x.href}">Review source</a>`,
  ]);
  render(r,{title:'Utility resource-to-cost reconciliation',body:html`
    <header class="page-heading">
      <p class="eyebrow">AURA INTELLIGENCE · RESOURCE → EVIDENCE → COST</p>
      <h1>Utility resource-to-cost reconciliation</h1>
      <p class="muted">A joined view of tanker deliveries and meter readings against linked supplier vouchers. Start with source evidence, inspect the invoice and approval, then resolve any linkage gaps.</p>
      <p><a href="/admin/utility-register">Utility readings & deliveries</a> · <a href="/admin/utility-cost-intelligence">Utility cost intelligence</a> · <a href="/admin/vouchers">Vouchers & invoices</a> · <a href="/admin/utility-invoice-assurance">Invoice measurement assurance</a> · <a href="/admin/bank-reconciliation">Bank evidence</a></p>
    </header>
    <section class="grid-cards">
      ${card('Valid resource records',String(s.validCount),'Tanker deliveries and meter readings')}
      ${card('Linked to vouchers',String(s.linkedCount),`${s.approvedLinkedCount} approved-linked records`)}
      ${card('Distinct approved voucher gross',inr(s.linkedApprovedGross),`${s.linkedApprovedVoucherCount} distinct approved vouchers; not bank-confirmed`)}
      ${card('Evidence-link review prompts',String(attention.length),'Missing links, status, supplier or invoice references',attention.length?'warn':'good')}
    </section>
    <section class="panel">
      <h2>Resource-to-finance evidence trail</h2>
      <p class="muted">Every row starts from a valid tanker delivery or meter reading. Linked voucher amounts are shown once per source record for traceability; the distinct-voucher total above avoids double-counting vouchers linked to multiple records. Voucher paid date is not treated as the resource-consumption period.</p>
      ${table([{label:'Record date'},{label:'Resource'},{label:'Meter / location'},{label:'Recorded quantity',align:'right'},{label:'Source reference'},{label:'Supplier'},{label:'Linked voucher / invoice'},{label:'Voucher status'},{label:'Voucher gross',align:'right'}],rowCells,{empty:'No valid utility records yet. Start with the utility readings & deliveries register.'})}
    </section>
    <section class="panel">
      <h2>Committee review queue</h2>
      <p class="muted">These are evidence-completeness prompts, not findings of loss, overcharging, leakage, vendor fault or misconduct. Resolve them against original challans, meter photographs, invoices, approvals and bank records.</p>
      ${table([{label:'Review type'},{label:'Record and reason'},{label:'Next step'}],attentionRows,{empty:'No linkage gaps were detected in the records currently entered. This is not a completeness certificate.'})}
    </section>
    <section class="panel">
      <h2>Approved utility vouchers without linked resource records</h2>
      <p class="muted">Approved WATER / ELECTRICITY vouchers that are not linked to any utility record. A link may not be appropriate for every expense; inspect the invoice and source document before adding one.</p>
      ${table([{label:'Voucher'},{label:'Supplier'},{label:'Invoice no.'},{label:'Paid date'},{label:'Expense head'},{label:'Gross',align:'right'}],s.vouchersWithoutEvidence.map(x=>[x.voucher_no,x.vendor_name,x.invoice_no||'—',fmtDate(x.paid_on),x.expense_category,inr(x.gross_paise)]),{empty:'No unlinked approved WATER / ELECTRICITY vouchers were found.'})}
    </section>
    <section class="panel">
      <h2>Important measurement boundary</h2>
      <ul>
        <li>Supplier voucher gross is not a unit tariff. The voucher register does not yet capture a controlled invoice service period and billed quantity.</li>
        <li>Meter usage and tanker delivery quantities are not added together: they describe different points in a water system and may overlap.</li>
        <li>Paid date is not assumed to be invoice date, delivery date or consumption month.</li>
        <li>No cost-per-kL, cost-per-kWh, leakage, wastage, tariff variance or supplier performance score is calculated.</li>
        <li>Bank settlement remains a separate evidence check in Bank Reconciliation. Approved voucher status alone does not prove payment.</li>
      </ul>
    </section>
    <p class="notice">Read-only reconciliation. No vouchers, readings, supplier records, approvals or payments are created or changed. A clean linkage result is not proof that all real-world utility activity has been recorded. Original invoices, challans, meter evidence, committee approvals and bank statements remain authoritative.</p>
  `});
}

export function utilityReconciliationRoutes(router) {
  router.get('/admin/utility-reconciliation',utilityReconciliationPage);
}
