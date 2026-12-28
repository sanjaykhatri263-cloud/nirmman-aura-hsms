import { can } from './auth.js';
import { istDate } from './dates.js';
import { many, one } from './db.js';
import { badge, card, field, fmtDate, fmtDateTime, form, html, table } from './html.js';
import { HttpError } from './http.js';
import { idParam, render, requireUser } from './pages/common.js';

const KIND_LABELS = {
  CORRECTION: 'Profile correction',
  MAINTENANCE: 'Maintenance complaint',
  GRIEVANCE: 'Grievance',
  ERASURE: 'Personal data request',
};

const EVENT_LABELS = {
  MEMBER_REQUEST: 'Request received',
  MEMBER_REQUEST_ASSIGNED: 'Owner assigned or changed',
  MEMBER_REQUEST_PROGRESS_UPDATED: 'Member-visible progress updated',
  MEMBER_REQUEST_RESOLVED: 'Request resolved',
  WORK_ORDER_CREATED: 'Work order created',
  WORK_ORDER_STATUS_CHANGED: 'Work order status changed',
  MEMBER_REQUEST_FEEDBACK_SUBMITTED: 'Resident feedback submitted',
};

function ageInDays(from, to) {
  if (!from || !to) return 0;
  return Math.max(0, Math.floor((Date.parse(`${to.slice(0,10)}T00:00:00Z`) - Date.parse(`${from.slice(0,10)}T00:00:00Z`)) / 86400000));
}

/**
 * Internal, read-only case file joining the resident's original request, accountable ownership,
 * maintenance execution, closure evidence, feedback and the hash-chained audit event references.
 * It deliberately does not infer SLA compliance, workmanship quality or legal sufficiency.
 */
