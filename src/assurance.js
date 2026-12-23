import { appendAudit } from './audit.js';
import { can } from './auth.js';
import { nextCounter, many, one, run, transaction } from './db.js';
import { badge, html, table } from './html.js';
import { HttpError } from './http.js';
import { flashRedirect, idParam, render, requireUser, text, UserError, validDate } from './pages/common.js';

const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const AREAS = ['FINANCE', 'PROCUREMENT', 'COMPLIANCE', 'GOVERNANCE', 'FACILITIES', 'MEMBER_SERVICES', 'DATA_SECURITY', 'OTHER'];
const STATUSES = {
  OPEN: ['Open', 'warn'],
  MANAGEMENT_RESPONSE: ['Management response', 'info'],
  REMEDIATION: ['Remediation in progress', 'warn'],
  CLOSED: ['Closed after verification', 'good'],
  REJECTED: ['Rejected with reason', 'muted'],
};

function recordObservationEvent(db, { observationId, eventType, fromStatus = null, toStatus = null, note = null, metadata = {}, actorId, createdAt = new Date().toISOString() }) {
  run(db, 'INSERT INTO audit_observation_events (observation_id,event_type,from_status,to_status,note,metadata_json,actor_id,created_at) VALUES (?,?,?,?,?,?,?,?)',
    observationId,eventType,fromStatus,toStatus,note,JSON.stringify(metadata),actorId,createdAt);
}

function validFinancialYear(value) {
  if (!value) return true;
  const match = /^(20\d{2})-(\d{2})$/.exec(value);
  return Boolean(match && Number(match[2]) === (Number(match[1]) + 1) % 100);
}

function observationRows(db) {
  return many(db, `
    SELECT o.*, c.name AS creator_name, owner.name AS owner_name, verifier.name AS verifier_name
      FROM audit_observations o
      JOIN users c ON c.id = o.created_by
      LEFT JOIN users owner ON owner.id = o.owner_user_id
      LEFT JOIN users verifier ON verifier.id = o.verified_by
     ORDER BY CASE o.severity WHEN 'CRITICAL' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END,
              CASE o.status WHEN 'CLOSED' THEN 1 WHEN 'REJECTED' THEN 2 ELSE 0 END,
              COALESCE(o.due_on, '9999-12-31'), o.id DESC
     LIMIT 300
  `);
}

