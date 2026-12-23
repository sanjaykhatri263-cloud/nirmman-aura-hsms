import { istDate } from './dates.js';
import { many } from './db.js';
import { badge, card, fmtDate, html, table } from './html.js';
import { render, requireUser } from './pages/common.js';

const OPEN_ACTIONS = new Set(['OPEN','IN_PROGRESS']);
const CLOSED_ACTIONS = new Set(['DONE','CANCELLED']);

/**
 * A deterministic, read-only reconciliation of committee intent against execution evidence.
 * Missing evidence stays unknown; no register is mutated and no money stages are combined.
 */
export function buildOutcomeAssurance({ resolutions, actions, requests, orders, deliveries, invoices, obligations, today }) {
  const signals = [];
  const add = (code, level, stage, title, detail, next, href) => {
    signals.push(Object.freeze({ code, level, stage, title, detail, next, href }));
  };
  const ordersByRequest = new Map();
  for (const order of orders) {
    const list = ordersByRequest.get(order.request_id) || [];
    list.push(order);
    ordersByRequest.set(order.request_id, list);
  }
  const deliveriesByOrder = new Map();
  for (const item of deliveries) {
    const list = deliveriesByOrder.get(item.purchase_order_id) || [];
    list.push(item);
    deliveriesByOrder.set(item.purchase_order_id, list);
  }
  const invoicesByOrder = new Map();
  for (const item of invoices) {
    const list = invoicesByOrder.get(item.purchase_order_id) || [];
    list.push(item);
    invoicesByOrder.set(item.purchase_order_id, list);
  }
  const obligationsByOrder = new Map();
  for (const item of obligations) {
    const list = obligationsByOrder.get(item.purchase_order_id) || [];
    list.push(item);
    obligationsByOrder.set(item.purchase_order_id, list);
  }

  for (const action of actions) {
    if (OPEN_ACTIONS.has(action.status) && action.due_on && action.due_on < today) {
      add('ACTION_OVERDUE','HIGH','EXECUTION','Committee action is overdue',
        `${action.title} · due ${fmtDate(action.due_on)} · ${action.officer || action.assigned_to || 'No named owner'}.`,
        'Confirm the reason for delay, accountable owner and revised date in the action register.','/admin/actions');
    }
    if (action.status === 'DONE' && !String(action.closure_note || '').trim()) {
      add('ACTION_CLOSED_WITHOUT_NOTE','REVIEW','CLOSE_OUT','Action is marked done without a closure note',
        `${action.title} · the current action record has no closure note.`,
        'Review the underlying evidence and record a concise closure note in the source action register.','/admin/actions');
    }
  }

  for (const resolution of resolutions) {
    const linkedActions = actions.filter(x => x.resolution_id === resolution.id).length;
    const linkedRequests = requests.filter(x => x.resolution_id === resolution.id).length;
    if (resolution.outcome === 'PASSED' && linkedActions === 0 && linkedRequests === 0) {
      add('PASSED_RESOLUTION_NO_EXECUTION_LINK','REVIEW','EXECUTION','Passed resolution has no linked execution record',
        `${resolution.resolution_no} · no committee action or procurement requirement is linked in the registers checked. Some resolutions are informational or self-executing.`,
        'Decide whether follow-up is required; if yes, link an accountable action to the recorded resolution.','/admin/resolution-execution');
    }
  }

  for (const request of requests) {
    const linkedOrders = ordersByRequest.get(request.id) || [];
    if (request.resolution_id && request.resolution_outcome !== 'PASSED') {
      add('PROCUREMENT_AUTHORITY_NOT_PASSED','BLOCKER','AUTHORITY','Linked procurement authority is not recorded as passed',
        `${request.request_no} · linked resolution outcome: ${request.resolution_outcome || 'unavailable'}.`,
        'Reconcile the governance source and obtain authorised human review before relying on this linkage.','/admin/decision-dossiers');
    }
    if (request.status === 'AWARDED' && linkedOrders.length === 0) {
      add('AWARD_WITHOUT_PURCHASE_ORDER','HIGH','COMMITMENT','Awarded requirement has no linked purchase order',
        `${request.request_no} · ${request.title}.`,
        'Reconcile the award record, approved commitment and purchase-order register.','/admin/procurement');
    }
    if (request.required_by && request.required_by < today && linkedOrders.some(x => !['COMPLETED','CANCELLED'].includes(x.status))) {
      add('REQUIRED_BY_DATE_PASSED','HIGH','DELIVERY','Recorded required-by date has passed while an order remains open',
        `${request.request_no} · required by ${fmtDate(request.required_by)}.`,
        'Confirm actual delivery status with the accountable owner; update the source register only against evidence.','/admin/project-lifecycle');
    }
  }

  for (const order of orders) {
    const received = deliveriesByOrder.get(order.id) || [];
    const capturedInvoices = invoicesByOrder.get(order.id) || [];
    const linkedObligations = obligationsByOrder.get(order.id) || [];
    const receivedPaise = received.reduce((n,x)=>n+Number(x.received_paise||0),0);
    const acceptedPaise = received.reduce((n,x)=>n+Number(x.accepted_paise||0),0);
    const invoicePaise = capturedInvoices.reduce((n,x)=>n+Number(x.total_paise||0),0);
    const verifiedInvoicePaise = capturedInvoices.filter(x=>x.status==='VERIFIED').reduce((n,x)=>n+Number(x.total_paise||0),0);

    const uninspected = received.filter(x=>x.status==='RECEIVED');
    if (uninspected.length) {
      add('RECEIPT_AWAITING_INSPECTION','HIGH','ACCEPTANCE','Received delivery is awaiting inspection',
        `${order.po_no} · ${uninspected.length} receipt record(s) are still marked RECEIVED.`,
        'Arrange eligible independent inspection and retain the inspection outcome and evidence. Receipt is not acceptance.','/admin/po-fulfilment');
    }
    if (invoicePaise > acceptedPaise) {
      add('INVOICE_VALUE_EXCEEDS_ACCEPTANCE','BLOCKER','INVOICE','Captured invoice value exceeds accepted delivery value',
        `${order.po_no} · captured ${(invoicePaise/100).toLocaleString('en-IN',{style:'currency',currency:'INR'})} · accepted ${(acceptedPaise/100).toLocaleString('en-IN',{style:'currency',currency:'INR'})}.`,
        'Reconcile each invoice line against inspected acceptance and source evidence. Invoice verification is not payment.','/admin/po-fulfilment');
    }
    if (order.status === 'COMPLETED' && receivedPaise > acceptedPaise) {
      add('ORDER_COMPLETED_WITH_ACCEPTANCE_GAP','REVIEW','CLOSE_OUT','Purchase order is completed while received value exceeds accepted value',
        `${order.po_no} · received and accepted values remain different in the recorded delivery entries.`,
        'Review rejection, short-acceptance and closure evidence before treating the work as fully accepted.','/admin/po-fulfilment');
    }
    for (const obligation of linkedObligations) {
      if (OPEN_ACTIONS.has(obligation.status) && obligation.due_on && obligation.due_on < today) {
        add('CONTRACT_OBLIGATION_OVERDUE','HIGH','AFTERCARE','Contract obligation is overdue',
          `${order.po_no} · ${obligation.title} · due ${fmtDate(obligation.due_on)}.`,
          'Ask the named obligation owner to verify the service outcome and preserve vendor evidence.','/admin/contracts');
      }
    }
    // Keep these values separate in the model for reviewers; never total them into a fictitious cost.
    order.assuranceTotals = Object.freeze({ receivedPaise, acceptedPaise, capturedInvoicePaise:invoicePaise, verifiedInvoicePaise });
  }

  const severityOrder = { BLOCKER:0, HIGH:1, REVIEW:2 };
  signals.sort((a,b)=>severityOrder[a.level]-severityOrder[b.level] || a.stage.localeCompare(b.stage) || a.title.localeCompare(b.title));
  const counts = Object.freeze({
    total:signals.length,
    blockers:signals.filter(x=>x.level==='BLOCKER').length,
    high:signals.filter(x=>x.level==='HIGH').length,
    review:signals.filter(x=>x.level==='REVIEW').length,
  });
  const stageCounts = Object.freeze(Object.fromEntries(['AUTHORITY','EXECUTION','COMMITMENT','DELIVERY','ACCEPTANCE','INVOICE','AFTERCARE','CLOSE_OUT'].map(stage=>[stage,signals.filter(x=>x.stage===stage).length])));
  return Object.freeze({
    today,
    signals:Object.freeze(signals),
    counts,
    stageCounts,
    sourceCounts:Object.freeze({
      resolutions:resolutions.length,actions:actions.length,requirements:requests.length,
      orders:orders.length,deliveries:deliveries.length,invoices:invoices.length,obligations:obligations.length,
    }),
  });
}

