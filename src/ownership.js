import { appendAudit } from './audit.js';
import { many, one, run, transaction } from './db.js';
import { badge, field, fmtDate, html, table } from './html.js';
import { HttpError } from './http.js';
import { flashRedirect, idParam, optionalDate, render, requireUser, text, UserError } from './pages/common.js';

/**
 * Ownership interests are historical evidence records, not member logins or legal title opinions.
 * They never change a flat's billing account or a user's access automatically.
 */
function ownershipPage(r) {
  requireUser(r,'admin.view');
  const db=r.c.db;
  const rows=many(db,`
    SELECT o.*,f.wing,f.number,u.name AS creator,v.name AS verifier
      FROM flat_ownership o JOIN flats f ON f.id=o.flat_id
      LEFT JOIN users u ON u.id=o.created_by LEFT JOIN users v ON v.id=o.verified_by
     ORDER BY f.wing,length(f.number),f.number,o.effective_from DESC,o.id DESC
     LIMIT 500
  `);
  const active=rows.filter(x=>!x.effective_to).length;
  const unverified=rows.filter(x=>x.verification_status==='UNVERIFIED').length;
  const flats=many(db,'SELECT id,wing,number FROM flats WHERE active=1 ORDER BY wing,length(number),number');
  const canEdit=['CHAIRMAN','SECRETARY'].includes(r.user.role);
  render(r,{title:'Ownership register',body:html`
    <section class="page-heading">
      <p class="eyebrow" data-en="MASTER DATA · OWNERSHIP HISTORY · EVIDENCE" data-mr="मास्टर डेटा · मालकी इतिहास · पुरावे">MASTER DATA · OWNERSHIP HISTORY · EVIDENCE</p>
      <h1 data-en="Flat ownership register" data-mr="सदनिका मालकी नोंदवही">Flat ownership register</h1>
      <p class="muted" data-en="Record who held an ownership interest, when it began or ended, and which source document supports the entry. Ownership is separate from login access and billing." data-mr="मालकी हक्क कोणाकडे आणि कोणत्या कालावधीत होता, तसेच त्याचा आधार कोणते कागदपत्र आहे याची नोंद करा. मालकी, लॉगिन आणि बिलिंग स्वतंत्र आहेत.">Record who held an ownership interest, when it began or ended, and which source document supports the entry. Ownership is separate from login access and billing.</p>
    </section>
    <section class="grid-cards">
      <div class="card"><span class="card-label">Current ownership entries</span><strong class="card-value">${active}</strong><small>Entries with no end date</small></div>
      <div class="card warn"><span class="card-label">Awaiting verification</span><strong class="card-value">${unverified}</strong><small>Source evidence needs review</small></div>
      <div class="card"><span class="card-label">History records shown</span><strong class="card-value">${rows.length}</strong><small>Maximum latest 500</small></div>
    </section>
    <section class="notice">
      <h2>Simple operating rule</h2>
      <p>Enter the name exactly as shown in the source document. Add a document vault reference or other evidence reference. Keep the entry unverified until an authorised office bearer checks the source. Do not use this page to decide legal title, membership admission or billing liability.</p>
    </section>
    ${canEdit?html`<h2>Add ownership record</h2>
      ${field({label:'Flat',name:'flat_id',type:'select',required:true,options:[{value:'',label:'Choose a flat'},...flats.map(f=>({value:String(f.id),label:f.wing+'-'+f.number}))]})}
      ${field({label:'Owner name (as in source document)',name:'owner_name',required:true})}
      ${field({label:'Ownership relation',name:'relation',type:'select',required:true,value:'OWNER',options:[{value:'OWNER',label:'Owner'},{value:'CO_OWNER',label:'Co-owner'},{value:'OTHER',label:'Other recorded interest'}]})}
      ${field({label:'Ownership share (%) — optional',name:'ownership_share_percent',type:'number',min:'0.01',max:'100',step:'0.01',help:'Leave blank if the source does not specify a percentage.'})}
      ${field({label:'Effective from',name:'effective_from',type:'date',required:true})}
      ${field({label:'Evidence reference',name:'evidence_reference',placeholder:'Document vault reference / agreement reference / page number',help:'Do not enter Aadhaar, PAN or other sensitive identity numbers.'})}
      ${field({label:'Office note',name:'notes',type:'textarea',rows:2})}
      ${html`<form method="post" action="/admin/ownership" class="form"><input type="hidden" name="_csrf" value="${r.csrf}"><input type="hidden" name="flat_id" value=""><p class="muted">Use the form fields above in the full application. Submit the ownership record below.</p><button type="submit">Add ownership record</button></form>`}`:''}
    <h2>Ownership history</h2>
    ${table([{label:'Flat'},{label:'Owner / interest'},{label:'Share',align:'right'},{label:'Period'},{label:'Evidence'},{label:'Verification'},{label:'Action'}],
      rows.map(o=>[
        o.wing+'-'+o.number,
        html`<strong>${o.owner_name}</strong><small class="muted">${o.relation.replace('_',' ')}</small>`,
        o.ownership_share_percent===null?'—':o.ownership_share_percent+'%',
        fmtDate(o.effective_from)+' → '+(o.effective_to?fmtDate(o.effective_to):'Current'),
        o.evidence_reference||'Not supplied',
        badge(o.verification_status,o.verification_status==='VERIFIED'?'good':o.verification_status==='REJECTED'?'bad':'warn'),
        canEdit?html`<div class="actions">${o.verification_status!=='VERIFIED'?html`<form method="post" action="/admin/ownership/${o.id}/verify"><input type="hidden" name="_csrf" value="${r.csrf}">${field({label:'Verification note',name:'verification_note',placeholder:'Checked against source'})}<button class="small" type="submit">Verify source</button></form>`:''}${!o.effective_to?html`<form method="post" action="/admin/ownership/${o.id}/close"><input type="hidden" name="_csrf" value="${r.csrf}">${field({label:'Ownership ended on',name:'effective_to',type:'date',required:true})}<button class="small" type="submit">Close period</button></form>`:''}</div>`:'—'
      ]),{empty:'No ownership history has been recorded.'})}
    <p class="muted">A verified record means an authorised office bearer recorded that they checked the cited evidence. It is not a title certificate or legal opinion.</p>
  `});
}

