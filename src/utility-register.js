import { appendAudit } from './audit.js';
import { can } from './auth.js';
import { istDate } from './dates.js';
import { many, one, run, transaction } from './db.js';
import { badge, card, field, fmtDate, form, html, table } from './html.js';
import { flashRedirect, idParam, optionalDate, render, requireUser, text, UserError } from './pages/common.js';

const UNIT={WATER:'M3',ELECTRICITY:'KWH'};
function qty(raw){
 const s=String(raw??'').trim();
 if(!/^\d{1,9}(\.\d{1,3})?$/.test(s)) throw new UserError('Enter a positive quantity with up to 3 decimal places.');
 const n=Math.round(Number(s)*1000);
 if(!Number.isSafeInteger(n)||n<=0) throw new UserError('Quantity must be greater than zero.');
 return n;
}
function showQty(n,u){return (n/1000).toLocaleString('en-IN',{maximumFractionDigits:3})+' '+u;}

export function utilityRegisterSnapshot(db,today=istDate()){
 const meters=many(db,`SELECT m.*,(SELECT COUNT(*) FROM utility_records r WHERE r.meter_id=m.id AND r.status='VALID') AS reading_count,
 (SELECT MAX(r.record_on) FROM utility_records r WHERE r.meter_id=m.id AND r.status='VALID') AS latest_on
 FROM utility_meters m ORDER BY m.status DESC,m.utility_type,m.meter_code`);
 // The visible register is intentionally capped for speed; all-time calculations use uncapped source queries.
 const records=many(db,`SELECT r.*,m.meter_code,m.location,v.name AS vendor_name,u.name AS recorder,vo.voucher_no
 FROM utility_records r LEFT JOIN utility_meters m ON m.id=r.meter_id LEFT JOIN vendors v ON v.id=r.vendor_id
 LEFT JOIN users u ON u.id=r.recorded_by LEFT JOIN vouchers vo ON vo.id=r.voucher_id
 ORDER BY r.record_on DESC,r.id DESC LIMIT 250`);
 const counts=one(db,`SELECT COUNT(*) AS valid_count,
  SUM(CASE WHEN record_type='METER_READING' THEN 1 ELSE 0 END) AS reading_count,
  SUM(CASE WHEN record_type='TANKER_DELIVERY' THEN 1 ELSE 0 END) AS delivery_count
  FROM utility_records WHERE status='VALID'`);
 const readings=many(db,`SELECT meter_id,record_on,quantity_milli,unit FROM utility_records
  WHERE record_type='METER_READING' AND status='VALID' ORDER BY meter_id,record_on,id`);
 const meterDeltas=[];
 for(const meter of meters){
  const series=readings.filter(x=>x.meter_id===meter.id);
  for(let i=1;i<series.length;i++){
   const p=series[i-1],c=series[i];
   meterDeltas.push({meterCode:meter.meter_code,location:meter.location,from:p.record_on,to:c.record_on,
    quantity_milli:c.quantity_milli>=p.quantity_milli?c.quantity_milli-p.quantity_milli:null,
    unit:c.unit,days:Math.max(1,Math.round((Date.parse(c.record_on+'T00:00:00Z')-Date.parse(p.record_on+'T00:00:00Z'))/86400000)),
    reset:c.quantity_milli<p.quantity_milli});
  }
 }
 const latestDelta=meterDeltas.sort((a,b)=>b.to.localeCompare(a.to));
 const from=new Date(Date.parse(today+'T00:00:00Z')-30*86400000).toISOString().slice(0,10);
 const tanker30=one(db,`SELECT COALESCE(SUM(quantity_milli),0) AS total FROM utility_records
  WHERE record_type='TANKER_DELIVERY' AND status='VALID' AND record_on>=? AND record_on<=?`,from,today)?.total||0;
 const voidCount=one(db,"SELECT COUNT(*) AS n FROM utility_records WHERE status='VOID'")?.n||0;
 const monthAnchor=new Date(today+'T00:00:00Z');monthAnchor.setUTCDate(1);
 const tankerByMonth=many(db,`SELECT substr(record_on,1,7) AS period,COALESCE(SUM(quantity_milli),0) AS total_milli,COUNT(*) AS deliveries
  FROM utility_records WHERE record_type='TANKER_DELIVERY' AND status='VALID'
  AND record_on>=? AND record_on<=? GROUP BY substr(record_on,1,7) ORDER BY period`,
  new Date(Date.UTC(monthAnchor.getUTCFullYear(),monthAnchor.getUTCMonth()-2,1)).toISOString().slice(0,10),today);
 return {meters,records,validCount:counts?.valid_count||0,readingCount:counts?.reading_count||0,
  deliveryCount:counts?.delivery_count||0,tanker30,meterDeltas,latestDelta,voidCount,tankerByMonth};
}

