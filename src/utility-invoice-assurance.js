import { appendAudit } from './audit.js';
import { can } from './auth.js';
import { istDate } from './dates.js';
import { many, one, run, transaction } from './db.js';
import { badge, field, fmtDate, form, html, table } from './html.js';
import { flashRedirect, idParam, optionalDate, render, requireUser, text, UserError } from './pages/common.js';

function quantity(raw){
 const s=String(raw??'').trim();
 if(!/^\\d{1,9}(\\.\\d{1,3})?$/.test(s)) throw new UserError('Enter a positive billed quantity with up to 3 decimal places.');
 const n=Math.round(Number(s)*1000);
 if(!Number.isSafeInteger(n)||n<=0) throw new UserError('Billed quantity must be greater than zero.');
 return n;
}
function displayQty(n,unit){return (n/1000).toLocaleString('en-IN',{maximumFractionDigits:3})+' '+unit;}

export function utilityInvoiceSnapshot(db){
 const rows=many(db,`SELECT l.*,v.voucher_no,v.vendor_name,v.invoice_no,v.expense_category,v.gross_paise,
   m.meter_code,m.location,u.name AS creator,ver.name AS verifier
   FROM utility_invoice_lines l JOIN vouchers v ON v.id=l.voucher_id
   LEFT JOIN utility_meters m ON m.id=l.meter_id
   LEFT JOIN users u ON u.id=l.created_by
   LEFT JOIN users ver ON ver.id=l.verified_by
   ORDER BY l.service_to DESC,l.id DESC`);
 const comparisons=rows.filter(x=>x.status==='VERIFIED').map(line=>{
  let actual=null,comparison='NO_COMPARABLE_SOURCE',detail='';
  if(line.meter_id){
   const start=one(db,"SELECT quantity_milli FROM utility_records WHERE meter_id=? AND record_type='METER_READING' AND record_on=? AND status='VALID' ORDER BY id DESC LIMIT 1",line.meter_id,line.service_from);
   const end=one(db,"SELECT quantity_milli FROM utility_records WHERE meter_id=? AND record_type='METER_READING' AND record_on=? AND status='VALID' ORDER BY id DESC LIMIT 1",line.meter_id,line.service_to);
   if(!start||!end){comparison='MISSING_BOUNDARY_READINGS';detail='Exact valid meter readings are not recorded on both invoice-period boundary dates.';}
   else if(end.quantity_milli<start.quantity_milli){comparison='METER_RESET_REVIEW';detail='The ending cumulative reading is lower than the starting reading; verify meter reset or replacement evidence.';}
   else {actual=end.quantity_milli-start.quantity_milli;comparison=actual===line.billed_quantity_milli?'MATCH':'QUANTITY_VARIANCE';detail='Exact boundary-reading difference compared with the verified billed quantity.';}
  }else{
   const delivery=one(db,`SELECT COUNT(*) AS n,COALESCE(SUM(quantity_milli),0) AS total
    FROM utility_records WHERE voucher_id=? AND record_type='TANKER_DELIVERY' AND status='VALID'
      AND record_on>=? AND record_on<=?`,line.voucher_id,line.service_from,line.service_to);
   if(!delivery.n){comparison='NO_LINKED_DELIVERIES';detail='No valid tanker deliveries linked to this voucher fall within the invoice service period.';}
   else {actual=delivery.total;comparison=actual===line.billed_quantity_milli?'MATCH':'QUANTITY_VARIANCE';detail='Sum of valid tanker deliveries linked to this voucher within the invoice service period.';}
  }
  return {...line,actual_quantity_milli:actual,comparison,comparison_detail:detail};
 });
 return {rows,pending:rows.filter(x=>x.status==='PENDING'),comparisons,
  verifiedCount:comparisons.length,matchCount:comparisons.filter(x=>x.comparison==='MATCH').length,
  varianceCount:comparisons.filter(x=>x.comparison==='QUANTITY_VARIANCE').length,
  reviewCount:comparisons.filter(x=>!['MATCH','QUANTITY_VARIANCE'].includes(x.comparison)).length};
}

