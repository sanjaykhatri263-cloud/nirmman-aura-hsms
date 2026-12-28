import { istDate } from './dates.js';
import { many, one } from './db.js';
import { badge, card, fmtDate, html, table } from './html.js';
import { render, requireUser } from './pages/common.js';

const KIND_LABELS = {
  CORRECTION: 'Profile correction',
  MAINTENANCE: 'Maintenance',
  GRIEVANCE: 'Grievance',
  ERASURE: 'Data request',
};

function ageDays(today, value) {
  if (!value) return 0;
  const date = String(value).slice(0, 10);
  return Math.max(0, Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86400000));
}

/**
 * Transparent member-service intelligence, calculated from the service desk and linked work orders.
 * It does not infer satisfaction, contractual SLAs or closure turnaround: the current request
 * schema does not retain a reliable resolved_at timestamp or member feedback score.
 */
export function serviceExperienceSnapshot(db, today = istDate()) {
  const totals = one(db, `SELECT COUNT(*) AS total,
    SUM(CASE WHEN status='OPEN' THEN 1 ELSE 0 END) AS open,
    SUM(CASE WHEN status='DONE' THEN 1 ELSE 0 END) AS closed,
    SUM(CASE WHEN status='DONE' AND resolved_at IS NOT NULL THEN 1 ELSE 0 END) AS resolved_with_timestamp,
    SUM(CASE WHEN status='OPEN' AND assignee_user_id IS NULL THEN 1 ELSE 0 END) AS unassigned,
    SUM(CASE WHEN status='OPEN' AND (progress_note IS NULL OR trim(progress_note)='') THEN 1 ELSE 0 END) AS without_member_update,
    SUM(CASE WHEN status='OPEN' AND (progress_note IS NULL OR trim(progress_note)='') AND date(created_at)<=date(?,'-7 day') THEN 1 ELSE 0 END) AS aged_without_update,
    SUM(CASE WHEN status='OPEN' AND progress_note IS NOT NULL AND trim(progress_note)<>'' AND date(COALESCE(updated_at,created_at))<=date(?,'-7 day') THEN 1 ELSE 0 END) AS stale_update
    FROM member_requests`, today, today);

  const categories = many(db, `SELECT kind, COUNT(*) AS total,
    SUM(CASE WHEN status='OPEN' THEN 1 ELSE 0 END) AS open,
    SUM(CASE WHEN status='DONE' THEN 1 ELSE 0 END) AS closed
    FROM member_requests GROUP BY kind ORDER BY open DESC,total DESC,kind`);

  const owners = many(db, `SELECT COALESCE(u.name,'Unassigned') AS owner,
    COUNT(*) AS open_count,
    SUM(CASE WHEN q.progress_note IS NULL OR trim(q.progress_note)='' THEN 1 ELSE 0 END) AS no_update,
    SUM(CASE WHEN date(q.created_at)<=date(?,'-7 day') THEN 1 ELSE 0 END) AS aged
    FROM member_requests q LEFT JOIN users u ON u.id=q.assignee_user_id
    WHERE q.status='OPEN'
    GROUP BY q.assignee_user_id,u.name
    ORDER BY open_count DESC,owner COLLATE NOCASE LIMIT 20`, today);

  const links = one(db, `SELECT
    SUM(CASE WHEN EXISTS (SELECT 1 FROM work_orders w WHERE w.member_request_id=q.id) THEN 1 ELSE 0 END) AS linked_requests,
    SUM(CASE WHEN q.kind='MAINTENANCE' AND NOT EXISTS (SELECT 1 FROM work_orders w WHERE w.member_request_id=q.id) THEN 1 ELSE 0 END) AS maintenance_without_job,
    SUM(CASE WHEN EXISTS (SELECT 1 FROM work_orders w WHERE w.member_request_id=q.id AND w.status IN ('OPEN','IN_PROGRESS')) THEN 1 ELSE 0 END) AS with_active_job,
    SUM(CASE WHEN EXISTS (SELECT 1 FROM work_orders w WHERE w.member_request_id=q.id AND w.status='COMPLETED') THEN 1 ELSE 0 END) AS with_completed_job
    FROM member_requests q`);

  const feedbackStats = one(db, `SELECT COUNT(*) AS responses,
      SUM(CASE WHEN rating<=2 THEN 1 ELSE 0 END) AS follow_up
    FROM member_request_feedback`);
  const feedbackFollowups = many(db, `SELECT f.request_id,f.rating,f.created_at,q.status,
      fl.wing,fl.number
    FROM member_request_feedback f
    JOIN member_requests q ON q.id=f.request_id
    LEFT JOIN flats fl ON fl.id=q.flat_id
    WHERE f.rating<=2
    ORDER BY f.created_at DESC,f.id DESC LIMIT 30`);

  const rows = many(db, `SELECT q.id,q.kind,q.status,q.created_at,q.updated_at,q.progress_note,
      f.wing,f.number,u.name AS officer,
      (SELECT COUNT(*) FROM work_orders w WHERE w.member_request_id=q.id) AS job_count,
      (SELECT GROUP_CONCAT(w.id || ':' || w.status, ', ') FROM work_orders w WHERE w.member_request_id=q.id) AS jobs
    FROM member_requests q
    LEFT JOIN flats f ON f.id=q.flat_id
    LEFT JOIN users u ON u.id=q.assignee_user_id
    WHERE q.status='OPEN'
    ORDER BY q.created_at ASC,q.id ASC LIMIT 60`).map((q) => {
      const age = ageDays(today, q.created_at);
      const lastTouch = q.updated_at || q.created_at;
      return {
        ...q,
        ageDays: age,
        noMemberUpdate: !q.progress_note || !q.progress_note.trim(),
        daysSinceUpdate: ageDays(today, lastTouch),
      };
    });

  const ageBands = [
    { label: '0–6 days', count: rows.filter((q) => q.ageDays < 7).length },
    { label: '7–13 days', count: rows.filter((q) => q.ageDays >= 7 && q.ageDays < 14).length },
    { label: '14–29 days', count: rows.filter((q) => q.ageDays >= 14 && q.ageDays < 30).length },
    { label: '30+ days', count: rows.filter((q) => q.ageDays >= 30).length },
  ];

  const monthly = many(db, `SELECT strftime('%Y-%m',created_at) AS month, COUNT(*) AS received,
      SUM(CASE WHEN kind='MAINTENANCE' THEN 1 ELSE 0 END) AS maintenance
    FROM member_requests
    WHERE date(created_at)>=date(?,'-5 months','start of month')
    GROUP BY strftime('%Y-%m',created_at)
    ORDER BY month`, today);

  return {
    today,
    totals: Object.fromEntries(Object.entries(totals).map(([key,value]) => [key, value ?? 0])),
    categories,
    owners,
    links: Object.fromEntries(Object.entries(links).map(([key,value]) => [key, value ?? 0])),
    feedbackStats: Object.fromEntries(Object.entries(feedbackStats).map(([key,value]) => [key, value ?? 0])),
    feedbackFollowups,
    rows,
    ageBands,
    monthly,
  };
}

