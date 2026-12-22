import { appendAudit } from './audit.js';
import { can } from './auth.js';
import { many, one, nextCounter, run, transaction } from './db.js';
import { badge, card, field, fmtDate, form, html, inr, table } from './html.js';
import { flashRedirect, idParam, optionalDate, parseRupees, render, requireUser, text, UserError } from './pages/common.js';

const TYPES=['AMC','SECURITY','HOUSEKEEPING','LIFT','FIRE_SAFETY','WATER','STP','ELECTRICAL','OTHER'];
const FREQUENCIES=['MONTHLY','QUARTERLY','HALF_YEARLY','ANNUAL','MILESTONE','ONE_TIME'];
const RENEWALS=['MANUAL','AUTO_RENEWAL_REVIEW','NON_RENEWING'];
const STATUSES=['DRAFT','ACTIVE','EXPIRED','TERMINATED'];
const dateToday=()=>new Date().toISOString().slice(0,10);
const contractRef=n=>`CTR/${new Date().getFullYear()}/${String(n).padStart(4,'0')}`;
const dueTone=d=>d<dateToday()?'bad':d<=new Date(Date.now()+30*86400000).toISOString().slice(0,10)?'warn':'good';

function contractPage(r){
  requireUser(r,'admin.view');
  const db=r.c.db,today=dateToday(),soon=new Date(Date.now()+60*86400000).toISOString().slice(0,10);
  const contracts=many(db,`SELECT c.*,v.name vendor_name,a.name asset_name,
    (SELECT COUNT(*) FROM contract_obligations o WHERE o.contract_id=c.id AND o.status IN ('OPEN','IN_PROGRESS')) open_obligations,
    (SELECT MIN(o.due_on) FROM contract_obligations o WHERE o.contract_id=c.id AND o.status IN ('OPEN','IN_PROGRESS')) next_obligation
    FROM service_contracts c JOIN vendors v ON v.id=c.vendor_id LEFT JOIN assets a ON a.id=c.asset_id
    ORDER BY CASE c.status WHEN 'ACTIVE' THEN 0 WHEN 'DRAFT' THEN 1 ELSE 2 END,c.end_on LIMIT 300`);
  const vendors=many(db,'SELECT id,name FROM vendors WHERE active=1 ORDER BY name COLLATE NOCASE');
  const assets=many(db,"SELECT id,name FROM assets WHERE status!='RETIRED' ORDER BY name COLLATE NOCASE");
  const officers=many(db,"SELECT id,name FROM users WHERE active=1 AND role!='MEMBER' ORDER BY name COLLATE NOCASE");
  const obligations=many(db,`SELECT o.*,c.contract_no,c.title contract_title,u.name owner_name FROM contract_obligations o
    JOIN service_contracts c ON c.id=o.contract_id LEFT JOIN users u ON u.id=o.owner_user_id
    ORDER BY CASE o.status WHEN 'OPEN' THEN 0 WHEN 'IN_PROGRESS' THEN 1 ELSE 2 END,o.due_on LIMIT 300`);
  const editable=can(r.user,'contract.manage');
  const active=contracts.filter(c=>c.status==='ACTIVE');
  const expiring=active.filter(c=>c.end_on>=today&&c.end_on<=soon);
  const expired=active.filter(c=>c.end_on<today);
  const overdue=obligations.filter(o=>['OPEN','IN_PROGRESS'].includes(o.status)&&o.due_on<today);
  const visits=many(db,`SELECT sv.*,c.contract_no,c.title contract_title,o.title obligation_title,
    w.title work_order_title,a.name asset_name,u.name recorder
    FROM contract_service_visits sv JOIN service_contracts c ON c.id=sv.contract_id
    LEFT JOIN contract_obligations o ON o.id=sv.obligation_id
    LEFT JOIN work_orders w ON w.id=sv.work_order_id
    LEFT JOIN assets a ON a.id=c.asset_id
    LEFT JOIN users u ON u.id=sv.recorded_by
    ORDER BY sv.service_on DESC,sv.id DESC LIMIT 300`);
  const visitContracts=active;
  const visitObligations=obligations.filter(o=>['OPEN','IN_PROGRESS'].includes(o.status));
  const completedWorkOrders=many(db,`SELECT w.id,w.title,w.asset_id,w.vendor_id,a.name asset_name
    FROM work_orders w LEFT JOIN assets a ON a.id=w.asset_id
    WHERE w.status='COMPLETED' ORDER BY w.id DESC LIMIT 200`);
  render(r,{title:'Contract lifecycle intelligence',body:html`
    <header class="page-heading">
      <p class="eyebrow">AURA INTELLIGENCE · THIRD-PARTY COMMITMENTS</p>
      <h1>Contract Lifecycle Intelligence</h1>
      <p class="muted">Connect vendor agreements, shared assets, renewal windows, service obligations and documentary evidence. Alerts are based on dates and records entered—not legal interpretation or proof of vendor performance.</p>
    </header>
    <section class="grid-cards">
      ${card('Active contracts',String(active.length),'Recorded as active')}
      ${card('Renewal window',String(expiring.length),'Ends in next 60 days',expiring.length?'warn':'good')}
      ${card('Past end date',String(expired.length),'Review status and continuity',expired.length?'bad':'good')}
      ${card('Overdue obligations',String(overdue.length),'Need owner follow-up',overdue.length?'warn':'good')}
    </section>
    <section class="panel">
      <h2>Agreement register</h2>
      <p class="muted">Only mark an agreement ACTIVE after it is signed/executed and its evidence is stored in the document vault. Enter the vault reference—not confidential bank details.</p>
      ${table([{label:'Contract / scope'},{label:'Vendor / asset'},{label:'Term'},{label:'Value'},{label:'Renewal'},{label:'Obligations'},{label:'Status'}],
        contracts.map(c=>[html`<strong>${c.contract_no}</strong><br>${c.title}<br><small>${c.contract_type} · ${c.document_reference||'No evidence reference'}</small>`,c.vendor_name+(c.asset_name?' · '+c.asset_name:''),fmtDate(c.start_on)+' – '+fmtDate(c.end_on),inr(c.value_paise),c.renewal_mode.replaceAll('_',' '),String(c.open_obligations)+(c.next_obligation?' · next '+fmtDate(c.next_obligation):''),html`<div>${badge(c.status,c.status==='ACTIVE'?'good':c.status==='DRAFT'?'warn':'muted')}${editable&&!['EXPIRED','TERMINATED'].includes(c.status)?form({action:`/admin/contracts/${c.id}/status`,csrf:r.csrf,submit:'Record decision',body:html`
            ${field({label:'New status',name:'status',type:'select',value:c.status,options:(c.status==='DRAFT'?[{value:'DRAFT',label:'Keep draft'},{value:'ACTIVE',label:'Activate signed agreement'},{value:'TERMINATED',label:'Withdraw draft'}]:[{value:'ACTIVE',label:'Keep active'},{value:'EXPIRED',label:'Expired'},{value:'TERMINATED',label:'Terminated'}])})}
            ${field({label:'Decision / evidence reference',name:'decision_reference',required:true,value:c.document_reference||''})}
            ${field({label:'Reason / committee resolution',name:'reason',required:true})}
          `}) : ''}</div>`]),
        {empty:'No contracts recorded. Start with current security, housekeeping, lift, fire-safety and water/STP agreements.'})}
      ${editable?html`<h3>Register an agreement</h3>
        ${form({action:'/admin/contracts',csrf:r.csrf,submit:'Save contract',body:html`
          ${field({label:'Contract title',name:'title',required:true,placeholder:'e.g. Passenger lift annual maintenance'})}
          ${field({label:'Vendor',name:'vendor_id',type:'select',required:true,options:vendors.map(v=>({value:v.id,label:v.name}))})}
          ${field({label:'Linked building asset (optional)',name:'asset_id',type:'select',options:[{value:'',label:'Not asset-specific'},...assets.map(a=>({value:a.id,label:a.name}))]})}
          ${field({label:'Contract type',name:'contract_type',type:'select',required:true,options:TYPES.map(x=>({value:x,label:x.replaceAll('_',' ')}))})}
          ${field({label:'Start date',name:'start_on',type:'date',required:true})}
          ${field({label:'End date',name:'end_on',type:'date',required:true})}
          ${field({label:'Notice period (days)',name:'notice_days',type:'number',min:'0',max:'365',value:'30'})}
          ${field({label:'Total contract value (₹)',name:'value',type:'number',min:'0',step:'0.01',required:true})}
          ${field({label:'Payment frequency',name:'payment_frequency',type:'select',options:FREQUENCIES.map(x=>({value:x,label:x.replaceAll('_',' ')}))})}
          ${field({label:'Renewal policy',name:'renewal_mode',type:'select',options:RENEWALS.map(x=>({value:x,label:x.replaceAll('_',' ')}))})}
          ${field({label:'Document vault reference',name:'document_reference',required:true,placeholder:'e.g. DOC/2026/0042'})}
          ${field({label:'Scope & service levels',name:'service_scope',type:'textarea',required:true,placeholder:'Coverage, response times, visits, exclusions and acceptance criteria'})}
          ${field({label:'Performance / penalty terms (summary)',name:'performance_terms',type:'textarea'})}
          ${field({label:'Initial status',name:'status',type:'select',options:[{value:'DRAFT',label:'Draft / under review'},{value:'ACTIVE',label:'Active — signed agreement evidenced'}]})}
        `})}`:''}
    </section>
    <section class="panel">
      <h2>Obligation & service-level tracker</h2>
      <p class="muted">Examples: quarterly lift inspection, monthly fire-pump test, security staff verification, statutory certificate renewal, preventive visit, insurance renewal or service report submission.</p>
      ${table([{label:'Due / obligation'},{label:'Contract'},{label:'Owner'},{label:'Evidence'},{label:'Status'},{label:'Update'}],
        obligations.map(o=>[html`<strong>${fmtDate(o.due_on)}</strong><br>${o.title}<br><small>${o.description||''}</small>`,o.contract_no+' · '+o.contract_title,o.owner_name||'Unassigned',o.evidence_reference||'Pending',badge(o.status,o.status==='FULFILLED'?'good':o.status==='WAIVED'?'muted':o.due_on<today?'bad':'warn'),
          editable&&['OPEN','IN_PROGRESS'].includes(o.status)?form({action:`/admin/contracts/obligations/${o.id}`,csrf:r.csrf,submit:'Update',body:html`
            ${field({label:'Status',name:'status',type:'select',value:o.status,options:[{value:'OPEN',label:'Open'},{value:'IN_PROGRESS',label:'In progress'},{value:'FULFILLED',label:'Fulfilled'},{value:'WAIVED',label:'Waived with authority'}]})}
            ${field({label:'Evidence reference / reason',name:'evidence_reference',value:o.evidence_reference||'',required:true})}
          ` }):'—']),
        {empty:'No obligations scheduled yet.'})}
      ${editable?html`<h3>Schedule an obligation</h3>
        ${form({action:'/admin/contracts/obligations',csrf:r.csrf,submit:'Schedule obligation',body:html`
          ${field({label:'Contract',name:'contract_id',type:'select',required:true,options:contracts.filter(c=>c.status!=='TERMINATED').map(c=>({value:c.id,label:c.contract_no+' · '+c.title}))})}
          ${field({label:'Obligation / deliverable',name:'title',required:true,placeholder:'e.g. Submit quarterly service report'})}
          ${field({label:'Description / acceptance criteria',name:'description',type:'textarea'})}
          ${field({label:'Due date',name:'due_on',type:'date',required:true})}
          ${field({label:'Internal owner',name:'owner_user_id',type:'select',options:[{value:'',label:'Unassigned'},...officers.map(u=>({value:u.id,label:u.name+' · '+u.role}))]})}
        `})}`:''}
    </section>
    <section class="panel">
      <h2>Actual AMC & contract service visits</h2>
      <p class="muted">Record an actual vendor visit after it happens. Link the visit to its contract obligation and completed work order where applicable. A visit record is evidence of what the society recorded—not independent certification that every contractual deliverable was accepted.</p>
      ${table([{label:'Date / visit'},{label:'Contract / obligation'},{label:'Outcome'},{label:'Work order / asset'},{label:'Findings / next step'},{label:'Evidence'},{label:'Recorded by'}],
        visits.map(v=>[fmtDate(v.service_on)+' · '+v.visit_type.replaceAll('_',' '),html`${v.contract_no} · ${v.contract_title}<small class="muted">${v.obligation_title||'No obligation linked'}</small>`,badge(v.result,v.result==='COMPLETED'?'good':v.result==='FAILED'?'bad':'warn'),html`${v.work_order_id?'#'+v.work_order_id+' · '+(v.work_order_title||'Work order'):'No work order'}<small class="muted">${v.asset_name||'No contract asset linked'}</small>`,html`${v.outcome_note}<small class="muted">${v.recommendation||''}</small>`,v.evidence_reference,v.recorder||'—']),
        {empty:'No service visits recorded. Capture the next actual vendor visit to build a traceable maintenance history.'})}
      ${editable?html`<h3>Record an actual service visit</h3>
        ${form({action:'/admin/contracts/service-visits',csrf:r.csrf,submit:'Record service visit',body:html`
          ${field({label:'Active contract',name:'contract_id',type:'select',required:true,options:[{value:'',label:'Choose contract'},...visitContracts.map(c=>({value:c.id,label:c.contract_no+' · '+c.title+' · '+c.vendor_name}))]})}
          ${field({label:'Related obligation (optional)',name:'obligation_id',type:'select',options:[{value:'',label:'Not linked'},...visitObligations.map(o=>({value:o.id,label:o.contract_no+' · '+o.title+' · due '+fmtDate(o.due_on)}))]})}
          ${field({label:'Actual visit date',name:'service_on',type:'date',required:true})}
          ${field({label:'Visit type',name:'visit_type',type:'select',options:[{value:'PREVENTIVE',label:'Preventive maintenance'},{value:'BREAKDOWN',label:'Breakdown repair'},{value:'INSPECTION',label:'Inspection'},{value:'STATUTORY',label:'Statutory / safety visit'},{value:'OTHER',label:'Other'}]})}
          ${field({label:'Outcome',name:'result',type:'select',options:[{value:'COMPLETED',label:'Completed'},{value:'PARTIAL',label:'Partially completed'},{value:'FAILED',label:'Not completed / failed'},{value:'RESCHEDULED',label:'Rescheduled'}]})}
          ${field({label:'Engineer / representative (optional)',name:'engineer_name',placeholder:'Name'})}
          ${field({label:'Completed work order (optional)',name:'work_order_id',type:'select',options:[{value:'',label:'Not linked'},...completedWorkOrders.map(w=>({value:w.id,label:'#'+w.id+' · '+w.title+(w.asset_name?' · '+w.asset_name:'' )}))]})}
          ${field({label:'Work performed / findings',name:'outcome_note',type:'textarea',required:true,placeholder:'Describe actual work performed and findings (minimum 10 characters).'})}
          ${field({label:'Recommendation / next action',name:'recommendation',type:'textarea',placeholder:'Parts, follow-up, unresolved issue or next step.'})}
          ${field({label:'Service report / evidence reference',name:'evidence_reference',required:true,placeholder:'Document vault reference or signed visit report ID'})}
          ${field({label:'Linked obligation decision',name:'obligation_decision',type:'select',options:[{value:'NO_CHANGE',label:'Keep obligation open'},{value:'FULFILLED',label:'Mark linked obligation fulfilled (completed visit only)'}]})}
        `})}` : ''}
    </section>
    <section class="panel">
      <h2>Renewal decision queue</h2>
      ${table([{label:'Contract'},{label:'End date'},{label:'Notice deadline'},{label:'Decision'}],
        active.filter(c=>c.end_on<=soon).map(c=>[c.contract_no+' · '+c.title,fmtDate(c.end_on),fmtDate(new Date(new Date(c.end_on+'T00:00:00Z').getTime()-c.notice_days*86400000).toISOString().slice(0,10)),c.renewal_mode==='NON_RENEWING'?'Do not renew':c.renewal_mode==='AUTO_RENEWAL_REVIEW'?'Review auto-renewal terms':'Committee renewal decision']),
        {empty:'No active contract reaches its 60-day renewal window.'})}
    </section>
    <p class="notice">This register is an internal reminder and evidence index. It does not create or amend a contract, determine enforceability, calculate legal notice sufficiency, approve a vendor invoice, or prove service delivery. Verify executed agreements, notice clauses, insurance and statutory requirements with the society’s authorised professional advisers.</p>
  `});
}