function page(r){
 requireUser(r,'admin.view');
 const db=r.c.db,s=utilityInvoiceSnapshot(db),canCreate=can(r.user,'maintenance.manage'),canVerify=can(r.user,'utility.invoice.verify'),today=istDate();
 const vouchers=many(db,"SELECT id,voucher_no,vendor_name,invoice_no,expense_category FROM vouchers WHERE status='APPROVED' AND expense_category IN ('WATER','ELECTRICITY') ORDER BY paid_on DESC,id DESC LIMIT 200");
 const meters=many(db,"SELECT id,meter_code,utility_type,unit,location FROM utility_meters WHERE status='ACTIVE' ORDER BY utility_type,meter_code");
 const unitOptions=[{value:'KL',label:'KL · tanker delivery'},{value:'M3',label:'m³ · water meter'},{value:'KWH',label:'kWh · electricity meter'}];
 render(r,{title:'Utility invoice measurement assurance',body:html`
 <header class="page-head"><div><p class="eyebrow">EVIDENCE-LED INVOICE ASSURANCE</p><h1>Utility invoice measurement assurance</h1>
 <p class="muted">Capture the billed quantity and service period printed on an approved utility invoice. A second authorised officer verifies the entry before any comparison is shown.</p></div>
 <a class="button secondary" href="/admin/utility-reconciliation">Resource-to-cost cockpit</a></header>
 <section class="grid-cards">
  ${badge('Maker-checker control','info')}
  ${badge('No automatic accounting','muted')}
  ${badge('Exact-period comparison only','good')}
 </section>
 <section class="panel"><h2>Measurement assurance overview</h2>
  ${table([{label:'Verified invoice lines'},{label:'Exact matches'},{label:'Quantity differences'},{label:'Evidence needs review'}],
   [[String(s.verifiedCount),String(s.matchCount),String(s.varianceCount),String(s.reviewCount)]])}
 </section>
 ${canCreate?html`
 <section class="panel"><h2>Capture invoice quantity</h2>
 <p class="muted">Use the invoice's printed service period and billed quantity. Link an active meter for metered supply. For tanker invoices, leave meter blank and use KL. The entry remains pending until a different authorised officer verifies it.</p>
 ${form({action:'/admin/utility-invoice-lines',csrf:r.csrf,submit:'Submit for independent verification',body:html`
  ${field({label:'Approved utility voucher',name:'voucher_id',type:'select',required:true,options:[{value:'',label:'Choose approved WATER / ELECTRICITY voucher'},...vouchers.map(v=>({value:v.id,label:v.voucher_no+' · '+v.expense_category+' · '+v.vendor_name+' · '+(v.invoice_no||'No invoice no.')}))]})}
  ${field({label:'Meter (leave blank for tanker invoice)',name:'meter_id',type:'select',options:[{value:'',label:'Tanker supply / no meter'},...meters.map(m=>({value:m.id,label:m.meter_code+' · '+m.utility_type+' · '+m.location}))]})}
  ${field({label:'Service period from',name:'service_from',type:'date',required:true,value:today})}
  ${field({label:'Service period through',name:'service_to',type:'date',required:true,value:today})}
  ${field({label:'Billed quantity',name:'billed_quantity',required:true,placeholder:'e.g. 18.500'})}
  ${field({label:'Unit',name:'unit',type:'select',required:true,options:unitOptions})}
  ${field({label:'Invoice line / supply reference',name:'line_reference',required:true,placeholder:'e.g. WATER-SUPPLY-01'})}
  ${field({label:'Invoice / bill evidence reference',name:'evidence_reference',required:true,placeholder:'Document vault ID or invoice scan reference'})}
  ${field({label:'Notes',name:'note',type:'textarea'})}
 `})}
 </section>`:''}
 <section class="panel"><h2>Pending independent verification</h2>
 <p class="muted">The creator cannot verify their own entry. Verification records the officer, timestamp and review note.</p>
 ${table([{label:'Voucher / supplier'},{label:'Service period'},{label:'Billed quantity'},{label:'Meter / line'},{label:'Evidence'},{label:'Maker'},{label:'Decision'}],
 s.pending.map(x=>[x.voucher_no+' · '+x.vendor_name,fmtDate(x.service_from)+' → '+fmtDate(x.service_to),displayQty(x.billed_quantity_milli,x.unit),x.meter_code||'Tanker · '+x.line_reference,x.evidence_reference,x.creator||'—',
 canVerify&&x.created_by!==r.user.id?form({action:'/admin/utility-invoice-lines/'+x.id+'/decision',csrf:r.csrf,submit:'Review entry',body:html`
  ${field({label:'Decision',name:'decision',type:'select',required:true,options:[{value:'VERIFY',label:'Verify'},{value:'REJECT',label:'Reject'}]})}
  ${field({label:'Review note',name:'review_note',required:true,placeholder:'Record what was checked against the original invoice'})}
 `}):badge(x.created_by===r.user.id?'Maker cannot verify':'Read only','muted')]),{empty:'No invoice measurement entries are awaiting verification.'})}
 </section>
 <section class="panel"><h2>Verified invoice measurements & source comparison</h2>
 <p class="muted">Metered supply is compared only when valid readings exist on both exact service-period boundary dates. Tanker supply is compared with valid deliveries linked to the same voucher within the recorded service period. No interpolation or estimated usage is used.</p>
 ${table([{label:'Voucher / line'},{label:'Period'},{label:'Billed'},{label:'Recorded quantity'},{label:'Result'},{label:'Verification'}],
 s.comparisons.map(x=>[x.voucher_no+' · '+x.line_reference,fmtDate(x.service_from)+' → '+fmtDate(x.service_to),displayQty(x.billed_quantity_milli,x.unit),x.actual_quantity_milli===null?'Not comparable':displayQty(x.actual_quantity_milli,x.unit),badge(x.comparison,x.comparison==='MATCH'?'good':x.comparison==='QUANTITY_VARIANCE'?'warn':'muted')+' '+x.comparison_detail,x.verifier||'—']),{empty:'No verified invoice measurements yet.'})}
 </section>
 <p class="notice">A quantity difference is a reconciliation prompt, not proof of overbilling, leakage, wastage or misconduct. Meter multipliers, CT/PT ratios, meter accuracy, tariff slabs, taxes and contract terms are not inferred. Source invoices, challans, meter evidence and professional review remain authoritative.</p>
 `});
}

