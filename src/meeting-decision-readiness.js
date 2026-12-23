import { addDays, istDate } from './dates.js';
import { many } from './db.js';
import { badge, card, fmtDate, html, table } from './html.js';
import { render, requireUser } from './pages/common.js';

/**
 * Read-only preparation checks for meetings near today.
 * These checks identify missing recorded inputs; they do not determine legal validity,
 * quorum eligibility, notice sufficiency or statutory compliance.
 */
export function meetingDecisionReadinessSnapshot(db, today = istDate()) {
  const from = addDays(today, -30);
  const through = addDays(today, 90);
  const meetings = many(db, `
    SELECT m.id,m.meeting_type,m.title,m.meeting_on,m.minutes,m.quorum_required,m.notice_reference,
      (SELECT COUNT(*) FROM meeting_agenda_items g WHERE g.meeting_id=m.id) agenda_count,
      (SELECT COUNT(*) FROM meeting_agenda_items g WHERE g.meeting_id=m.id
        AND (g.presenter IS NULL OR length(trim(g.presenter))=0)) agenda_without_presenter,
      (SELECT COUNT(*) FROM meeting_agenda_items g WHERE g.meeting_id=m.id
        AND g.allotted_minutes IS NULL) agenda_without_time,
      (SELECT COUNT(*) FROM meeting_attendance a WHERE a.meeting_id=m.id) attendance_records,
      (SELECT COUNT(*) FROM meeting_attendance a WHERE a.meeting_id=m.id
        AND a.attendance_status IN ('PRESENT','ONLINE')) recorded_present,
      (SELECT COUNT(*) FROM meeting_resolutions x WHERE x.meeting_id=m.id) resolution_count,
      (SELECT COUNT(*) FROM meeting_resolutions x WHERE x.meeting_id=m.id
        AND length(trim(x.evidence_reference)) < 5) resolutions_weak_evidence
    FROM committee_meetings m
    WHERE m.meeting_on >= ? AND m.meeting_on <= ?
    ORDER BY m.meeting_on,m.id
  `, from, through);

  const rows = meetings.map((meeting) => {
    const pastOrToday = meeting.meeting_on <= today;
    const gaps = [];
    if (!String(meeting.notice_reference || '').trim()) gaps.push('Notice / circular reference not recorded');
    if (!Number.isInteger(meeting.quorum_required) || meeting.quorum_required < 1) gaps.push('Approved quorum threshold not entered');
    if (meeting.agenda_count === 0) gaps.push('No agenda items recorded');
    if (meeting.agenda_without_presenter > 0) gaps.push(`${meeting.agenda_without_presenter} agenda item(s) have no presenter / owner`);
    if (meeting.agenda_without_time > 0) gaps.push(`${meeting.agenda_without_time} agenda item(s) have no time allocation`);
    if (pastOrToday && meeting.attendance_records === 0) gaps.push('No attendance records captured');
    if (pastOrToday && !String(meeting.minutes || '').trim()) gaps.push('Meeting minutes are blank');
    if (meeting.resolutions_weak_evidence > 0) gaps.push(`${meeting.resolutions_weak_evidence} resolution(s) have a weak evidence reference`);
    return {
      ...meeting,
      gaps,
      status: gaps.length ? 'PREPARATION_GAPS' : 'READY_FOR_HUMAN_REVIEW',
      dateState: meeting.meeting_on < today ? 'RECENTLY HELD' : meeting.meeting_on === today ? 'TODAY' : 'UPCOMING',
    };
  });
  return {
    today, from, through, rows,
    gapMeetings: rows.filter(x => x.gaps.length > 0).length,
    reviewReadyMeetings: rows.filter(x => x.gaps.length === 0).length,
    totalGaps: rows.reduce((sum, x) => sum + x.gaps.length, 0),
  };
}