function createContract(r){
  requireUser(r,'contract.manage');
  const db=r.c.db,title=text(r.fields.title,160),vendorId=Number(r.fields.vendor_id),assetId=r.fields.asset_id?Number(r.fields.asset_id):null;
  const type=text(r.fields.contract_type,30),start=optionalDate(r.fields.start_on,'Start date'),end=optionalDate(r.fields.end_on,'End date');
  const notice=Number(r.fields.notice_days||30),value=parseRupees(r.fields.value),status=text(r.fields.status,20)||'DRAFT';
  const frequency=text(r.fields.payment_frequency,20)||'ANNUAL',renewal=text(r.fields.renewal_mode,30)||'MANUAL';
  const reference=text(r.fields.document_reference,100),scope=text(r.fields.service_scope,3000),terms=text(r.fields.performance_terms,2000);
  if(!title||!vendorId||!start||!end||!scope)throw new UserError('Complete the title, vendor, term and service scope.');
  if(end<start)throw new UserError('Contract end date must be on or after its start date.');
  if(!TYPES.includes(type)||!FREQUENCIES.includes(frequency)||!RENEWALS.includes(renewal)||!STATUSES.slice(0,2).includes(status))throw new UserError('Choose valid contract settings.');
  if(!Number.isInteger(notice)||notice<0||notice>365||!Number.isSafeInteger(value)||value<0)throw new UserError('Enter a valid notice period and contract value.');
  if(!reference)throw new UserError('Add the document vault reference for the executed agreement or draft record.');
  if(!one(db,'SELECT id FROM vendors WHERE id=? AND active=1',vendorId))throw new UserError('Choose an active vendor.');
  if(assetId&&!one(db,"SELECT id FROM assets WHERE id=? AND status!='RETIRED'",assetId))throw new UserError('Choose an active building asset.');
  if(status==='ACTIVE'&&!reference)throw new UserError('An active contract needs documentary evidence.');
  const now=new Date().toISOString();
  transaction(db,()=>{
    const n=nextCounter(db,'service_contract');
    const ref=contractRef(n);
    const saved=run(db,`INSERT INTO service_contracts(contract_no,title,vendor_id,asset_id,contract_type,start_on,end_on,notice_days,value_paise,payment_frequency,renewal_mode,status,document_reference,service_scope,performance_terms,created_by,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,ref,title,vendorId,assetId,type,start,end,notice,value,frequency,renewal,status,reference,scope,terms||null,r.user.id,now,now);
    appendAudit(db,{actorId:r.user.id,action:'SERVICE_CONTRACT_CREATED',entity:'service_contracts',entityId:saved.lastId,payload:{contract_no:ref,vendor_id:vendorId,asset_id:assetId,type,status,end_on:end,value_paise:value}});
  });
  flashRedirect(r,'/admin/contracts','ok','Contract registered with a traceable reference.');
}

function updateContractStatus(r){
  requireUser(r,'contract.manage');
  const db=r.c.db,id=idParam(r.params.id),status=text(r.fields.status,20);
  const reference=text(r.fields.decision_reference,160),reason=text(r.fields.reason,1000);
  if(!['DRAFT','ACTIVE','EXPIRED','TERMINATED'].includes(status)||!reference||!reason)throw new UserError('Choose a valid status and record the supporting decision reference and reason.');
  const old=one(db,'SELECT * FROM service_contracts WHERE id=?',id);
  if(!old)throw new UserError('Contract not found.');
  const allowed=old.status==='DRAFT'?['DRAFT','ACTIVE','TERMINATED']:old.status==='ACTIVE'?['ACTIVE','EXPIRED','TERMINATED']:[];
  if(!allowed.includes(status))throw new UserError('This contract status is closed to further changes. Create a new record for a renewal or replacement agreement.');
  if(status==='ACTIVE'&&!reference)throw new UserError('Activation requires the signed agreement reference.');
  const now=new Date().toISOString();
  transaction(db,()=>{
    run(db,'UPDATE service_contracts SET status=?,document_reference=?,updated_at=? WHERE id=?',status,reference,now,id);
    appendAudit(db,{actorId:r.user.id,action:'SERVICE_CONTRACT_STATUS_CHANGED',entity:'service_contracts',entityId:id,payload:{from:old.status,to:status,decision_reference:reference,reason}});
  });
  flashRedirect(r,'/admin/contracts','ok','Contract status decision recorded.');
}

function createObligation(r){
  requireUser(r,'contract.manage');
  const db=r.c.db,contractId=Number(r.fields.contract_id),title=text(r.fields.title,160),description=text(r.fields.description,1500),due=optionalDate(r.fields.due_on,'Due date'),ownerId=r.fields.owner_user_id?Number(r.fields.owner_user_id):null;
  if(!Number.isSafeInteger(contractId)||!title||!due)throw new UserError('Choose a contract and enter the obligation and due date.');
  if(!one(db,'SELECT id FROM service_contracts WHERE id=? AND status IN (\'ACTIVE\',\'DRAFT\')',contractId))throw new UserError('Choose an active or draft contract.');
  if(ownerId&&!one(db,"SELECT id FROM users WHERE id=? AND active=1 AND role!='MEMBER'",ownerId))throw new UserError('Choose an active committee officer.');
  const now=new Date().toISOString();
  transaction(db,()=>{
    const saved=run(db,'INSERT INTO contract_obligations(contract_id,title,description,due_on,owner_user_id,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',contractId,title,description||null,due,ownerId,r.user.id,now,now);
    appendAudit(db,{actorId:r.user.id,action:'CONTRACT_OBLIGATION_CREATED',entity:'contract_obligations',entityId:saved.lastId,payload:{contract_id:contractId,due_on:due,owner_user_id:ownerId}});
  });
  flashRedirect(r,'/admin/contracts','ok','Obligation added to the contract calendar.');
}


function createServiceVisit(r){
  requireUser(r,'contract.manage');
  const db=r.c.db,contractId=Number(r.fields.contract_id),obligationId=r.fields.obligation_id?Number(r.fields.obligation_id):null;
  const serviceOn=optionalDate(r.fields.service_on,'Service date'),visitType=text(r.fields.visit_type,30),result=text(r.fields.result,20);
  const engineer=text(r.fields.engineer_name,120),workOrderId=r.fields.work_order_id?Number(r.fields.work_order_id):null;
  const outcome=text(r.fields.outcome_note,2000),recommendation=text(r.fields.recommendation,1500),evidence=text(r.fields.evidence_reference,180);
  const obligationDecision=text(r.fields.obligation_decision,20)||'NO_CHANGE';
  const contract=one(db,"SELECT * FROM service_contracts WHERE id=? AND status='ACTIVE'",contractId);
  if(!contract||!serviceOn||serviceOn<contract.start_on||serviceOn>contract.end_on)throw new UserError('Choose an active contract and a service date within its recorded contract term.');
  if(!['PREVENTIVE','BREAKDOWN','INSPECTION','STATUTORY','OTHER'].includes(visitType)||!['COMPLETED','PARTIAL','FAILED','RESCHEDULED'].includes(result))throw new UserError('Choose a valid visit type and outcome.');
  if(outcome.length<10||evidence.length<3)throw new UserError('Enter a meaningful visit outcome and service-report evidence reference.');
  if(!['NO_CHANGE','FULFILLED'].includes(obligationDecision))throw new UserError('Choose a valid obligation decision.');
  if(obligationId&&!one(db,"SELECT id FROM contract_obligations WHERE id=? AND contract_id=? AND status IN ('OPEN','IN_PROGRESS')",obligationId,contractId))throw new UserError('The selected obligation must belong to this contract and remain open.');
  if(!obligationId&&obligationDecision==='FULFILLED')throw new UserError('Choose the related obligation before marking it fulfilled.');
  if(obligationDecision==='FULFILLED'&&result!=='COMPLETED')throw new UserError('Only a completed visit can fulfil an obligation.');
  if(workOrderId){
    const work=one(db,"SELECT * FROM work_orders WHERE id=? AND status='COMPLETED'",workOrderId);
    if(!work)throw new UserError('Choose a completed maintenance work order.');
    if(contract.asset_id&&work.asset_id!==contract.asset_id)throw new UserError('The work order must relate to the asset covered by this contract.');
    if(work.vendor_id&&work.vendor_id!==contract.vendor_id)throw new UserError('The work-order vendor does not match the contract vendor.');
  }
  const now=new Date().toISOString();
  transaction(db,()=>{
    const saved=run(db,`INSERT INTO contract_service_visits(contract_id,obligation_id,service_on,visit_type,result,engineer_name,work_order_id,outcome_note,recommendation,evidence_reference,recorded_by,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,contractId,obligationId,serviceOn,visitType,result,engineer||null,workOrderId,outcome,recommendation||null,evidence,r.user.id,now);
    if(obligationId&&obligationDecision==='FULFILLED'){
      run(db,"UPDATE contract_obligations SET status='FULFILLED',evidence_reference=?,fulfilled_on=?,updated_at=? WHERE id=? AND status IN ('OPEN','IN_PROGRESS')",evidence,serviceOn,now,obligationId);
      appendAudit(db,{actorId:r.user.id,action:'CONTRACT_OBLIGATION_UPDATED',entity:'contract_obligations',entityId:obligationId,payload:{to:'FULFILLED',evidence_reference:evidence,service_visit_id:saved.lastId}});
    }
    appendAudit(db,{actorId:r.user.id,action:'CONTRACT_SERVICE_VISIT_RECORDED',entity:'contract_service_visits',entityId:saved.lastId,payload:{contract_id:contractId,obligation_id:obligationId,service_on:serviceOn,visit_type:visitType,result,work_order_id:workOrderId,evidence_reference:evidence}});
  });
  flashRedirect(r,'/admin/contracts','ok','Actual service visit recorded and linked to contract history.');
}

function updateObligation(r){
  requireUser(r,'contract.manage');
  const db=r.c.db,id=idParam(r.params.id),status=text(r.fields.status,20),evidence=text(r.fields.evidence_reference,160);
  if(!['OPEN','IN_PROGRESS','FULFILLED','WAIVED'].includes(status)||!evidence)throw new UserError('Choose a status and enter evidence or the authorised reason.');
  const old=one(db,'SELECT * FROM contract_obligations WHERE id=?',id);
  if(!old)throw new UserError('Obligation not found.');
  if(['FULFILLED','WAIVED'].includes(old.status))throw new UserError('Closed obligations cannot be edited. Create a new obligation if follow-up is needed.');
  if(status==='FULFILLED'&&!evidence)throw new UserError('Evidence reference is required to fulfil an obligation.');
  const now=new Date().toISOString();
  transaction(db,()=>{
    run(db,'UPDATE contract_obligations SET status=?,evidence_reference=?,fulfilled_on=?,updated_at=? WHERE id=?',status,evidence,status==='FULFILLED'?now.slice(0,10):null,now,id);
    appendAudit(db,{actorId:r.user.id,action:'CONTRACT_OBLIGATION_UPDATED',entity:'contract_obligations',entityId:id,payload:{from:old.status,to:status,evidence_reference:evidence}});
  });
  flashRedirect(r,'/admin/contracts','ok','Obligation status and evidence reference updated.');
}

export function contractRoutes(router){
  router.get('/admin/contracts',contractPage)
    .post('/admin/contracts',createContract,{back:'/admin/contracts'})
    .post('/admin/contracts/:id/status',updateContractStatus,{back:'/admin/contracts'})
    .post('/admin/contracts/obligations',createObligation,{back:'/admin/contracts'})
    .post('/admin/contracts/obligations/:id',updateObligation,{back:'/admin/contracts'})\n    .post('/admin/contracts/service-visits',createServiceVisit,{back:'/admin/contracts'});
}