function createLine(r){
 requireUser(r,'maintenance.manage');
 const voucherId=idParam(r.fields.voucher_id),voucher=one(r.c.db,"SELECT * FROM vouchers WHERE id=? AND status='APPROVED' AND expense_category IN ('WATER','ELECTRICITY')",voucherId);
 if(!voucher) throw new UserError('Choose an approved WATER or ELECTRICITY voucher.');
 const from=optionalDate(r.fields.service_from,'Service period start'),through=optionalDate(r.fields.service_to,'Service period end');
 if(!from||!through||from>through||through>istDate()) throw new UserError('Enter a valid completed service period.');
 const qty=quantity(r.fields.billed_quantity),unit=text(r.fields.unit,10),reference=text(r.fields.line_reference,100),evidence=text(r.fields.evidence_reference,180),note=text(r.fields.note,1000);
 if(!reference||!evidence) throw new UserError('Enter an invoice line reference and source evidence reference.');
 const meterRaw=String(r.fields.meter_id??'').trim(),meterId=meterRaw?idParam(meterRaw):null;
 let meter=null;
 if(meterId){
  meter=one(r.c.db,"SELECT * FROM utility_meters WHERE id=? AND status='ACTIVE'",meterId);
  if(!meter||meter.utility_type!==voucher.expense_category||meter.unit!==unit) throw new UserError('The selected active meter and unit must match the voucher utility category.');
 }else if(voucher.expense_category!=='WATER'||unit!=='KL'){
  throw new UserError('Tanker invoice quantities must be WATER in KL. Metered utility invoices require a matching active meter and unit.');
 }
 if(!['KL','M3','KWH'].includes(unit)) throw new UserError('Choose KL, m³ or kWh.');
 if(one(r.c.db,'SELECT id FROM utility_invoice_lines WHERE voucher_id=? AND line_reference=?',voucherId,reference)) throw new UserError('This invoice line reference is already registered for the voucher.');
 if(meterId&&one(r.c.db,'SELECT id FROM utility_invoice_lines WHERE voucher_id=? AND meter_id=?',voucherId,meterId)) throw new UserError('An invoice measurement for this voucher and meter is already registered.');
 if(!meterId&&one(r.c.db,'SELECT id FROM utility_invoice_lines WHERE voucher_id=? AND meter_id IS NULL',voucherId)) throw new UserError('A tanker measurement for this voucher is already registered.');
 transaction(r.c.db,()=>{
  const saved=run(r.c.db,`INSERT INTO utility_invoice_lines(voucher_id,utility_type,service_from,service_to,meter_id,billed_quantity_milli,unit,line_reference,evidence_reference,note,status,created_by,created_at)
   VALUES(?,?,?,?,?,?,?,?,?,?,'PENDING',?,?)`,voucherId,voucher.expense_category,from,through,meterId,qty,unit,reference,evidence,note||null,r.user.id,new Date().toISOString());
  appendAudit(r.c.db,{actorId:r.user.id,action:'UTILITY_INVOICE_LINE_SUBMITTED',entity:'utility_invoice_lines',entityId:saved.lastId,payload:{voucherId,utilityType:voucher.expense_category,serviceFrom:from,serviceTo:through,meterId,billedQuantityMilli:qty,unit,lineReference:reference}});
 });
 flashRedirect(r,'/admin/utility-invoice-assurance','ok','Invoice measurement submitted for independent verification.');
}