function serviceExperiencePage(r) {
  requireUser(r, 'admin.view');
  const s = serviceExperienceSnapshot(r.c.db);
  const t = s.totals;
  const openRows = s.rows.map((q) => [
    html`<strong>#${q.id}</strong><br><small>${q.wing ? `${q.wing}-${q.number}` : 'Flat not linked'}</small>`,
    KIND_LABELS[q.kind] ?? q.kind,
    fmtDate(q.created_at.slice(0,10)),
    q.ageDays >= 30 ? badge(`${q.ageDays} days`, 'bad') : q.ageDays >= 14 ? badge(`${q.ageDays} days`, 'warn') : `${q.ageDays} days`,
    q.officer || badge('Needs owner','warn'),
    q.noMemberUpdate ? badge('No progress shared','warn') : q.daysSinceUpdate >= 7 ? badge(`Update ${q.daysSinceUpdate}d ago`,'warn') : badge('Progress shared','good'),
    q.job_count ? html`<a href="/admin/work-orders">${q.job_count} job(s) · ${q.jobs}</a>` : q.kind === 'MAINTENANCE' ? badge('No linked job','warn') : '—',
    html`<a href="/admin/service-cases/${q.id}">Open case file ↗</a>`,
  ]);

  const categoryRows = s.categories.map((x) => [
    KIND_LABELS[x.kind] ?? x.kind,
    String(x.total),
    String(x.open),
    String(x.closed),
    x.open ? badge('Active queue','warn') : badge('No open items','good'),
  ]);
  const ownerRows = s.owners.map((x) => [
    x.owner,
    String(x.open_count),
    String(x.aged),
    String(x.no_update),
    x.open_count ? html`<a href="/admin/requests">Review queue ↗</a>` : '—',
  ]);

  render(r, { title: 'Member service experience', body: html`
    <header class="page-heading">
      <p class="eyebrow">AURA INTELLIGENCE · RESIDENT EXPERIENCE</p>
      <h1>Member Service Experience 360°</h1>
      <p class="muted">A transparent view of how member requests move from receipt to accountable ownership, visible progress and linked maintenance delivery. Use it to improve follow-through—not to rate people or infer satisfaction.</p>
      <p><a href="/admin/society-brain">Society Intelligence Brain ↗</a> · <a href="/admin/requests">Service desk ↗</a> · <a href="/admin/today">Today’s brief ↗</a></p>
    </header>

    <section class="grid-cards" aria-label="Member service metrics">
      ${card('Requests received',String(t.total),'All recorded requests')}
      ${card('Open requests',String(t.open),'Currently awaiting closure',t.open?'warn':'good')}
      ${card('Need an owner',String(t.unassigned),'Open requests without an officer',t.unassigned?'warn':'good')}
      ${card('No member-visible update',String(t.without_member_update),'Open requests with no progress note',t.without_member_update?'warn':'good')}
      ${card('7+ days without an update',String(t.aged_without_update+t.stale_update),'A follow-up prompt, not an SLA breach',(t.aged_without_update+t.stale_update)?'warn':'good')}
      ${card('Linked maintenance requests',String(s.links.linked_requests),'At least one work order linked')}
      ${card('Feedback responses',String(s.feedbackStats.responses),'Member-submitted ratings')}
      ${card('Low ratings to follow up',String(s.feedbackStats.follow_up),'Human follow-up prompt',s.feedbackStats.follow_up?'warn':'good')}
    </section>

    <section class="panel">
      <h2>Request ageing profile</h2>
      <p class="muted">Age is measured from the recorded submission date. These are operating bands, not statutory or contractual service levels. This table covers the oldest 60 open requests; headline totals cover the full register.</p>
      ${table([{label:'Age band'},{label:'Open requests',align:'right'},{label:'Attention'}],s.ageBands.map((x)=>[
        x.label,String(x.count),x.count ? (x.label==='30+ days'?badge('Escalate review','bad'):x.label==='14–29 days'?badge('Follow up','warn'):badge('Monitor','info')) : badge('None','good')
      ]))}
    </section>

    <section class="panel">
      <h2>Open request follow-through</h2>
      <p class="muted">No request text or personal contact details are shown here. Open the service desk to review the source record and make any change.</p>
      ${table([{label:'Reference / flat'},{label:'Category'},{label:'Received'},{label:'Age'},{label:'Accountable officer'},{label:'Member update'},{label:'Maintenance link'},{label:'Source'}],openRows,{empty:'No open requests are recorded.'})}
    </section>

    <section class="panel">
      <h2>Category mix</h2>
      ${table([{label:'Request category'},{label:'Total'},{label:'Open'},{label:'Closed'},{label:'Queue'}],categoryRows,{empty:'No member requests have been recorded.'})}
    </section>

    <section class="panel">
      <h2>Accountability workload</h2>
      <p class="muted">Workload counts show assigned open requests, not performance or quality. An unassigned row is a triage queue, not an individual failure.</p>
      ${table([{label:'Officer / queue'},{label:'Open requests'},{label:'7+ days'},{label:'No progress note'},{label:'Next step'}],ownerRows,{empty:'No open request workload.'})}
    </section>

    <section class="panel">
      <h2>Request-to-maintenance traceability</h2>
      <div class="grid-cards">
        ${card('Requests with a linked job',String(s.links.linked_requests),'At least one work order')}
        ${card('Maintenance requests without a job',String(s.links.maintenance_without_job),'Review whether a work order is required',s.links.maintenance_without_job?'warn':'good')}
        ${card('Requests with active jobs',String(s.links.with_active_job),'Work order still open or in progress')}
        ${card('Requests with completed jobs',String(s.links.with_completed_job),'At least one completed work order')}
      </div>
      <p class="muted">A linked job is not proof of satisfactory completion. Review work notes, vendor evidence and the member-visible progress record before resolving a request.</p>
    </section>

    <section class="panel">
      <h2>Member feedback follow-up</h2>
      <p class="muted">Ratings of 1 or 2 are surfaced for a human conversation. They are member-reported signals, not a satisfaction survey, a finding of fault or an automatic request reopening. Comments remain in the member's own portal and are not exposed in this summary.</p>
      ${table([{label:'Request'},{label:'Flat'},{label:'Rating'},{label:'Submitted'},{label:'Status'}],s.feedbackFollowups.map((x)=>[
        html`<a href="/admin/requests">Request #${x.request_id} ↗</a>`,
        x.wing ? `${x.wing}-${x.number}` : 'Not linked',
        badge(`${x.rating}/5`,'warn'),
        fmtDate(x.created_at.slice(0,10)),
        x.status === 'DONE' ? badge('Closed','muted') : badge('Open','info'),
      ]),{empty:'No low ratings have been submitted.'})}
    </section>

    <section class="panel">
      <h2>Recent request volume</h2>
      ${table([{label:'Month'},{label:'Requests received',align:'right'},{label:'Maintenance',align:'right'}],s.monthly.map((x)=>[x.month,String(x.received),String(x.maintenance)]),{empty:'No requests in the six-month reporting window.'})}
    </section>

    <section class="notice">
      <h2>Interpretation & data limits</h2>
      <p>This view reports only what has been entered. The current request record does not retain a reliable resolved-at timestamp or a member satisfaction score, so the system deliberately does not calculate average resolution time, SLA compliance, satisfaction or officer rankings. A progress note indicates that an update was recorded; it does not prove that the member read it.</p>
    </section>
  `});
}

export function serviceExperienceRoutes(router) {
  router.get('/admin/service-experience', serviceExperiencePage);
}
