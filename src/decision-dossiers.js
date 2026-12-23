import { istDate } from './dates.js';
import { many } from './db.js';
import { badge, card, fmtDate, html, inr, table } from './html.js';
import { render, requireUser } from './pages/common.js';

const LIMIT=300;

/**
 * Read-only, evidence-led dossier assembled from authoritative procurement and fulfilment records.
 * It intentionally avoids composite scores, vendor recommendations and cross-stage money totals.
 */
export function decisionDossierSnapshot(db, asOf=istDate()) {
  const requests=many(db,`SELECT p.*,u.name AS maker,x.resolution_no,x.title AS resolution_title,
      x.motion_text AS resolution_motion,x.outcome AS resolution_outcome,
      x.evidence_reference AS resolution_evidence,m.title AS meeting_title,m.meeting_on
    FROM procurement_requests p
    JOIN users u ON u.id=p.created_by
    LEFT JOIN meeting_resolutions x ON x.id=p.resolution_id
    LEFT JOIN committee_meetings m ON m.id=x.meeting_id
    WHERE p.status!='CANCELLED'
    ORDER BY p.created_at DESC,p.id DESC LIMIT ${LIMIT}`);
  const dossiers=requests.map(request=>{
    const quotes=many(db,`SELECT q.*,v.name AS vendor_name,v.category AS vendor_category
      FROM procurement_quotes q JOIN vendors v ON v.id=q.vendor_id
      WHERE q.request_id=? ORDER BY q.amount_paise+q.tax_paise,q.id LIMIT 100`,request.id);
    const orders=many(db,`SELECT po.*,v.name AS vendor_name,q.quote_ref
      FROM purchase_orders po JOIN vendors v ON v.id=po.vendor_id
      LEFT JOIN procurement_quotes q ON q.id=po.quote_id
      WHERE po.request_id=? AND po.status!='CANCELLED' ORDER BY po.issued_at DESC,po.id DESC LIMIT 20`,request.id);
    const fulfilment=orders.map(order=>{
      const deliveries=many(db,`SELECT d.*,ru.name AS receiver,iu.name AS inspector
        FROM purchase_order_deliveries d
        JOIN users ru ON ru.id=d.received_by
        LEFT JOIN users iu ON iu.id=d.inspected_by
        WHERE d.purchase_order_id=? ORDER BY d.delivered_on,d.id LIMIT 100`,order.id);
      const invoices=many(db,`SELECT i.*,mu.name AS maker,cu.name AS checker
        FROM vendor_invoices i
        JOIN users mu ON mu.id=i.created_by
        LEFT JOIN users cu ON cu.id=i.reviewed_by
        WHERE i.purchase_order_id=? ORDER BY i.invoice_date,i.id LIMIT 100`,order.id);
      const contracts=many(db,`SELECT c.* FROM service_contracts c
        WHERE c.purchase_order_id=? ORDER BY c.start_on,c.id LIMIT 50`,order.id);
      const obligations=contracts.length?many(db,`SELECT o.*,c.contract_no,c.title AS contract_title,u.name AS owner_name
        FROM contract_obligations o JOIN service_contracts c ON c.id=o.contract_id LEFT JOIN users u ON u.id=o.owner_user_id
        WHERE c.purchase_order_id=? ORDER BY o.due_on,o.id LIMIT 200`,order.id):[];
      return Object.freeze({
        ...order,
        deliveries:Object.freeze(deliveries.map(x=>Object.freeze(x))),
        invoices:Object.freeze(invoices.map(x=>Object.freeze(x))),
        contracts:Object.freeze(contracts.map(x=>Object.freeze(x))),
        obligations:Object.freeze(obligations.map(x=>Object.freeze(x))),
        receivedPaise:deliveries.reduce((n,x)=>n+(x.received_paise||0),0),
        acceptedPaise:deliveries.reduce((n,x)=>n+(x.accepted_paise||0),0),
        rejectedPaise:deliveries.reduce((n,x)=>n+(x.rejected_paise||0),0),
        invoicedPaise:invoices.reduce((n,x)=>n+(x.total_paise||0),0),
        verifiedInvoicePaise:invoices.filter(x=>x.status==='VERIFIED').reduce((n,x)=>n+(x.total_paise||0),0)
      });
    });
    const signals=[];
    const add=(code,level,title,detail,next)=>signals.push(Object.freeze({code,level,title,detail,next}));
    if(request.status==='AWARDED'&&!request.resolution_id)
      add('AUTHORITY_LINK_MISSING','REVIEW','Source authority is not linked','No committee resolution is linked in this register; another authority may exist elsewhere.','Verify the approved authority and preserve its source reference.');
    if(request.resolution_id&&request.resolution_outcome!=='PASSED')
      add('AUTHORITY_OUTCOME_REVIEW','BLOCKER','Linked resolution is not recorded as PASSED',`Recorded outcome: ${request.resolution_outcome||'unavailable'}.`,'Stop reliance on this link and ask the governance owner to reconcile the source decision.');
    if(request.status==='AWARDED'&&!fulfilment.length)
      add('AWARD_WITHOUT_PO','HIGH','Award has no linked purchase order','The requirement is marked awarded but no non-cancelled PO is linked.','Reconcile the award and authorised commitment records.');
    if(request.status==='AWARDED'&&quotes.length<2)
      add('ALTERNATIVES_LIMITED','REVIEW','Limited alternatives recorded',`${quotes.length} quotation(s) are captured. This is not a universal minimum-quote rule.`,'Check the applicable approved procurement policy and document the sourcing rationale.');
    for(const order of fulfilment){
      if(order.approved_amount_paise>request.budget_paise)
        add('COMMITMENT_OVER_CEILING','BLOCKER','Purchase order exceeds requirement budget',`PO ${inr(order.approved_amount_paise)} · ceiling ${inr(request.budget_paise)}.`,'Verify budget variation authority before further commitment.');
      if(order.deliveries.some(x=>x.status==='RECEIVED'))
        add('INSPECTION_PENDING','HIGH','Delivery awaits independent inspection',`${order.deliveries.filter(x=>x.status==='RECEIVED').length} receipt(s) are not yet inspected.`,'Assign an eligible independent inspector and retain inspection evidence.');
      if(order.invoicedPaise>order.acceptedPaise)
        add('INVOICE_ACCEPTANCE_VARIANCE','BLOCKER','Captured invoices exceed accepted delivery value',`Invoices ${inr(order.invoicedPaise)} · accepted ${inr(order.acceptedPaise)}.`,'Reconcile invoices against inspected acceptance; verification is not payment.');
      if(order.invoices.some(x=>x.status==='DISPUTED'))
        add('DISPUTED_INVOICE','HIGH','A vendor invoice is disputed',`${order.invoices.filter(x=>x.status==='DISPUTED').length} disputed invoice(s) are recorded.`,'Resolve the dispute against the PO, acceptance and original invoice before settlement.');
      if(order.obligations.some(x=>['OPEN','IN_PROGRESS'].includes(x.status)&&x.due_on&&x.due_on<asOf))
        add('CONTRACT_OBLIGATION_OVERDUE','HIGH','Contract obligation is overdue',`${order.obligations.filter(x=>['OPEN','IN_PROGRESS'].includes(x.status)&&x.due_on&&x.due_on<asOf).length} obligation(s) have passed their recorded due date.`,'Confirm delivery, vendor response and evidence with the accountable officer.');
    }
    const comparable=quotes.length>1&&quotes.every(q=>q.validity_until&&q.evidence_reference&&Number.isSafeInteger(q.amount_paise)&&Number.isSafeInteger(q.tax_paise));
    return Object.freeze({
      request:Object.freeze(request),
      quotes:Object.freeze(quotes.map(x=>Object.freeze(x))),
      fulfilment:Object.freeze(fulfilment),
      signals:Object.freeze(signals),
      quoteComparability:comparable?'PRICE_FIELDS_PRESENT_SCOPE_REVIEW_REQUIRED':'NOT_ESTABLISHED',
      alternativeTotalCount:quotes.length
    });
  });
  const signals=dossiers.flatMap(d=>d.signals);
  return Object.freeze({
    asOf,requestCount:dossiers.length,
    awardedCount:dossiers.filter(d=>d.request.status==='AWARDED').length,
    signalCounts:Object.freeze({
      BLOCKER:signals.filter(x=>x.level==='BLOCKER').length,
      HIGH:signals.filter(x=>x.level==='HIGH').length,
      REVIEW:signals.filter(x=>x.level==='REVIEW').length
    }),
    dossiers:Object.freeze(dossiers)
  });
}

