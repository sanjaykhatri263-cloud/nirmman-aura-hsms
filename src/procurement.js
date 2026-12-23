import { appendAudit } from './audit.js';
import { can } from './auth.js';
import { many, one, nextCounter, run, transaction } from './db.js';
import { badge, card, field, fmtDate, form, html, inr, table } from './html.js';
import { flashRedirect, idParam, optionalDate, parseCount, parseRupees, render, requireUser, text, UserError } from './pages/common.js';

const requestRef = (n) => `PRQ/${new Date().getFullYear()}/${String(n).padStart(4,'0')}`;
const poRef = (n) => `PO/${new Date().getFullYear()}/${String(n).padStart(4,'0')}`;

/** Only a recorded PASSED resolution may be linked as the source authority for a procurement request. */
export function approvedProcurementResolution(db, rawId) {
  const value=String(rawId??'').trim();
  if(!value) return null;
  if(!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value)<=0) throw new UserError('Choose a valid passed committee resolution.');
  const resolution=one(db,`SELECT x.id,x.resolution_no,x.title,x.outcome,m.title AS meeting_title,m.meeting_on
    FROM meeting_resolutions x JOIN committee_meetings m ON m.id=x.meeting_id WHERE x.id=?`,Number(value));
  if(!resolution || resolution.outcome!=='PASSED') throw new UserError('Only an existing PASSED committee resolution can authorise a linked procurement requirement.');
  return resolution;
}

