import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, loadSession } from '../src/auth.js';
import { run } from '../src/db.js';
import { makeTempDir, openTestDb, seedSociety } from './helpers.js';

async function fixture() {
  const dir = await makeTempDir('hsms-session-scope-');
  const db = openTestDb(dir);
  const seeded = seedSociety(db);
  return { db, ...seeded };
}

test('gate operator activation and deactivation immediately change an existing session scope', async () => {
  const { db, secretaryId } = await fixture();
  try {
    const now = Date.parse('2026-12-23T12:00:00.000Z');
    const session = createSession(db, secretaryId, now);
    assert.equal(loadSession(db, session.token, now + 1).user.role, 'SECRETARY');

    run(db, "INSERT INTO gate_operators (user_id, gate_label, active, created_by, created_at) VALUES (?, 'Main Gate', 1, ?, ?)",
      secretaryId, secretaryId, new Date(now).toISOString());
    assert.equal(loadSession(db, session.token, now + 2).user.role, 'GATE');

    run(db, 'UPDATE gate_operators SET active = 0, deactivated_by = ?, deactivated_at = ? WHERE user_id = ?',
      secretaryId, new Date(now + 3).toISOString(), secretaryId);
    assert.equal(loadSession(db, session.token, now + 4).user.role, 'SECRETARY');
  } finally {
    db.close();
  }
});

test('flat reassignment is reflected in an existing session without re-login', async () => {
  const { db, secretaryId, flatId } = await fixture();
  try {
    const now = Date.parse('2026-12-23T12:00:00.000Z');
    const session = createSession(db, secretaryId, now);
    assert.equal(loadSession(db, session.token, now + 1).user.flat_id, null);

    run(db, 'UPDATE users SET flat_id = ? WHERE id = ?', flatId, secretaryId);
    assert.equal(loadSession(db, session.token, now + 2).user.flat_id, flatId);
  } finally {
    db.close();
  }
});
