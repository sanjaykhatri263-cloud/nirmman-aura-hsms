import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, endSession, loadSession, SESSION_IDLE_MS } from '../src/auth.js';
import { run } from '../src/db.js';
import { makeTempDir, openTestDb, seedSociety } from './helpers.js';

async function fixture() {
  const dir = await makeTempDir('hsms-auth-session-');
  const db = openTestDb(dir);
  const seeded = seedSociety(db);
  return { db, userId: seeded.secretaryId };
}

test('session authority follows the current database role, not the role at login', async () => {
  const { db, userId } = await fixture();
  try {
    const now = Date.parse('2026-12-23T12:00:00.000Z');
    const session = createSession(db, userId, now);
    assert.equal(loadSession(db, session.token, now + 1).user.role, 'SECRETARY');

    run(db, "UPDATE users SET role = 'MEMBER' WHERE id = ?", userId);
    const after = loadSession(db, session.token, now + 2);
    assert.equal(after.user.role, 'MEMBER');
    assert.equal(after.user.id, userId);
  } finally {
    db.close();
  }
});

test('deactivated users cannot continue using an otherwise valid session', async () => {
  const { db, userId } = await fixture();
  try {
    const now = Date.parse('2026-12-23T12:00:00.000Z');
    const session = createSession(db, userId, now);
    assert.ok(loadSession(db, session.token, now + 1));

    run(db, 'UPDATE users SET active = 0 WHERE id = ?', userId);
    assert.equal(loadSession(db, session.token, now + 2), null);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n, 0,
      'the invalid session is removed rather than left reusable');
  } finally {
    db.close();
  }
});

test('expired sessions are rejected and explicitly ended sessions stay ended', async () => {
  const { db, userId } = await fixture();
  try {
    const now = Date.parse('2026-12-23T12:00:00.000Z');
    const expired = createSession(db, userId, now);
    assert.equal(loadSession(db, expired.token, now + SESSION_IDLE_MS + 1), null);

    const active = createSession(db, userId, now + 10);
    assert.ok(loadSession(db, active.token, now + 11));
    endSession(db, active.token);
    assert.equal(loadSession(db, active.token, now + 12), null);
  } finally {
    db.close();
  }
});
