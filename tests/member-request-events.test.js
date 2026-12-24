import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { migrate, openDatabase, one, run, transaction } from '../src/db.js';
import {
  appendMemberRequestEvent,
  listMemberRequestEventsForOffice,
  listMemberRequestEventsForResident,
} from '../src/member-request-events.js';

let db;
afterEach(() => {
  if (db) {
    db.close();
    db = null;
  }
});

function fixture() {
  db = openDatabase(':memory:');
  migrate(db);
  const flatId = run(db, "INSERT INTO flats (wing, number) VALUES ('A', '101')").lastId;
  const memberA = run(db, "INSERT INTO users (name, role, flat_id, created_at) VALUES ('Member A', 'MEMBER', ?, '2026-01-01T00:00:00.000Z')", flatId).lastId;
  const memberB = run(db, "INSERT INTO users (name, role, flat_id, created_at) VALUES ('Member B', 'MEMBER', ?, '2026-01-01T00:00:00.000Z')", flatId).lastId;
  const officer = run(db, "INSERT INTO users (name, role, created_at) VALUES ('Office Secretary', 'SECRETARY', '2026-01-01T00:00:00.000Z')").lastId;
  const requestId = run(db, "INSERT INTO member_requests (flat_id, user_id, kind, body, status, created_at) VALUES (?, ?, 'MAINTENANCE', 'A wing corridor light is not working.', 'OPEN', '2026-01-02T00:00:00.000Z')", flatId, memberA).lastId;
  return { memberA, memberB, officer, requestId };
}

test('resident request event reads are ownership-scoped and expose only the member-safe projection', () => {
  const { memberA, memberB, officer, requestId } = fixture();
  appendMemberRequestEvent(db, {
    requestId,
    eventType: 'PROGRESS_UPDATED',
    actorUserId: officer,
    memberMessage: 'The office has inspected the corridor light and arranged the next check.',
    createdAt: '2026-01-03T10:00:00.000Z',
  });

  const own = listMemberRequestEventsForResident(db, [requestId], memberA);
  assert.equal(own.length, 1);
  assert.equal(own[0].member_message, 'The office has inspected the corridor light and arranged the next check.');
  assert.deepEqual(Object.keys(own[0]).sort(), ['created_at', 'event_type', 'id', 'member_message', 'request_id', 'work_order_id']);
  assert.deepEqual(listMemberRequestEventsForResident(db, [requestId], memberB), []);

  const office = listMemberRequestEventsForOffice(db, [requestId]);
  assert.equal(office.length, 1);
  assert.equal(office[0].actor_name, 'Office Secretary');
  assert.equal('estimated_cost_paise' in office[0], false);
  assert.equal('closure_note' in office[0], false);
});

test('member-visible progress notes retain the existing 1,000-character limit', () => {
  const { officer, requestId } = fixture();
  const message = 'x'.repeat(1000);
  appendMemberRequestEvent(db, {
    requestId,
    eventType: 'PROGRESS_UPDATED',
    actorUserId: officer,
    memberMessage: message,
  });
  assert.equal(one(db, 'SELECT length(member_message) AS n FROM member_request_events WHERE request_id = ?', requestId).n, 1000);
  assert.throws(() => appendMemberRequestEvent(db, {
    requestId,
    eventType: 'PROGRESS_UPDATED',
    actorUserId: officer,
    memberMessage: 'x'.repeat(1001),
  }), /maximum 1,000 characters/);
});

test('stable event keys make linked-work-order events idempotent', () => {
  const { memberA, officer, requestId } = fixture();
  const workOrderId = run(db, `INSERT INTO work_orders
    (member_request_id, title, description, priority, status, opened_on, created_by, created_at, updated_at)
    VALUES (?, 'Test linked job', 'Synthetic event test', 'MEDIUM', 'OPEN', '2026-01-03', ?, '2026-01-03T10:00:00.000Z', '2026-01-03T10:00:00.000Z')`,
  requestId, officer).lastId;
  const input = {
    requestId,
    eventType: 'WORK_ORDER_LINKED',
    actorUserId: officer,
    workOrderId,
    memberMessage: `The office linked maintenance job #${workOrderId} to your request.`,
    eventKey: `work-order:${workOrderId}:linked`,
    createdAt: '2026-01-03T10:00:00.000Z',
  };
  appendMemberRequestEvent(db, input);
  appendMemberRequestEvent(db, input);
  assert.equal(one(db, 'SELECT COUNT(*) AS n FROM member_request_events WHERE event_key = ?', input.eventKey).n, 1);
  assert.equal(listMemberRequestEventsForResident(db, [requestId], memberA).length, 1);
});

test('request events roll back with the state change and reject update/delete', () => {
  const { memberA, officer, requestId } = fixture();
  assert.throws(() => transaction(db, () => {
    run(db, 'UPDATE member_requests SET progress_note = ? WHERE id = ?', 'pending office update', requestId);
    appendMemberRequestEvent(db, {
      requestId,
      eventType: 'OWNER_ASSIGNED',
      actorUserId: officer,
      memberMessage: 'The office assigned an officer to coordinate your request.',
    });
    throw new Error('injected state-change failure');
  }), /injected state-change failure/);
  assert.equal(one(db, 'SELECT status FROM member_requests WHERE id = ?', requestId).status, 'OPEN');
  assert.equal(one(db, 'SELECT progress_note FROM member_requests WHERE id = ?', requestId).progress_note, null);
  assert.equal(one(db, 'SELECT COUNT(*) AS n FROM member_request_events WHERE request_id = ?', requestId).n, 0);

  appendMemberRequestEvent(db, {
    requestId,
    eventType: 'REQUEST_RECEIVED',
    actorUserId: memberA,
    memberMessage: 'Your request was received by the society office.',
  });
  const eventId = one(db, 'SELECT id FROM member_request_events WHERE request_id = ?', requestId).id;
  assert.throws(() => run(db, 'UPDATE member_request_events SET member_message = ? WHERE id = ?', 'changed', eventId), /append-only/);
  assert.throws(() => run(db, 'DELETE FROM member_request_events WHERE id = ?', eventId), /append-only/);
});
