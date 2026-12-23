import { can } from './auth.js';
import { addDays, istDate } from './dates.js';
import { many } from './db.js';
import { badge, card, fmtDate, html, table } from './html.js';
import { render, requireUser } from './pages/common.js';

/**
 * Read-only bridge from committee decisions to accountable execution.
 * It deliberately does not infer legal validity, create work orders, or close actions.
 */
function resolutionExecutionPage(r) {
  requireUser(r, 'admin.view');
  const db = r.c.db;
  const today = istDate();
  const actions = many(db, `SELECT a.*, u.name AS officer, m.title AS meeting_title,
      m.meeting_on, x.resolution_no, x.title AS resolution_title, x.outcome AS resolution_outcome,
      x.evidence_reference AS resolution_evidence
    FROM committee_actions a
    LEFT JOIN users u ON u.id = a.assignee_user_id
    LEFT JOIN committee_meetings m ON m.id = a.meeting_id
    LEFT JOIN meeting_resolutions x ON x.id = a.resolution_id
    ORDER BY CASE WHEN a.status IN ('DONE','CANCELLED') THEN 1 ELSE 0 END,
      CASE WHEN a.due_on IS NULL THEN 1 ELSE 0 END, a.due_on, a.id DESC
    LIMIT 500`);
  const resolutions = many(db, `SELECT x.*, m.title AS meeting_title, m.meeting_on,
      (SELECT COUNT(*) FROM committee_actions a WHERE a.resolution_id = x.id) AS action_count
    FROM meeting_resolutions x
    JOIN committee_meetings m ON m.id = x.meeting_id
    ORDER BY x.created_at DESC LIMIT 300`);

  const open = actions.filter(a => ['OPEN', 'IN_PROGRESS'].includes(a.status));
  const overdue = open.filter(a => a.due_on && a.due_on < today);
  const unassigned = open.filter(a => !a.assignee_user_id);
  const dueSoon = open.filter(a => a.due_on && a.due_on >= today && a.due_on <= addDays(today, 7));
  const completedWithoutEvidence = actions.filter(a => a.status === 'DONE' && !String(a.closure_note || '').trim());
  const passedWithoutAction = resolutions.filter(x => x.outcome === 'PASSED' && x.action_count === 0);

  const attention = [
    ...overdue.map(a => ({ tone: 'bad', title: a.title, reason: `Overdue since ${fmtDate(a.due_on)}`, owner: a.officer || a.assigned_to || 'No named officer', href: '/admin/actions', next: 'Review the delay and record the next step.' })),
    ...unassigned.map(a => ({ tone: 'warn', title: a.title, reason: 'No registered officer is assigned', owner: a.assigned_to || 'Unassigned', href: '/admin/actions', next: 'Assign an accountable committee officer.' })),
    ...dueSoon.map(a => ({ tone: 'warn', title: a.title, reason: `Due ${fmtDate(a.due_on)}`, owner: a.officer || a.assigned_to || 'No named officer', href: '/admin/my-work', next: 'Confirm progress and evidence before the due date.' })),
    ...completedWithoutEvidence.map(a => ({ tone: 'warn', title: a.title, reason: 'Marked done without a closure note in the current record', owner: a.officer || a.assigned_to || '—', href: '/admin/actions', next: 'Review the source record; do not assume completion is evidenced.' })),
  ].slice(0, 30);

  const progressRows = actions.map(a => [
    html`<strong>${a.title}</strong><br><small>${a.resolution_no ? a.resolution_no + ' · ' + a.resolution_title : a.meeting_title ? 'Meeting action · ' + a.meeting_title : 'Operational action'}</small>`,
    a.officer || a.assigned_to || 'Unassigned',
    a.due_on ? fmtDate(a.due_on) : 'No due date',
    badge(a.status.replace('_', ' '), a.status === 'DONE' ? 'good' : a.status === 'CANCELLED' ? 'muted' : a.due_on && a.due_on < today ? 'bad' : 'warn'),
    a.closure_note ? 'Closure note recorded' : a.status === 'DONE' ? 'Review evidence' : 'Awaiting closure',
  ]);

  const decisionRows = resolutions.map(x => [
    html`<strong>${x.resolution_no}</strong><br>${x.title}`,
    x.meeting_title + ' · ' + fmtDate(x.meeting_on),
    badge(x.outcome, x.outcome === 'PASSED' ? 'good' : x.outcome === 'REJECTED' ? 'bad' : 'warn'),
    String(x.action_count),
    x.action_count ? 'Follow-up linked' : x.outcome === 'PASSED' ? 'Review whether follow-up is required' : 'No execution action expected from this view',
  ]);

  render(r, { title: 'Resolution execution assurance', body: html`
    <header class="page-heading">
      <p class="eyebrow">GOVERNANCE · EXECUTION · ACCOUNTABILITY</p>
      <h1>Resolution Execution & Assurance</h1>
      <p class="muted">Follow the chain from a recorded committee decision to its assigned action, due date and closure note. This is a read-only oversight view; source registers remain authoritative.</p>
    </header>
    <section class="grid-cards">
      ${card('Open actions', String(open.length), 'Open or in progress')}
      ${card('Overdue actions', String(overdue.length), 'Past recorded due date')}
      ${card('Unassigned', String(unassigned.length), 'Need an accountable officer')}
      ${card('Passed resolutions', String(resolutions.filter(x => x.outcome === 'PASSED').length), 'Recorded in the resolution book')}
    </section>
    <section class="panel">
      <h2>Priority attention queue</h2>
      <p class="muted">These are workflow exceptions based on recorded fields, not findings of wrongdoing or proof that a decision was invalid.</p>
      ${attention.length ? table([{ label: 'Action' }, { label: 'Why it needs attention' }, { label: 'Accountable person' }, { label: 'Suggested next step' }], attention.map(a => [html`<strong>${a.title}</strong><br>${badge(a.tone === 'bad' ? 'Overdue' : 'Review', a.tone)}`, a.reason, a.owner, html`<a href="${a.href}">${a.next} →</a>`])) : html`<div class="notice">No overdue, unassigned, near-due or evidence-review actions were found in the current records. This is not a completeness certificate.</div>`}
    </section>
    <section class="panel">
      <h2>Decision-to-action register</h2>
      <p class="muted">Resolution-linked actions are shown alongside ordinary committee actions. Completion status is not independently verified by this screen.</p>
      ${table([{ label: 'Action / source decision' }, { label: 'Officer' }, { label: 'Due date' }, { label: 'Status' }, { label: 'Closure evidence' }], progressRows, { empty: 'No committee actions recorded yet.' })}
      <p><a href="/admin/actions">Open the action tracker →</a> · <a href="/admin/my-work">Open assigned work →</a> · <a href="/admin/governance">Open the governance register →</a></p>
    </section>
    <section class="panel">
      <h2>Resolution coverage</h2>
      <p class="muted">A passed resolution without a linked action is a prompt to consider whether follow-up is needed. Some resolutions are informational or self-executing and need no separate action.</p>
      ${table([{ label: 'Resolution' }, { label: 'Meeting' }, { label: 'Outcome' }, { label: 'Linked actions' }, { label: 'Coverage review' }], decisionRows, { empty: 'No resolutions recorded yet.' })}
      <p><a href="/admin/governance">Review motions, votes and evidence in the resolution book →</a></p>
    </section>
    <section class="panel">
      <h2>Connected operating registers</h2>
      <div class="grid-cards">
        ${card('Repairs & delivery', 'Work orders', 'Convert an approved decision into a tracked job and evidence trail.')}
        ${card('Money & controls', 'Finance assurance', 'Review approved voucher, invoice and bank-matched evidence separately.')}
        ${card('Contracts & service', 'Obligations', 'Track vendor commitments, renewals and service evidence.')}
      </div>
      <p><a href="/admin/work-orders">Work orders →</a> · <a href="/admin/finance-assurance">Financial control cockpit →</a> · <a href="/admin/contracts">Contract intelligence →</a></p>
    </section>
    <p class="notice">The system does not determine whether a resolution is legally valid, whether quorum or voting eligibility was legally sufficient, or whether a completed action is substantively satisfactory. Verify minutes, signed evidence, applicable bye-laws and professional advice before relying on statutory conclusions.</p>
  `});
}

function addDaysSafe(date, days) {
  const value = new Date(`${date}T12:00:00+05:30`);
  value.setDate(value.getDate() + days);
  return value.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export function resolutionExecutionRoutes(router) {
  router.get('/admin/resolution-execution', resolutionExecutionPage);
}
