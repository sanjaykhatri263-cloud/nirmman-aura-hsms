import { appendAudit } from './audit.js';
import { many, one, run, transaction } from './db.js';
import { badge, card, fmtDate, html, table } from './html.js';
import { flashRedirect, idParam, render, requireUser, text, UserError } from './pages/common.js';

export function committeeIdentitySnapshot(db, today = new Date().toISOString().slice(0,10)) {
  const rows = many(db,`SELECT l.*,r.person_name,r.office_role,r.membership_kind,r.term_start,r.term_end,
      u.name account_name,u.role account_role,m.name submitted_by,v.name reviewed_by_name
    FROM committee_roster_user_links l
    JOIN committee_roster r ON r.id=l.roster_id
    JOIN users u ON u.id=l.user_id
    JOIN users m ON m.id=l.created_by
    LEFT JOIN users v ON v.id=l.reviewed_by
    ORDER BY CASE l.status WHEN 'PENDING' THEN 0 WHEN 'VERIFIED' THEN 1 ELSE 2 END,l.created_at DESC`);
  const eligibleRoster = many(db,`SELECT r.id,r.person_name,r.office_role,r.membership_kind,r.term_start,r.term_end
    FROM committee_roster r
    WHERE r.review_status='VERIFIED' AND r.term_start IS NOT NULL AND r.term_start<=?
      AND (r.term_end IS NULL OR r.term_end>=?)
      AND NOT EXISTS (SELECT 1 FROM committee_roster_user_links l WHERE l.roster_id=r.id AND l.status='VERIFIED')
    ORDER BY r.person_name COLLATE NOCASE`,today,today);
  const availableAccounts = many(db,`SELECT u.id,u.name,u.role FROM users u WHERE u.active=1
    AND NOT EXISTS (SELECT 1 FROM committee_roster_user_links l WHERE l.user_id=u.id AND l.status='VERIFIED')
    ORDER BY u.name COLLATE NOCASE`);
  return {rows,pending:rows.filter(x=>x.status==='PENDING'),verified:rows.filter(x=>x.status==='VERIFIED'),rejected:rows.filter(x=>x.status==='REJECTED'),eligibleRoster,availableAccounts,today};
}

function page(r) {
  requireUser(r,'admin.view');
  const s=committeeIdentitySnapshot(r.c.db),canManage=['CHAIRMAN','SECRETARY'].includes(r.user.role);
  render(r,{title:'Committee identity links',body:html`
    <header class="page-heading">
      <p class="eyebrow">GOVERNANCE · IDENTITY BRIDGE · MAKER-CHECKER</p>
      <h1>Committee identity links</h1>
      <p class="muted">Connect a verified committee appointment to an existing HSMS login account. This is a record-matching control only: it never creates an account, changes a role or grants access.</p>
    </header>
    <section class="grid-cards">
      ${card('Verified identity links',String(s.verified.length),'Committee record matched to an existing account')}
      ${card('Awaiting independent review',String(s.pending.length),'Not active until another officer verifies',s.pending.length?'warn':'good')}
      ${card('Verified people available',String(s.eligibleRoster.length),'Current appointments without a linked account')}
      ${card('Existing accounts available',String(s.availableAccounts.length),'No account details or phone numbers displayed')}
    </section>
    <section class="panel">
      <h2>How this works</h2>
      <ol>
        <li>First verify the person's committee appointment in <a href="/admin/committee-directory">Committee directory</a>.</li>
        <li>Match that person to an already existing HSMS account. Do not create an account just to make a match.</li>
        <li>A different Chairman or Secretary independently checks the match and records a reason.</li>
        <li>The link helps connect governance records. It does not prove voting eligibility, ownership, identity or statutory authority.</li>
      </ol>
    </section>
    <section class="panel">
      <h2>Submit an identity match</h2>
      ${canManage?html`
        ${s.eligibleRoster.length&&s.availableAccounts.length?html`
          <form method="post" action="/admin/committee-identity/link">
            <input type="hidden" name="_csrf" value="${r.csrf}">
            <div class="form-grid">
              <label>Verified committee person<select name="roster_id" required><option value="">Choose verified appointment</option>${s.eligibleRoster.map(x=>html`<option value="${x.id}">${x.person_name} · ${x.office_role.replaceAll('_',' ')} · ${fmtDate(x.term_start)}</option>`)}</select></label>
              <label>Existing HSMS account<select name="user_id" required><option value="">Choose existing account</option>${s.availableAccounts.map(x=>html`<option value="${x.id}">${x.name} · ${x.role}</option>`)}</select></label>
            </div>
            <label>Reason / evidence for matching these records<textarea name="purpose_note" required minlength="8" maxlength="500" placeholder="For example: confirmed against signed committee acceptance / account holder confirmation"></textarea></label>
            <button type="submit">Submit for independent review</button>
          </form>`:html`<p class="notice">No eligible match is available yet. Verify a current committee appointment first, and ensure the person already has an active account. No account will be created automatically.</p>`}
      `:html`<p class="notice">Only the Chairman or Secretary can submit identity matches.</p>`}
    </section>
    <section class="panel">
      <h2>Identity match register & review queue</h2>
      ${table([{label:'Committee appointment'},{label:'Existing account'},{label:'Purpose / reason'},{label:'Submitted by'},{label:'Status / review'}],s.rows.map(x=>[
        html`<strong>${x.person_name}</strong><small>${x.office_role.replaceAll('_',' ')} · ${x.membership_kind.replaceAll('_',' ')}</small>`,
        html`<strong>${x.account_name}</strong><small>${x.account_role}</small>`,
        x.purpose_note,
        x.submitted_by,
        x.status==='PENDING'&&canManage&&x.created_by!==r.user.id?html`
          <form method="post" action="/admin/committee-identity/${x.id}/review">
            <input type="hidden" name="_csrf" value="${r.csrf}">
            <select name="decision"><option value="VERIFIED">Confirm match</option><option value="REJECTED">Reject match</option></select>
            <input name="review_note" required minlength="8" maxlength="500" placeholder="Independent check note">
            <button type="submit">Record review</button>
          </form>`:html`<span>${badge(x.status,x.status==='VERIFIED'?'good':x.status==='REJECTED'?'bad':'warn')}</span><small>${x.reviewed_by_name||'Awaiting reviewer'} ${x.review_note||''}</small>`
      ]),{empty:'No committee identity links have been submitted.'})}
    </section>
    <p class="notice">Identity matching is not identity verification. Do not enter OTPs, passwords, private phone numbers or identity numbers. A linked account keeps exactly the permissions it already has. Verify statutory membership and voting rights separately against the authoritative register and applicable rules.</p>
    <p><a href="/admin/committee-directory">Committee directory</a> · <a href="/admin/governance">Meetings & resolutions</a> · <a href="/admin/committee-accountability">Committee accountability</a></p>
  `});
}

