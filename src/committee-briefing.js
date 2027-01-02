import { addDays, istDate } from './dates.js';
import { many, one } from './db.js';
import { badge, card, fmtDate, html, table } from './html.js';
import { render, requireUser } from './pages/common.js';

/**
 * A plain-language committee pre-read. It gathers existing work queues into one meeting-ready
 * view without creating agenda items, assigning work or certifying any statutory requirement.
 */
function committeeBriefingPage(r) {
  requireUser(r, 'admin.view');
  const { db } = r.c;
  const today = istDate();
  const horizon = addDays(today, 60);
  const overdueActions = many(db, "SELECT id,title,due_on FROM committee_actions WHERE status IN ('OPEN','IN_PROGRESS') AND due_on IS NOT NULL AND due_on < ? ORDER BY due_on LIMIT 100", today);
  const closureReviews = many(db, "SELECT id,title,updated_at,closure_evidence_reference FROM committee_actions WHERE status='DONE' AND closure_review_status='PENDING' ORDER BY updated_at LIMIT 100");
  const overdueWork = many(db, "SELECT id,title,due_on FROM work_orders WHERE status IN ('OPEN','IN_PROGRESS') AND due_on IS NOT NULL AND due_on < ? ORDER BY due_on LIMIT 100", today);
  const agedRequests = many(db, "SELECT id,body AS title,created_at FROM member_requests WHERE status='OPEN' AND date(created_at) <= date(?,'-7 day') ORDER BY created_at LIMIT 100", today);
  const pendingApprovals = many(db, "SELECT id,created_at FROM approvals WHERE status='PENDING' ORDER BY created_at LIMIT 100");
  const openAgenda = many(db, "SELECT g.id,g.title,g.item_no,m.title meeting_title,m.meeting_on FROM meeting_agenda_items g JOIN committee_meetings m ON m.id=g.meeting_id WHERE g.status='OPEN' ORDER BY m.meeting_on DESC,g.item_no LIMIT 100");
  const decisionFollowUps = many(db, `SELECT x.id AS resolution_id,x.resolution_no,x.title AS decision_title,
      x.outcome,x.evidence_reference AS decision_evidence,m.title AS meeting_title,m.meeting_on,
      a.id AS action_id,a.title AS action_title,a.status AS action_status,a.assigned_to,
      a.due_on,a.closure_note,a.closure_evidence_reference,a.closure_review_status,
      owner.name AS action_owner,reviewer.name AS closure_reviewer
    FROM meeting_resolutions x
    JOIN committee_meetings m ON m.id=x.meeting_id
    LEFT JOIN committee_actions a ON a.resolution_id=x.id
    LEFT JOIN users owner ON owner.id=a.assignee_user_id
    LEFT JOIN users reviewer ON reviewer.id=a.closure_verified_by
    ORDER BY x.created_at DESC,a.id LIMIT 200`);
  const upcomingMeetings = many(db, "SELECT id,title,meeting_on FROM committee_meetings WHERE meeting_on>=? AND meeting_on<=? ORDER BY meeting_on LIMIT 20", today, horizon);
  const expiringContracts = many(db, "SELECT id,contract_no,title,end_on FROM service_contracts WHERE status='ACTIVE' AND end_on>=? AND end_on<=? ORDER BY end_on LIMIT 100", today, horizon);
  const expiredContracts = many(db, "SELECT id,contract_no,title,end_on FROM service_contracts WHERE status='ACTIVE' AND end_on<? ORDER BY end_on LIMIT 100", today);
  const unreviewedClose = many(db, "SELECT id,financial_year,status FROM financial_close_periods WHERE status!='REVIEWED' ORDER BY financial_year DESC LIMIT 20");
  const disputedInvoices = many(db, "SELECT id,invoice_ref,total_paise FROM vendor_invoices WHERE status='DISPUTED' ORDER BY id DESC LIMIT 100");

  const decisions = [
    ...expiredContracts.map(x => ({ level:'Priority', tone:'bad', domain:'Contracts', item:x.title, detail:`Recorded end date ${fmtDate(x.end_on)} has passed.`, next:'Verify extension, replacement or closure against signed evidence.', href:'/admin/contracts', label:'Open contracts' })),
    ...disputedInvoices.map(x => ({ level:'Priority', tone:'bad', domain:'Finance', item:x.invoice_ref, detail:'Supplier invoice is marked disputed.', next:'Review dispute reason and supporting evidence before any settlement.', href:'/admin/po-fulfilment', label:'Open invoice assurance' })),
    ...overdueActions.map(x => ({ level:'Overdue', tone:'bad', domain:'Committee action', item:x.title, detail:`Due ${fmtDate(x.due_on)}.`, next:'Confirm accountable owner, revised target and evidence.', href:'/admin/actions', label:'Open actions' })),
    ...closureReviews.map(x => ({ level:'Review', tone:'warn', domain:'Action closure', item:x.title, detail:`Completion submitted ${fmtDate(String(x.updated_at).slice(0,10))}; evidence ${x.closure_evidence_reference||'reference missing'}.`, next:'A different authorised officer must check the outcome and evidence.', href:'/admin/actions', label:'Review closure' })),
    ...overdueWork.map(x => ({ level:'Overdue', tone:'bad', domain:'Facilities', item:x.title, detail:`Due ${fmtDate(x.due_on)}.`, next:'Review service status, vendor dependency and closure evidence.', href:'/admin/work-orders', label:'Open work orders' })),
    ...agedRequests.map(x => ({ level:'Ageing', tone:'warn', domain:'Member service', item:x.title, detail:`Open since ${fmtDate(String(x.created_at).slice(0,10))}.`, next:'Provide a clear member update and confirm the next action.', href:'/admin/requests', label:'Open service desk' })),
    ...pendingApprovals.map(x => ({ level:'Waiting', tone:'warn', domain:'Approval', item:`Approval #${x.id}`, detail:'Awaiting an authorised independent decision.', next:'Review evidence and maker-checker separation.', href:'/admin/approvals', label:'Open approvals' })),
    ...openAgenda.map(x => ({ level:'Agenda', tone:'warn', domain:'Governance', item:x.title, detail:`${x.meeting_title} · ${fmtDate(x.meeting_on)}.`, next:'Record an outcome, deferral or linked follow-up action after discussion.', href:'/admin/governance', label:'Open governance' })),
    ...expiringContracts.map(x => ({ level:'Due soon', tone:'warn', domain:'Contract renewal', item:x.title, detail:`Recorded end date ${fmtDate(x.end_on)}.`, next:'Check notice terms, performance evidence and procurement lead time.', href:'/admin/contracts', label:'Open contracts' })),
    ...unreviewedClose.map(x => ({ level:'Review', tone:'warn', domain:'Annual close', item:`FY ${x.financial_year}`, detail:`Close status: ${x.status}.`, next:'Complete evidence tasks and obtain independent close review.', href:'/admin/financial-close', label:'Open annual close' })),
  ];
  const rows = decisions.slice(0,100).map(x => [
    html`<strong>${x.domain}</strong><br>${badge(x.level,x.tone)}`,
    html`<strong>${x.item}</strong><br><small>${x.detail}</small>`,
    x.next,
    html`<a href="${x.href}">${x.label} →</a>`
  ]);
  const counts = {
    actions: overdueActions.length, closureReviews: closureReviews.length, work: overdueWork.length, requests: agedRequests.length,
    approvals: pendingApprovals.length, agenda: openAgenda.length, contracts: expiringContracts.length+expiredContracts.length,
    close: unreviewedClose.length, disputes: disputedInvoices.length
  };
  const total = Object.values(counts).reduce((a,b)=>a+b,0);

  render(r,{title:'Committee briefing pack',body:html`
    <header class="page-heading">
      <p class="eyebrow">GOVERNANCE · MEETING PRE-READ · ACCOUNTABILITY</p>
      <div class="row-between">
        <div><h1>Committee Briefing Pack</h1>
        <p class="muted">A plain-language meeting preparation view that brings pending decisions, overdue commitments, resident service and upcoming contract dates into one place.</p></div>
        <button type="button" class="secondary" data-print>Print briefing pack</button>
      </div>
      <p class="muted">Prepared from records available on ${fmtDate(today)}. Review source registers before decisions; this page does not create minutes, approvals or legal conclusions.</p>
    </header>
    <section class="grid-cards" aria-label="Committee attention summary">
      ${card('Priority signals',String(total),'Items surfaced across connected registers',total?'warn':'good')}
      ${card('Overdue actions',String(counts.actions),'Committee-owned commitments',counts.actions?'warn':'good')}
      ${card('Closure reviews',String(counts.closureReviews),'Completed work awaiting independent check',counts.closureReviews?'warn':'good')}
      ${card('Overdue work',String(counts.work),'Facilities and vendor delivery',counts.work?'warn':'good')}
      ${card('Resident requests',String(counts.requests),'Open for more than seven days',counts.requests?'warn':'good')}
      ${card('Approvals waiting',String(counts.approvals),'Independent decision required',counts.approvals?'warn':'good')}
      ${card('Open agenda items',String(counts.agenda),'Governance register',counts.agenda?'warn':'good')}
      ${card('Contract dates',String(counts.contracts),'Expired or within 60 days',counts.contracts?'warn':'good')}
      ${card('Invoice disputes',String(counts.disputes),'Resolve before settlement',counts.disputes?'bad':'good')}
    </section>
    <section class="panel">
      <h2>Decision and attention queue</h2>
      <p class="muted">Sorted by risk family, with the next practical step and a direct link to the register that owns the record. These are review prompts, not findings of fault.</p>
      ${rows.length?table([{label:'Area / signal'},{label:'Record'},{label:'Suggested next step'},{label:'Source register'}],rows):html`<div class="notice">No attention items were found in the selected source checks. This is not a completeness or compliance certificate.</div>`}
    </section>
    <section class="panel">
      <h2>Decision-to-action follow-up</h2>
      <p class="muted">Each recorded meeting decision is shown beside its linked task, owner, target date and closure check. A missing follow-up is visible for the committee to consider; this page does not decide whether a resolution legally requires an action.</p>
      ${decisionFollowUps.length?table([{label:'Decision / meeting'},{label:'Outcome & source evidence'},{label:'Follow-up action'},{label:'Owner / due date'},{label:'Progress & independent check'}],decisionFollowUps.map(x=>[
        html`<strong>${x.resolution_no} · ${x.decision_title}</strong><br><small>${x.meeting_title} · ${fmtDate(x.meeting_on)}</small>`,
        html`${badge(x.outcome,x.outcome==='PASSED'?'good':x.outcome==='REJECTED'?'bad':'warn')}<br><small>Decision evidence: ${x.decision_evidence||'Not recorded'}</small>`,
        x.action_id?html`<strong>${x.action_title}</strong><br><small><a href="/admin/actions">Open action tracker →</a></small>`:'No linked action recorded',
        x.action_id?html`${x.action_owner||x.assigned_to||'Unassigned'}<br><small>${x.due_on?fmtDate(x.due_on):'No target date'}</small>`:'—',
        x.action_id?html`${badge(String(x.action_status).replace('_',' '),x.action_status==='DONE'?'good':x.action_status==='CANCELLED'?'muted':'warn')}<br><small>${x.closure_evidence_reference?'Completion evidence: '+x.closure_evidence_reference:'Completion evidence not recorded'}</small><br><small>${x.closure_review_status==='VERIFIED'?'Independently verified':x.closure_review_status==='PENDING'?'Awaiting independent review':x.closure_review_status==='RETURNED'?'Returned for more work':'Not independently verified'}</small>`:'Review whether a follow-up is needed'
      ]),{empty:'No meeting resolutions have been recorded yet.'}):html`<div class="notice">No meeting resolutions have been recorded yet.</div>`}
    </section>
    <section class="panel">
      <h2>Upcoming committee meetings</h2>
      ${upcomingMeetings.length?table([{label:'Meeting'},{label:'Date'},{label:'Recorded status'},{label:'Preparation'}],upcomingMeetings.map(m=>[
        html`<strong>${m.title}</strong>`,fmtDate(m.meeting_on),badge('Scheduled','muted'),html`<a href="/admin/governance">Review agenda & evidence →</a>`
      ])):html`<div class="notice">No meetings are recorded in the next 60 days. Add a meeting in Governance when formally scheduled.</div>`}
    </section>
    <section class="panel">
      <h2>Suggested meeting rhythm</h2>
      <div class="grid-cards">
        ${card('01 · Confirm','Previous minutes','Review prior decisions, action owners and closure evidence.')}
        ${card('02 · Protect','Safety & services','Discuss incidents, aged resident requests, overdue works and preventive maintenance.')}
        ${card('03 · Govern','Decisions & approvals','Review agenda items, authority, conflicts, quotations and independent approvals.')}
        ${card('04 · Assure','Finance & contracts','Review disputed invoices, bank matching, budget variance, contract dates and close readiness.')}
        ${card('05 · Commit','Next actions','Record decisions in Governance, assign owners in the action tracker and set realistic due dates.')}
      </div>
    </section>
    <p class="notice">Important: This briefing is assembled from current recorded data and capped source lists. It may omit items beyond those limits or work not linked to these registers. It does not establish quorum, statutory compliance, payment authority, vendor fault or satisfactory completion. Formal minutes and source evidence remain authoritative.</p>
  `});
}

export function committeeBriefingRoutes(router) {
  router.get('/admin/committee-briefing', committeeBriefingPage);
}