function meetingDecisionReadinessPage(r) {
  requireUser(r, 'admin.view');
  const snapshot = meetingDecisionReadinessSnapshot(r.c.db);
  const detailRows = snapshot.rows.map((meeting) => [
    html`<strong>${meeting.title}</strong><small class="muted">${meeting.meeting_type} · ${badge(meeting.dateState, meeting.dateState === 'RECENTLY HELD' ? 'muted' : 'info')}</small>`,
    fmtDate(meeting.meeting_on),
    String(meeting.agenda_count),
    meeting.quorum_required ? String(meeting.recorded_present) + ' / ' + String(meeting.quorum_required) : 'Not configured',
    badge(meeting.status === 'PREPARATION_GAPS' ? 'Gaps to resolve' : 'Ready for human review',
      meeting.status === 'PREPARATION_GAPS' ? 'warn' : 'good'),
    meeting.gaps.length
      ? html`<ul>${meeting.gaps.map(gap => html`<li>${gap}</li>`)}</ul>`
      : 'No gaps detected in the fields checked.',
    html`<a href="/admin/governance">Open meeting register →</a>`,
  ]);

  render(r, { title: 'Meeting decision readiness', body: html`
    <header class="page-heading">
      <p class="eyebrow">CLEARBLOCK DECISION INTELLIGENCE · GOVERNANCE</p>
      <h1>Meeting Decision Readiness Radar</h1>
      <p class="muted">A practical pre-read that checks whether the meeting record contains the basic inputs people need before discussion: notice reference, entered quorum rule, agenda, agenda ownership and timing. After the meeting, it checks for attendance and minutes capture.</p>
      <p><a href="/admin/governance">Governance register</a> · <a href="/admin/committee-briefing">Committee briefing pack</a> · <a href="/admin/resolution-execution">Resolution execution</a></p>
      <p class="muted">Window: ${fmtDate(snapshot.from)} to ${fmtDate(snapshot.through)} · Prepared ${fmtDate(snapshot.today)}.</p>
    </header>
    <section class="grid-cards">
      ${card('Meetings in review window', String(snapshot.rows.length), 'Recent 30 days and next 90 days')}
      ${card('Preparation gaps', String(snapshot.gapMeetings), 'Meetings with one or more missing recorded inputs', snapshot.gapMeetings ? 'warn' : 'good')}
      ${card('Ready for human review', String(snapshot.reviewReadyMeetings), 'No gaps found in the limited checks below')}
      ${card('Total recorded gaps', String(snapshot.totalGaps), 'Each gap links back to the governance register', snapshot.totalGaps ? 'warn' : 'good')}
    </section>
    <section class="panel">
      <h2>Meeting-by-meeting readiness</h2>
      ${table([
        {label:'Meeting'},
        {label:'Date'},
        {label:'Agenda'},
        {label:'Recorded present / entered threshold'},
        {label:'Review state'},
        {label:'What needs attention'},
        {label:'Source'},
      ], detailRows, {empty:'No meetings are recorded in the recent / upcoming review window. Create the meeting record first.'})}
    </section>
    <section class="panel">
      <h2>How to use this radar</h2>
      <ol>
        <li>Open Governance and complete the meeting notice reference and approved quorum threshold from the society's actual governing documents or professional advice.</li>
        <li>Give each agenda item a presenter / owner and a realistic time allocation so the chair can run the meeting.</li>
        <li>After the meeting, record attendance and minutes promptly, then capture motions, voting outcomes and evidence in the resolution book.</li>
        <li>Use Resolution Execution to connect passed decisions to owners, due dates and closure evidence.</li>
      </ol>
    </section>
    <p class="notice"><strong>Important boundary:</strong> “Ready for human review” means only that this page found no gaps in the listed database fields. It does not certify valid notice, legal quorum, voter eligibility, meeting procedure, resolution validity or statutory compliance. The displayed present count is the count recorded as PRESENT / ONLINE, not a determination that each attendee is legally entitled to vote. Check the governing documents, original notice, attendance evidence and professional advice before relying on a meeting outcome. This page is read-only and does not change meeting, attendance, resolution or action records.</p>
  `});
}

export function meetingDecisionReadinessRoutes(router) {
  router.get('/admin/meeting-decision-readiness', meetingDecisionReadinessPage);
}
