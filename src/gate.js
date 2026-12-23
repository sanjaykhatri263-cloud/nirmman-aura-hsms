
import { appendAudit } from './audit.js';
import { addDays, istDate } from './dates.js';
import { can } from './auth.js';
import { nextCounter, many, one, run, transaction } from './db.js';
import { badge, card, field, fmtDateTime, form, html, table } from './html.js';
import { HttpError } from './http.js';
import { flashRedirect, idParam, render, requireUser, text, UserError } from './pages/common.js';

const TYPES=[['VISITOR','Visitor / पाहुणे'],['FOOD_DELIVERY','Food delivery / जेवण'],['COURIER','Courier / पार्सल'],['CAB','Cab / Taxi / रिक्षा'],['DOMESTIC_HELP','Domestic help / घरकाम'],['SERVICE_TECHNICIAN','Technician / Service'],['MOVERS','Shifting / Movers'],['OTHER','Other / इतर']];
const PROVIDERS=['Zomato','Swiggy','Blinkit','Zepto','BigBasket','Instamart','Amazon','Flipkart','Myntra','Meesho','India Post','Blue Dart','Delhivery','DTDC','Ecom Express','Shadowfax','Urban Company','Ola','Uber','Rapido','Visitor / Personal','Other'];
const TYPE=Object.fromEntries(TYPES);
const PARTNER_CLASS={Zomato:'zomato',Swiggy:'swiggy',Blinkit:'blinkit',Zepto:'zepto',BigBasket:'bigbasket',Instamart:'instamart',Amazon:'amazon',Flipkart:'flipkart',Myntra:'myntra',Meesho:'meesho','India Post':'indiapost','Blue Dart':'bluedart',Delhivery:'delhivery',DTDC:'dtdc','Ecom Express':'ecom',Shadowfax:'shadowfax','Urban Company':'urban',Ola:'ola',Uber:'uber',Rapido:'rapido'};
const PARTNER_SPOTLIGHT=['Swiggy','Zomato','Blinkit','Zepto','Amazon','Flipkart','BigBasket','Urban Company'];
function providerChip(provider){
 const tone=PARTNER_CLASS[provider]||'other';
 return html`<span class="gate-brand-chip gate-brand-${tone}">${provider}</span>`;
}
function partnerSpotlight(){
 return html`<div class="gate-partner-strip" aria-label="Common delivery and service partners">
  <span class="gate-partner-label">QUICK IDENTIFY · पटकन ओळखा</span>
  <div class="gate-partner-chips">${PARTNER_SPOTLIGHT.map(providerChip)}</div>
 </div>`;
}
const STATUS={AWAITING_MEMBER:'Waiting for flat approval',APPROVED:'Approved · waiting at gate',DENIED:'Declined',ADMITTED:'Inside society',EXITED:'Exited',CANCELLED:'Cancelled',EXPIRED:'Expired'};
const stateBadge=s=>badge(STATUS[s]||s,['APPROVED','ADMITTED','EXITED'].includes(s)?'good':s==='AWAITING_MEMBER'?'warn':s==='DENIED'?'bad':'muted');
const gateUser=u=>u?.role==='GATE'||can(u,'gate.configure');
export function canRespondToGateAlert(user){return Boolean(user&&user.role!=='GATE'&&user.flat_id!=null&&Number(user.flat_id)>0);}
export function gateNotificationTarget(provider,member){
 if(provider==='webhook'&&member?.phone)return {channel:'whatsapp',to:member.phone};
 if(provider==='resend'&&member?.email)return {channel:'email',to:member.email};
 return null;
}
export function gateDayWindow(now=new Date()){const date=istDate(now);return {date,start:new Date(date+'T00:00:00+05:30').toISOString(),end:new Date(addDays(date,1)+'T00:00:00+05:30').toISOString()};}
const event=(db,id,type,actor,note='')=>run(db,'INSERT INTO gate_visit_events (visit_id,event_type,actor_id,note,created_at) VALUES (?,?,?,?,?)',id,type,actor,note,new Date().toISOString());

