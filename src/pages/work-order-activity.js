import { can } from '../auth.js';
import { many, one } from '../db.js';
import { badge, card, field, fmtDate, form, html } from '../html.js';
import { HttpError } from '../http.js';
import { appendWorkOrderActivity, submitWorkOrderCompletion, reviewWorkOrderAcceptance } from '../work-order-activity.js';
import { flashRedirect, idParam, render, requireUser, text, UserError } from './common.js';

const PROGRESS_TYPES = ['VENDOR_ACKNOWLEDGED','INSPECTION_COMPLETED','WORK_STARTED','VISIT_UPDATE','BLOCKED'];

function activityPage(r) {
  requireUser(r, 'admin.view');
  const id=idParam(r.params.id);
  const work=one(r.c.db,`SELECT w.*,a.name AS asset_name,v.name AS vendor_name,owner.name AS assignee_name,
      maker.name AS completion_submitter_name,reviewer.name AS acceptance_reviewer_name
    FROM work_orders w LEFT JOIN assets a ON a.id=w.asset_id LEFT JOIN vendors v ON v.id=w.vendor_id
    LEFT JOIN users owner ON owner.id=w.assignee_user_id LEFT JOIN users maker ON maker.id=w.completion_submitted_by
    LEFT JOIN users reviewer ON reviewer.id=w.accepted_by WHERE w.id=?`,id);
  if(!work) throw new HttpError(404,'Work order not found.');
  const events=many(r.c.db,`SELECT e.*,u.name AS actor_name FROM work_order_events e JOIN users u ON u.id=e.actor_id
    WHERE e.work_order_id=? AND e.visibility='OFFICE' ORDER BY e.created_at DESC,e.id DESC LIMIT 500`,id);
  const editable=can(r.user,'maintenance.manage')&&['OPEN','IN_PROGRESS'].includes(work.status);
  const canReview=can(r.user,'governance.manage')&&work.status==='COMPLETED'&&['PENDING','NOT_SUBMITTED','LEGACY'].includes(work.acceptance_status);
  render(r,{title:`Work order #${id} activity`,body:html`
    <p><a href="/admin/work-orders">← Back to work orders</a></p><h1>${work.title}</h1><p class="muted">${work.description}</p>
    <section class="cards">${card('Status',work.status.replaceAll('_',' '),work.acceptance_status==='PENDING'?'Awaiting independent acceptance':work.acceptance_status==='VERIFIED'?'Independently accepted':'Work order state')}
      ${card('Priority',work.priority,work.asset_name||'General maintenance')}${card('Vendor',work.vendor_name||'Not assigned',work.assignee_name?`Internal owner: ${work.assignee_name}`:'No internal owner assigned')}</section>
    <section class="panel"><h2>Completion evidence & acceptance</h2>
      ${work.closure_note?html`<p><strong>Submitted outcome:</strong> ${work.closure_note}</p>`:'<p class="muted">Completion has not been submitted.</p>'}
      ${work.closure_evidence_reference?html`<p><strong>Evidence reference:</strong> ${work.closure_evidence_reference}</p>`:''}
      ${work.completion_submitter_name?html`<p><strong>Submitted by:</strong> ${work.completion_submitter_name}</p>`:''}
      ${work.acceptance_status==='VERIFIED'?html`<p>${badge('Independently accepted','good')} by ${work.acceptance_reviewer_name||'authorised reviewer'} · ${fmtDate(work.accepted_at?.slice(0,10))}</p><p>${work.acceptance_note||''}</p>`:''}
      ${(work.acceptance_status==='LEGACY'||work.acceptance_status==='NOT_SUBMITTED')?'<p class="notice">Completed before independent acceptance was introduced; retained as legacy history, not represented as independently accepted.</p>':''}
      ${canReview&&work.completion_submitted_by!==r.user.id?form({action:`/admin/work-orders/${id}/acceptance`,csrf:r.csrf,submit:'Record independent acceptance',body:html`
        ${field({label:'Decision',name:'decision',type:'select',required:true,options:[{value:'VERIFIED',label:'Accept completion'},{value:'RETURNED',label:'Return for further work'}]})}
        ${field({label:'Independent inspection / review note',name:'note',type:'textarea',required:true,rows:3,placeholder:'Record what you inspected and why this decision is appropriate.'})}`})
        :canReview?'<p class="notice">The person who submitted completion cannot accept their own work. A different authorised reviewer is required.</p>':''}
    </section>
    <section class="panel"><h2>Chronological job activity</h2>
      ${events.length?html`<ol>${events.map(e=>html`<li><strong>${e.event_type.replaceAll('_',' ')}</strong> · ${e.actor_name} · ${fmtDate(e.created_at.slice(0,10))}<p>${e.message}</p>${e.evidence_reference?html`<small>Evidence reference: ${e.evidence_reference}</small>`:''}</li>`)}</ol>`:'<p class="muted">No activity has been recorded yet.</p>'}
    </section>
    ${editable?html`<section class="panel"><h2>Record progress</h2>${form({action:`/admin/work-orders/${id}/events`,csrf:r.csrf,submit:'Add activity update',body:html`
      ${field({label:'Activity type',name:'event_type',type:'select',required:true,options:PROGRESS_TYPES.map(t=>({value:t,label:t.replaceAll('_',' ')}))})}
      ${field({label:'Progress update / blocker reason',name:'message',type:'textarea',required:true,rows:3,placeholder:'Record vendor acknowledgement, inspection findings, visit/parts update or blocker.'})}
      ${field({label:'Evidence reference (optional)',name:'evidence_reference',placeholder:'Approved document vault or service report reference'})}`})}</section>`:''}
    ${editable&&work.status==='IN_PROGRESS'?html`<section class="panel"><h2>Submit work for independent acceptance</h2>${form({action:`/admin/work-orders/${id}/completion`,csrf:r.csrf,submit:'Submit completion for inspection',body:html`
      ${field({label:'Service outcome / completion report',name:'outcome',type:'textarea',required:true,rows:3})}
      ${field({label:'Traceable evidence reference',name:'evidence_reference',required:true,placeholder:'Service report, test record or approved vault reference'})}`})}</section>`:''}
    <p class="muted">This job file is office-only. Vendor notes, evidence references and internal coordination are not automatically shared with residents.</p>
  `});
}
function addEvent(r){
  requireUser(r,'maintenance.manage');const id=idParam(r.params.id),eventType=text(r.fields.event_type,40),message=text(r.fields.message,1500),evidence=text(r.fields.evidence_reference,240);
  try{appendWorkOrderActivity(r.c.db,{workOrderId:id,eventType,message,evidenceReference:evidence,actorId:r.user.id});}
  catch(error){if(error.message==='Work order not found.')throw new HttpError(404,error.message);throw new UserError(error.message);}
  flashRedirect(r,`/admin/work-orders/${id}/activity`,'ok','Progress update added to the job history.');
}
function submitCompletion(r){
  requireUser(r,'maintenance.manage');const id=idParam(r.params.id);
  try{submitWorkOrderCompletion(r.c.db,{workOrderId:id,outcome:text(r.fields.outcome,1500),evidenceReference:text(r.fields.evidence_reference,240),actorId:r.user.id});}
  catch(error){if(error.message==='Work order not found.')throw new HttpError(404,error.message);throw new UserError(error.message);}
  flashRedirect(r,`/admin/work-orders/${id}/activity`,'ok','Completion submitted for independent acceptance.');
}
function reviewAcceptance(r){
  requireUser(r,'governance.manage');const id=idParam(r.params.id),decision=text(r.fields.decision,20),note=text(r.fields.note,1500);
  try{reviewWorkOrderAcceptance(r.c.db,{workOrderId:id,decision,note,actorId:r.user.id});}
  catch(error){if(error.message==='Work order not found.')throw new HttpError(404,error.message);throw new UserError(error.message);}
  flashRedirect(r,`/admin/work-orders/${id}/activity`,'ok',decision==='VERIFIED'?'Work completion independently accepted.':'Work returned to the active queue for further work.');
}
export function workOrderActivityRoutes(router){
  router.get('/admin/work-orders/:id/activity',activityPage)
    .post('/admin/work-orders/:id/events',addEvent,{back:'/admin/work-orders'})
    .post('/admin/work-orders/:id/completion',submitCompletion,{back:'/admin/work-orders'})
    .post('/admin/work-orders/:id/acceptance',reviewAcceptance,{back:'/admin/work-orders'});
}