function observationsPage(r) {
  requireUser(r, 'audit.view');
  const rows = observationRows(r.c.db);
  const active = rows.filter(x => !['CLOSED', 'REJECTED'].includes(x.status));
  const overdue = active.filter(x => x.due_on && x.due_on < new Date().toISOString().slice(0, 10));
  const critical = active.filter(x => x.severity === 'CRITICAL' || x.severity === 'HIGH');
  const officers = many(r.c.db, "SELECT id, name, role FROM users WHERE active = 1 AND role <> 'MEMBER' ORDER BY name COLLATE NOCASE");
  const canCreate = can(r.user, 'audit.observe');
  const canRespond = can(r.user, 'audit.manage');
  const canVerify = can(r.user, 'audit.verify');
  const draftTitle = text(r.url.searchParams.get('title'),160);
  const draftFinding = text(r.url.searchParams.get('finding'),3000);
  const draftSeverityRaw = text(r.url.searchParams.get('severity'),10);
  const draftSeverity = SEVERITIES.includes(draftSeverityRaw) ? draftSeverityRaw : 'MEDIUM';
  const draftAreaRaw = text(r.url.searchParams.get('area'),30);
  const draftArea = AREAS.includes(draftAreaRaw) ? draftAreaRaw : 'OTHER';
  const draftSource = text(r.url.searchParams.get('source_reference'),160);
  const draftFinancialYear = text(r.url.searchParams.get('financial_year'),7);
  const draftReportReference = text(r.url.searchParams.get('audit_report_reference'),160);
  const hasDraft = Boolean(draftTitle || draftFinding || draftSource || draftReportReference);
  render(r, {
    title: 'Audit observations & assurance',
    body: html`
      <h1>Audit observations &amp; assurance</h1>
      <p class="muted">A controlled findings register: identify the issue, assign an accountable owner, capture management response, track remediation and require independent closure verification. This is an internal control workflow, not a statutory audit opinion.</p>
      <section class="grid-cards">
        <article class="card"><strong>${active.length}</strong><span>Open observations</span></article>
        <article class="card"><strong>${overdue.length}</strong><span>Past due</span></article>
        <article class="card"><strong>${critical.length}</strong><span>High / critical</span></article>
        <article class="card"><strong>${rows.filter(x => x.status === 'CLOSED').length}</strong><span>Verified closed</span></article>
      </section>
      ${canCreate ? html`
        <h2>Record a new observation</h2>
        <form method="post" action="/admin/assurance" class="form">
          <input type="hidden" name="_csrf" value="${r.csrf}">
          ${hasDraft ? html`<p class="notice">Prefilled from Society Data Trust. Review the wording and source records; this will create an accountable observation only after you submit.</p>` : ''}
          <label>Finding title<input name="title" maxlength="160" required value="${draftTitle}"></label>
          <label>What was observed?<textarea name="finding" rows="4" maxlength="3000" required>${draftFinding}</textarea></label>
          <div class="form-grid">
            <label>Risk severity<select name="severity" required>${SEVERITIES.map(x => html`<option value="${x}" ${x===draftSeverity?'selected':''}>${x}</option>`)}</select></label>
            <label>Control area<select name="area" required>${AREAS.map(x => html`<option value="${x}" ${x===draftArea?'selected':''}>${x.replaceAll('_',' ')}</option>`)}</select></label>
          </div>
          <label>Source / record reference<input name="source_reference" maxlength="160" placeholder="Voucher number, meeting, document or register reference" value="${draftSource}"></label>
          <div class="form-grid">
            <label>आर्थिक वर्ष / Financial year<input name="financial_year" maxlength="7" placeholder="2026-27" value="${draftFinancialYear}"><small>उदा. 2026-27; लागू असल्यासच भरा.</small></label>
            <label>ऑडिट रिपोर्ट संदर्भ<input name="audit_report_reference" maxlength="160" placeholder="Report number / page / paragraph" value="${draftReportReference}"></label>
          </div>
          <div class="form-grid">
            <label>निरीक्षणाशी संबंधित रक्कम (₹)<input name="amount_rupees" inputmode="decimal" placeholder="उदा. 12500.00"></label>
            <label>कायद्याचा / उपविधीचा संदर्भ<input name="statutory_reference" maxlength="240" placeholder="अहवालात नमूद असल्यास; स्वतंत्र पडताळणी करा"></label>
          </div>
          <div class="form-grid">
            <label>Accountable owner<select name="owner_user_id"><option value="">Unassigned</option>${officers.map(u => html`<option value="${u.id}">${u.name} · ${u.role}</option>`)}</select></label>
            <label>Target resolution date<input type="date" name="due_on"></label>
          </div>
          <button type="submit">Create observation</button>
        </form>
      ` : ''}
      <h2>Findings register</h2>
      ${table(
        [{label:'Reference'},{label:'Severity'},{label:'Finding / source'},{label:'Owner'},{label:'Due'},{label:'Status'},{label:'Workflow'}],
        rows.map(o => [
          o.reference_no,
          badge(o.severity, o.severity === 'CRITICAL' || o.severity === 'HIGH' ? 'bad' : o.severity === 'MEDIUM' ? 'warn' : 'muted'),
          html`<strong>${o.title}</strong><br><span class="muted">${o.area.replaceAll('_',' ')} · ${o.financial_year || 'FY not tagged'} · ${o.audit_report_reference || o.source_reference || 'No source reference'}</span><br>${o.finding}`,
          o.owner_name || 'Unassigned',
          o.due_on || '—',
          badge(STATUSES[o.status]?.[0] || o.status, STATUSES[o.status]?.[1] || 'muted'),
          html`<a href="/admin/assurance/${o.id}">Open record ↗</a>`
        ]),
        {empty:'No audit observations have been recorded.'}
      )}
      <p class="muted">Records shown: latest 300. Use the report export for a complete register when implemented. Do not include sensitive personal identifiers in findings.</p>
    `
  });
}