function page(r){
 requireUser(r,'admin.view');
 const db=r.c.db,s=utilityRegisterSnapshot(db),editable=can(r.user,'maintenance.manage'),today=istDate();
 const tankerMaximum=Math.max(1,...s.tankerByMonth.map(item=>item.total_milli));
 const vendors=many(db,'SELECT id,name FROM vendors WHERE active=1 ORDER BY name');
 const vouchers=many(db,"SELECT id,voucher_no,vendor_name FROM vouchers WHERE status='APPROVED' ORDER BY paid_on DESC LIMIT 100");
 const meters=s.meters.filter(m=>m.status==='ACTIVE');
 render(r,{title:'Utility readings & deliveries',body:html`
 <header class="page-head"><div><p class="eyebrow">RESOURCE EVIDENCE REGISTER</p><h1>Utility readings & deliveries</h1>
 <p class="muted">Record tanker receipts and actual meter readings with source references and accountability.</p></div>
 <a class="button secondary" href="/admin/utility-cost-intelligence">Cost intelligence</a></header>
 <section class="grid-cards">
 ${card('Active meters',String(meters.length),'Registered meter points')}
 ${card('Valid records',String(s.validCount),'Readings and delivery receipts')}
 ${card('Tanker volume · 30 days',showQty(s.tanker30,'KL'),'Recorded deliveries only')}
 ${card('Reading intervals',String(s.meterDeltas.length),'Sequential readings only')}
 </section>
 <section class="panel cb-chart-panel"><div class="cb-chart-heading"><div><p class="eyebrow">WATER SUPPLY · MONTHLY TREND</p><h2>Tanker volume received</h2><p class="muted">Valid delivery dockets grouped by their recorded delivery month.</p></div></div>
 <div class="cb-utility-chart" role="img" aria-label="Monthly tanker volume in kilolitres">
  ${s.tankerByMonth.length?s.tankerByMonth.map(item=>html`<div class="cb-utility-month"><div class="cb-utility-bar-wrap"><i class="cb-utility-bar" style="height:${Math.max(3,Math.min(100,item.total_milli/tankerMaximum*100))}%"></i></div><strong>${showQty(item.total_milli,'KL')}</strong><span>${item.period}</span><small>${item.deliveries} deliveries</small></div>`):html`<p class="muted">No valid tanker deliveries are recorded for the last three months.</p>`}
 </div><p class="cb-chart-footnote">Volume is based on recorded delivery quantities, not verified water consumption or tank-level measurements.</p></section>
 <section class="panel"><h2>Meter register</h2><p class="muted">Register each physical meter once. A replacement meter should receive a new code. Readings are cumulative meter-display values.</p>
 ${table([{label:'Meter code'},{label:'Resource'},{label:'Location'},{label:'Serial'},{label:'Readings'},{label:'Latest'},{label:'Status'}],
 s.meters.map(m=>[m.meter_code,m.utility_type,m.location,m.serial_number||'—',String(m.reading_count),m.latest_on?fmtDate(m.latest_on):'No reading',badge(m.status,m.status==='ACTIVE'?'good':'muted')]),{empty:'No meters registered.'})}
 </section>
 <section class="panel"><h2>Calculated usage between readings</h2><p class="muted">Difference between consecutive valid readings for the same meter. A decrease is flagged for review, never treated as negative consumption.</p>
 ${table([{label:'Meter / location'},{label:'Interval'},{label:'Usage'},{label:'Review'}],s.latestDelta.slice(0,15).map(x=>[x.meterCode+' · '+x.location,fmtDate(x.from)+' → '+fmtDate(x.to),x.reset?badge('Possible reset','warn'):showQty(x.quantity_milli,x.unit),x.reset?'Check meter rollover / replacement':'Recorded interval']),{empty:'Record two readings for the same meter to calculate usage.'})}
 </section>
 ${editable?html`
 <section class="panel"><h2>Register a meter</h2>
 ${form({action:'/admin/utility-register/meters',csrf:r.csrf,submit:'Register meter',body:html`
 ${field({label:'Unique meter code',name:'meter_code',required:true,placeholder:'WTR-MAIN-01'})}
 ${field({label:'Resource',name:'utility_type',type:'select',required:true,options:[{value:'WATER',label:'Water meter'},{value:'ELECTRICITY',label:'Electricity meter'}]})}
 ${field({label:'Location / area served',name:'location',required:true})}
 ${field({label:'Serial number',name:'serial_number'})}
 ${field({label:'Installed on',name:'installed_on',type:'date'})}
 ${field({label:'Evidence reference',name:'evidence_reference',required:true,placeholder:'Meter photo / commissioning document ID'})}
 ${field({label:'Notes',name:'notes',type:'textarea'})}`})}
 </section>
 <section class="panel"><h2>Record a delivery or meter reading</h2><p class="muted">Tanker quantity is entered in KL. Meter quantity is the cumulative display value in m³ or kWh. Link a supplier and approved voucher where known.</p>
 ${form({action:'/admin/utility-register/records',csrf:r.csrf,submit:'Save evidence record',body:html`
 ${field({label:'Record type',name:'record_type',type:'select',required:true,options:[{value:'TANKER_DELIVERY',label:'Water tanker delivery (KL)'},{value:'METER_READING',label:'Cumulative meter reading'}]})}
 ${field({label:'Meter (for meter reading)',name:'meter_id',type:'select',options:[{value:'',label:'Choose meter'},...meters.map(m=>({value:m.id,label:m.meter_code+' · '+m.utility_type+' · '+m.location}))]})}
 ${field({label:'Date',name:'record_on',type:'date',required:true,value:today})}
 ${field({label:'Quantity (up to 3 decimals)',name:'quantity',required:true,placeholder:'e.g. 12.500'})}
 ${field({label:'Unique docket / reading reference',name:'record_reference',required:true})}
 ${field({label:'Supplier (optional)',name:'vendor_id',type:'select',options:[{value:'',label:'Not linked'},...vendors.map(v=>({value:v.id,label:v.name}))]})}
 ${field({label:'Approved voucher (optional)',name:'voucher_id',type:'select',options:[{value:'',label:'Not linked'},...vouchers.map(v=>({value:v.id,label:v.voucher_no+' · '+v.vendor_name}))]})}
 ${field({label:'Evidence reference (mandatory)',name:'evidence_reference',required:true,placeholder:'Challan / meter photo / document ID'})}
 ${field({label:'Notes',name:'note',type:'textarea'})}`})}
 </section>`:''}
 <section class="panel"><h2>Recent evidence records</h2>
 ${table([{label:'Date'},{label:'Record'},{label:'Meter / supplier'},{label:'Quantity'},{label:'Reference'},{label:'Evidence'},{label:'Voucher'},{label:'Status'},{label:'Recorder'}],
 s.records.map(x=>[fmtDate(x.record_on),x.record_type==='TANKER_DELIVERY'?'Water tanker':'Meter · '+x.utility_type,x.meter_code||x.vendor_name||'—',showQty(x.quantity_milli,x.unit),x.record_reference,x.evidence_reference,x.voucher_no||'—',badge(x.status,x.status==='VALID'?'good':'muted'),x.recorder||'—']),{empty:'No utility evidence recorded.'})}
 </section>
 <p class="notice">Append-only register. Meter decreases need review for reset/rollover. Meter multipliers, CT/PT ratios, tariff slabs, occupancy and leakage are not inferred. A calculated difference is not proof of leakage or wastage. Public demo contains no actual readings.</p>
 `});
}

