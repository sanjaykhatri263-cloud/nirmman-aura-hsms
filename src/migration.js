import { createHash, randomBytes } from 'node:crypto';
import { ImportValidationError, buildCorrectionReport, buildMigrationReconciliation, buildWarningReport, flatImportApplyBlockers, previewFlatImport } from './migration-core.js';
import { appendAudit } from './audit.js';
import { normalizeIdentifier, isValidIdentifier } from './auth.js';
import { many, one, run, transaction } from './db.js';
import { html, table, badge } from './html.js';
import { HttpError, sendDownload } from './http.js';
import { flashRedirect, render, requireUser, text, UserError } from './pages/common.js';

const MAX_BYTES = 2 * 1024 * 1024;
const SPECS = {
  VENDORS: {
    title: 'Vendor register',
    headers: ['name','category','contact_person','phone','email','notes'],
    required: ['name','category'],
  },
  ASSETS: {
    title: 'Asset register',
    headers: ['name','category','location','installed_on','warranty_until','service_interval_months','vendor_name','notes'],
    required: ['name','category'],
  },
  FLATS: {
    title: 'Flat register',
    headers: ['wing','number','floor','carpet_sqft','occupancy'],
    required: ['wing','number'],
  },
  MEMBERS: {
    title: 'Member account intake (inactive)',
    headers: ['wing','number','name','email','phone','relation'],
    required: ['wing','number','name','relation'],
  },
};

const TEMPLATE_ONLY = Object.freeze({
  SOCIETY: Object.freeze({
    headers: ['society_name','legal_form','registration_number','registered_address','financial_year_start_month','registered_bye_laws_reference','source_reference','notes'],
    sample: ['DEMO HOUSING SOCIETY','COOPERATIVE_HOUSING_SOCIETY','DEMO-REG-0001','Sample address only','4','BYE-LAWS-REF-DEMO','HANDOVER-DOC-001','Synthetic sample only; confirm legal form and registered records'],
    filename: 'clearblock-society-profile-template.csv',
  }),
  OPENING_BALANCES: Object.freeze({
    headers: ['financial_year','account_code','account_name','debit_inr','credit_inr','flat_wing','flat_number','source_reference','notes'],
    sample: ['2026-27','DEMO-1000','Demo clearing account','1000.00','','','','CA-WORKPAPER-DEMO','Synthetic sample only; not approved for posting'],
    filename: 'clearblock-opening-balances-review-template.csv',
  }),
});

