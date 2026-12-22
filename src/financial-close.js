import { createHash } from 'node:crypto';
import { appendAudit, verifyAuditChain } from './audit.js';
import { can } from './auth.js';
import { many, one, run, transaction } from './db.js';
import { badge, card, field, fmtDate, form, html, inr, table } from './html.js';
import { flashRedirect, idParam, optionalDate, parseCount, render, requireUser, text, UserError } from './pages/common.js';

const TASKS=[
  ['BANK_STATEMENTS','Collect bank statements','All operating, deposit and reserve accounts; retain source references.'],
  ['BANK_RECON','Complete bank-to-ledger matching','Review unmatched lines, references, dates, payees and supporting documents.'],
  ['RECEIPTS','Review receipts and member allocations','Confirm cleared receipts, unallocated advances and member-level allocation schedules.'],
  ['BILLS','Review billing and outstanding balances','Confirm bills, reversals, credit notes and receivable ageing.'],
  ['VOUCHERS','Review expense vouchers and approvals','Confirm invoice evidence, maker-checker decisions, TDS coding and vendor mapping.'],
  ['DEPOSITS','Review deposits and liabilities','Confirm member deposits, refunds, interest and supporting agreements.'],
  ['ASSETS','Review fixed/common assets and commitments','Confirm asset register, additions, disposals, warranties, AMC and PO commitments.'],
  ['COMPLIANCE','Review statutory and tax evidence','Have CA/advocate verify applicability, filings, challans and due-date evidence.'],
  ['GOVERNANCE','Review AGM/committee approvals','Link minutes, resolutions, budgets and decisions relevant to the year.'],
  ['AUDIT','Prepare audit evidence index','Resolve observations or document responses, schedules and source references.'],
  ['MEMBER_BALANCES','Prepare member-wise balance confirmation','Reconcile opening, billed, paid, adjustments and closing balances.'],
  ['MANAGEMENT_SIGNOFF','Management representation and handover','Record open issues, estimates, contingencies and handover notes.'],
];
const today=()=>new Date().toISOString().slice(0,10);
function periodDates(raw,startMonth){
  const m=/^(\d{4})-(\d{2})$/.exec(String(raw||'').trim());
  if(!m)return null;
  const y=Number(m[1]),yy=Number(m[2]);
  if(yy!==(y+1)%100||y<2000||y>2100)return null;
  const from=new Date(Date.UTC(y,startMonth-1,1));
  const to=new Date(Date.UTC(y+1,startMonth-1,1)-86400000);
  return {from:from.toISOString().slice(0,10),to:to.toISOString().slice(0,10)};
}
function controls(db,period){
  const audit=verifyAuditChain(db);
  const receipts=one(db,"SELECT COUNT(*) n FROM payments WHERE status='CLEARED' AND received_on BETWEEN ? AND ?",period.from_on,period.to_on).n;
  const receiptDrift=many(db,`SELECT p.id FROM payments p LEFT JOIN allocations a ON a.payment_id=p.id
    WHERE p.status='CLEARED' AND p.received_on BETWEEN ? AND ? GROUP BY p.id
    HAVING p.amount_paise != p.unallocated_paise + COALESCE(SUM(a.amount_paise),0)`,period.from_on,period.to_on).length;
  const bills=one(db,"SELECT COUNT(*) n FROM bills WHERE status!='VOID' AND issued_on BETWEEN ? AND ?",period.from_on,period.to_on).n;
  const billDrift=many(db,`SELECT b.id FROM bills b LEFT JOIN allocations a ON a.bill_id=b.id
    WHERE b.status!='VOID' AND b.issued_on BETWEEN ? AND ? GROUP BY b.id
    HAVING b.paid_paise != COALESCE(SUM(a.amount_paise),0)`,period.from_on,period.to_on).length;
  const bankRows=one(db,'SELECT COUNT(*) n FROM bank_statement_lines WHERE transaction_on BETWEEN ? AND ?',period.from_on,period.to_on).n;
  const unmatched=one(db,'SELECT COUNT(*) n FROM bank_statement_lines WHERE match_type IS NULL AND transaction_on BETWEEN ? AND ?',period.from_on,period.to_on).n;
  const voucherCount=one(db,'SELECT COUNT(*) n FROM vouchers WHERE date(created_at) BETWEEN ? AND ?',period.from_on,period.to_on).n;
  const pendingVouchers=one(db,"SELECT COUNT(*) n FROM vouchers WHERE status='PENDING_APPROVAL' AND date(created_at) BETWEEN ? AND ?",period.from_on,period.to_on).n;
  const complianceCount=one(db,'SELECT COUNT(*) n FROM compliance_items WHERE due_on BETWEEN ? AND ?',period.from_on,period.to_on).n;
  const openCompliance=one(db,"SELECT COUNT(*) n FROM compliance_items WHERE status='OPEN' AND due_on BETWEEN ? AND ?",period.from_on,period.to_on).n;
  const observationCount=one(db,"SELECT COUNT(*) n FROM audit_observations WHERE date(created_at) BETWEEN ? AND ?",period.from_on,period.to_on).n;
  const openObservations=one(db,"SELECT COUNT(*) n FROM audit_observations WHERE status NOT IN ('CLOSED','REJECTED') AND date(created_at) BETWEEN ? AND ?",period.from_on,period.to_on).n;
  const activeCategories=one(db,'SELECT COUNT(*) n FROM expense_categories WHERE active=1').n;
  const budgetCategories=one(db,'SELECT COUNT(DISTINCT category) n FROM expense_budgets WHERE financial_year=?',period.financial_year).n;
  const result=[
    {code:'AUDIT_CHAIN',title:'Audit hash-chain integrity',status:audit.ok?'PASS':'EXCEPTION',count:audit.rows,detail:audit.ok?'Recorded audit chain recomputes successfully.':`Integrity issue at sequence ${audit.brokenAt}: ${audit.reason}`,href:'/admin/audit'},
    {code:'RECEIPT_ALLOCATIONS',title:'Receipt allocation equation',status:receiptDrift?'EXCEPTION':receipts?'PASS':'NOT_STARTED',count:receiptDrift||receipts,detail:`${receipts} cleared receipts; ${receiptDrift} allocation mismatches.`,href:'/admin/finance'},
    {code:'BILL_ALLOCATIONS',title:'Bill allocation equation',status:billDrift?'EXCEPTION':bills?'PASS':'NOT_STARTED',count:billDrift||bills,detail:`${bills} non-void bills; ${billDrift} allocation mismatches.`,href:'/admin/finance'},
    {code:'BANK_MATCHING',title:'Bank statement matching',status:unmatched?'EXCEPTION':bankRows?'PASS':'NOT_STARTED',count:unmatched||bankRows,detail:`${bankRows} statement lines; ${unmatched} unmatched.`,href:'/admin/bank-reconciliation'},
    {code:'VOUCHER_APPROVALS',title:'Voucher maker-checker queue',status:pendingVouchers?'EXCEPTION':voucherCount?'PASS':'NOT_STARTED',count:pendingVouchers||voucherCount,detail:`${voucherCount} vouchers; ${pendingVouchers} awaiting approval.`,href:'/admin/approvals'},
    {code:'COMPLIANCE_EVIDENCE',title:'Compliance due-date evidence',status:openCompliance?'EXCEPTION':complianceCount?'PASS':'NOT_STARTED',count:openCompliance||complianceCount,detail:`${complianceCount} compliance items due in period; ${openCompliance} still open.`,href:'/admin/compliance'},
    {code:'AUDIT_OBSERVATIONS',title:'Audit observation closure',status:openObservations?'EXCEPTION':observationCount?'PASS':'NOT_STARTED',count:openObservations||observationCount,detail:`${observationCount} observations created in period; ${openObservations} remain open.`,href:'/admin/assurance'},
    {code:'BUDGET_COVERAGE',title:'Expense budget coverage',status:budgetCategories>=activeCategories&&activeCategories>0?'PASS':budgetCategories?'EXCEPTION':'NOT_STARTED',count:budgetCategories,detail:`${budgetCategories} budget categories configured for ${period.financial_year}; ${activeCategories} active categories in master.`,href:'/admin/finance'},
  ];
  return {controls:result,summary:{receipts,bills,bankRows,unmatched,voucherCount,pendingVouchers,complianceCount,openCompliance,observationCount,openObservations,budgetCategories,activeCategories,auditRows:audit.rows,auditHead:audit.head,auditOk:audit.ok}};
}
function closePage(r){
  requireUser(r,'admin.view');
  const db=r.c.db,periods=many(db,`SELECT p.*,u.name creator,ru.name reviewer,
    (SELECT COUNT(*) FROM financial_close_tasks t WHERE t.period_id=p.id AND t.status IN ('OPEN','IN_PROGRESS')) open_tasks
    FROM financial_close_periods p JOIN users u ON u.id=p.created_by LEFT JOIN users ru ON ru.id=p.reviewed_by
    ORDER BY p.financial_year DESC LIMIT 20`);
  const tasks=many(db,`SELECT t.*,u.name owner_name,p.financial_year FROM financial_close_tasks t
    JOIN financial_close_periods p ON p.id=t.period_id LEFT JOIN users u ON u.id=t.owner_user_id
    ORDER BY p.financial_year DESC,t.id LIMIT 500`);
  const officers=many(db,"SELECT id,name,role FROM users WHERE active=1 AND role!='MEMBER' ORDER BY name");
  const editable=can(r.user,'financial.close.manage'),reviewer=can(r.user,'financial.close.review');
  const selectedId=r.url.searchParams.get('period');
  const selected=periods.find(p=>String(p.id)===String(selectedId))||periods[0]||null;
  const computed=selected?controls(db,selected):null;
  const selectedTasks=selected?tasks.filter(t=>t.period_id===selected.id):[];
  const allTasksDone=selectedTasks.length>0&&selectedTasks.every(t=>['COMPLETED','NOT_APPLICABLE'].includes(t.status));
  const allControlsPass=computed?.controls.every(c=>c.status==='PASS')??false;
  render(r,{title:'Annual financial close & audit pack',body:html`
    <header class="page-heading">
      <p class="eyebrow">AURA FINANCE GOVERNANCE · YEAR-END ASSURANCE</p>
      <h1>Annual Financial Close & Audit Pack</h1>
      <p class="muted">A controlled year-end readiness workspace linking recorded ledgers, bank matching, approvals, compliance evidence, audit observations, governance records and management sign-off.</p>
    </header>
    <section class="grid-cards">
      ${card('Close periods',String(periods.length),'Financial years in workflow')}
      ${card('Selected period',selected?.financial_year||'—',selected?.status||'No period selected')}
      ${card('Open checklist items',String(selectedTasks.filter(t=>!['COMPLETED','NOT_APPLICABLE'].includes(t.status)).length),'Evidence or decision required',selectedTasks.some(t=>!['COMPLETED','NOT_APPLICABLE'].includes(t.status))?'warn':'good')}
      ${card('Automated controls',computed?String(computed.controls.filter(c=>c.status==='PASS').length)+' / '+computed.controls.length:'—','PASS checks only',allControlsPass?'good':'warn')}
    </section>
    <section class="panel">
      <h2>Financial year close register</h2>
      ${table([{label:'Financial year'},{label:'Period'},{label:'Status'},{label:'Open tasks'},{label:'Prepared by'},{label:'Reviewed by'},{label:'Snapshot'}],
        periods.map(p=>[html`<a href="/admin/financial-close?period=${p.id}"><strong>${p.financial_year}</strong></a>`,fmtDate(p.from_on)+' – '+fmtDate(p.to_on),badge(p.status,p.status==='REVIEWED'?'good':p.status==='READY_FOR_REVIEW'?'warn':'muted'),String(p.open_tasks),p.creator,p.reviewer||'—',p.snapshot_hash?p.snapshot_hash.slice(0,12)+'…':'Not prepared']),
        {empty:'No financial close periods yet.'})}
      ${editable?form({action:'/admin/financial-close',csrf:r.csrf,submit:'Create financial year close',body:html`
        ${field({label:'Financial year (example 2026-27)',name:'financial_year',required:true,placeholder:'2026-27'})}
      `}) : ''}
    </section>
    ${selected?html`
      <section class="panel">
        <h2>Selected close · ${selected.financial_year}</h2>
        <p class="muted">Prepared by ${selected.creator} · Status ${selected.status}${selected.reviewed_at?' · Reviewed '+fmtDate(selected.reviewed_at.slice(0,10)) : ''}</p>
        <h3>Automated reconciliation & readiness controls</h3>
        <p class="muted">These are rule-based checks on records currently entered. NOT STARTED means source data is absent, not that the control passed.</p>
        ${table([{label:'Control'},{label:'Result'},{label:'Records / exceptions'},{label:'Interpretation'},{label:'Source'}],
          computed.controls.map(c=>[c.title,badge(c.status,c.status==='PASS'?'good':c.status==='EXCEPTION'?'bad':'muted'),String(c.count),c.detail,html`<a href="${c.href}">Open source ↗</a>`]),
          {empty:'No controls configured.'})}
        <h3>Manual close checklist</h3>
        ${table([{label:'Task'},{label:'Owner'},{label:'Due'},{label:'Status'},{label:'Evidence / note'},{label:'Update'}],
          selectedTasks.map(t=>[html`<strong>${t.title}</strong><br><small>${t.description}</small>`,t.owner_name||'Unassigned',t.due_on?fmtDate(t.due_on):'—',badge(t.status,t.status==='COMPLETED'?'good':t.status==='NOT_APPLICABLE'?'muted':'warn'),(t.evidence_reference||'—')+' · '+(t.completion_note||''),editable&&!['REVIEWED','READY_FOR_REVIEW'].includes(selected.status)?form({action:`/admin/financial-close/tasks/${t.id}`,csrf:r.csrf,submit:'Save',body:html`
            ${field({label:'Owner',name:'owner_user_id',type:'select',value:t.owner_user_id||'',options:[{value:'',label:'Unassigned'},...officers.map(o=>({value:o.id,label:o.name+' · '+o.role}))]})}
            ${field({label:'Due date',name:'due_on',type:'date',value:t.due_on||''})}
            ${field({label:'Status',name:'status',type:'select',value:t.status,options:['OPEN','IN_PROGRESS','COMPLETED','NOT_APPLICABLE'].map(x=>({value:x,label:x.replaceAll('_',' ')}))})}
            ${field({label:'Evidence reference',name:'evidence_reference',value:t.evidence_reference||''})}
            ${field({label:'Completion note / N.A. reason',name:'completion_note',type:'textarea',value:t.completion_note||''})}
          ` }):'—']),
          {empty:'No checklist items.'})}
        ${editable&&['IN_PROGRESS','REOPENED'].includes(selected.status)?html`
          <form class="form" method="post" action="/admin/financial-close/${selected.id}/snapshot"><input type="hidden" name="_csrf" value="${r.csrf}"><button type="submit">Prepare immutable readiness snapshot</button></form>
        `:''}
        ${selected.snapshot_hash?html`<p class="notice">Snapshot hash: <code>${selected.snapshot_hash}</code> · Captured ${fmtDate(selected.snapshot_at.slice(0,10))}. Any new review must refer to this exact snapshot.</p>`:''}
        ${reviewer&&selected.status==='READY_FOR_REVIEW'&&selected.created_by!==r.user.id?form({action:`/admin/financial-close/${selected.id}/review`,csrf:r.csrf,submit:'Record independent close review',body:html`
          ${field({label:'Decision',name:'decision',type:'select',options:[{value:'REVIEWED',label:'Reviewed — controls and evidence reviewed'},{value:'RETURNED',label:'Return for correction / further evidence'}]})}
          ${field({label:'Review note',name:'review_note',type:'textarea',required:true})}
        ` }):''}
        ${selected.status==='REVIEWED'&&can(r.user,'financial.close.reopen')?form({action:`/admin/financial-close/${selected.id}/reopen`,csrf:r.csrf,submit:'Reopen close workflow',body:html`
          ${field({label:'Reason for reopening',name:'reason',type:'textarea',required:true})}
        ` }):''}
      </section>
    `:''}
    <p class="notice">This is a year-end readiness and evidence-pack workflow, not a ledger lock, accounting close entry, statutory audit, tax return or certification. It does not prove source completeness, opening/closing bank balances, GST/TDS correctness or legal compliance. A CA / appointed auditor must independently validate schedules and sign their own reports.</p>
  `});
}
function createPeriod(r){
  requireUser(r,'financial.close.manage');
  const fy=text(r.fields.financial_year,7),startMonth=Number(r.c.rules.fy_start_month||4),dates=periodDates(fy,startMonth);
  if(!dates)throw new UserError('Enter a valid financial year such as 2026-27.');
  if(one(r.c.db,'SELECT id FROM financial_close_periods WHERE financial_year=?',fy))throw new UserError('This financial year already has a close workflow.');
  const now=new Date().toISOString();
  transaction(r.c.db,()=>{
    const saved=run(r.c.db,'INSERT INTO financial_close_periods(financial_year,from_on,to_on,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?)',fy,dates.from,dates.to,r.user.id,now,now);
    for(const [code,title,description] of TASKS)run(r.c.db,'INSERT INTO financial_close_tasks(period_id,task_code,title,description,updated_at) VALUES(?,?,?,?,?)',saved.lastId,code,title,description,now);
    appendAudit(r.c.db,{actorId:r.user.id,action:'FINANCIAL_CLOSE_PERIOD_CREATED',entity:'financial_close_periods',entityId:saved.lastId,payload:{financial_year:fy,from_on:dates.from,to_on:dates.to,task_count:TASKS.length}});
  });
  flashRedirect(r,'/admin/financial-close','ok','Financial year close workspace created with a 12-point checklist.');
}
function updateTask(r){
  requireUser(r,'financial.close.manage');
  const db=r.c.db,id=idParam(r.params.id),task=one(db,'SELECT t.*,p.status period_status FROM financial_close_tasks t JOIN financial_close_periods p ON p.id=t.period_id WHERE t.id=?',id);
  if(!task||!['IN_PROGRESS','REOPENED'].includes(task.period_status))throw new UserError('This close task is not editable in the current period status.');
  const ownerId=r.fields.owner_user_id?idParam(r.fields.owner_user_id):null,due=optionalDate(r.fields.due_on,'Task due date'),status=text(r.fields.status,20),evidence=text(r.fields.evidence_reference,240),note=text(r.fields.completion_note,1200);
  if(!['OPEN','IN_PROGRESS','COMPLETED','NOT_APPLICABLE'].includes(status))throw new UserError('Choose a valid task status.');
  if(due&&!/^\d{4}-\d{2}-\d{2}$/.test(due))throw new UserError('Enter a valid due date.');
  if(ownerId&&!one(db,"SELECT id FROM users WHERE id=? AND active=1 AND role!='MEMBER'",ownerId))throw new UserError('Choose an active committee officer.');
  if(['COMPLETED','NOT_APPLICABLE'].includes(status)&&!note)throw new UserError('A completion note or not-applicable reason is required.');
  if(status==='COMPLETED'&&!evidence)throw new UserError('A document or ledger evidence reference is required to complete this task.');
  transaction(db,()=>{
    run(db,'UPDATE financial_close_tasks SET owner_user_id=?,due_on=?,status=?,evidence_reference=?,completion_note=?,updated_by=?,updated_at=? WHERE id=?',ownerId,due||null,status,evidence||null,note||null,r.user.id,new Date().toISOString(),id);
    appendAudit(db,{actorId:r.user.id,action:'FINANCIAL_CLOSE_TASK_UPDATED',entity:'financial_close_tasks',entityId:id,payload:{period_id:task.period_id,status,owner_user_id:ownerId,evidence_reference:evidence}});
  });
  flashRedirect(r,'/admin/financial-close?period='+task.period_id,'ok','Close checklist item updated.');
}
function prepareSnapshot(r){
  requireUser(r,'financial.close.manage');
  const db=r.c.db,id=idParam(r.params.id),period=one(db,'SELECT * FROM financial_close_periods WHERE id=?',id);
  if(!period||!['IN_PROGRESS','REOPENED'].includes(period.status))throw new UserError('This close period is not open for snapshot preparation.');
  const taskRows=many(db,'SELECT task_code,status,evidence_reference,completion_note,owner_user_id,due_on FROM financial_close_tasks WHERE period_id=?',id);
  if(!taskRows.length||taskRows.some(t=>!['COMPLETED','NOT_APPLICABLE'].includes(t.status)))throw new UserError('Complete or document every checklist item before preparing the snapshot.');
  const result=controls(db,period);
  const blockers=result.controls.filter(c=>c.status!=='PASS');
  if(blockers.length)throw new UserError('Snapshot blocked by '+blockers.length+' automated control(s): '+blockers.map(x=>x.title+' ['+x.status+']').join('; '));
  const payload={financial_year:period.financial_year,from_on:period.from_on,to_on:period.to_on,captured_at:new Date().toISOString(),summary:result.summary,controls:result.controls,tasks:taskRows};
  const json=JSON.stringify(payload),hash=createHash('sha256').update(json).digest('hex');
  transaction(db,()=>{
    run(db,"UPDATE financial_close_periods SET status='READY_FOR_REVIEW',snapshot_json=?,snapshot_hash=?,snapshot_at=?,updated_at=? WHERE id=?",json,hash,payload.captured_at,payload.captured_at,id);
    appendAudit(db,{actorId:r.user.id,action:'FINANCIAL_CLOSE_SNAPSHOT_PREPARED',entity:'financial_close_periods',entityId:id,payload:{financial_year:period.financial_year,snapshot_hash:hash,control_count:result.controls.length}});
  });
  flashRedirect(r,'/admin/financial-close?period='+id,'ok','Readiness snapshot prepared. It is awaiting an independent reviewer.');
}
function reviewSnapshot(r){
  requireUser(r,'financial.close.review');
  const db=r.c.db,id=idParam(r.params.id),decision=text(r.fields.decision,20),note=text(r.fields.review_note,2000);
  const period=one(db,'SELECT * FROM financial_close_periods WHERE id=?',id);
  if(!period||period.status!=='READY_FOR_REVIEW'||!period.snapshot_hash)throw new UserError('This period is not awaiting review.');
  if(period.created_by===r.user.id)throw new UserError('The period maker cannot review their own close snapshot.');
  const actualHash=createHash('sha256').update(period.snapshot_json||'').digest('hex');
  if(actualHash!==period.snapshot_hash)throw new UserError('Snapshot integrity check failed. Do not approve; reopen the record for technical investigation.');
  if(!['REVIEWED','RETURNED'].includes(decision)||!note)throw new UserError('Choose a review decision and enter the review note.');
  transaction(db,()=>{
    const now=new Date().toISOString();
    run(db,'INSERT INTO financial_close_reviews(period_id,snapshot_hash,reviewer_id,decision,review_note,created_at) VALUES(?,?,?,?,?,?)',id,period.snapshot_hash,r.user.id,decision,note,now);
    run(db,'UPDATE financial_close_periods SET status=?,reviewed_by=?,reviewed_at=?,review_note=?,updated_at=? WHERE id=?',decision==='REVIEWED'?'REVIEWED':'REOPENED',r.user.id,now,note,now,id);
    appendAudit(db,{actorId:r.user.id,action:'FINANCIAL_CLOSE_REVIEW_RECORDED',entity:'financial_close_periods',entityId:id,payload:{financial_year:period.financial_year,decision,snapshot_hash:period.snapshot_hash}});
  });
  flashRedirect(r,'/admin/financial-close?period='+id,'ok',decision==='REVIEWED'?'Independent review recorded. This is not a statutory audit opinion.':'Close returned for correction; the previous snapshot remains in the review history.');
}
function reopenPeriod(r){
  requireUser(r,'financial.close.reopen');
  const db=r.c.db,id=idParam(r.params.id),reason=text(r.fields.reason,1500);
  const period=one(db,'SELECT * FROM financial_close_periods WHERE id=? AND status=\'REVIEWED\'',id);
  if(!period||!reason)throw new UserError('Choose a reviewed period and provide a reopening reason.');
  transaction(db,()=>{
    run(db,"UPDATE financial_close_periods SET status='REOPENED',reopen_reason=?,updated_at=? WHERE id=?",reason,new Date().toISOString(),id);
    appendAudit(db,{actorId:r.user.id,action:'FINANCIAL_CLOSE_REOPENED',entity:'financial_close_periods',entityId:id,payload:{financial_year:period.financial_year,reason}});
  });
  flashRedirect(r,'/admin/financial-close?period='+id,'ok','Close workflow reopened with a recorded reason.');
}
export function financialCloseRoutes(router){
  router.get('/admin/financial-close',closePage)
    .post('/admin/financial-close',createPeriod,{back:'/admin/financial-close'})
    .post('/admin/financial-close/tasks/:id',updateTask,{back:'/admin/financial-close'})
    .post('/admin/financial-close/:id/snapshot',prepareSnapshot,{back:'/admin/financial-close'})
    .post('/admin/financial-close/:id/review',reviewSnapshot,{back:'/admin/financial-close'})
    .post('/admin/financial-close/:id/reopen',reopenPeriod,{back:'/admin/financial-close'});
}
