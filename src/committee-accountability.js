import { addDays, istDate } from './dates.js';
import { many } from './db.js';
import { badge, card, html, table } from './html.js';
import { render, requireUser } from './pages/common.js';

/**
 * Transparent committee workload and assurance snapshot.
 * It deliberately avoids composite scores or rankings: the source registers
 * do not contain enough context to judge an individual's performance.
 */
export function committeeAccountabilitySnapshot(db, today = istDate()) {
  const since = addDays(today, -89);
  const officers = many(db, "SELECT id, name, role FROM users WHERE active = 1 AND role <> 'MEMBER' ORDER BY name COLLATE NOCASE");
  const byId = new Map(officers.map(o => [o.id, {
    ...o, openAssigned: 0, overdueAssigned: 0, pendingReviews: 0,
    verifiedReviews90d: 0, returnedReviews90d: 0,
  }]));
  const addCounts = (rows, field) => {
    for (const row of rows) {
      const officer = byId.get(row.officer_id);
      if (officer) officer[field] += Number(row.count || 0);
    }
  };
  addCounts(many(db, \`SELECT assignee_user_id AS officer_id, COUNT(*) AS count
    FROM committee_actions WHERE status IN ('OPEN','IN_PROGRESS') AND assignee_user_id IS NOT NULL
    GROUP BY assignee_user_id\`), 'openAssigned');
  addCounts(many(db, \`SELECT assignee_user_id AS officer_id, COUNT(*) AS count
    FROM work_orders WHERE status IN ('OPEN','IN_PROGRESS') AND assignee_user_id IS NOT NULL
    GROUP BY assignee_user_id\`), 'openAssigned');
  addCounts(many(db, \`SELECT owner_user_id AS officer_id, COUNT(*) AS count
    FROM contract_obligations WHERE status IN ('OPEN','IN_PROGRESS') AND owner_user_id IS NOT NULL
    GROUP BY owner_user_id\`), 'openAssigned');
  addCounts(many(db, \`SELECT assignee_user_id AS officer_id, COUNT(*) AS count
    FROM member_requests WHERE status = 'OPEN' AND assignee_user_id IS NOT NULL
    GROUP BY assignee_user_id\`), 'openAssigned');

  addCounts(many(db, \`SELECT assignee_user_id AS officer_id, COUNT(*) AS count
    FROM committee_actions WHERE status IN ('OPEN','IN_PROGRESS') AND assignee_user_id IS NOT NULL AND due_on < ?
    GROUP BY assignee_user_id\`, today), 'overdueAssigned');
  addCounts(many(db, \`SELECT assignee_user_id AS officer_id, COUNT(*) AS count
    FROM work_orders WHERE status IN ('OPEN','IN_PROGRESS') AND assignee_user_id IS NOT NULL AND due_on < ?
    GROUP BY assignee_user_id\`, today), 'overdueAssigned');
  addCounts(many(db, \`SELECT owner_user_id AS officer_id, COUNT(*) AS count
    FROM contract_obligations WHERE status IN ('OPEN','IN_PROGRESS') AND owner_user_id IS NOT NULL AND due_on < ?
    GROUP BY owner_user_id\`, today), 'overdueAssigned');

  addCounts(many(db, \`SELECT completed_by AS officer_id, COUNT(*) AS count
    FROM committee_actions WHERE status = 'DONE' AND closure_review_status = 'PENDING' AND completed_by IS NOT NULL
    GROUP BY completed_by\`), 'pendingReviews');
  addCounts(many(db, \`SELECT actor_id AS officer_id, COUNT(*) AS count
    FROM committee_action_events WHERE event_type = 'CLOSURE_VERIFIED' AND date(created_at) >= ?
    GROUP BY actor_id\`, since), 'verifiedReviews90d');
  addCounts(many(db, \`SELECT actor_id AS officer_id, COUNT(*) AS count
    FROM committee_action_events WHERE event_type = 'CLOSURE_RETURNED' AND date(created_at) >= ?
    GROUP BY actor_id\`, since), 'returnedReviews90d');

  const rows = [...byId.values()].sort((a,b) =>
    b.overdueAssigned - a.overdueAssigned || b.openAssigned - a.openAssigned || a.name.localeCompare(b.name));
  const totals = rows.reduce((sum, x) => ({
    openAssigned: sum.openAssigned + x.openAssigned,
    overdueAssigned: sum.overdueAssigned + x.overdueAssigned,
    pendingReviews: sum.pendingReviews + x.pendingReviews,
    verifiedReviews90d: sum.verifiedReviews90d + x.verifiedReviews90d,
    returnedReviews90d: sum.returnedReviews90d + x.returnedReviews90d,
  }), { openAssigned: 0, overdueAssigned: 0, pendingReviews: 0, verifiedReviews90d: 0, returnedReviews90d: 0 });
  const unassigned = {
    actions: many(db, "SELECT COUNT(*) AS n FROM committee_actions WHERE status IN ('OPEN','IN_PROGRESS') AND assignee_user_id IS NULL")[0].n,
    workOrders: many(db, "SELECT COUNT(*) AS n FROM work_orders WHERE status IN ('OPEN','IN_PROGRESS') AND assignee_user_id IS NULL")[0].n,
    obligations: many(db, "SELECT COUNT(*) AS n FROM contract_obligations WHERE status IN ('OPEN','IN_PROGRESS') AND owner_user_id IS NULL")[0].n,
    requests: many(db, "SELECT COUNT(*) AS n FROM member_requests WHERE status = 'OPEN' AND assignee_user_id IS NULL")[0].n,
  };
  return { today, since, rows, totals, unassigned, unassignedTotal: Object.values(unassigned).reduce((a,b)=>a+b,0) };
}

function committeeAccountabilityPage(r) {
  requireUser(r, 'admin.view');
  const snapshot = committeeAccountabilitySnapshot(r.c.db);
  const { totals, rows } = snapshot;
  render(r, { title: 'Committee accountability', body: html\`
    <header class="page-heading">
      <p class="eyebrow">GOVERNANCE · DELIVERY · INDEPENDENT ASSURANCE</p>
      <h1>Committee Accountability Snapshot</h1>
      <p class="muted">A factual view of recorded workload, overdue commitments and independent closure reviews. Current workload is a live snapshot; review decisions cover \${snapshot.since} to \${snapshot.today} (90 calendar days).</p>
    </header>
    <section class="grid-cards" aria-label="Committee accountability totals">
      \${card('Open assigned work', String(totals.openAssigned), 'Across actions, work orders, contracts and resident requests')}
      \${card('Overdue assigned work', String(totals.overdueAssigned), 'Open items with a recorded target date in the past', totals.overdueAssigned ? 'warn' : 'good')}
      \${card('Closures awaiting review', String(totals.pendingReviews), 'Submitted but not independently checked', totals.pendingReviews ? 'warn' : 'good')}
      \${card('Independent reviews · 90 days', String(totals.verifiedReviews90d + totals.returnedReviews90d), \`\${totals.verifiedReviews90d} verified · \${totals.returnedReviews90d} returned\`)}
    </section>
    <section class="panel">
      <h2>Officer workload & assurance activity</h2>
      \${table([{label:'Officer'},{label:'Open assigned'},{label:'Overdue'},{label:'Awaiting closure review'},{label:'Verified reviews · 90d'},{label:'Returned reviews · 90d'}],
        rows.map(x => [
          html\`<strong>\${x.name}</strong><small class="muted">\${x.role}</small>\`,
          String(x.openAssigned),
          x.overdueAssigned ? badge(String(x.overdueAssigned), 'warn') : '0',
          String(x.pendingReviews),
          String(x.verifiedReviews90d),
          String(x.returnedReviews90d),
        ]),
        {empty:'No active office-bearer accounts are recorded.'})}
    </section>
    <section class="panel">
      <h2>Work without a registered internal owner</h2>
      <p class="muted">These records are visible as unassigned in their source registers. External group owners and vendor responsibility may not be represented as an internal officer assignment.</p>
      \${table([{label:'Register'},{label:'Open records without officer assignment'},{label:'Next step'}], [
        ['Committee actions', String(snapshot.unassigned.actions), html\`<a href="/admin/actions">Assign or confirm owner</a>\`],
        ['Work orders', String(snapshot.unassigned.workOrders), html\`<a href="/admin/work-orders">Review internal accountability</a>\`],
        ['Contract obligations', String(snapshot.unassigned.obligations), html\`<a href="/admin/contracts">Confirm accountable officer</a>\`],
        ['Resident requests', String(snapshot.unassigned.requests), html\`<a href="/admin/requests">Triage and assign</a>\`],
      ])}
    </section>
    <p class="notice"><strong>How to interpret this page:</strong> This is not an employee appraisal, committee ranking or performance score. It does not account for task complexity, approved dependencies, absence, external sub-committees, reassignment history or work not entered into HSMS. Open counts reflect current registered assignments; independent review counts are based on event history during the stated 90-day window. Always open the source register before drawing conclusions.</p>
    <p><a href="/admin/my-work">My work & reviews</a> · <a href="/admin/tasks">All society tasks</a> · <a href="/admin/committee-briefing">Committee briefing pack</a></p>
  \`});
}

export function committeeAccountabilityRoutes(router) {
  router.get('/admin/committee-accountability', committeeAccountabilityPage);
}
