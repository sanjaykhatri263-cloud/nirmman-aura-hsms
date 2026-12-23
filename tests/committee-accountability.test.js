import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { openDatabase, migrate, one, run } from '../src/db.js';
import { committeeAccountabilitySnapshot } from '../src/committee-accountability.js';

let db;
function setup() { db = openDatabase(':memory:'); migrate(db); return db; }
afterEach(() => { if (db) { db.close(); db = null; } });

test('committee snapshot separates current assigned workload from independent review event history', () => {
  setup();
  const chair = run(db, "INSERT INTO users(name,role,active,created_at) VALUES('Chair Demo','CHAIRMAN',1,'2026-01-01')").lastId;
  const secretary = run(db, "INSERT INTO users(name,role,active,created_at) VALUES('Secretary Demo','SECRETARY',1,'2026-01-01')").lastId;
  const inactive = run(db, "INSERT INTO users(name,role,active,created_at) VALUES('Inactive Demo','TREASURER',0,'2026-01-01')").lastId;
  run(db, `INSERT INTO committee_actions(title,details,assigned_to,assignee_user_id,due_on,status,created_by,created_at,updated_at)
    VALUES('Overdue action','Evidence review','Chair Demo',?,'2026-12-22','OPEN',?,'2026-12-01','2026-12-01')`, chair, chair);
  const pending = run(db, `INSERT INTO committee_actions(title,details,assigned_to,assignee_user_id,due_on,status,created_by,created_at,updated_at,completed_by,closure_review_status)
    VALUES('Pending closure','Outcome submitted','Chair Demo',?,'2026-12-20','DONE',?,'2026-12-01','2026-12-23',?,'PENDING')`, chair, chair, chair).lastId;
  run(db, `INSERT INTO committee_action_events(action_id,event_type,actor_id,created_at)
    VALUES(?,'CLOSURE_VERIFIED',?,'2026-12-10T10:00:00.000Z')`, pending, secretary);
  run(db, `INSERT INTO committee_action_events(action_id,event_type,actor_id,created_at)
    VALUES(?,'CLOSURE_RETURNED',?,'2026-12-11T10:00:00.000Z')`, pending, secretary);
  run(db, `INSERT INTO committee_action_events(action_id,event_type,actor_id,created_at)
    VALUES(?,'CLOSURE_VERIFIED',?,'2026-09-24T10:00:00.000Z')`, pending, secretary);
  run(db, `INSERT INTO committee_action_events(action_id,event_type,actor_id,created_at)
    VALUES(?,'CLOSURE_VERIFIED',?,'2026-09-24T10:00:00.000Z')`, pending, inactive);

  const snapshot = committeeAccountabilitySnapshot(db, '2026-12-23');
  const chairRow = snapshot.rows.find(x => x.id === chair);
  const secretaryRow = snapshot.rows.find(x => x.id === secretary);
  assert.equal(snapshot.since, '2026-09-25');
  assert.equal(snapshot.rows.length, 2, 'members and inactive officers are excluded');
  assert.equal(chairRow.openAssigned, 1);
  assert.equal(chairRow.overdueAssigned, 1);
  assert.equal(chairRow.pendingReviews, 1);
  assert.equal(chairRow.verifiedReviews90d, 0);
  assert.equal(secretaryRow.verifiedReviews90d, 1);
  assert.equal(secretaryRow.returnedReviews90d, 1);
  assert.equal(snapshot.totals.openAssigned, 1);
  assert.equal(snapshot.totals.overdueAssigned, 1);
  assert.equal(snapshot.totals.pendingReviews, 1);
  assert.equal(snapshot.totals.verifiedReviews90d, 1);
  assert.equal(snapshot.totals.returnedReviews90d, 1);
  assert.equal(snapshot.unassigned.actions, 0);
});