function observationDetail(r) {
  requireUser(r, 'audit.view');
  const id = idParam(r.params.id);
  const o = one(r.c.db, `
    SELECT o.*, c.name AS creator_name, owner.name AS owner_name, verifier.name AS verifier_name
      FROM audit_observations o JOIN users c ON c.id = o.created_by
      LEFT JOIN users owner ON owner.id = o.owner_user_id
      LEFT JOIN users verifier ON verifier.id = o.verified_by
     WHERE o.id = ?
  `, id);
  if (!o) throw new HttpError(404, 'Observation not found.');
  const officers = many(r.c.db, "SELECT id, name, role FROM users WHERE active = 1 AND role <> 'MEMBER' ORDER BY name COLLATE NOCASE");
  const events = many(r.c.db, `SELECT e.*,u.name AS actor_name FROM audit_observation_events e
    JOIN users u ON u.id=e.actor_id WHERE e.observation_id=? ORDER BY e.created_at DESC,e.id DESC`, id);
  const canVerify = can(r.user, 'audit.verify');
  render(r, {
    title: o.reference_no,
    body: html`
      <p><a href="/admin/assurance">← All observations</a></p>
      <h1>${o.reference_no} · ${o.title}</h1>
      <p>${badge(o.severity, o.severity === 'CRITICAL' || o.severity === 'HIGH' ? 'bad' : 'warn')} ${badge(STATUSES[o.status]?.[0] || o.status, STATUSES[o.status]?.[1] || 'muted')}</p>
      <section class="card">
        <h2>Original finding</h2>
        <p>${o.finding}</p>
        <dl class="kv"><dt>Area</dt><dd>${o.area.replaceAll('_',' ')}</dd><dt>Source reference</dt><dd>${o.source_reference || 'Not supplied'}</dd><dt>आर्थिक वर्ष</dt><dd>${o.financial_year || 'नोंद नाही'}</dd><dt>ऑडिट रिपोर्ट</dt><dd>${o.audit_report_reference || 'नोंद नाही'}</dd><dt>संबंधित रक्कम</dt><dd>${o.amount_paise == null ? 'नोंद नाही' : '₹' + (o.amount_paise / 100).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})}</dd><dt>कायद्याचा / उपविधीचा संदर्भ</dt><dd>${o.statutory_reference || 'नोंद नाही — तज्ज्ञ पडताळणी आवश्यक'}</dd><dt>Raised by</dt><dd>${o.creator_name}</dd><dt>Accountable owner</dt><dd>${o.owner_name || 'Unassigned'}</dd><dt>Target date</dt><dd>${o.due_on || 'Not set'}</dd><dt>Created</dt><dd>${o.created_at}</dd></dl>
      </section>
      <section class="card">
        <h2>अपरिवर्तनीय कृती इतिहास · Evidence trail</h2>
        <p class="muted">मूळ निरीक्षण आणि त्यानंतरच्या प्रतिसाद/पडताळणीची नोंद स्वतंत्र इतिहासात जोडली जाते. जुनी नोंद बदलून टाकता येत नाही.</p>
        ${events.length ? html`<ol class="timeline">${events.map(e => html`<li><strong>${e.event_type.replaceAll('_',' ')}</strong> · ${e.actor_name}<br><span class="muted">${e.created_at} · ${e.from_status || '—'} → ${e.to_status || '—'}</span>${e.note ? html`<p>${e.note}</p>` : ''}</li>`)}</ol>` : html`<p class="muted">इतिहास नोंद उपलब्ध नाही.</p>`}
      </section>
      <section class="card">
        <h2>Management response &amp; remediation</h2>
        <p><strong>Management response:</strong> ${o.management_response || 'Awaiting response'}</p>
        <p><strong>Corrective action:</strong> ${o.corrective_action || 'Not recorded'}</p>
        <p><strong>Evidence reference:</strong> ${o.evidence_reference || 'Not supplied'}</p>
        <p><strong>Responded by:</strong> ${o.responded_by ? o.responded_by : '—'} · ${o.responded_at || '—'}</p>
        ${can(r.user, 'audit.manage') && !['CLOSED','REJECTED'].includes(o.status) ? html`
          <h3>Update response and corrective action</h3>
          <form method="post" action="/admin/assurance/${o.id}/respond" class="form">
            <input type="hidden" name="_csrf" value="${r.csrf}">
            <label>Management response<textarea name="management_response" rows="3" maxlength="2000" required>${o.management_response || ''}</textarea></label>
            <label>Corrective action<textarea name="corrective_action" rows="3" maxlength="2000" required>${o.corrective_action || ''}</textarea></label>
            <label>Evidence reference / document ID<input name="evidence_reference" maxlength="200" required value="${o.evidence_reference || ''}"></label>
            <label>Reassign accountable owner<select name="owner_user_id"><option value="">Unassigned</option>${officers.map(u => html`<option value="${u.id}" ${Number(o.owner_user_id) === u.id ? 'selected' : ''}>${u.name} · ${u.role}</option>`)}</select></label>
            <label>Revised target date<input type="date" name="due_on" value="${o.due_on || ''}"></label>
            <button type="submit">Save response and remediation</button>
          </form>
        ` : ''}
      </section>
      <section class="card">
        <h2>Independent closure verification</h2>
        <p>Closure requires a management response, corrective action and an evidence reference. The verifier must be different from the original finding creator.</p>
        <p><strong>Verified by:</strong> ${o.verifier_name || 'Not verified'} · ${o.verified_at || '—'}</p>
        ${canVerify && o.status === 'REMEDIATION' && o.created_by !== r.user.id ? html`
          <form method="post" action="/admin/assurance/${o.id}/verify" class="form">
            <input type="hidden" name="_csrf" value="${r.csrf}">
            <label>Verification note<input name="closure_note" maxlength="500" required placeholder="Evidence checked and outcome"></label>
            <button type="submit">Verify and close finding</button>
          </form>
        ` : ''}
      </section>
    `
  });
}