export function gateEntryBody(flats) {
 return html`
  ${field({label:'Arrival type · आगमन प्रकार',name:'category',type:'select',required:true,options:[{value:'',label:'Select type'},...TYPES.map(([value,label])=>({value,label}))]})}
  ${field({label:'Company / App · कंपनी / ॲप',name:'provider',type:'select',options:[{value:'',label:'Select provider'},...PROVIDERS.map(value=>({value,label:value}))]})}
  ${partnerSpotlight()}
  ${field({label:'Flat · सदनिका',name:'flat_id',type:'select',required:true,options:[{value:'',label:'Select wing & flat'},...flats.map(flat=>({value:flat.id,label:`${flat.wing} · ${flat.number}`}))]})}
  ${field({label:'Person / delivery agent name · नाव',name:'person_name',required:true})}
  ${field({label:'Mobile (optional)',name:'phone',type:'tel',placeholder:'10 digit number'})}
  ${field({label:'Vehicle / number plate (optional)',name:'vehicle'})}
  ${field({label:'Order / AWB reference (optional)',name:'package_ref',placeholder:'Never enter OTP'})}
  ${field({label:'Short note (optional)',name:'purpose_note'})}
  <p class="gate-safety-note">Never ask for or record delivery OTP, Aadhaar/PAN, card/bank details or ID-document photos.</p>`;
}

