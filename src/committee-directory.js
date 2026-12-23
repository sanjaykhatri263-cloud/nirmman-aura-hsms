import { appendAudit } from "./audit.js";
import { can } from "./auth.js";
import { many, one, run, transaction } from "./db.js";
import { badge, card, fmtDate, html, table } from "./html.js";
import { flashRedirect, idParam, render, requireUser, text, UserError } from "./pages/common.js";

const ROLES = ["PRESIDENT","SECRETARY","TREASURER","COMMITTEE_MEMBER"];
const KINDS = ["OFFICE_BEARER","COMMITTEE_MEMBER","ELECTED_MEMBER","COOPTED_MEMBER"];

export function committeeRosterSnapshot(db,today=new Date().toISOString().slice(0,10)) {
  const rows=many(db,"SELECT r.*,a.name created_by_name,b.name verified_by_name FROM committee_roster r JOIN users a ON a.id=r.created_by LEFT JOIN users b ON b.id=r.verified_by ORDER BY CASE r.review_status WHEN 'PENDING' THEN 0 WHEN 'VERIFIED' THEN 1 ELSE 2 END,r.term_start DESC,r.person_name COLLATE NOCASE");
  const verified=rows.filter(x=>x.review_status==="VERIFIED");
  const current=verified.filter(x=>x.term_start<=today&&(!x.term_end||x.term_end>=today));
  return {rows,current,pending:rows.filter(x=>x.review_status==="PENDING"),rejected:rows.filter(x=>x.review_status==="REJECTED"),today};
}

function page(r) {
  requireUser(r,"admin.view");
  const s=committeeRosterSnapshot(r.c.db),editable=can(r.user,"governance.manage");
  render(r,{title:"Committee directory",body:html`
    <header class="page-heading"><p class="eyebrow">GOVERNANCE · TERM REGISTER</p><h1>Committee Directory</h1><p class="muted">Verified office-bearers, elected members and co-opted members. This directory is separate from login accounts and does not grant system access.</p></header>
    <section class="grid-cards">${card("Current verified members",String(s.current.length),"Within recorded term dates")}${card("Awaiting independent check",String(s.pending.length),"Not yet counted as confirmed",s.pending.length?"warn":"good")}${card("Rejected submissions",String(s.rejected.length),"Retained for traceability")}</section>
    <section class="panel"><h2>Current committee composition</h2>${table([{label:"Name"},{label:"Role"},{label:"Membership type"},{label:"Term"},{label:"Appointment evidence"},{label:"Verified by"}],s.current.map(x=>[html`<strong>${x.person_name}</strong>`,x.office_role.replaceAll("_"," "),x.membership_kind.replaceAll("_"," "),(x.term_start?fmtDate(x.term_start):"Not confirmed")+" – "+(x.term_end?fmtDate(x.term_end):"Open"),x.source_reference,x.verified_by_name||"—"]),{empty:"No verified committee members are recorded for today."})}</section>
    <section class="panel"><h2>Register appointment</h2><p class="muted">Use the signed election result, AGM/SGM resolution or other authorised appointment evidence. A different officer must verify each submission.</p>
      ${editable?html`<form method="post" action="/admin/committee-directory/add"><input type="hidden" name="_csrf" value="${r.csrf}"><div class="form-grid"><label>Full name<input name="person_name" required maxlength="120"></label><label>Role<select name="office_role">${ROLES.map(x=>html`<option value="${x}">${x.replaceAll("_"," ")}</option>`)}</select></label><label>Membership type<select name="membership_kind">${KINDS.map(x=>html`<option value="${x}">${x.replaceAll("_"," ")}</option>`)}</select></label><label>Term start (if known)<input type="date" name="term_start"></label><label>Term end (optional)<input type="date" name="term_end"></label><label>Source reference<input name="source_reference" required minlength="4" maxlength="160" placeholder="AGM minutes / resolution number"></label></div><label>Context note<textarea name="note" required minlength="8" maxlength="1000"></textarea></label><button type="submit">Submit for independent verification</button></form>`:html`<p class="notice">Only the Chairman or Secretary can manage this register.</p>`}
    </section>
    <section class="panel"><h2>Verification queue & history</h2>${table([{label:"Person / role"},{label:"Term"},{label:"Submitted by"},{label:"Evidence"},{label:"Review"}],s.rows.map(x=>[html`<strong>${x.person_name}</strong><small>${x.office_role} · ${x.membership_kind}</small>`,(x.term_start?fmtDate(x.term_start):"Not confirmed")+" – "+(x.term_end?fmtDate(x.term_end):"Open"),x.created_by_name,html`<strong>${x.source_reference}</strong><small>${x.note}</small>`,x.review_status==="PENDING"&&editable&&x.created_by!==r.user.id?html`<form method="post" action="/admin/committee-directory/${x.id}/review"><input type="hidden" name="_csrf" value="${r.csrf}"><select name="decision"><option value="VERIFIED">Verify</option><option value="REJECTED">Reject</option></select><input name="review_note" required minlength="8" maxlength="500" placeholder="Review note"><button type="submit">Record decision</button></form>`:badge(x.review_status,x.review_status==="VERIFIED"?"good":x.review_status==="REJECTED"?"bad":"warn")]),{empty:"No committee records yet."})}</section>
    <p class="notice">This is an evidence register, not a legal determination of eligibility, quorum, voting rights or registered-society status. Do not enter private phone numbers or identity numbers. Verify the underlying appointment documents.</p>
    <p><a href="/admin/governance">Meetings & resolutions</a> · <a href="/admin/committee-briefing">Committee briefing</a></p>
  `});
}