function serviceCasePage(r) {
  requireUser(r, 'admin.view');
  const id = idParam(r.params.id);
  const { db } = r.c;
  const request = one(db, `SELECT q.*, f.wing, f.number, m.name AS member_name,
      a.name AS assignee_name
    FROM member_requests q
    LEFT JOIN flats f ON f.id=q.flat_id
    LEFT JOIN users m ON m.id=q.user_id
    LEFT JOIN users a ON a.id=q.assignee_user_id
    WHERE q.id=?`, id);
  if (!request) throw new HttpError(404, 'That service case could not be found.');

  const jobs = many(db, `SELECT w.id,w.title,w.description,w.status,w.priority,w.opened_on,w.due_on,
      w.completed_on,w.closure_note,w.created_at,w.updated_at,
      a.name AS asset_name,v.name AS vendor_name,u.name AS officer_name,
      e.id AS service_event_id,e.evidence_reference AS service_evidence_reference,
      e.service_on,e.cost_paise AS service_cost
    FROM work_orders w
    LEFT JOIN assets a ON a.id=w.asset_id
    LEFT JOIN vendors v ON v.id=w.vendor_id
    LEFT JOIN users u ON u.id=w.assignee_user_id
    LEFT JOIN asset_service_events e ON e.work_order_id=w.id
    WHERE w.member_request_id=?
    ORDER BY w.created_at,w.id`, id);
  const feedback = one(db, `SELECT rating,comment,created_at FROM member_request_feedback
    WHERE request_id=? ORDER BY id DESC LIMIT 1`, id);
  const jobIds = jobs.map((x) => String(x.id));
  const feedbackId = one(db, 'SELECT id FROM member_request_feedback WHERE request_id=?', id)?.id;
  const clauses = [`(a.entity='member_requests' AND a.entity_id=?)`];
  const params = [String(id)];
  if (jobIds.length) {
    clauses.push(`(a.entity='work_orders' AND a.entity_id IN (${jobIds.map(() => '?').join(',')}))`);
    params.push(...jobIds);
  }
  if (feedbackId) {
    clauses.push(`(a.entity='member_request_feedback' AND a.entity_id=?)`);
    params.push(String(feedbackId));
  }
  const events = many(db, `SELECT a.seq,a.ts,a.actor_id,a.action,a.entity,a.entity_id,a.hash,
      u.name AS actor_name
    FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id
    WHERE ${clauses.join(' OR ')}
    ORDER BY a.seq ASC`, ...params);
  const today = istDate();
  const age = ageInDays(request.created_at, today);
  const canManage = can(r.user, 'maintenance.manage');
  const officers = canManage && request.status === 'OPEN'
    ? many(db, "SELECT id,name,role FROM users WHERE active=1 AND role<>'MEMBER' ORDER BY name COLLATE NOCASE")
    : [];
  const actionPanel = request.status === 'OPEN' ? html`
    <section class="panel" aria-labelledby="case-actions-title">
      <h2 id="case-actions-title">5 · Take the next operational step</h2>
      <p class="muted">Actions below use the existing controlled workflows. Assignment and progress changes are recorded in the audit trail. Resident-visible updates are separate from internal notes.</p>
      ${canManage ? html`
        <div class="grid-cards">
          ${form({action:`/admin/requests/${id}/assign`,csrf:r.csrf,submit:'Save accountable owner',body:field({label:'Internal owner',name:'assignee_user_id',type:'select',value:request.assignee_user_id??'',options:[{value:'',label:'Needs triage / unassign'},...officers.map((u)=>({value:u.id,label:`${u.name} · ${u.role}`}))]})})}
          ${form({action:`/admin/requests/${id}/update`,csrf:r.csrf,submit:'Publish resident update',body:field({label:'Progress update visible to the resident',name:'progress_note',type:'textarea',rows:3,value:request.progress_note??'',placeholder:'What has been checked, who is following up, and what happens next?'})})}
        </div>
      ` : html`<p class="muted">You can inspect this case. A maintenance manager can assign an owner or publish a progress update.</p>`}
      ${request.kind==='MAINTENANCE' && jobs.some((job)=>['OPEN','IN_PROGRESS'].includes(job.status))
        ? html`<p class="notice">An active linked work order already exists. <a href="/admin/work-orders">Open the work-order register ↗</a></p>`
        : request.kind==='MAINTENANCE' && canManage
          ? html`<p><a class="button" href="/admin/work-orders?request_id=${id}">Create linked maintenance work order</a></p>`
          : ''}
      ${jobs.filter((job)=>['OPEN','IN_PROGRESS'].includes(job.status)).length===0 ? html`<form method="post" action="/admin/requests/${id}/done"><input type="hidden" name="_csrf" value="${r.csrf}"><button type="submit" class="small">Mark request resolved</button><p class="muted">Only mark resolved after the resident's issue has been addressed. Active maintenance jobs must be completed or cancelled first.</p></form>` : html`<p class="muted">Resolution is locked while ${jobs.filter((job)=>['OPEN','IN_PROGRESS'].includes(job.status)).length} linked maintenance job(s) remain active.</p>`}
    </section>`
    : html`<section class="panel"><h2>5 · Case actions</h2><p class="muted">This request is closed. Reopening is not offered from this screen.</p></section>`;

  const completedJobs = jobs.filter((x) => x.status === 'COMPLETED').length;
  const activeJobs = jobs.filter((x) => ['OPEN','IN_PROGRESS'].includes(x.status)).length;
  const timeline = events.map((event) => [
    fmtDateTime(event.ts),
    EVENT_LABELS[event.action] ?? event.action.replaceAll('_',' ').toLowerCase(),
    event.actor_name ?? (event.actor_id ? `User #${event.actor_id}` : 'System'),
    html`<span class="mono">#${event.seq} · ${event.hash.slice(0,12)}</span>`,
  ]);

  render(r, { title: `Service case #${id}`, body: html`
    <header class="page-heading">
      <p class="eyebrow">CLEARBLOCK · EVIDENCE-LED SERVICE DELIVERY</p>
      <h1>Service case file · #${id}</h1>
      <p class="muted">One case view from the resident's original words to accountable ownership, work execution, closure evidence and feedback.</p>
      <p><a href="/admin/requests">← Service desk</a> · <a href="/admin/service-experience">Service Experience 360°</a> · <a href="/admin/work-orders">All work orders</a></p>
    </header>
    <section class="grid-cards" aria-label="Case status">
      ${card('Case status',request.status==='DONE'?'Resolved':'Open',request.resolved_at?`Resolved ${fmtDate(request.resolved_at.slice(0,10))}`:'Awaiting office resolution',request.status==='DONE'?'good':'warn')}
      ${card('Age',`${age} days`,'Since recorded submission; not an SLA clock',age>=14?'warn':'')}
      ${card('Linked jobs',String(jobs.length),`${activeJobs} active · ${completedJobs} completed`)}
      ${card('Resident feedback',feedback?`${feedback.rating}/5`:'Not submitted',feedback?'Member-reported response':'Optional after resolution',feedback&&feedback.rating<=2?'warn':'')}
    </section>
    <section class="panel">
      <h2>1 · Resident request</h2>
      <dl class="kv">
        <dt>Received</dt><dd>${fmtDateTime(request.created_at)}</dd>
        <dt>Resident / flat</dt><dd>${request.member_name??'Member'} · ${request.wing?`${request.wing}-${request.number}`:'Flat not linked'}</dd>
        <dt>Category</dt><dd>${KIND_LABELS[request.kind]??request.kind}</dd>
        <dt>Accountable officer</dt><dd>${request.assignee_name??'Not assigned'}</dd>
        <dt>Latest member-visible update</dt><dd>${request.progress_note??'No progress note recorded'}</dd>
        <dt>Last updated</dt><dd>${request.updated_at?fmtDateTime(request.updated_at):'No update timestamp'}</dd>
      </dl>
      <blockquote><strong>Original request</strong><p class="prewrap">${request.body}</p></blockquote>
    </section>
    <section class="panel">
      <h2>2 · Linked maintenance execution</h2>
      ${jobs.length?jobs.map((job)=>html`
        <article class="notice">
          <div class="action-center-heading"><div><h3>Work order #${job.id} · ${job.title}</h3><p class="muted">${job.asset_name??'General area'} · ${job.vendor_name??'Vendor not assigned'}</p></div>${badge(job.status,job.status==='COMPLETED'?'good':job.status==='CANCELLED'?'muted':'warn')}</div>
          <p>${job.description}</p>
          <dl class="kv">
            <dt>Internal owner</dt><dd>${job.officer_name??'Not assigned'}</dd>
            <dt>Priority / target</dt><dd>${job.priority} · ${job.due_on?fmtDate(job.due_on):'No target date recorded'}</dd>
            <dt>Opened / completed</dt><dd>${fmtDate(job.opened_on)} · ${job.completed_on?fmtDate(job.completed_on):'Not completed'}</dd>
            <dt>Closure / service report</dt><dd>${job.closure_note??'No closure note recorded'}</dd>
            <dt>Asset service evidence</dt><dd>${job.service_event_id?`Event #${job.service_event_id} · ${job.service_evidence_reference??'No reference'}`:'No linked asset-service event'}</dd>
          </dl>
          <p><a href="/admin/work-orders">Open work-order register ↗</a></p>
        </article>`).join(''):html`<p class="muted">No maintenance work order is linked to this request. For non-maintenance requests this may be appropriate; for a maintenance complaint, review whether a job is required.</p>`}
    </section>
    <section class="panel">
      <h2>3 · Resident feedback</h2>
      ${feedback?html`<p><strong>Rating: ${feedback.rating}/5</strong> · ${fmtDateTime(feedback.created_at)}</p><p class="prewrap">${feedback.comment||'No comment supplied.'}</p>`:html`<p class="muted">No feedback has been submitted. A closed request does not imply that the resident is satisfied.</p>`}
    </section>
    ${actionPanel}
    <section class="panel">
      <h2>4 · Traceable event history</h2>
      <p class="muted">Events below are linked by the request, its work orders and its feedback record. The short hash is a reference to the audit-chain entry; this page does not independently certify the whole chain.</p>
      ${table([{label:'Recorded'},{label:'Event'},{label:'Actor'},{label:'Audit reference'}],timeline,{empty:'No audit events are linked to this case.'})}
    </section>
    <section class="notice">
      <h2>What this file proves—and does not prove</h2>
      <p>It brings together the records entered in ClearBlock: request text, owner, updates, linked work orders, closure notes, service references and member feedback. A note or status is not independent proof of workmanship, invoice correctness, statutory compliance or resident satisfaction. Review original vendor reports, invoices, photos and committee approvals where applicable.</p>
    </section>
  `});
}

export function serviceCasebookRoutes(router) {
  router.get('/admin/service-cases/:id', serviceCasePage);
}