function createMeter(r){
 requireUser(r,'maintenance.manage');
 const code=text(r.fields.meter_code,40).toUpperCase(),type=text(r.fields.utility_type,20),location=text(r.fields.location,120);
 const serial=text(r.fields.serial_number,80),installed=optionalDate(r.fields.installed_on,'Installation date');
 const evidence=text(r.fields.evidence_reference,180),notes=text(r.fields.notes,1000);
 if(!/^[A-Z0-9][A-Z0-9._/-]{1,39}$/.test(code)||!['WATER','ELECTRICITY'].includes(type)||!location||!evidence) throw new UserError('Enter a unique meter code, resource, location and evidence reference.');
 if(installed&&installed>istDate()) throw new UserError('Installation date cannot be in the future.');
 transaction(r.c.db,()=>{
  const saved=run(r.c.db,`INSERT INTO utility_meters(meter_code,utility_type,unit,location,serial_number,installed_on,evidence_reference,notes,created_by,created_at)
   VALUES(?,?,?,?,?,?,?,?,?,?)`,code,type,UNIT[type],location,serial||null,installed,evidence,notes||null,r.user.id,new Date().toISOString());
  appendAudit(r.c.db,{actorId:r.user.id,action:'UTILITY_METER_REGISTERED',entity:'utility_meters',entityId:saved.lastId,payload:{meterCode:code,utilityType:type,unit:UNIT[type]}});
 });
 flashRedirect(r,'/admin/utility-register','ok','Meter registered.');
}