function parseCsv(source) {
  const rows=[]; let row=[], cell='', quoted=false;
  for(let i=0;i<source.length;i+=1){
    const ch=source[i];
    if(quoted){ if(ch==='"' && source[i+1]==='"'){cell+='"';i+=1;} else if(ch==='"') quoted=false; else cell+=ch; }
    else if(ch==='"'){ if(cell) throw new UserError('CSV quote is misplaced.'); quoted=true; }
    else if(ch===','){row.push(cell);cell='';}
    else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&source[i+1]==='\n')i+=1;row.push(cell);cell='';if(row.some(v=>v.trim()))rows.push(row);row=[];}
    else cell+=ch;
  }
  if(quoted) throw new UserError('CSV has an unclosed quoted field.');
  row.push(cell); if(row.some(v=>v.trim()))rows.push(row); return rows;
}
const csvCell=v=>{const s=String(v??'');return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
const sha=buffer=>createHash('sha256').update(buffer).digest('hex');
const validDate=v=>{if(!v)return true;if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const date=new Date(v+'T00:00:00.000Z');return !Number.isNaN(date.getTime())&&date.toISOString().slice(0,10)===v;};

function template(r) {
  requireUser(r,'maintenance.manage');
  const entity=String(r.url.searchParams.get('entity')||'VENDORS').toUpperCase();
  const templateOnly=TEMPLATE_ONLY[entity];
  const spec=SPECS[entity]||templateOnly;
  if(!spec) throw new UserError('Choose a supported register.');
  const profile=String(r.url.searchParams.get('profile')||'canonical');
  if(entity==='FLATS'&&!['canonical','india_register'].includes(profile)) throw new UserError('Choose a supported flat template profile.');
  const sample=templateOnly ? null : entity==='VENDORS'
    ? {name:'Demo Lift Services',category:'Lift AMC',contact_person:'Demo Contact',phone:'9000000001',email:'vendor@example.invalid',notes:'Sample only'}
    : entity==='ASSETS'
      ? {name:'Demo Fire Pump',category:'Fire safety',location:'Basement',installed_on:'',warranty_until:'',service_interval_months:'',vendor_name:'',notes:'Sample only'}
      : entity==='MEMBERS'
      ? {wing:'A',number:'101',name:'Demo Member',email:'member@example.invalid',phone:'9000000002',relation:'OWNER'}
      : {wing:'A',number:'101',floor:'1',carpet_sqft:'650',occupancy:'OWNER_OCCUPIED'};
  const flatIndiaHeaders=['building','flat_no','floor_no','carpet_area_sqft','occupancy_status'];
  const headers=templateOnly ? templateOnly.headers : entity==='FLATS'&&profile==='india_register'?flatIndiaHeaders:spec.headers;
  const values=templateOnly ? templateOnly.sample : entity==='FLATS'&&profile==='india_register'
    ? [sample.wing,sample.number,sample.floor,sample.carpet_sqft,sample.occupancy]
    : spec.headers.map(h=>sample[h]??'');
  const lines=[headers,values].map(a=>a.map(csvCell).join(',')).join('\r\n');
  const suffix=entity==='FLATS'&&profile==='india_register'?'-india-register':'';
  const filename=templateOnly ? templateOnly.filename : 'clearblock-'+entity.toLowerCase()+suffix+'-migration-template.csv';
  sendDownload(r.res,{buffer:Buffer.from('\uFEFF'+lines,'utf8'),contentType:'text/csv; charset=utf-8',filename});
}

function migrationPage(r) {
  requireUser(r,'maintenance.manage');
  const batches=many(r.c.db,`SELECT b.*,u.name AS operator FROM migration_batches b LEFT JOIN users u ON u.id=b.created_by ORDER BY b.id DESC LIMIT 30`);
  const stats={
    vendors:one(r.c.db,'SELECT COUNT(*) n FROM vendors').n,
    assets:one(r.c.db,'SELECT COUNT(*) n FROM assets').n,
    flats:one(r.c.db,'SELECT COUNT(*) n FROM flats').n,
    inactiveMembers:one(r.c.db,"SELECT COUNT(*) n FROM users WHERE role='MEMBER' AND active=0").n,
  };
  render(r,{title:'Historical data migration',body:html`
    <h1>ClearBlock Migration Centre · डेटा स्थलांतर</h1>
    <p class="muted">Bring your society records across with a guided, evidence-led process. Start with a template, run a dry preview, correct every flagged row, then review the batch before any authorised apply.</p>
    <section class="grid-cards">
      <article class="card"><strong>${stats.flats}</strong><span>Homes / सदनिका</span></article>
      <article class="card"><strong>${stats.vendors}</strong><span>Vendors / पुरवठादार</span></article>
      <article class="card"><strong>${stats.assets}</strong><span>Assets / मालमत्ता</span></article>
      <article class="card"><strong>${stats.inactiveMembers}</strong><span>Inactive member accounts awaiting verification</span></article>
      <article class="card"><strong>2 MB</strong><span>Maximum CSV batch</span></article>
    </section>
    <h2>1 · Prepare a register</h2>
    <p>Download the matching template. Save Excel files as CSV UTF-8. Do not upload bank credentials, Aadhaar, PAN or personal identity documents.</p>
    <p><a href="/admin/migration/template?entity=SOCIETY">Society / legal profile template</a> · <a href="/admin/migration/template?entity=FLATS">Flat template (ClearBlock)</a> · <a href="/admin/migration/template?entity=FLATS&amp;profile=india_register">Flat template (Indian register)</a> · <a href="/admin/migration/template?entity=MEMBERS">Member intake template</a> · <a href="/admin/migration/template?entity=VENDORS">Vendor template</a> · <a href="/admin/migration/template?entity=ASSETS">Asset template</a> · <a href="/admin/migration/template?entity=OPENING_BALANCES">Opening-balance review template</a> · <a href="/admin/bank-reconciliation/template">Bank statement CSV template</a></p>
    <p class="notice">Society profile and opening-balance files are preparation/review templates only; they are not accepted by the apply workflow. Opening balances require CA-reviewed account mapping, source evidence, reconciliation and explicit approval before any posting feature is enabled. Bank statements use the separate bank-reconciliation importer and never create receipts, vouchers or journals.</p>
    <h2>2 · Stage and validate</h2>
    <form method="post" action="/admin/migration/stage" enctype="multipart/form-data" class="form">
      <input type="hidden" name="_csrf" value="${r.csrf}">
      <label for="migration-entity">Register type</label>
      <select id="migration-entity" name="entity" required><option value="FLATS">Flats / सदनिका</option><option value="MEMBERS">Member accounts (inactive)</option><option value="VENDORS">Vendors</option><option value="ASSETS">Assets</option></select>
      <label for="flat-mapping-profile">Flat column profile (used for Flats)</label>
      <select id="flat-mapping-profile" name="flat_mapping_profile"><option value="canonical">ClearBlock template — exact headings</option><option value="india_register">Common Indian society register — explicit aliases</option></select>
      <p class="muted">The selected profile is shown in the preview. Unknown or duplicate mappings block staging; no source column is silently discarded.</p>
      <label for="migration-file">CSV UTF-8 file</label><input id="migration-file" name="csv" type="file" accept=".csv,text/csv" required>
      <button type="submit">Run dry-run preview</button>
    </form>
    <h2>3 · Batch control ledger</h2>
    ${table([{label:'Batch'},{label:'Register'},{label:'File'},{label:'Preview'},{label:'Status'},{label:'Operator'},{label:'Action'}],batches.map(b=>{
      const p=JSON.parse(b.preview_json);
      const warnings=Array.isArray(p.warnings)?p.warnings:[];
      const rec=p.reconciliation||null;
      const mappingSummary=p.headerProfile==='india_register'&&p.columnMapping
        ? ' · '+Object.entries(p.columnMapping).map(([source,target])=>source+' → '+target).join(', ')
        : p.headerProfile==='canonical'?' · ClearBlock canonical headings':'';
      const reconciliation=rec?`${rec.sourceRows} source · ${rec.acceptedRows} accepted · ${rec.duplicateRows} duplicates · ${rec.warningRows} warnings · ${rec.rejectedRows} rejected`:'Reconciliation summary unavailable';
      const applyBlocked=Boolean(p.applyBlocked||warnings.length);
      return [b.batch_ref,b.entity,b.filename,`${p.headerProfileLabel||''}${mappingSummary}${p.headerProfileLabel||mappingSummary?' · ':''}${reconciliation}${warnings.length?' · '+warnings.slice(0,3).map(w=>'row '+w.row+': '+w.message).join('; '):''}`,badge(b.status,b.status==='APPLIED'?'good':b.status==='PREVIEWED'?'warn':'muted'),b.operator||'—',b.status==='PREVIEWED'?html`<span>${warnings.length?html`<a href="/admin/migration/${b.id}/warnings">Download warning report</a> · `:''}${applyBlocked?html`<span class="muted">Resolve warnings and upload a corrected file</span>`:html`<form method="post" action="/admin/migration/${b.id}/apply"><input type="hidden" name="_csrf" value="${r.csrf}"><button class="small" type="submit">Apply batch</button></form>`}</span>`:b.status==='APPLIED'?html`<form method="post" action="/admin/migration/${b.id}/rollback"><input type="hidden" name="_csrf" value="${r.csrf}"><button class="small" type="submit">Safe rollback</button></form>`:'—'];
    }),{empty:'No migration batches yet.'})}
    <p class="notice">Member intake creates inactive MEMBER accounts only after matching an existing flat and validating contact uniqueness. No OTP, invitation or login access is enabled. An authorised officer must independently verify the person's identity and relationship before activation. A login or relation is not proof of legal title. This workflow does not import ownership, bills, receipts, deposits or money. Never upload Aadhaar, PAN, passwords or OTPs.</p>
    <p class="notice">Flat import creates only the physical flat master record. It does not verify legal ownership or set billing liability.</p>
  `});
}

function stage(r) {
  requireUser(r,'maintenance.manage');
  const entity=String(r.fields.entity||'').toUpperCase(),spec=SPECS[entity],file=r.files.csv;
  if(!spec) throw new UserError('Choose Flats, Members, Vendors or Assets.');
  if(!file?.data?.length) throw new UserError('Choose a CSV file.');
  if(file.data.length>MAX_BYTES) throw new HttpError(413,'CSV exceeds 2 MB.');
  const filename=String(file.filename||'register.csv').replace(/[\\/]/g,'').slice(0,100);
  if(!/\.csv$/i.test(filename)) throw new UserError('Save the spreadsheet as CSV UTF-8.');
  const source=file.data.toString('utf8').replace(/^\uFEFF/,'');
  if(source.includes('\u0000')) throw new UserError('File is not valid UTF-8 CSV.');
  let rows=[], headers=[], errors=[], candidates=[], flatWarnings=[];
  if(entity==='FLATS'){
    let flatPreview;
    try {
      const existingFlats=many(r.c.db,'SELECT wing,number FROM flats');
      flatPreview=previewFlatImport(source,existingFlats,{profileId:String(r.fields.flat_mapping_profile||'canonical')});
    } catch(error) {
      if(error instanceof ImportValidationError) throw new UserError(error.message);
      throw error;
    }
    if(flatPreview.errorCount){
      sendDownload(r.res,{buffer:Buffer.from(buildCorrectionReport(flatPreview.errors),'utf8'),contentType:'text/csv; charset=utf-8',filename:'clearblock-flat-corrections-'+new Date().toISOString().slice(0,10)+'.csv'});
      return;
    }
    if(!flatPreview.ready) throw new UserError('The CSV has no valid flat rows to stage. Add at least one flat record and run the preview again.');
    candidates=flatPreview.accepted.map(item=>({wing:item.wing,number:item.number,floor:item.floor,carpet_sqft:item.carpetSqft,occupancy:item.occupancy,_row:item.sourceRow}));
    flatWarnings=flatPreview.warnings;
  } else {
    rows=parseCsv(source);
    if(rows.length<2) throw new UserError('Include a header and at least one data row.');
  }
  if(entity!=='FLATS'){
  headers=rows[0].map(x=>x.trim().toLowerCase());
  if(new Set(headers).size!==headers.length || headers.some(h=>!spec.headers.includes(h))) throw new UserError('Headers are duplicated or unknown. Use the supplied template.');
  for(const required of spec.required) if(!headers.includes(required)) throw new UserError('Required column missing: '+required);
  for(let i=1;i<rows.length;i+=1){
    if(rows[i].length!==headers.length){errors.push('Row '+(i+1)+': column count mismatch.');continue;}
    const item=Object.fromEntries(headers.map((h,j)=>[h,String(rows[i][j]??'').trim()]));
    if(entity==='FLATS'){
      item.wing=text(item.wing,20).toUpperCase(); item.number=text(item.number,20).toUpperCase();
      item.floor=String(item.floor??'').trim(); item.carpet_sqft=String(item.carpet_sqft??'').trim();
      // Keep the composite identity unambiguous and prevent control characters or separators.
      const flatPart=/^[A-Z0-9][A-Z0-9._/-]{0,19}$/;
      if(!flatPart.test(item.wing))errors.push('Row '+(i+1)+': wing must start with a letter/number and use only letters, numbers, dot, underscore, slash or hyphen (max 20 characters).');
      if(!flatPart.test(item.number))errors.push('Row '+(i+1)+': flat number must start with a letter/number and use only letters, numbers, dot, underscore, slash or hyphen (max 20 characters).');
      if(item.floor && (!/^-?\d{1,3}$/.test(item.floor)||Number(item.floor)<-20||Number(item.floor)>200))errors.push('Row '+(i+1)+': floor must be a whole number between -20 and 200.');
      if(item.carpet_sqft && (!/^\d{1,6}(\.\d{1,2})?$/.test(item.carpet_sqft)||Number(item.carpet_sqft)<=0||Number(item.carpet_sqft)>100000))errors.push('Row '+(i+1)+': carpet area must be greater than 0 and no more than 100000 sq ft.');
      item.occupancy=(item.occupancy||'OWNER_OCCUPIED').toUpperCase();
      if(!['OWNER_OCCUPIED','RENTED','VACANT'].includes(item.occupancy))errors.push('Row '+(i+1)+': occupancy must be OWNER_OCCUPIED, RENTED or VACANT.');
    } else if(entity==='MEMBERS'){
      item.wing=text(item.wing,20).toUpperCase(); item.number=text(item.number,20).toUpperCase();
      item.name=text(item.name,120);
      item.email=normalizeIdentifier(item.email||'');
      item.phone=normalizeIdentifier(item.phone||'');
      item.relation=String(item.relation||'').toUpperCase();
      if(!/^[A-Z0-9][A-Z0-9._/-]{0,19}$/.test(item.wing)||!/^[A-Z0-9][A-Z0-9._/-]{0,19}$/.test(item.number))errors.push('Row '+(i+1)+': valid wing and flat number are required.');
      if(!item.name)errors.push('Row '+(i+1)+': member name is required.');
      if(!['OWNER','CO_OWNER','TENANT','FAMILY'].includes(item.relation))errors.push('Row '+(i+1)+': relation must be OWNER, CO_OWNER, TENANT or FAMILY.');
      if(!item.email&&!item.phone)errors.push('Row '+(i+1)+': provide an email or mobile number.');
      if(item.email&&!isValidIdentifier(item.email))errors.push('Row '+(i+1)+': invalid email.');
      if(item.phone&&!isValidIdentifier(item.phone))errors.push('Row '+(i+1)+': mobile must resolve to a valid 10-digit number.');
      if(!one(r.c.db,'SELECT id FROM flats WHERE wing=? COLLATE NOCASE AND number=? COLLATE NOCASE AND active=1',item.wing,item.number))errors.push('Row '+(i+1)+': flat does not exist or is inactive. Import/verify the flat first.');
    } else {
      item.name=text(item.name,120); item.category=text(item.category,80);
    }
    if(item.contact_person!==undefined)item.contact_person=text(item.contact_person,100);
    if(item.phone!==undefined)item.phone=text(item.phone,30);
    if(item.email!==undefined){item.email=text(item.email,254).toLowerCase();if(item.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.email))errors.push('Row '+(i+1)+': invalid email.');}
    if(item.notes!==undefined)item.notes=text(item.notes,1000);
    if(item.location!==undefined)item.location=text(item.location,120);
    if(item.vendor_name!==undefined)item.vendor_name=text(item.vendor_name,120);
    if(!['FLATS','MEMBERS'].includes(entity)&&(!item.name||!item.category))errors.push('Row '+(i+1)+': name and category required.');
    if(entity==='ASSETS'){
      for(const key of ['installed_on','warranty_until']) if(item[key]&&!validDate(item[key]))errors.push('Row '+(i+1)+': '+key+' must be YYYY-MM-DD.');
      if(item.service_interval_months && (!/^\d{1,3}$/.test(item.service_interval_months)||Number(item.service_interval_months)<1||Number(item.service_interval_months)>120))errors.push('Row '+(i+1)+': service interval must be 1–120 months.');
    }
    candidates.push({...item,_row:i+1});
  }
  if(errors.length){
    const issues=errors.map(message=>{const match=String(message).match(/^Row (\d+):\s*(.*)$/);return {row:match?Number(match[1]):'',code:'ROW_VALIDATION',message:match?match[2]:String(message)};});
    sendDownload(r.res,{buffer:Buffer.from(buildCorrectionReport(issues),'utf8'),contentType:'text/csv; charset=utf-8',filename:'clearblock-'+entity.toLowerCase()+'-corrections-'+new Date().toISOString().slice(0,10)+'.csv'});
    return;
  }
  }
  const seen=new Set(), seenContacts=new Set();
  const existing=new Set(entity==='FLATS'
    ? many(r.c.db,'SELECT wing,number FROM flats').map(x=>x.wing.toUpperCase()+'|'+x.number.toUpperCase())
    : entity==='MEMBERS' ? [] : many(r.c.db,entity==='VENDORS'?'SELECT name FROM vendors':'SELECT name FROM assets').map(x=>x.name.toLowerCase()));
  let duplicates=0;const clean=[];
  for(const item of candidates){
    const key=entity==='FLATS'?item.wing+'|'+item.number:entity==='MEMBERS'?item.wing+'|'+item.number+'|'+item.name.toLowerCase():item.name.toLowerCase();
    if(entity==='MEMBERS'){
      for(const contact of [item.email,item.phone].filter(Boolean)){
        if(seenContacts.has(contact)||one(r.c.db,'SELECT id FROM users WHERE email=? COLLATE NOCASE OR phone=?',contact,contact))
          throw new UserError('Dry run blocked: a contact is repeated in this file or already belongs to an account. Resolve identity conflicts manually; no accounts were staged.');
        seenContacts.add(contact);
      }
    }
    if(seen.has(key)||existing.has(key)){duplicates++;continue;}
    seen.add(key);clean.push(item);
  }
  if(entity==='ASSETS')for(const item of clean){if(item.vendor_name&&!one(r.c.db,'SELECT id FROM vendors WHERE name=? COLLATE NOCASE AND active=1',item.vendor_name))throw new UserError('Dry run blocked: vendor "'+item.vendor_name+'" is not in the active vendor register. Import vendors first.');}
  const reconciliation=buildMigrationReconciliation({sourceRows:candidates.length,acceptedRows:clean.length,duplicateRows:duplicates,rejectedRows:0,warningRows:new Set(flatWarnings.map(w=>w.row)).size});
  const preview={total:candidates.length,newRows:clean.length,duplicates,errors:0,warnings:flatWarnings,warningCount:flatWarnings.length,applyBlocked:flatWarnings.length>0,reconciliation,...(entity==='FLATS'?{headerProfile:flatPreview.headerProfile,headerProfileLabel:flatPreview.headerProfileLabel,columnMapping:flatPreview.columnMapping}: {})};
  const fingerprint=sha(file.data),batchRef='MIG-'+new Date().toISOString().slice(0,10).replace(/-/g,'')+'-'+randomBytes(3).toString('hex').toUpperCase();
  transaction(r.c.db,()=>{
    run(r.c.db,'INSERT INTO migration_batches (batch_ref,entity,filename,sha256,payload_json,preview_json,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)',
      batchRef,entity,filename,fingerprint,JSON.stringify(clean),JSON.stringify(preview),r.user.id,new Date().toISOString());
    appendAudit(r.c.db,{actorId:r.user.id,action:'MIGRATION_BATCH_STAGED',entity:'migration_batches',entityId:batchRef,payload:{register:entity,filename,sha256:fingerprint,...preview,reconciliation}});
  });
  flashRedirect(r,'/admin/migration','ok','Dry run reconciled: '+reconciliation.sourceRows+' source rows; '+reconciliation.acceptedRows+' accepted, '+reconciliation.duplicateRows+' duplicates, '+reconciliation.warningRows+' warning rows, '+reconciliation.rejectedRows+' rejected.'+(flatWarnings.length?' '+flatWarnings.length+' warning(s): '+flatWarnings.slice(0,3).map(w=>'row '+w.row+' '+w.message).join(' '):' Review the batch before applying.'));
}