function procurementPage(r) {
  requireUser(r, 'admin.view');
  const { db } = r.c;
  const requests = many(db, `SELECT p.*, u.name AS maker, x.resolution_no, x.title AS resolution_title, m.title AS resolution_meeting, m.meeting_on AS resolution_meeting_on,
    (SELECT COUNT(*) FROM procurement_quotes q WHERE q.request_id=p.id) AS quote_count,
    (SELECT COUNT(*) FROM procurement_declarations d WHERE d.request_id=p.id) AS declaration_count
    FROM procurement_requests p JOIN users u ON u.id=p.created_by
    LEFT JOIN meeting_resolutions x ON x.id=p.resolution_id LEFT JOIN committee_meetings m ON m.id=x.meeting_id
    ORDER BY CASE p.status WHEN 'OPEN' THEN 0 WHEN 'AWARDED' THEN 1 ELSE 2 END, p.created_at DESC LIMIT 200`);
  const vendors = many(db, 'SELECT id,name,category FROM vendors WHERE active=1 ORDER BY name COLLATE NOCASE');
  const passedResolutions = many(db, `SELECT x.id,x.resolution_no,x.title,m.title AS meeting_title,m.meeting_on
    FROM meeting_resolutions x JOIN committee_meetings m ON m.id=x.meeting_id WHERE x.outcome='PASSED' ORDER BY m.meeting_on DESC,x.id DESC LIMIT 200`);
  const officers = many(db, "SELECT id,name,role FROM users WHERE active=1 AND role != 'MEMBER' ORDER BY name COLLATE NOCASE");
  const quotes = many(db, `SELECT q.*,v.name AS vendor_name,p.request_no
    FROM procurement_quotes q JOIN vendors v ON v.id=q.vendor_id
    JOIN procurement_requests p ON p.id=q.request_id
    ORDER BY q.request_id,q.amount_paise`);
  const orders = many(db, `SELECT po.*,v.name AS vendor_name,p.request_no,p.title
    FROM purchase_orders po JOIN vendors v ON v.id=po.vendor_id
    JOIN procurement_requests p ON p.id=po.request_id ORDER BY po.issued_at DESC LIMIT 100`);
  const editable = can(r.user,'procurement.manage');
  const canAward = can(r.user,'procurement.award');
  const declarations = many(db, 'SELECT * FROM procurement_declarations WHERE user_id=?', r.user.id);
  const declared = new Map(declarations.map(d=>[d.request_id,d]));
  render(r,{title:'Procurement intelligence',body:html`
    <header class="page-heading">
      <p class="eyebrow">AURA INTELLIGENCE · SOURCING & COMMITMENT CONTROL</p>
      <h1>Procurement & Contract Intelligence</h1>
      <p><a href="/admin/procurement-assurance">Open the Procurement Assurance Radar ↗</a></p>
      <p><a href="/admin/decision-dossiers">Open Evidence-led Decision Dossiers ↗</a></p>
      <p><a href="/admin/po-fulfilment">Open delivery, quality inspection & invoice assurance ↗</a></p>
      <p class="muted">Trace a society requirement from budget intent through vendor quotations, conflict declarations and an independently approved purchase order. This module records procurement decisions; it does not transfer money.</p>
    </header>
    <section class="grid-cards">
      ${card('Open requirements',String(requests.filter(x=>x.status==='OPEN').length),'Awaiting sourcing or award')}
      ${card('Quotations received',String(quotes.length),'Across all requirements')}
      ${card('Purchase orders',String(orders.length),'Issued commitments')}
      ${card('Active vendors',String(vendors.length),'Eligible directory records')}
    </section>
    <section class="panel">
      <h2>Requirement register</h2>
      ${table([{label:'Reference / requirement'},{label:'Source committee decision'},{label:'Budget ceiling'},{label:'Quotes'},{label:'Declarations'},{label:'Owner'},{label:'Status'}],
        requests.map(p=>[html`<strong>${p.request_no}</strong><br>${p.title}<br><small>${p.scope}</small>`,p.resolution_no?html`<strong>${p.resolution_no}</strong><br><small>${p.resolution_title} · ${p.resolution_meeting}</small>`:'No linked resolution',inr(p.budget_paise),String(p.quote_count),String(p.declaration_count)+' / '+officers.length,p.maker,badge(p.status,p.status==='OPEN'?'warn':p.status==='AWARDED'?'good':'muted')]),
        {empty:'No procurement requirements have been recorded.'})}
      ${editable?html`<h3>Create a requirement</h3>
        ${form({action:'/admin/procurement/requests',csrf:r.csrf,submit:'Create requirement',body:html`
          ${field({label:'Requirement title',name:'title',required:true,placeholder:'e.g. Annual fire-system AMC renewal'})}
          ${field({label:'Scope / specifications',name:'scope',type:'textarea',required:true,placeholder:'Describe scope, quantities, service levels and acceptance criteria'})}
          ${field({label:'Approved budget ceiling (₹)',name:'budget',type:'number',required:true,min:'1',step:'0.01'})}
          ${field({label:'Required by',name:'required_by',type:'date'})}
          ${field({label:'Source passed committee resolution (optional)',name:'resolution_id',type:'select',options:[{value:'',label:'No linked resolution / other authority'},...passedResolutions.map(x=>({value:x.id,label:x.resolution_no+' · '+x.title+' · '+x.meeting_title}))]})}
        `})}`:''}
    </section>
    <section class="panel">
      <h2>Quotation workbench</h2>
      <p class="muted">Record comparable vendor offers. Amounts are stored in paise. Quote attachments should be placed in the society document vault and referenced here; do not store bank credentials.</p>
      ${table([{label:'Requirement'},{label:'Vendor'},{label:'Quote ref'},{label:'Base'},{label:'Tax'},{label:'Total'},{label:'Delivery'}],
        quotes.map(q=>[q.request_no,q.vendor_name,q.quote_ref,inr(q.amount_paise),inr(q.tax_paise),inr(q.amount_paise+q.tax_paise),q.delivery_days==null?'—':q.delivery_days+' days']),
        {empty:'No quotations recorded yet.'})}
      ${editable?html`<h3>Add vendor quotation</h3>
        ${form({action:'/admin/procurement/quotes',csrf:r.csrf,submit:'Record quotation',body:html`
          ${field({label:'Open requirement',name:'request_id',type:'select',required:true,options:[{value:'',label:'Choose requirement'},...requests.filter(p=>p.status==='OPEN').map(p=>({value:p.id,label:p.request_no+' · '+p.title}))]})}
          ${field({label:'Vendor',name:'vendor_id',type:'select',required:true,options:[{value:'',label:'Choose vendor'},...vendors.map(v=>({value:v.id,label:v.name+' · '+v.category}))]})}
          ${field({label:'Vendor quote reference',name:'quote_ref',required:true})}
          ${field({label:'Base amount (₹)',name:'amount',type:'number',required:true,min:'0.01',step:'0.01'})}
          ${field({label:'Tax / additional charges (₹)',name:'tax',type:'number',min:'0',step:'0.01',value:'0'})}
          ${field({label:'Delivery / completion days',name:'delivery_days',type:'number',min:'1',max:'3650'})}
          ${field({label:'Quote validity until',name:'validity_until',type:'date'})}
          ${field({label:'Terms / exclusions',name:'terms',type:'textarea'})}
          ${field({label:'Document vault reference',name:'evidence_reference',placeholder:'Document ID / file reference'})}
        `})}`:''}
    </section>
    <section class="panel">
      <h2>Conflict-of-interest declarations</h2>
      <p class="muted">Before an award, every active non-member officer must record a declaration for that requirement. A conflicted officer cannot make the award. A declaration does not replace a committee's legal or policy obligations.</p>
      ${requests.filter(p=>p.status==='OPEN').map(p=>html`<article class="signal-card">
        <div class="signal-top"><strong>${p.request_no} · ${p.title}</strong>${declared.has(p.id)?badge(declared.get(p.id).has_conflict?'Conflict declared':'No conflict declared',declared.get(p.id).has_conflict?'bad':'good'):badge('Declaration pending','warn')}</div>
        ${form({action:`/admin/procurement/${p.id}/declaration`,csrf:r.csrf,submit:'Save / update declaration',body:html`
          ${field({label:'Do you have an actual, potential or perceived conflict?',name:'has_conflict',type:'select',required:true,value:declared.has(p.id)?String(declared.get(p.id).has_conflict):'',options:[{value:'',label:'Select declaration'},{value:'0',label:'No conflict'},{value:'1',label:'Conflict exists — disclose below'}]})}
          ${field({label:'Disclosure / explanation',name:'declaration_note',type:'textarea',required:true,value:declared.get(p.id)?.declaration_note||'',placeholder:'Record relevant relationship, interest, recusal or state none'})}
        `})}
      </article>`)}
    </section>
    <section class="panel">
      <h2>Independent award & purchase orders</h2>
      <p class="muted">Award requires at least two distinct vendor quotations, complete officer declarations, a non-conflicted Chairman/Treasurer awarder, and a total within the recorded budget ceiling. Committee minutes and supporting evidence should still be retained.</p>
      ${requests.filter(p=>p.status==='OPEN').map(p=>{
        const qs=quotes.filter(q=>q.request_id===p.id);
        const dec=declarations.filter(d=>d.request_id===p.id);
        const allDeclared=officers.every(o=>many(db,'SELECT id FROM procurement_declarations WHERE request_id=? AND user_id=?',p.id,o.id).length>0);
        return html`<article class="signal-card"><strong>${p.request_no} · ${p.title}</strong><p>${qs.length} quote(s) · ${allDeclared?'All officer declarations recorded':'Officer declarations incomplete'} · ceiling ${inr(p.budget_paise)}</p>
          ${canAward?form({action:`/admin/procurement/${p.id}/award`,csrf:r.csrf,submit:'Approve award & issue PO',body:html`
            ${field({label:'Selected quotation',name:'quote_id',type:'select',required:true,options:[{value:'',label:'Select winning quotation'},...qs.map(q=>({value:q.id,label:q.vendor_name+' · '+inr(q.amount_paise+q.tax_paise)}))]})}
            ${field({label:'Award rationale / comparative statement note',name:'award_note',type:'textarea',required:true,placeholder:'Explain value, quality, scope, delivery and reasons for selection'})}
            ${field({label:'Committee minutes / resolution reference',name:'resolution_reference',required:true,value:p.resolution_no||'',placeholder:p.resolution_no||'Minutes / resolution reference'})}
          `}) : html`<p class="muted">Only Chairman or Treasurer may award.</p>`}
        </article>`;
      })}
      ${table([{label:'PO reference'},{label:'Requirement'},{label:'Vendor'},{label:'Approved commitment'},{label:'Status'},{label:'Issued'}],
        orders.map(o=>[o.po_no,o.request_no+' · '+o.title,o.vendor_name,inr(o.approved_amount_paise),badge(o.status,o.status==='COMPLETED'?'good':'warn'),fmtDate(o.issued_at.slice(0,10))]),
        {empty:'No purchase orders issued yet.'})}
    </section>
    <p class="muted">Control boundary: quotations and purchase orders are internal records. No vendor payment, bank transfer, statutory procurement compliance or contract execution is performed here. A purchase order is a commitment record, not proof of delivery or payment.</p>
  `});
}