function createOwnership(r) {
  requireUser(r,'flat.edit');
  const db=r.c.db;
  const flatId=idParam(r.fields.flat_id);
  const ownerName=text(r.fields.owner_name,160);
  if(ownerName.length<2) throw new UserError('Enter the owner name as shown in the document.');
  const relation=text(r.fields.relation,20);
  if(!['OWNER','CO_OWNER','OTHER'].includes(relation)) throw new UserError('Choose the ownership relation.');
  const shareRaw=String(r.fields.ownership_share_percent??'').trim();
  let share=null;
  if(shareRaw){if(!/^\d{1,3}(\.\d{1,2})?$/.test(shareRaw))throw new UserError('Ownership share must be a number from 0.01 to 100.');share=Number(shareRaw);if(share<=0||share>100)throw new UserError('Ownership share must be between 0.01 and 100.');}
  const from=optionalDate(r.fields.effective_from,'Effective from');
  if(!from)throw new UserError('Choose the effective-from date.');
  const evidence=text(r.fields.evidence_reference,180)||null;
  const notes=text(r.fields.notes,500)||null;
  transaction(db,()=>{
    if(!one(db,'SELECT id FROM flats WHERE id=? AND active=1',flatId))throw new UserError('Choose an active flat.');
    if(one(db,'SELECT id FROM flat_ownership WHERE flat_id=? AND lower(owner_name)=lower(?) AND effective_to IS NULL',flatId,ownerName))throw new UserError('This person already has a current ownership record for this flat. Close the earlier period before adding another.');
    if(share!==null){
      const existing=one(db,'SELECT COALESCE(SUM(ownership_share_percent),0) AS total FROM flat_ownership WHERE flat_id=? AND effective_to IS NULL AND ownership_share_percent IS NOT NULL',flatId).total;
      if(existing+share>100.0001)throw new UserError('Current recorded ownership shares would exceed 100%. Check existing records before adding this share.');
    }
    const id=run(db,`INSERT INTO flat_ownership (flat_id,owner_name,relation,ownership_share_percent,effective_from,evidence_reference,notes,created_by,created_at)
      VALUES (?,?,?,?,?,?,?,?,?)`,flatId,ownerName,relation,share,from,evidence,notes,r.user.id,new Date().toISOString()).lastId;
    appendAudit(db,{actorId:r.user.id,action:'FLAT_OWNERSHIP_RECORDED',entity:'flat_ownership',entityId:id,payload:{flatId,relation,shareProvided:share!==null,evidenceProvided:Boolean(evidence)}});
  });
  flashRedirect(r,'/admin/ownership','ok','Ownership history record added as unverified.');
}

function verifyOwnership(r) {
  requireUser(r,'flat.edit');
  const id=idParam(r.params.id),db=r.c.db;
  const note=text(r.fields.verification_note,300);
  if(note.length<5)throw new UserError('Add a short note describing what source was checked.');
  const row=one(db,'SELECT id,verification_status FROM flat_ownership WHERE id=?',id);
  if(!row)throw new HttpError(404,'Ownership record not found.');
  if(row.verification_status==='VERIFIED')throw new UserError('This ownership record is already verified.');
  transaction(db,()=>{
    run(db,"UPDATE flat_ownership SET verification_status='VERIFIED',verification_note=?,verified_by=?,verified_at=? WHERE id=?",note,r.user.id,new Date().toISOString(),id);
    appendAudit(db,{actorId:r.user.id,action:'FLAT_OWNERSHIP_VERIFIED',entity:'flat_ownership',entityId:id,payload:{note}});
  });
  flashRedirect(r,'/admin/ownership','ok','Source check recorded. This is an internal evidence check, not a legal title determination.');
}

function closeOwnership(r) {
  requireUser(r,'flat.edit');
  const id=idParam(r.params.id),db=r.c.db;
  const end=optionalDate(r.fields.effective_to,'Ownership ended on');
  if(!end)throw new UserError('Choose the ownership end date.');
  const row=one(db,'SELECT id,effective_from,effective_to FROM flat_ownership WHERE id=?',id);
  if(!row)throw new HttpError(404,'Ownership record not found.');
  if(row.effective_to)throw new UserError('This ownership period is already closed.');
  if(end<row.effective_from)throw new UserError('End date cannot be earlier than the start date.');
  transaction(db,()=>{
    run(db,'UPDATE flat_ownership SET effective_to=? WHERE id=?',end,id);
    appendAudit(db,{actorId:r.user.id,action:'FLAT_OWNERSHIP_PERIOD_CLOSED',entity:'flat_ownership',entityId:id,payload:{effectiveTo:end}});
  });
  flashRedirect(r,'/admin/ownership','ok','Ownership period closed. The historical record has been retained.');
}

export function ownershipRoutes(router) {
  router.get('/admin/ownership',ownershipPage)
    .post('/admin/ownership',createOwnership,{back:'/admin/ownership'})
    .post('/admin/ownership/:id/verify',verifyOwnership,{back:'/admin/ownership'})
    .post('/admin/ownership/:id/close',closeOwnership,{back:'/admin/ownership'});
}