function downloadWarnings(r) {
  requireUser(r,'maintenance.manage');
  const id=Number(r.params.id), batch=one(r.c.db,'SELECT batch_ref,preview_json FROM migration_batches WHERE id=?',id);
  if(!batch) throw new HttpError(404,'Migration batch not found.');
  const preview=JSON.parse(batch.preview_json);
  const warnings=Array.isArray(preview.warnings)?preview.warnings:[];
  if(!warnings.length) throw new UserError('This batch has no warning rows to download.');
  const safeRef=String(batch.batch_ref).replace(/[^A-Z0-9_-]/gi,'-');
  sendDownload(r.res,{buffer:Buffer.from(buildWarningReport(warnings),'utf8'),contentType:'text/csv; charset=utf-8',filename:'clearblock-'+safeRef.toLowerCase()+'-warnings.csv'});
}

function applyBatch(r) {
  requireUser(r,'maintenance.manage');
  const id=Number(r.params.id),db=r.c.db,b=one(db,'SELECT * FROM migration_batches WHERE id=?',id);
  if(!b)throw new HttpError(404,'Migration batch not found.');
  if(b.status!=='PREVIEWED')throw new UserError('Only a staged preview can be applied.');
  const items=JSON.parse(b.payload_json),ids=[];
  if(b.entity==='FLATS'){
    const blockers=flatImportApplyBlockers(items);
    if(blockers.length) throw new UserError('Apply blocked: '+blockers.slice(0,5).map(x=>'Row '+x.row+': '+x.message).join(' '));
  }
  transaction(db,()=>{
    for(const x of items){
      if(b.entity==='FLATS'){
        if(one(db,'SELECT id FROM flats WHERE wing=? COLLATE NOCASE AND number=? COLLATE NOCASE',x.wing,x.number))throw new UserError('Flat register changed after preview. Create a fresh dry run.');
        const res=run(db,'INSERT INTO flats (wing,number,floor,carpet_sqft,occupancy,active) VALUES (?,?,?,?,?,1)',
          x.wing,x.number,x.floor==null||x.floor===''?null:Number(x.floor),Number(x.carpet_sqft),x.occupancy);
        ids.push(res.lastId);
      }else if(b.entity==='MEMBERS'){
        const flat=one(db,'SELECT id FROM flats WHERE wing=? COLLATE NOCASE AND number=? COLLATE NOCASE AND active=1',x.wing,x.number);
        if(!flat)throw new UserError('Flat register changed after preview. Create a fresh dry run.');
        if(one(db,'SELECT id FROM users WHERE (email IS NOT NULL AND email=? COLLATE NOCASE) OR (phone IS NOT NULL AND phone=?)',x.email||'__none__',x.phone||'__none__'))throw new UserError('A contact was registered after preview. Resolve the identity conflict and create a fresh dry run.');
        const res=run(db,'INSERT INTO users (name,phone,email,role,relation,flat_id,active,created_at) VALUES (?,?,?,\'MEMBER\',?,?,0,?)',
          x.name,x.phone||null,x.email||null,x.relation,flat.id,new Date().toISOString());
        ids.push(res.lastId);
      }else if(b.entity==='VENDORS'){
        if(one(db,'SELECT id FROM vendors WHERE name=? COLLATE NOCASE',x.name))throw new UserError('Register changed after preview. Create a fresh dry run.');
        const res=run(db,'INSERT INTO vendors (name,category,contact_person,phone,email,notes,created_at) VALUES (?,?,?,?,?,?,?)',
          x.name,x.category,x.contact_person||null,x.phone||null,x.email||null,x.notes||null,new Date().toISOString()); ids.push(res.lastId);
      }else{
        const vendor=x.vendor_name?one(db,'SELECT id FROM vendors WHERE name=? COLLATE NOCASE AND active=1',x.vendor_name):null;
        if(x.vendor_name&&!vendor)throw new UserError('Vendor changed after preview. Create a fresh dry run.');
        if(one(db,'SELECT id FROM assets WHERE name=? COLLATE NOCASE',x.name))throw new UserError('Register changed after preview. Create a fresh dry run.');
        const res=run(db,'INSERT INTO assets (name,category,location,installed_on,warranty_until,service_interval_months,vendor_id,notes,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
          x.name,x.category,x.location||null,x.installed_on||null,x.warranty_until||null,x.service_interval_months?Number(x.service_interval_months):null,vendor?.id??null,x.notes||null,new Date().toISOString(),new Date().toISOString()); ids.push(res.lastId);
      }
    }
    run(db,"UPDATE migration_batches SET status='APPLIED',created_ids_json=?,applied_at=? WHERE id=?",JSON.stringify(ids),new Date().toISOString(),id);
    appendAudit(db,{actorId:r.user.id,action:'MIGRATION_BATCH_APPLIED',entity:'migration_batches',entityId:b.batch_ref,payload:{register:b.entity,inserted:ids.length,sha256:b.sha256}});
  });
  flashRedirect(r,'/admin/migration','ok',b.batch_ref+' applied: '+ids.length+' records created.');
}