function createRequest(r) {
  requireUser(r,'procurement.manage');
  const title=text(r.fields.title,160), scope=text(r.fields.scope,4000);
  const budget=parseRupees(r.fields.budget), required=optionalDate(r.fields.required_by,'Required-by date');
  const sourceResolution=approvedProcurementResolution(r.c.db,r.fields.resolution_id);
  if(!title||!scope||!budget||budget<=0) throw new UserError('Enter the requirement, scope and a positive budget ceiling.');
  transaction(r.c.db,()=>{
    const n=nextCounter(r.c.db,'procurement_request');
    const saved=run(r.c.db,`INSERT INTO procurement_requests (request_no,title,scope,budget_paise,required_by,resolution_id,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)`,requestRef(n),title,scope,budget,required,sourceResolution?.id??null,r.user.id,new Date().toISOString());
    appendAudit(r.c.db,{actorId:r.user.id,action:'PROCUREMENT_REQUEST_CREATED',entity:'procurement_requests',entityId:saved.lastId,payload:{request_no:requestRef(n),budget_paise:budget,resolution_id:sourceResolution?.id??null,resolution_no:sourceResolution?.resolution_no??null}});
  });
  flashRedirect(r,'/admin/procurement','ok','Procurement requirement created.');
}

function addQuote(r) {
  requireUser(r,'procurement.manage');
  const requestId=idParam(r.params.id??r.fields.request_id);
  const vendorId=Number(r.fields.vendor_id);
  const request=one(r.c.db,"SELECT * FROM procurement_requests WHERE id=? AND status='OPEN'",requestId);
  const vendor=one(r.c.db,'SELECT id FROM vendors WHERE id=? AND active=1',vendorId);
  const quoteRef=text(r.fields.quote_ref,100), amount=parseRupees(r.fields.amount), tax=parseRupees(r.fields.tax||'0');
  const deliveryRaw=String(r.fields.delivery_days??'').trim(), delivery=deliveryRaw?parseCount(deliveryRaw):null;
  const valid=optionalDate(r.fields.validity_until,'Quote validity date');
  const terms=text(r.fields.terms,2000), evidence=text(r.fields.evidence_reference,240);
  if(!request||!vendor||!quoteRef||!evidence||!amount||amount<=0||tax<0||(deliveryRaw&&(!delivery||delivery>3650))) throw new UserError('Check the open requirement, active vendor, quote reference and amounts.');
  transaction(r.c.db,()=>{
    const saved=run(r.c.db,`INSERT INTO procurement_quotes (request_id,vendor_id,quote_ref,amount_paise,tax_paise,delivery_days,validity_until,terms,evidence_reference,submitted_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      requestId,vendorId,quoteRef,amount,tax,delivery,valid,terms||null,evidence,r.user.id,new Date().toISOString());
    appendAudit(r.c.db,{actorId:r.user.id,action:'PROCUREMENT_QUOTE_RECORDED',entity:'procurement_quotes',entityId:saved.lastId,payload:{request_id:requestId,vendor_id:vendorId,total_paise:amount+tax}});
  });
  flashRedirect(r,'/admin/procurement','ok','Vendor quotation recorded.');
}

function saveDeclaration(r) {
  requireUser(r,'procurement.declare');
  const requestId=idParam(r.params.id), hasConflict=String(r.fields.has_conflict??'');
  const note=text(r.fields.declaration_note,1200);
  if(!['0','1'].includes(hasConflict)||!note) throw new UserError('Select a conflict status and enter the declaration.');
  if(!one(r.c.db,"SELECT id FROM procurement_requests WHERE id=? AND status='OPEN'",requestId)) throw new UserError('This requirement is not open for declarations.');
  transaction(r.c.db,()=>{
    run(r.c.db,`INSERT INTO procurement_declarations (request_id,user_id,has_conflict,declaration_note,declared_at) VALUES (?,?,?,?,?)
      ON CONFLICT(request_id,user_id) DO UPDATE SET has_conflict=excluded.has_conflict,declaration_note=excluded.declaration_note,declared_at=excluded.declared_at`,
      requestId,r.user.id,Number(hasConflict),note,new Date().toISOString());
    appendAudit(r.c.db,{actorId:r.user.id,action:'PROCUREMENT_CONFLICT_DECLARED',entity:'procurement_declarations',entityId:`${requestId}:${r.user.id}`,payload:{request_id:requestId,has_conflict:Number(hasConflict)}});
  });
  flashRedirect(r,'/admin/procurement','ok','Conflict-of-interest declaration saved.');
}

function awardRequest(r) {
  requireUser(r,'procurement.award');
  const requestId=idParam(r.params.id), quoteId=Number(r.fields.quote_id);
  const rationale=text(r.fields.award_note,2000), resolutionInput=text(r.fields.resolution_reference,240);
  const request=one(r.c.db,"SELECT * FROM procurement_requests WHERE id=? AND status='OPEN'",requestId);
  const linkedResolution=request?.resolution_id?one(r.c.db,'SELECT id,resolution_no,outcome FROM meeting_resolutions WHERE id=?',request.resolution_id):null;
  if(request?.resolution_id && (!linkedResolution || linkedResolution.outcome!=='PASSED')) throw new UserError('The linked committee resolution is no longer recorded as PASSED; stop and review the source decision.');
  if(linkedResolution && resolutionInput && resolutionInput!==linkedResolution.resolution_no) throw new UserError('The award reference must match the linked committee resolution number.');
  const resolution=linkedResolution?.resolution_no || resolutionInput;
  const quote=one(r.c.db,`SELECT q.*,v.name AS vendor_name FROM procurement_quotes q JOIN vendors v ON v.id=q.vendor_id WHERE q.id=? AND q.request_id=?`,quoteId,requestId);
  if(!request||!quote||!rationale||!resolution) throw new UserError('Select a valid quotation and provide the award rationale and resolution reference.');
  const officerCount=one(r.c.db,"SELECT COUNT(*) AS n FROM users WHERE active=1 AND role!='MEMBER'").n;
  const declaredCount=one(r.c.db,'SELECT COUNT(*) AS n FROM procurement_declarations d JOIN users u ON u.id=d.user_id WHERE d.request_id=? AND u.active=1 AND u.role!=\'MEMBER\'',requestId).n;
  const conflict=one(r.c.db,'SELECT has_conflict FROM procurement_declarations WHERE request_id=? AND user_id=?',requestId,r.user.id);
  if(request.created_by===r.user.id) throw new UserError('The requirement maker cannot approve its award; a different authorised officer must decide.');
  if(quote.validity_until && quote.validity_until < new Date().toISOString().slice(0,10)) throw new UserError('The selected quotation has expired; obtain a current offer before award.');
  const quoteCount=one(r.c.db,'SELECT COUNT(DISTINCT vendor_id) AS n FROM procurement_quotes WHERE request_id=?',requestId).n;
  if(quoteCount<2) throw new UserError('At least two distinct vendor quotations are required before award.');
  if(declaredCount<officerCount) throw new UserError('Every active committee officer must record a conflict-of-interest declaration first.');
  if(!conflict||conflict.has_conflict) throw new UserError('The awarding officer must have a recorded no-conflict declaration for this requirement.');
  if(quote.amount_paise+quote.tax_paise>request.budget_paise) throw new UserError('The selected quotation exceeds the requirement budget ceiling.');
  transaction(r.c.db,()=>{
    const now=new Date().toISOString(), n=nextCounter(r.c.db,'purchase_order');
    const po=poRef(n);
    run(r.c.db,'UPDATE procurement_requests SET status=\'AWARDED\',awarded_quote_id=?,awarded_at=? WHERE id=? AND status=\'OPEN\'',quoteId,now,requestId);
    const saved=run(r.c.db,`INSERT INTO purchase_orders (po_no,request_id,quote_id,vendor_id,approved_amount_paise,issued_by,issued_at) VALUES (?,?,?,?,?,?,?)`,
      po,requestId,quoteId,quote.vendor_id,quote.amount_paise+quote.tax_paise,r.user.id,now);
    appendAudit(r.c.db,{actorId:r.user.id,action:'PROCUREMENT_AWARD_APPROVED',entity:'purchase_orders',entityId:saved.lastId,payload:{po_no:po,request_id:requestId,quote_id:quoteId,vendor_id:quote.vendor_id,amount_paise:quote.amount_paise+quote.tax_paise,rationale,resolution_reference:resolution,resolution_id:request.resolution_id??null}});
  });
  flashRedirect(r,'/admin/procurement','ok','Award approved and purchase order issued.');
}

export function procurementRoutes(router) {
  router.get('/admin/procurement',procurementPage)
    .post('/admin/procurement/requests',createRequest,{back:'/admin/procurement'})
    .post('/admin/procurement/quotes',addQuote,{back:'/admin/procurement'})
    .post('/admin/procurement/:id/declaration',saveDeclaration,{back:'/admin/procurement'})
    .post('/admin/procurement/:id/award',awardRequest,{back:'/admin/procurement'});
}