function decideLine(r){
 requireUser(r,'utility.invoice.verify');
 const id=idParam(r.params.id),decision=text(r.fields.decision,10),note=text(r.fields.review_note,1000);
 const line=one(r.c.db,'SELECT * FROM utility_invoice_lines WHERE id=?',id);
 if(!line||line.status!=='PENDING') throw new UserError('This invoice measurement is no longer awaiting review.');
 if(line.created_by===r.user.id) throw new UserError('The person who submitted this measurement cannot verify it.');
 if(!['VERIFY','REJECT'].includes(decision)||!note) throw new UserError('Choose Verify or Reject and record a review note.');
 transaction(r.c.db,()=>{
  run(r.c.db,`UPDATE utility_invoice_lines SET status=?,verified_by=?,verified_at=?,review_note=? WHERE id=? AND status='PENDING'`,decision==='VERIFY'?'VERIFIED':'REJECTED',r.user.id,new Date().toISOString(),note,id);
  appendAudit(r.c.db,{actorId:r.user.id,action:decision==='VERIFY'?'UTILITY_INVOICE_LINE_VERIFIED':'UTILITY_INVOICE_LINE_REJECTED',entity:'utility_invoice_lines',entityId:id,payload:{voucherId:line.voucher_id,lineReference:line.line_reference,reviewNote:note}});
 });
 flashRedirect(r,'/admin/utility-invoice-assurance','ok',decision==='VERIFY'?'Invoice measurement verified.':'Invoice measurement rejected.');
}

export function utilityInvoiceRoutes(router){
 router.get('/admin/utility-invoice-assurance',page)
  .post('/admin/utility-invoice-lines',createLine,{back:'/admin/utility-invoice-assurance'})
  .post('/admin/utility-invoice-lines/:id/decision',decideLine,{back:'/admin/utility-invoice-assurance'});
}