function rollbackBatch(r) {
  requireUser(r,'maintenance.manage');
  const id=Number(r.params.id),db=r.c.db,b=one(db,'SELECT * FROM migration_batches WHERE id=?',id);
  if(!b)throw new HttpError(404,'Migration batch not found.');
  if(b.status!=='APPLIED')throw new UserError('Only an applied batch can be rolled back.');
  const ids=JSON.parse(b.created_ids_json);
  transaction(db,()=>{
    for(const recordId of [...ids].reverse()){
      if(b.entity==='FLATS'){
        const linkedSql = 'SELECT ' +
          '(SELECT COUNT(*) FROM flat_ownership WHERE flat_id=?) + ' +
          '(SELECT COUNT(*) FROM users WHERE flat_id=?) + ' +
          '(SELECT COUNT(*) FROM bills WHERE flat_id=?) + ' +
          '(SELECT COUNT(*) FROM payments WHERE flat_id=?) + ' +
          '(SELECT COUNT(*) FROM deposits WHERE flat_id=?) + ' +
          '(SELECT COUNT(*) FROM documents WHERE flat_id=?) + ' +
          '(SELECT COUNT(*) FROM member_requests WHERE flat_id=?) AS n';
        const linked=one(db,linkedSql,recordId,recordId,recordId,recordId,recordId,recordId,recordId).n;
        if(linked)throw new UserError('Rollback blocked: this flat now has linked member, ownership, financial or document history. Keep the record and correct it through the relevant register.');
        run(db,'DELETE FROM flats WHERE id=?',recordId);
      }else if(b.entity==='MEMBERS'){
        const linked=one(db,'SELECT '+
          '(SELECT COUNT(*) FROM sessions WHERE user_id=?) + '+
          '(SELECT COUNT(*) FROM documents WHERE uploaded_by=?) + '+
          '(SELECT COUNT(*) FROM flat_ownership WHERE created_by=? OR verified_by=?) + '+
          '(SELECT COUNT(*) FROM member_requests WHERE user_id=?) AS n',
          recordId,recordId,recordId,recordId,recordId).n;
        const account=one(db,'SELECT active,last_login_at FROM users WHERE id=? AND role=\'MEMBER\'',recordId);
        if(!account||account.active!==0||account.last_login_at||linked)throw new UserError('Rollback blocked: this member account has been activated or has linked activity. Deactivate/manage it through the member administration workflow; do not erase its history.');
        run(db,'DELETE FROM users WHERE id=?',recordId);
      }else if(b.entity==='ASSETS'){
        if(one(db,'SELECT id FROM work_orders WHERE asset_id=?',recordId))throw new UserError('Rollback blocked: an imported asset has linked work-order history. Use a corrective status instead.');
        run(db,'DELETE FROM assets WHERE id=?',recordId);
      }else{
        if(one(db,'SELECT id FROM procurement_quotes WHERE vendor_id=? UNION SELECT id FROM assets WHERE vendor_id=? LIMIT 1',recordId,recordId))throw new UserError('Rollback blocked: an imported vendor has linked procurement or asset history.');
        run(db,'DELETE FROM vendors WHERE id=?',recordId);
      }
    }
    run(db,"UPDATE migration_batches SET status='ROLLED_BACK',rolled_back_at=? WHERE id=?",new Date().toISOString(),id);
    appendAudit(db,{actorId:r.user.id,action:'MIGRATION_BATCH_ROLLED_BACK',entity:'migration_batches',entityId:b.batch_ref,payload:{register:b.entity,deleted:ids.length}});
  });
  flashRedirect(r,'/admin/migration','ok',b.batch_ref+' safely rolled back.');
}

export function migrationRoutes(router) {
  router.get('/admin/migration',migrationPage)
    .get('/admin/migration/template',template)
    .get('/admin/migration/:id/warnings',downloadWarnings)
    .post('/admin/migration/stage',stage,{back:'/admin/migration'})
    .post('/admin/migration/:id/apply',applyBatch,{back:'/admin/migration'})
    .post('/admin/migration/:id/rollback',rollbackBatch,{back:'/admin/migration'});
}