function outcomeAssurancePage(r) {
  requireUser(r,'admin.view');
  const db = r.c.db;
  const today = istDate();
  const resolutions = many(db,`SELECT x.id,x.resolution_no,x.title,x.outcome,x.evidence_reference,
      (SELECT COUNT(*) FROM committee_actions a WHERE a.resolution_id=x.id) action_count
    FROM meeting_resolutions x ORDER BY x.created_at DESC LIMIT 500`);
  const actions = many(db,`SELECT a.id,a.title,a.status,a.due_on,a.closure_note,a.assigned_to,a.resolution_id,u.name officer
    FROM committee_actions a LEFT JOIN users u ON u.id=a.assignee_user_id
    ORDER BY a.id DESC LIMIT 1000`);
  const requests = many(db,`SELECT p.id,p.request_no,p.title,p.status,p.required_by,p.resolution_id,x.outcome resolution_outcome
    FROM procurement_requests p LEFT JOIN meeting_resolutions x ON x.id=p.resolution_id
    ORDER BY p.created_at DESC LIMIT 500`);
  const orders = many(db,`SELECT po.id,po.request_id,po.po_no,po.status,po.approved_amount_paise
    FROM purchase_orders po WHERE po.status!='CANCELLED' ORDER BY po.issued_at DESC LIMIT 500`);
  const deliveries = many(db,`SELECT d.purchase_order_id,d.status,d.received_paise,d.accepted_paise,d.evidence_reference,d.inspection_evidence
    FROM purchase_order_deliveries d JOIN purchase_orders po ON po.id=d.purchase_order_id
    WHERE po.status!='CANCELLED' ORDER BY d.created_at DESC LIMIT 1000`);
  const invoices = many(db,`SELECT i.purchase_order_id,i.status,i.total_paise,i.evidence_reference
    FROM vendor_invoices i JOIN purchase_orders po ON po.id=i.purchase_order_id
    WHERE po.status!='CANCELLED' ORDER BY i.created_at DESC LIMIT 1000`);
  const obligations = many(db,`SELECT c.purchase_order_id,o.title,o.status,o.due_on,o.evidence_reference
    FROM contract_obligations o JOIN service_contracts c ON c.id=o.contract_id
    JOIN purchase_orders po ON po.id=c.purchase_order_id
    WHERE po.status!='CANCELLED' ORDER BY o.due_on LIMIT 1000`);
  const snapshot = buildOutcomeAssurance({ resolutions,actions,requests,orders,deliveries,invoices,obligations,today });
  const tone = level=>level==='BLOCKER'?'bad':level==='HIGH'?'warn':'muted';
  const rows = snapshot.signals.map(s=>[
    html`<strong>${s.title}</strong><small class="muted">${s.code}</small>`,
    badge(s.level,tone(s.level)),
    s.stage.replace('_',' '),
    s.detail,
    html`<span>${s.next}</span><br><a href="${s.href}">Open source register ↗</a>`,
  ]);
  const stages = [
    ['Authority','Recorded passed resolution and linked sourcing authority.','Governance'],
    ['Execution','Named owner, due date and closure evidence.','Actions'],
    ['Commitment','Award and approved purchase order.','Procurement'],
    ['Delivery','Vendor delivery against the recorded scope.','Project'],
    ['Acceptance','Independent inspection and accepted value.','Delivery'],
    ['Invoice','Invoice evidence and independent verification.','Invoice'],
    ['Aftercare','Contract obligations, service evidence and renewals.','Contracts'],
    ['Close-out','Evidence reviewed before completion is relied upon.','Close-out'],
  ];
  const stageRows = stages.map(([name,desc,label])=>[
    html`<strong>${name}</strong><small class="muted">${desc}</small>`,
    String(snapshot.stageCounts[name.toUpperCase().replace('-','_')]||0),
    label,
  ]);
  render(r,{title:'Decision-to-delivery outcome assurance',body:html`
    <header class="page-heading">
      <p class="eyebrow">CLEARBLOCK · ITERATION 20 · OUTCOME ASSURANCE</p>
      <h1>Decision-to-Delivery Control Tower</h1>
      <p class="muted">निर्णय झाला म्हणजे काम पूर्ण झाले असे नाही. निर्णयापासून प्रत्यक्ष स्वीकृती आणि पुराव्यासह समारोपापर्यंत प्रत्येक टप्पा तपासा.</p>
      <p>One read-only view across governance, actions, procurement, delivery, inspection, invoices and contract aftercare. Every source register remains authoritative.</p>
      <p><a href="/admin/decision-dossiers">Decision dossiers ↗</a> · <a href="/admin/project-lifecycle">Project lifecycle ↗</a> · <a href="/admin/resolution-execution">Resolution execution ↗</a> · <a href="/admin/lifecycle-assurance">Lifecycle assurance ↗</a></p>
    </header>
    <section class="grid-cards">
      ${card('Signals to review',String(snapshot.counts.total),'Recorded workflow exceptions')}
      ${card('Blockers',String(snapshot.counts.blockers),'Reconcile before reliance',snapshot.counts.blockers?'bad':'good')}
      ${card('High priority',String(snapshot.counts.high),'Human follow-up',snapshot.counts.high?'warn':'good')}
      ${card('Review prompts',String(snapshot.counts.review),'Check source evidence')}
    </section>
    <section class="panel">
      <h2>End-to-end control coverage</h2>
      <p class="muted">Counts are signals at each stage, not a maturity score. An empty stage can mean no applicable records or incomplete linkage.</p>
      ${table([{label:'Stage'},{label:'Signals'},{label:'Source workspace'}],stageRows)}
    </section>
    <section class="panel">
      <h2>Decision promise vs delivery reality</h2>
      <p class="muted">The queue is generated from recorded fields only. Missing evidence is not proof that an event did not happen. No AI prediction, legal conclusion, fraud finding, vendor ranking or automatic closure is made.</p>
      ${table([{label:'What needs attention'},{label:'Priority'},{label:'Lifecycle stage'},{label:'Why surfaced'},{label:'Next human action'}],rows,{empty:'No rule-based exception surfaced in the source fields checked. This is not a completeness certificate.'})}
    </section>
    <section class="notice">
      <h2>What each status does — and does not — mean</h2>
      <ul>
        <li>Resolution passed ≠ purchase order authorised unless the linked authority and policy are checked.</li>
        <li>Order issued ≠ delivery received.</li>
        <li>Delivery received ≠ independently accepted.</li>
        <li>Accepted delivery ≠ invoice verified.</li>
        <li>Invoice verified ≠ payment made.</li>
        <li>Work marked done ≠ independently verified close-out.</li>
      </ul>
      <p>Snapshot as of ${fmtDate(today)}. Source records inspected: ${Object.values(snapshot.sourceCounts).reduce((n,x)=>n+x,0)} across ${Object.keys(snapshot.sourceCounts).length} registers. Amounts are deliberately not combined across stages.</p>
    </section>
  `});
}

export function outcomeAssuranceRoutes(router) {
  router.get('/admin/outcome-assurance',outcomeAssurancePage);
}