function submitLink(r) {
  requireUser(r,'governance.manage');
  const db=r.c.db,rosterId=idParam(r.fields.roster_id),userId=idParam(r.fields.user_id),note=text(r.fields.purpose_note,'Reason / evidence',500);
  if(note.length<8)throw new UserError('Add a short reason for this identity match.');
  const today=new Date().toISOString().slice(0,10);
  const roster=one(db,`SELECT id FROM committee_roster WHERE id=? AND review_status='VERIFIED' AND term_start IS NOT NULL AND term_start<=? AND (term_end IS NULL OR term_end>=?)`,rosterId,today,today);
  const account=one(db,'SELECT id FROM users WHERE id=? AND active=1',userId);
  if(!roster||!account)throw new UserError('Choose a current, independently verified committee appointment and an existing active account.');
  if(one(db,"SELECT id FROM committee_roster_user_links WHERE (roster_id=? OR user_id=?) AND status IN ('PENDING','VERIFIED')",rosterId,userId))throw new UserError('This person or account already has a pending or verified identity match.');
  transaction(db,()=>{
    const saved=run(db,"INSERT INTO committee_roster_user_links(roster_id,user_id,status,purpose_note,created_by,created_at) VALUES(?,?,'PENDING',?,?,?)",rosterId,userId,note,r.user.id,new Date().toISOString());
    appendAudit(db,{actorId:r.user.id,action:'COMMITTEE_IDENTITY_LINK_SUBMITTED',entity:'committee_roster_user_links',entityId:saved.lastId,payload:{roster_id:rosterId,user_id:userId}});
  });
  flashRedirect(r,'/admin/committee-identity','ok','Identity match submitted. A different authorised officer must review it.');
}

function reviewLink(r) {
  requireUser(r,'governance.manage');
  const db=r.c.db,id=idParam(r.params.id),decision=text(r.fields.decision,'Decision',20),note=text(r.fields.review_note,'Review note',500);
  const link=one(db,'SELECT * FROM committee_roster_user_links WHERE id=?',id);
  if(!link||link.status!=='PENDING'||link.created_by===r.user.id||!['VERIFIED','REJECTED'].includes(decision)||note.length<8)throw new UserError('This match cannot be reviewed by this account. Another authorised officer must review a pending match and explain the decision.');
  transaction(db,()=>{
    run(db,'UPDATE committee_roster_user_links SET status=?,reviewed_by=?,reviewed_at=?,review_note=? WHERE id=? AND status=?',decision,r.user.id,new Date().toISOString(),note,id,'PENDING');
    appendAudit(db,{actorId:r.user.id,action:decision==='VERIFIED'?'COMMITTEE_IDENTITY_LINK_VERIFIED':'COMMITTEE_IDENTITY_LINK_REJECTED',entity:'committee_roster_user_links',entityId:id,payload:{decision,review_note:note}});
  });
  flashRedirect(r,'/admin/committee-identity','ok',decision==='VERIFIED'?'Identity match independently verified. Existing account permissions are unchanged.':'Identity match rejected; the reason is retained.');
}

export function committeeIdentityRoutes(router) {
  router.get('/admin/committee-identity',page)
    .post('/admin/committee-identity/link',submitLink,{back:'/admin/committee-identity'})
    .post('/admin/committee-identity/:id/review',reviewLink,{back:'/admin/committee-identity'});
}
