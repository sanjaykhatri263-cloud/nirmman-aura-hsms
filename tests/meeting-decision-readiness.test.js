import test from 'node:test';
import assert from 'node:assert/strict';
import { meetingDecisionReadinessSnapshot } from '../src/meeting-decision-readiness.js';
import { run, one } from '../src/db.js';
import { makeTempDir, openTestDb, seedSociety } from './helpers.js';

function meeting(db, { date='2026-12-30', title='Committee meeting', notice='NOTICE-REF-2026', quorum=2, minutes='' } = {}) {
  return run(db, `INSERT INTO committee_meetings
    (meeting_type,title,meeting_on,minutes,created_by,created_at,quorum_required,notice_reference)
    VALUES ('COMMITTEE',?,?,?,?,?,?,?)`,
    title,date,minutes,1,'2026-12-01T00:00:00.000Z',quorum,notice).lastId;
}

test('decision readiness radar exposes missing preparation inputs without changing source records', async () => {
  const dir=await makeTempDir('hsms-decision-readiness-');
  const db=openTestDb(dir);
  try {
    seedSociety(db);
    const id=meeting(db,{notice:'',quorum:null});
    run(db,`INSERT INTO meeting_agenda_items
      (meeting_id,item_no,title,presenter,allotted_minutes,status,created_by,created_at)
      VALUES (?,1,'Water contract review',NULL,NULL,'OPEN',1,'2026-12-01T00:00:00.000Z')`,id);
    const before=one(db,'SELECT COUNT(*) AS n FROM meeting_agenda_items').n;
    const snapshot=meetingDecisionReadinessSnapshot(db,'2026-12-23');
    const row=snapshot.rows.find(x=>x.id===id);
    assert.equal(row.status,'PREPARATION_GAPS');
    assert.ok(row.gaps.includes('Notice / circular reference not recorded'));
    assert.ok(row.gaps.includes('Approved quorum threshold not entered'));
    assert.ok(row.gaps.includes('1 agenda item(s) have no presenter / owner'));
    assert.ok(row.gaps.includes('1 agenda item(s) have no time allocation'));
    assert.equal(snapshot.gapMeetings,1);
    assert.equal(one(db,'SELECT COUNT(*) AS n FROM meeting_agenda_items').n,before);
  } finally { db.close(); }
});

test('complete future meeting inputs are marked ready only for human review, never legally certified', async () => {
  const dir=await makeTempDir('hsms-decision-readiness-ready-');
  const db=openTestDb(dir);
  try {
    seedSociety(db);
    const id=meeting(db,{notice:'NOTICE-2026-12',quorum:2});
    run(db,`INSERT INTO meeting_agenda_items
      (meeting_id,item_no,title,presenter,allotted_minutes,status,created_by,created_at)
      VALUES (?,1,'Budget review','Treasurer',20,'OPEN',1,'2026-12-01T00:00:00.000Z')`,id);
    const snapshot=meetingDecisionReadinessSnapshot(db,'2026-12-23');
    const row=snapshot.rows.find(x=>x.id===id);
    assert.equal(row.status,'READY_FOR_HUMAN_REVIEW');
    assert.deepEqual(row.gaps,[]);
    assert.equal(snapshot.reviewReadyMeetings,1);
  } finally { db.close(); }
});

test('held meetings without attendance and minutes are surfaced for record completion', async () => {
  const dir=await makeTempDir('hsms-decision-readiness-held-');
  const db=openTestDb(dir);
  try {
    seedSociety(db);
    const id=meeting(db,{date:'2026-12-20',minutes:'  '});
    const snapshot=meetingDecisionReadinessSnapshot(db,'2026-12-23');
    const row=snapshot.rows.find(x=>x.id===id);
    assert.ok(row.gaps.includes('No attendance records captured'));
    assert.ok(row.gaps.includes('Meeting minutes are blank'));
  } finally { db.close(); }
});