function add(r) {
  requireUser(r,"governance.manage");
  const name=text(r.fields.person_name,"Full name",120),role=text(r.fields.office_role,"Role",40),kind=text(r.fields.membership_kind,"Membership type",40),start=text(r.fields.term_start,"Term start",10),end=String(r.fields.term_end||"").trim()||null,source=text(r.fields.source_reference,"Source reference",160),note=text(r.fields.note,"Context note",1000);
  if(name.length<2||!ROLES.includes(role)||!KINDS.includes(kind)||source.length<4||note.length<8)throw new UserError("Check the name, role, membership type, evidence reference and note.");
  if((start&&(!/^\\d{4}-\\d{2}-\\d{2}$/.test(start)||Number.isNaN(Date.parse(start+"T00:00:00Z"))))||(end&&(!/^\\d{4}-\\d{2}-\\d{2}$/.test(end)||Number.isNaN(Date.parse(end+"T00:00:00Z"))||(start&&end<start))))throw new UserError("Enter valid term dates; the end date must not precede the start date.");
  const db=r.c.db;if(one(db,"SELECT id FROM committee_roster WHERE lower(person_name)=lower(?) AND office_role=? AND term_start IS ? AND review_status IN ('PENDING','VERIFIED')",name,role,start||null))throw new UserError("A matching person, role and term already exists.");
  transaction(db,()=>{const x=run(db,"INSERT INTO committee_roster(person_name,office_role,membership_kind,term_start,term_end,source_reference,note,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?)",name,role,kind,start||null,end,source,note,r.user.id,new Date().toISOString());appendAudit(db,{actorId:r.user.id,action:"COMMITTEE_ROSTER_SUBMITTED",entity:"committee_roster",entityId:x.lastId,payload:{office_role:role,membership_kind:kind,term_start:start,term_end:end,source_reference:source}});});
  flashRedirect(r,"/admin/committee-directory","ok","Submitted. A different authorised officer must verify the appointment.");
}

function review(r) {
  requireUser(r,"governance.manage");const id=idParam(r.params.id),decision=text(r.fields.decision,"Decision",20),note=text(r.fields.review_note,"Review note",500),db=r.c.db,record=one(db,"SELECT * FROM committee_roster WHERE id=?",id);
  if(!record||record.review_status!=="PENDING"||record.created_by===r.user.id||!["VERIFIED","REJECTED"].includes(decision)||note.length<8)throw new UserError("This record cannot be reviewed by this account. Check that another officer is reviewing a pending record and add a review note.");
  transaction(db,()=>{run(db,"UPDATE committee_roster SET review_status=?,verified_by=?,verified_at=?,review_note=? WHERE id=? AND review_status=?",decision,r.user.id,new Date().toISOString(),note,id,"PENDING");appendAudit(db,{actorId:r.user.id,action:decision==="VERIFIED"?"COMMITTEE_ROSTER_VERIFIED":"COMMITTEE_ROSTER_REJECTED",entity:"committee_roster",entityId:id,payload:{decision,review_note:note}});});
  flashRedirect(r,"/admin/committee-directory","ok",decision==="VERIFIED"?"Appointment verified.":"Appointment rejected; review reason retained.");
}

export function committeeDirectoryRoutes(router) {
  router.get("/admin/committee-directory",page).post("/admin/committee-directory/add",add,{back:"/admin/committee-directory"}).post("/admin/committee-directory/:id/review",review,{back:"/admin/committee-directory"});
}