function createObservation(r) {
  requireUser(r, 'audit.observe');
  const title = text(r.fields.title, 160);
  const finding = text(r.fields.finding, 3000);
  const severity = text(r.fields.severity, 10);
  const area = text(r.fields.area, 30);
  const source = text(r.fields.source_reference, 160) || null;
  const ownerRaw = text(r.fields.owner_user_id, 12);
  const ownerId = ownerRaw ? Number(ownerRaw) : null;
  const due = text(r.fields.due_on, 10) || null;
  const financialYear = text(r.fields.financial_year, 7) || null;
  const reportReference = text(r.fields.audit_report_reference, 160) || null;
  const amountRaw = text(r.fields.amount_rupees, 24);
  const amountMatch = /^(?:\d{1,12})(?:\.\d{1,2})?$/.test(amountRaw);
  const amountPaise = amountRaw ? Math.round(Number(amountRaw) * 100) : null;
  const statutoryReference = text(r.fields.statutory_reference, 240) || null;
  if (title.length < 5 || finding.length < 15) throw new UserError('Enter a meaningful title and finding (at least 15 characters).');
  if (!SEVERITIES.includes(severity) || !AREAS.includes(area)) throw new UserError('Choose a valid severity and control area.');
  if (!validFinancialYear(financialYear)) throw new UserError('आर्थिक वर्ष YYYY-YY स्वरूपात भरा; उदा. 2026-27.');
  if (amountRaw && (!amountMatch || !Number.isSafeInteger(amountPaise))) throw new UserError('रक्कम योग्य दशांश स्वरूपात भरा.');
  if (due && !validDate(due)) throw new UserError('Enter a valid target date.');
  if (ownerId && (!Number.isInteger(ownerId) || !one(r.c.db, "SELECT id FROM users WHERE id = ? AND active = 1 AND role <> 'MEMBER'", ownerId))) throw new UserError('Choose an active committee officer as owner.');
  let reference;
  transaction(r.c.db, () => {
    const year = new Date().getFullYear();
    const seq = nextCounter(r.c.db, `OBS:${year}`);
    reference = `OBS/${year}/${String(seq).padStart(4,'0')}`;
    const createdAt = new Date().toISOString();
    const {lastId} = run(r.c.db, `INSERT INTO audit_observations
      (reference_no,title,finding,severity,area,source_reference,financial_year,audit_report_reference,amount_paise,statutory_reference,owner_user_id,due_on,status,created_by,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      reference,title,finding,severity,area,source,financialYear,reportReference,amountPaise,statutoryReference,ownerId,due,'OPEN',r.user.id,createdAt);
    recordObservationEvent(r.c.db,{observationId:lastId,eventType:'CREATED',toStatus:'OPEN',note:'मूळ ऑडिट निरीक्षण नोंदवले.',metadata:{reference,financialYear,reportReference,amountPaise,statutoryReference},actorId:r.user.id,createdAt});
    appendAudit(r.c.db,{actorId:r.user.id,action:'AUDIT_OBSERVATION_CREATED',entity:'audit_observations',entityId:lastId,payload:{reference,severity,area,ownerId,due,financialYear,reportReference,amountPaise}});
  });
  flashRedirect(r,'/admin/assurance','ok',`Created ${reference}. Assign the response owner and target date.`);
}

function respondObservation(r) {
  requireUser(r,'audit.manage');
  const id=idParam(r.params.id);
  const o=one(r.c.db,'SELECT * FROM audit_observations WHERE id = ?',id);
  if(!o) throw new HttpError(404,'Observation not found.');
  if(['CLOSED','REJECTED'].includes(o.status)) throw new UserError('A closed observation cannot be changed.');
  const response=text(r.fields.management_response,2000);
  const action=text(r.fields.corrective_action,2000);
  const evidence=text(r.fields.evidence_reference,200);
  const ownerRaw=text(r.fields.owner_user_id,12);
  const ownerId=ownerRaw?Number(ownerRaw):null;
  const due=text(r.fields.due_on,10)||null;
  if(response.length<10||action.length<10||evidence.length<3) throw new UserError('Provide a meaningful response, corrective action and evidence reference.');
  if(due&&!validDate(due)) throw new UserError('Enter a valid target date.');
  if(ownerId&&(!Number.isInteger(ownerId)||!one(r.c.db,"SELECT id FROM users WHERE id = ? AND active = 1 AND role <> 'MEMBER'",ownerId))) throw new UserError('Choose an active committee officer as owner.');
  transaction(r.c.db,()=>{
    const respondedAt = new Date().toISOString();
    run(r.c.db,`UPDATE audit_observations SET management_response=?,corrective_action=?,evidence_reference=?,owner_user_id=?,due_on=?,status='REMEDIATION',responded_by=?,responded_at=? WHERE id=?`,
      response,action,evidence,ownerId,due,r.user.id,respondedAt,id);
    recordObservationEvent(r.c.db,{observationId:id,eventType:'MANAGEMENT_RESPONSE_UPDATED',fromStatus:o.status,toStatus:'REMEDIATION',note:'व्यवस्थापन प्रतिसाद, सुधारात्मक कृती आणि पुरावा संदर्भ नोंदवला.',metadata:{ownerId,due,evidenceReference:evidence},actorId:r.user.id,createdAt:respondedAt});
    appendAudit(r.c.db,{actorId:r.user.id,action:'AUDIT_REMEDIATION_UPDATED',entity:'audit_observations',entityId:id,payload:{reference:o.reference_no,ownerId,due,evidenceReference:evidence}});
  });
  flashRedirect(r,`/admin/assurance/${id}`,'ok','Management response and remediation saved.');
}

function verifyObservation(r) {
  requireUser(r,'audit.verify');
  const id=idParam(r.params.id);
  const o=one(r.c.db,'SELECT * FROM audit_observations WHERE id = ?',id);
  if(!o) throw new HttpError(404,'Observation not found.');
  if(o.status!=='REMEDIATION') throw new UserError('Only observations with a recorded remediation can be verified.');
  if(o.created_by===r.user.id) throw new UserError('The finding creator cannot verify its closure.');
  if(!o.management_response||!o.corrective_action||!o.evidence_reference) throw new UserError('Response, corrective action and evidence reference are required.');
  const note=text(r.fields.closure_note,500);
  if(note.length<8) throw new UserError('Enter a verification note describing what was checked.');
  transaction(r.c.db,()=>{
    const verifiedAt = new Date().toISOString();
    run(r.c.db,"UPDATE audit_observations SET status='CLOSED',verified_by=?,verified_at=?,closure_note=? WHERE id=? AND status='REMEDIATION'",
      r.user.id,verifiedAt,note,id);
    recordObservationEvent(r.c.db,{observationId:id,eventType:'CLOSED_VERIFIED',fromStatus:'REMEDIATION',toStatus:'CLOSED',note,metadata:{evidenceReference:o.evidence_reference},actorId:r.user.id,createdAt:verifiedAt});
    appendAudit(r.c.db,{actorId:r.user.id,action:'AUDIT_OBSERVATION_VERIFIED_CLOSED',entity:'audit_observations',entityId:id,payload:{reference:o.reference_no,note}});
  });
  flashRedirect(r,'/admin/assurance','ok',`Verified and closed ${o.reference_no}.`);
}

export function adminAssuranceRoutes(router) {
  router
    .get('/admin/assurance',observationsPage)
    .post('/admin/assurance',createObservation,{back:'/admin/assurance'})
    .get('/admin/assurance/:id',observationDetail)
    .post('/admin/assurance/:id/respond',respondObservation,{back:(p)=>`/admin/assurance/${p.id}`})
    .post('/admin/assurance/:id/verify',verifyObservation,{back:(p)=>`/admin/assurance/${p.id}`});
}