function decisionDossierPage(r) {
  requireUser(r,'admin.view');
  const snapshot=decisionDossierSnapshot(r.c.db);
  const severity={BLOCKER:'bad',HIGH:'warn',REVIEW:'muted'};
  const dossierCards=snapshot.dossiers.map(d=>{
    const p=d.request;
    const quoteRows=d.quotes.map(q=>[
      html`<strong>${q.vendor_name}</strong><small class="muted">${q.quote_ref} · ${q.vendor_category}</small>`,
      inr(q.amount_paise),inr(q.tax_paise),inr(q.amount_paise+q.tax_paise),
      q.delivery_days==null?'Not recorded':String(q.delivery_days)+' days',
      q.validity_until?fmtDate(q.validity_until):'Not recorded',
      q.evidence_reference||'Not recorded'
    ]);
    const orderSections=d.fulfilment.map(o=>html`
      <h4>${o.po_no} · ${o.vendor_name}</h4>
      <p class="muted">Committed: <strong>${inr(o.approved_amount_paise)}</strong> · received: ${inr(o.receivedPaise)} · accepted: ${inr(o.acceptedPaise)} · rejected: ${inr(o.rejectedPaise)} · invoice captured: ${inr(o.invoicedPaise)} · verified invoice: ${inr(o.verifiedInvoicePaise)}</p>
      <p><a href="/admin/po-fulfilment">Open delivery and invoice source register →</a> · <a href="/admin/contracts">Open contracts →</a></p>
      ${table([{label:'Delivery / service'},{label:'Received on'},{label:'Received'},{label:'Accepted'},{label:'Rejected'},{label:'Inspection'},{label:'Receiver / checker'},{label:'Evidence'}],
        o.deliveries.map(x=>[x.delivery_ref+' · '+x.delivery_note,fmtDate(x.delivered_on),inr(x.received_paise),inr(x.accepted_paise),inr(x.rejected_paise),badge(x.status,x.status==='ACCEPTED'?'good':x.status==='RECEIVED'?'warn':x.status==='REJECTED'?'bad':'muted'),(x.receiver||'—')+' / '+(x.inspector||'Pending'),x.inspection_evidence||x.evidence_reference||'Not recorded']),
        {empty:'No delivery records. Absence here does not prove no work occurred.'})}
      ${table([{label:'Invoice'},{label:'Date'},{label:'Total'},{label:'Status'},{label:'Maker / checker'},{label:'Evidence'}],
        o.invoices.map(x=>[x.invoice_ref,fmtDate(x.invoice_date),inr(x.total_paise),badge(x.status,x.status==='VERIFIED'?'good':x.status==='DISPUTED'?'bad':'warn'),(x.maker||'—')+' / '+(x.checker||'Pending'),x.evidence_reference||'Not recorded']),
        {empty:'No invoice records.'})}
      ${table([{label:'Contract'},{label:'Period'},{label:'Recorded value'},{label:'Obligations'}],
        o.contracts.map(c=>[c.contract_no+' · '+c.title,fmtDate(c.start_on)+' – '+fmtDate(c.end_on),inr(c.value_paise),String(o.obligations.filter(x=>x.contract_id===c.id).length)]),
        {empty:'No contract linked to this purchase order.'})}
      ${o.obligations.length?table([{label:'Obligation'},{label:'Due'},{label:'Owner'},{label:'Status'},{label:'Evidence'}],
        o.obligations.map(x=>[x.title,x.due_on?fmtDate(x.due_on):'Not recorded',x.owner_name||'Not recorded',badge(x.status,x.status==='COMPLETED'?'good':'warn'),x.evidence_reference||'Not recorded'])):''}
    `);
    const signals=d.signals.length?table([{label:'Signal'},{label:'Priority'},{label:'Why it surfaced'},{label:'Human next step'}],
      d.signals.map(x=>[html`<strong>${x.title}</strong><small class="muted">${x.code}</small>`,badge(x.level,severity[x.level]),x.detail,x.next])):html`<p class="notice">No rule-based exceptions surfaced from the fields checked. This is not a completeness certificate.</p>`;
    return html`
      <details class="panel dossier" id="dossier-${p.id}">
        <summary><strong>${p.request_no} · ${p.title}</strong><span class="muted"> ${p.status} · ${d.quotes.length} quotation(s) · ${d.fulfilment.length} PO(s)</span></summary>
        <div class="dossier-body">
          <p>${p.scope}</p>
          <div class="grid-cards">
            ${card('Budget ceiling',inr(p.budget_paise),'Requirement record')}
            ${card('Alternatives',String(d.alternativeTotalCount),'Recorded quotations')}
            ${card('Authority',p.resolution_no||'Not linked',p.resolution_outcome||'Verify source authority')}
            ${card('Required by',p.required_by?fmtDate(p.required_by):'Not recorded','Requirement target')}
          </div>
          <h3>1 · Authority & rationale</h3>
          <p>${p.resolution_no?html`<strong>${p.resolution_no}</strong> · ${p.resolution_title} · ${p.meeting_title} · ${fmtDate(p.meeting_on)} · outcome ${p.resolution_outcome} · evidence ${p.resolution_evidence||'Not recorded'}`: 'No linked resolution. Another authority may exist outside this register; verify before drawing conclusions.'}</p>
          <p>${p.resolution_motion||'No motion text linked.'}</p>
          <p><a href="/admin/governance">Open governance source →</a> · <a href="/admin/procurement">Open procurement source →</a></p>
          <h3>2 · Alternatives & comparability</h3>
          <p class="muted">Comparison status: ${d.quoteComparability==='NOT_ESTABLISHED'?'Not established — missing fields or fewer than two quotes.':'Price fields present; scope, exclusions and like-for-like comparability still require human review.'} Headline price alone is not a recommendation.</p>
          ${table([{label:'Vendor / quote'},{label:'Base'},{label:'Tax / extras'},{label:'Total'},{label:'Delivery'},{label:'Valid until'},{label:'Evidence'}],quoteRows,{empty:'No quotations recorded. Check the source register and document vault.'})}
          <h3>3 · Commitment, delivery & acceptance</h3>
          ${orderSections.length?orderSections:html`<p class="muted">No linked non-cancelled purchase order is recorded.</p>`}
          <h3>4 · Open questions & assurance signals</h3>
          ${signals}
          <h3>5 · Closure discipline</h3>
          <p class="muted">Operational completion, submitted evidence, independent verification and committee acceptance are separate events. This dossier does not infer one from another. Refresh to read current source records.</p>
        </div>
      </details>`;
  });
  const signalRows=snapshot.dossiers.flatMap(d=>d.signals.map(s=>[
    d.request.request_no+' · '+d.request.title,s.title,badge(s.level,severity[s.level]),s.detail,
    html`<a href="#dossier-${d.request.id}">Open dossier ↗</a>`
  ]));
  render(r,{title:'Evidence-led decision dossiers',body:html`
    <header class="page-heading">
      <p class="eyebrow">CLEARBLOCK · DECISION INTELLIGENCE · SOURCE-LINKED</p>
      <h1>Evidence-led decision dossiers</h1>
      <p class="muted">A printable, read-only committee pre-read that connects recorded authority, alternatives, commitment, delivery, inspection, invoices and contract obligations. Every source register remains authoritative.</p>
      <div class="actions"><button type="button" class="secondary" data-print>Print / save dossier pack</button><a class="button secondary" href="/admin/procurement">Procurement register ↗</a> · <a class="button secondary" href="/admin/decision-scenario-studio">Compare lifecycle options ↗</a></div>
      <p class="muted">Snapshot as of ${fmtDate(snapshot.asOf)}. ${snapshot.requestCount} active requirements · ${snapshot.awardedCount} awarded.</p>
    </header>
    <section class="grid-cards">
      ${card('Blocker signals',String(snapshot.signalCounts.BLOCKER),'Reconcile before reliance',snapshot.signalCounts.BLOCKER?'bad':'good')}
      ${card('High-priority signals',String(snapshot.signalCounts.HIGH),'Human follow-up',snapshot.signalCounts.HIGH?'warn':'good')}
      ${card('Review prompts',String(snapshot.signalCounts.REVIEW),'Check source / policy')}
      ${card('Decision dossiers',String(snapshot.requestCount),'Recorded requirements')}
    </section>
    <section class="panel">
      <h2>Portfolio attention queue</h2>
      <p class="muted">Transparent deterministic prompts, not fraud findings, legal conclusions, AI vendor rankings or payment instructions.</p>
      ${table([{label:'Requirement'},{label:'Signal'},{label:'Priority'},{label:'Why surfaced'},{label:'Source'}],signalRows,{empty:'No exceptions surfaced from the fields checked. Empty or incomplete registers are not proof that no issue exists.'})}
    </section>
    <section class="panel">
      <h2>Decision dossiers</h2>
      <p class="muted">Expand a requirement to inspect the source-linked decision record. Use the print control for a committee pack. Amounts remain separated by lifecycle stage and are never added into a misleading total.</p>
      ${dossierCards.length?dossierCards:html`<p class="empty-state">No procurement requirements recorded. Start in the procurement register when an authorised requirement exists.</p>`}
    </section>
    <p class="notice">Evidence-led decision support only. Missing fields mean not recorded in these registers, not proof that evidence does not exist. This is not a statutory audit, legal opinion, vendor-performance certification or guarantee of compliance. Verify source documents and applicable society policy before decisions.</p>
  `});
}

export function decisionDossierRoutes(router) {
  router.get('/admin/decision-dossiers',decisionDossierPage);
}
