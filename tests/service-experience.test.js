import test from 'node:test';
import assert from 'node:assert/strict';
import { serviceExperienceSnapshot } from '../src/service-experience.js';
import { run } from '../src/db.js';
import { makeTempDir, openTestDb, seedSociety } from './helpers.js';

test('member service experience joins request ownership, progress and maintenance delivery', async () => {
  const dir = await makeTempDir('hsms-service-experience-');
  const db = openTestDb(dir);
  try {
    const { flatId, secretaryId, memberId } = seedSociety(db);
    const aged = run(db, `INSERT INTO member_requests
      (flat_id,user_id,kind,body,status,assignee_user_id,created_at,progress_note,updated_at)
      VALUES (?,?,'MAINTENANCE','Lift issue','OPEN',?,'2026-11-01T09:00:00.000Z','Vendor inspection booked','2026-11-02T09:00:00.000Z')`,
      flatId, memberId, secretaryId).lastId;
    run(db, `INSERT INTO member_requests
      (flat_id,user_id,kind,body,status,created_at)
      VALUES (?,?,'GRIEVANCE','Noise complaint','OPEN','2026-12-10T09:00:00.000Z')`, flatId, memberId);
    run(db, `INSERT INTO member_requests
      (flat_id,user_id,kind,body,status,created_at)
      VALUES (?,?,'GRIEVANCE','Water pressure','OPEN','2026-12-20T09:00:00.000Z')`, flatId, memberId);
    run(db, `INSERT INTO member_requests
      (flat_id,user_id,kind,body,status,created_at)
      VALUES (?,?,'CORRECTION','Name correction','DONE','2026-12-10T09:00:00.000Z')`, flatId, memberId);
    run(db, `INSERT INTO work_orders
      (member_request_id,title,description,priority,estimated_cost_paise,opened_on,created_by,created_at,updated_at)
      VALUES (?,'Lift inspection','Inspect lift','MEDIUM',0,'2026-11-03',?,'2026-11-03','2026-11-03')`, aged, secretaryId);
    run(db, `INSERT INTO member_request_feedback
      (request_id,user_id,rating,comment,created_at)
      VALUES (?, ?, 2, 'Please explain the next step clearly.', '2026-12-21T10:00:00.000Z')`, aged, memberId);

    const snapshot = serviceExperienceSnapshot(db, '2026-12-22');
    assert.equal(snapshot.totals.total, 4);
    assert.equal(snapshot.totals.open, 3);
    assert.equal(snapshot.totals.closed, 1);
    assert.equal(snapshot.totals.unassigned, 2);
    assert.equal(snapshot.totals.without_member_update, 2);
    assert.equal(snapshot.totals.aged_without_update, 1);
    assert.equal(snapshot.totals.stale_update, 1);
    assert.equal(snapshot.links.linked_requests, 1);
    assert.equal(snapshot.links.maintenance_without_job, 0);
    assert.equal(snapshot.links.with_active_job, 1);
    assert.equal(snapshot.feedbackStats.responses, 1);
    assert.equal(snapshot.feedbackStats.follow_up, 1);
    assert.equal(snapshot.feedbackFollowups[0].request_id, aged);
    assert.equal(snapshot.rows[0].id, aged);
    assert.equal(snapshot.rows[0].daysSinceUpdate, 50);
    assert.equal(snapshot.ageBands.find((x) => x.label === '30+ days').count, 1);
    assert.equal(snapshot.categories.find((x) => x.kind === 'MAINTENANCE').open, 1);
    assert.equal(snapshot.owners.find((x) => x.owner === 'Secretary Sample').open_count, 1);
  } finally {
    db.close();
  }
});
