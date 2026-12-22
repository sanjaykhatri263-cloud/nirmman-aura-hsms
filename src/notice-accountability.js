import { many, one } from './db.js';
import { badge, fmtDateTime, html, table } from './html.js';
import { HttpError } from './http.js';
import { idParam, labelOf, NOTICE_AUDIENCES, render, requireUser } from './pages/common.js';

function eligibleRecipients(db, audience) {
  if (audience === 'COMMITTEE') return many(db, "SELECT id,name,role,flat_id,email,phone FROM users WHERE active=1 AND role!='MEMBER' ORDER BY name");
  if (audience === 'OWNERS') return many(db, "SELECT id,name,role,flat_id,email,phone FROM users WHERE active=1 AND role='MEMBER' AND relation IN ('OWNER','CO_OWNER') ORDER BY name");
  return many(db, "SELECT id,name,role,flat_id,email,phone FROM users WHERE active=1 AND role='MEMBER' ORDER BY name");
}

function overview(r) {
  requireUser(r, 'admin.view');
  const notices = many(r.c.db, 'SELECT n.*,u.name AS publisher FROM notices n LEFT JOIN users u ON u.id=n.published_by ORDER BY n.id DESC LIMIT 100');
  const rows = notices.map((n) => {
    const people = eligibleRecipients(r.c.db, n.audience);
    const eligible = people.length;
    const acknowledged = people.filter((person) => one(r.c.db, 'SELECT 1 AS yes FROM notice_acknowledgements WHERE notice_id=? AND user_id=?', n.id, person.id)).length;
    return [html`<a href="/admin/notice-accountability/${n.id}">${n.title}</a>`, labelOf(Object.fromEntries(NOTICE_AUDIENCES), n.audience), fmtDateTime(n.published_at), n.publisher || '—', String(eligible), String(acknowledged), String(Math.max(0, eligible-acknowledged)), eligible ? Math.round(acknowledged*100/eligible)+'%' : '—'];
  });
  render(r, { title:'Notice accountability', body:html`
    <h1>Communication accountability</h1>
    <p class="muted">A transparent view of portal acknowledgements, follow-up gaps and the current eligible audience. Open a notice to see account-level status.</p>
    ${table([{label:'Notice'},{label:'Audience'},{label:'Published'},{label:'Publisher'},{label:'Eligible'},{label:'Acknowledged'},{label:'Pending'},{label:'Coverage'}],rows,{empty:'No notices have been published yet.'})}
    <p class="notice">Counts are based on currently active accounts matching each notice audience. An in-app acknowledgement records an authenticated account action only; it is not proof of external delivery, reading, understanding or legal service.</p>
    <p><a href="/admin/notices">Publish or review notices →</a></p>
  ` });
}

function detail(r) {
  requireUser(r, 'admin.view');
  const id=idParam(r.params.id);
  const notice=one(r.c.db,'SELECT n.*,u.name AS publisher FROM notices n LEFT JOIN users u ON u.id=n.published_by WHERE n.id=?',id);
  if(!notice) throw new HttpError(404,'Notice not found');
  const recipients=eligibleRecipients(r.c.db,notice.audience);
  const rows=recipients.map((person)=>{
    const ack=one(r.c.db,'SELECT acknowledged_at FROM notice_acknowledgements WHERE notice_id=? AND user_id=?',id,person.id);
    const flat=person.flat_id?one(r.c.db,'SELECT wing,number FROM flats WHERE id=?',person.flat_id):null;
    return [person.name,flat?flat.wing+'-'+flat.number:person.role,ack?badge('Acknowledged','good'):badge('Pending','warn'),ack?fmtDateTime(ack.acknowledged_at):'—',person.email||person.phone||'No contact on file'];
  });
  const count=recipients.filter((person)=>one(r.c.db,'SELECT 1 AS yes FROM notice_acknowledgements WHERE notice_id=? AND user_id=?',id,person.id)).length;
  render(r,{title:'Notice status',body:html`
    <p><a href="/admin/notice-accountability">← All communications</a></p>
    <h1>${notice.title}</h1><p class="muted">Published ${fmtDateTime(notice.published_at)} by ${notice.publisher||'—'} · ${labelOf(Object.fromEntries(NOTICE_AUDIENCES),notice.audience)}</p>
    <section class="grid-cards">${badge('Eligible '+recipients.length,'info')}${badge('Acknowledged '+count,'good')}${badge('Pending '+Math.max(0,recipients.length-count),recipients.length>count?'warn':'good')}</section>
    <p class="prewrap">${notice.body}</p>
    ${table([{label:'Account'},{label:'Flat / role'},{label:'Status'},{label:'Acknowledged at'},{label:'Contact on file'}],rows,{empty:'No currently eligible accounts.'})}
    <p class="notice">Acknowledgement is a recorded in-app action by the signed-in account. It does not prove the notice was delivered outside this portal, read or understood by the intended person, or legally served. Current audience membership is used for this view; it is not a frozen recipient snapshot from publication time.</p>
  `});
}

export function noticeAccountabilityRoutes(router) {
  router.get('/admin/notice-accountability', overview).get('/admin/notice-accountability/:id', detail);
}