function createRecord(r){
 requireUser(r,'maintenance.manage');
 const type=text(r.fields.record_type,30),date=optionalDate(r.fields.record_on,'Record date');
 const reference=text(r.fields.record_reference,100),evidence=text(r.fields.evidence_reference,180),note=text(r.fields.note,1000);
 if(!['TANKER_DELIVERY','METER_READING'].includes(type)||!date||!reference||!evidence) throw new UserError('Choose a record type, date, unique reference and evidence reference.');
 if(date>istDate()) throw new UserError('Record date cannot be in the future.');
 const quantity=qty(r.fields.quantity),vendorRaw=String(r.fields.vendor_id??'').trim(),voucherRaw=String(r.fields.voucher_id??'').trim();
 const vendorId=vendorRaw?idParam(vendorRaw):null,voucherId=voucherRaw?idParam(voucherRaw):null;
 if(voucherId&&!one(r.c.db,"SELECT id FROM vouchers WHERE id=? AND status='APPROVED'",voucherId)) throw new UserError('Choose an approved voucher or leave it blank.');
 let meter=null,resource='WATER',unit='KL';
 if(type==='METER_READING'){
  meter=one(r.c.db,"SELECT * FROM utility_meters WHERE id=? AND status='ACTIVE'",idParam(r.fields.meter_id));
  if(!meter) throw new UserError('Choose an active registered meter.');
  resource=meter.utility_type;unit=meter.unit;
  const prev=one(r.c.db,"SELECT quantity_milli,record_on FROM utility_records WHERE meter_id=? AND record_type='METER_READING' AND status='VALID' ORDER BY record_on DESC,id DESC LIMIT 1",meter.id);
  if(prev&&date<=prev.record_on) throw new UserError('Enter a date later than the latest valid reading. For a replacement meter, register a new meter code.');
  if(prev&&quantity<prev.quantity_milli) throw new UserError('Reading is lower than the previous reading. Check the entry or register a replacement meter with its changeover evidence.');
 }
 if(vendorId&&!one(r.c.db,'SELECT id FROM vendors WHERE id=? AND active=1',vendorId)) throw new UserError('Choose an active supplier.');
 if(one(r.c.db,'SELECT id FROM utility_records WHERE record_reference=?',reference)) throw new UserError('Reference already exists. Review the earlier record to avoid duplication.');
 transaction(r.c.db,()=>{
  const saved=run(r.c.db,`INSERT INTO utility_records(record_type,utility_type,meter_id,record_on,quantity_milli,unit,record_reference,vendor_id,voucher_id,evidence_reference,note,recorded_by,created_at)
   VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,type,resource,meter?.id??null,date,quantity,unit,reference,vendorId,voucherId,evidence,note||null,r.user.id,new Date().toISOString());
  appendAudit(r.c.db,{actorId:r.user.id,action:'UTILITY_RECORD_RECORDED',entity:'utility_records',entityId:saved.lastId,payload:{recordType:type,utilityType:resource,meterId:meter?.id??null,recordOn:date,quantityMilli:quantity,unit,recordReference:reference,vendorId,voucherId}});
 });
 flashRedirect(r,'/admin/utility-register','ok','Utility evidence record saved.');
}

export function utilityRegisterRoutes(router){
 router.get('/admin/utility-register',page)
  .post('/admin/utility-register/meters',createMeter,{back:'/admin/utility-register'})
  .post('/admin/utility-register/records',createRecord,{back:'/admin/utility-register'});
}