function desk(r){
 requireUser(r,'gate.view'); if(!gateUser(r.user))throw new HttpError(403,'Assigned gate operator access required.');
 const db=r.c.db,day=gateDayWindow();
 const flats=many(db,'SELECT id,wing,number FROM flats WHERE active=1 ORDER BY wing,number');
 const rows=many(db,'SELECT g.*,f.wing,f.number FROM gate_visits g JOIN flats f ON f.id=g.flat_id WHERE (g.created_at>=? AND g.created_at<?) OR g.status IN (\'AWAITING_MEMBER\',\'APPROVED\',\'ADMITTED\') ORDER BY CASE WHEN g.status IN (\'AWAITING_MEMBER\',\'APPROVED\',\'ADMITTED\') THEN 0 ELSE 1 END,g.created_at DESC LIMIT 150',day.start,day.end);
 const waiting=rows.filter(x=>x.status==='AWAITING_MEMBER').length,approved=rows.filter(x=>x.status==='APPROVED').length,inside=rows.filter(x=>x.status==='ADMITTED').length;
 const entryBody=gateEntryBody(flats);
 const entryForm=form({action:'/gate/visits',csrf:r.csrf,submit:'Send flat alert · फ्लॅटला सूचना पाठवा',body:entryBody});
 render(r,{title:'ClearBlock Gate',body:html`
 <header class="page-heading gate-heading"><p class="eyebrow">CLEARBLOCK A-TO-Z · SMART GATE</p><h1>Gate desk · गेट नियंत्रण</h1><p class="muted">प्रकार निवडा → फ्लॅट निवडा → सदस्याची मंजुरी मिळवा.</p></header>
 <section class="cards gate-pulse">${card('Approval pending',String(waiting),'Member response',waiting?'warn':'')}${card('Approved · at gate',String(approved),'Ready for entry',approved?'info':'')}${card('Currently inside',String(inside),'Recorded entries',inside?'good':'')}</section>
 <section class="panel gate-quick-panel"><p class="eyebrow">QUICK ENTRY · FAST FOR SECURITY</p><h2>New arrival / नवीन आगमन</h2><p class="muted">Zomato, Swiggy, Blinkit, Zepto, Amazon, courier, cab आणि इतर पर्याय आधीच दिले आहेत.</p>${entryForm}</section>
 <section class="panel"><p class="eyebrow">TODAY · LIVE REGISTER</p><h2>Today + open visits · आजच्या व प्रलंबित नोंदी</h2><p class=\"muted\">Visitors who are still awaiting approval, inside the society or not yet marked exited remain visible across shift changes.</p>${table([{label:'Time'},{label:'Type / provider'},{label:'Person'},{label:'Flat'},{label:'Status'},{label:'Action'}],rows.map(v=>[fmtDateTime(v.created_at),html`${TYPE[v.category]||v.category}${v.provider?html`<br>${providerChip(v.provider)}`:''}`,v.person_name,v.wing+'-'+v.number,stateBadge(v.status),v.status==='APPROVED'?html`<form method="post" action="/gate/visits/${v.id}/admit"><input type="hidden" name="_csrf" value="${r.csrf}"><button>Admit</button></form>`:v.status==='ADMITTED'?html`<form method="post" action="/gate/visits/${v.id}/exit"><input type="hidden" name="_csrf" value="${r.csrf}"><button class="button-secondary">Mark exit</button></form>`:'—']),{empty:'No arrivals recorded today.'})}</section>
 <section class="panel gate-help"><h2>Guard quick guide · सुरक्षा रक्षकासाठी</h2><ol><li>योग्य प्रकार, फ्लॅट व नाव निवडा.</li><li>Alert पाठवा आणि सदस्याचा प्रतिसाद येईपर्यंत थांबा.</li><li>फक्त Approved नोंदीस Admit करा.</li><li>व्यक्ती बाहेर गेल्यावर Mark exit करा.</li><li>नेटवर्क बंद असल्यास अधिकृत manual emergency register वापरा.</li></ol></section>`});
}
async function createVisit(r){
 requireUser(r,'gate.manage');if(!gateUser(r.user))throw new HttpError(403,'Gate operator access required.');
 const category=text(r.fields.category,32),provider=text(r.fields.provider,60),person=text(r.fields.person_name,100),flatId=Number(r.fields.flat_id),phone=text(r.fields.phone,30).replace(/\D/g,''),vehicle=text(r.fields.vehicle,30),packageRef=text(r.fields.package_ref,40),note=text(r.fields.purpose_note,240);
 if(!TYPES.some(([v])=>v===category))throw new UserError('Choose a valid arrival type.');
 if(!Number.isSafeInteger(flatId)||flatId<=0||!one(r.c.db,'SELECT id FROM flats WHERE id=? AND active=1',flatId))throw new UserError('Choose an active flat.');
 if(person.length<2)throw new UserError('Enter visitor or delivery person name.');
 if(phone&&phone.length!==10)throw new UserError('Enter a 10 digit mobile number or leave blank.');
 const now=new Date().toISOString();let id,visitRef;
 transaction(r.c.db,()=>{const seq=nextCounter(r.c.db,'gate_visit');visitRef='CBG-'+now.slice(0,10).replaceAll('-','')+'-'+String(seq).padStart(5,'0');
 id=run(r.c.db,'INSERT INTO gate_visits (visit_ref,category,provider,person_name,phone,flat_id,vehicle,package_ref,purpose_note,status,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,\'AWAITING_MEMBER\',?,?,?)',visitRef,category,provider,person,phone||null,flatId,vehicle||null,packageRef||null,note,r.user.id,now,now).lastId;
 event(r.c.db,id,'REQUESTED',r.user.id,'Flat approval requested');appendAudit(r.c.db,{actorId:r.user.id,action:'GATE_VISIT_REQUESTED',entity:'gate_visits',entityId:id,payload:{visit_ref:visitRef,category,provider,flat_id:flatId}});});
 const members=many(r.c.db,"SELECT id,phone,email FROM users WHERE active=1 AND flat_id=? AND role='MEMBER' ORDER BY id",flatId);const outcomes=[];
 for(const member of members){
  const target=gateNotificationTarget(r.c.notifier.provider,member);if(!target)continue;
  const sent=await r.c.notifier.send({key:'gate-visit:'+id+':member:'+member.id,...target,template:'gate_visitor_approval',subject:'Gate approval needed · '+visitRef,body:'ClearBlock Gate: '+TYPE[category]+' '+provider+'. '+person+' is waiting for flat approval. Open society app > Gate alerts. Ref '+visitRef+'. Never share OTP with guard or delivery person.'});
  outcomes.push(sent.status);
 }
 const delivery=outcomes.includes('FAILED')?'FAILED':outcomes.includes('SENT')?'SENT':outcomes.includes('DRY_RUN')?'DRY_RUN':'IN_APP_ONLY';
 flashRedirect(r,'/gate','ok','Alert '+visitRef+' created. Member approval pending. Notification: '+delivery+'.');
}
function alerts(r){
 requireUser(r);if(!canRespondToGateAlert(r.user))throw new HttpError(403,'A verified flat-linked resident account is required.');
 const rows=many(r.c.db,'SELECT g.*,f.wing,f.number FROM gate_visits g JOIN flats f ON f.id=g.flat_id WHERE g.flat_id=? ORDER BY g.created_at DESC LIMIT 50',r.user.flat_id);
 const pending=rows.filter(v=>v.status==='AWAITING_MEMBER');
 render(r,{title:'Gate alerts',body:html`<header class="page-heading"><p class="eyebrow">CLEARBLOCK GATE · YOUR FLAT</p><h1>Gate alerts · गेट सूचना</h1><p class="muted">तुमच्या फ्लॅटसाठी आलेले visitor, food, courier, cab आणि service alerts येथे दिसतात.</p>${partnerSpotlight()}</header>
 ${pending.map(v=>html`<section class="panel gate-alert-card"><p class="eyebrow">${TYPE[v.category]||v.category}</p>${v.provider?providerChip(v.provider):''}<h2>${v.person_name}</h2><p><strong>Flat ${v.wing}-${v.number}</strong> · ${fmtDateTime(v.created_at)}</p><p>${v.purpose_note||'No additional note'} ${v.package_ref?'· Ref '+v.package_ref:''}</p><p class="gate-safety-note">Only approve if expected. Never share OTP with guard or delivery person.</p><div class="actions"><form method="post" action="/me/gate-alerts/${v.id}/respond"><input type="hidden" name="_csrf" value="${r.csrf}"><input type="hidden" name="decision" value="APPROVED"><button>Approve entry</button></form><form method="post" action="/me/gate-alerts/${v.id}/respond"><input type="hidden" name="_csrf" value="${r.csrf}"><input type="hidden" name="decision" value="DENIED"><button class="button-secondary">Decline</button></form></div></section>`)}
 ${table([{label:'When'},{label:'Arrival'},{label:'Person'},{label:'Reference'},{label:'Status'}],rows.map(v=>[fmtDateTime(v.created_at),TYPE[v.category]||v.category,v.person_name,v.visit_ref,stateBadge(v.status)]),{empty:'No gate alerts for your flat yet.'})}`});
}
function respond(r){
 requireUser(r);if(!canRespondToGateAlert(r.user))throw new HttpError(403,'A verified flat-linked resident account is required.');
 const id=idParam(r.params.id),decision=text(r.fields.decision,16);if(!['APPROVED','DENIED'].includes(decision))throw new UserError('Choose approve or decline.');
 const visit=one(r.c.db,'SELECT * FROM gate_visits WHERE id=? AND flat_id=?',id,r.user.flat_id);if(!visit)throw new HttpError(404,'Gate request not found.');if(visit.status!=='AWAITING_MEMBER')throw new UserError('This request has already been answered or closed.');
 transaction(r.c.db,()=>{const changed=run(r.c.db,"UPDATE gate_visits SET status=?,member_response=?,member_responded_by=?,member_responded_at=?,updated_at=? WHERE id=? AND status='AWAITING_MEMBER'",decision,decision,r.user.id,new Date().toISOString(),new Date().toISOString(),id);if(!changed.changes)throw new UserError('This request has already been answered.');
 event(r.c.db,id,decision==='APPROVED'?'MEMBER_APPROVED':'MEMBER_DENIED',r.user.id,'Member decision');appendAudit(r.c.db,{actorId:r.user.id,action:decision==='APPROVED'?'GATE_VISIT_APPROVED':'GATE_VISIT_DENIED',entity:'gate_visits',entityId:id,payload:{visit_ref:visit.visit_ref}});});
 flashRedirect(r,'/me/gate-alerts','ok',decision==='APPROVED'?'Entry approved. Guard can now admit.':'Entry declined. Guard can see the decision.');
}
function changeStatus(r,next){
 requireUser(r,'gate.manage');if(!gateUser(r.user))throw new HttpError(403,'Gate operator access required.');
 const id=idParam(r.params.id),visit=one(r.c.db,'SELECT * FROM gate_visits WHERE id=?',id);if(!visit)throw new HttpError(404,'Gate request not found.');
 if(next==='ADMITTED'&&visit.status!=='APPROVED')throw new UserError('Only member-approved visitors can be admitted.');if(next==='EXITED'&&visit.status!=='ADMITTED')throw new UserError('Only admitted visitors can be marked exited.');
 const now=new Date().toISOString();transaction(r.c.db,()=>{run(r.c.db,next==='ADMITTED'?'UPDATE gate_visits SET status=?,admitted_at=?,updated_at=? WHERE id=?':'UPDATE gate_visits SET status=?,exited_at=?,updated_at=? WHERE id=?',next,now,now,id);event(r.c.db,id,next,r.user.id,next==='ADMITTED'?'Admitted by gate':'Exit recorded by gate');appendAudit(r.c.db,{actorId:r.user.id,action:next==='ADMITTED'?'GATE_VISITOR_ADMITTED':'GATE_VISITOR_EXITED',entity:'gate_visits',entityId:id,payload:{visit_ref:visit.visit_ref}});});
 flashRedirect(r,'/gate','ok',next==='ADMITTED'?'Entry recorded.':'Exit recorded.');
}
function configPage(r){
 requireUser(r,'gate.configure');const ops=many(r.c.db,'SELECT go.*,u.name,u.phone,u.email FROM gate_operators go JOIN users u ON u.id=go.user_id ORDER BY go.active DESC,u.name');
 const candidates=many(r.c.db,"SELECT id,name,phone,email FROM users WHERE active=1 AND role='MEMBER' AND flat_id IS NULL AND id NOT IN (SELECT user_id FROM gate_operators) ORDER BY name");
 const body=html`<label class="field"><span>Dedicated login account</span><select name="user_id" required><option value="">Select account</option>${candidates.map(u=>html`<option value="${u.id}">${u.name} · ${u.phone||u.email||'No contact'}</option>`)}</select></label>${field({label:'Gate / shift label',name:'gate_label',required:true,placeholder:'Main Gate · Day shift'})}`;
 const assignment=form({action:'/admin/gate/operators',csrf:r.csrf,submit:'Assign operator',body});
 render(r,{title:'Gate access setup',body:html`<header class="page-heading"><p class="eyebrow">CLEARBLOCK · ACCESS CONTROL</p><h1>Gate operator access</h1><p class="muted">प्रत्येक सुरक्षा रक्षकासाठी स्वतंत्र login. Registered phone वर OTP येईल. Committee किंवा resident login share करू नका.</p></header>
 <section class="panel"><h2>Assign gate operator</h2>${assignment}<p class="muted">Create a dedicated MEMBER login with no flat linked under Users. Assigning it gives the account Gate-only access.</p><p><a class="button-link" href="/gate">Open gate desk ↗</a></p></section>
 <section class="panel"><h2>Current operators</h2>${table([{label:'Operator'},{label:'Phone'},{label:'Gate / shift'},{label:'Status'},{label:'Action'}],ops.map(o=>[o.name,o.phone||o.email||'—',o.gate_label,badge(o.active?'Active':'Inactive',o.active?'good':'muted'),o.active?html`<form method="post" action="/admin/gate/operators/${o.id}/deactivate"><input type="hidden" name="_csrf" value="${r.csrf}"><button class="button-secondary">Deactivate</button></form>`:'—']),{empty:'No gate operators assigned.'})}</section>`});
}
function assign(r){
 requireUser(r,'gate.configure');const uid=Number(r.fields.user_id),label=text(r.fields.gate_label,80);
 if(!one(r.c.db,"SELECT id FROM users WHERE id=? AND active=1 AND role='MEMBER' AND flat_id IS NULL",uid)||!label)throw new UserError('Choose an active dedicated login with no flat and enter a gate/shift label.');
 try{transaction(r.c.db,()=>{run(r.c.db,'INSERT INTO gate_operators (user_id,gate_label,created_by,created_at) VALUES (?,?,?,?)',uid,label,r.user.id,new Date().toISOString());appendAudit(r.c.db,{actorId:r.user.id,action:'GATE_OPERATOR_ASSIGNED',entity:'gate_operators',entityId:uid,payload:{gate_label:label}});});}catch(e){if(String(e.message).includes('UNIQUE'))throw new UserError('This account is already assigned to a gate.');throw e;}
 flashRedirect(r,'/admin/gate','ok','Gate operator assigned. They sign in with their own one-time code.');
}
function deactivate(r){
 requireUser(r,'gate.configure');const id=idParam(r.params.id),op=one(r.c.db,'SELECT * FROM gate_operators WHERE id=? AND active=1',id);if(!op)throw new HttpError(404,'Active gate operator not found.');
 transaction(r.c.db,()=>{run(r.c.db,'UPDATE gate_operators SET active=0,deactivated_by=?,deactivated_at=? WHERE id=?',r.user.id,new Date().toISOString(),id);appendAudit(r.c.db,{actorId:r.user.id,action:'GATE_OPERATOR_DEACTIVATED',entity:'gate_operators',entityId:id,payload:{user_id:op.user_id}});});
 flashRedirect(r,'/admin/gate','ok','Gate access deactivated.');
}
function admit(r){requireUser(r,'gate.manage');changeStatus(r,'ADMITTED');}
function exit(r){requireUser(r,'gate.manage');changeStatus(r,'EXITED');}
export function gateRoutes(router){
 router.get('/gate',desk);router.post('/gate/visits',createVisit,{back:'/gate'});
 router.post('/gate/visits/:id/admit',admit,{back:'/gate'});router.post('/gate/visits/:id/exit',exit,{back:'/gate'});
 router.get('/me/gate-alerts',alerts);router.post('/me/gate-alerts/:id/respond',respond,{back:'/me/gate-alerts'});
 router.get('/admin/gate',configPage);router.post('/admin/gate/operators',assign,{back:'/admin/gate'});router.post('/admin/gate/operators/:id/deactivate',deactivate,{back:'/admin/gate'});
}
