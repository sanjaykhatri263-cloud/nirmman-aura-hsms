import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { openDatabase, migrate, getMeta, setMeta } from '../src/db.js';
import { committeeMentorState } from '../src/committee-mentor.js';

let db;
function setup() { db = openDatabase(':memory:'); migrate(db); return db; }
afterEach(() => { if (db) { db.close(); db = null; } });

test('committee mentor starts enabled and tracks a 30-calendar-day onboarding window', () => {
  setup();
  const state = committeeMentorState(db, '2026-12-23');
  assert.equal(state.enabled, true);
  assert.equal(state.start, '2026-12-23');
  assert.equal(state.day, 1);
  assert.equal(state.remaining, 30);
  assert.equal(state.expired, false);
  assert.equal(getMeta(db, 'committee_mentor_enabled'), '1');
});

test('committee mentor calculates day 30 and expires after the 30th calendar day', () => {
  setup();
  setMeta(db, 'committee_mentor_enabled', '1');
  setMeta(db, 'committee_mentor_start_date', '2026-12-01');
  const lastDay = committeeMentorState(db, '2026-12-30');
  assert.equal(lastDay.day, 30);
  assert.equal(lastDay.remaining, 1);
  assert.equal(lastDay.expired, false);
  const expired = committeeMentorState(db, '2026-12-31');
  assert.equal(expired.day, 31);
  assert.equal(expired.remaining, 0);
  assert.equal(expired.expired, true);
});

test('disabling mentor preserves its start date and re-enabling within 30 days resumes same journey', () => {
  setup();
  setMeta(db, 'committee_mentor_enabled', '0');
  setMeta(db, 'committee_mentor_start_date', '2026-12-01');
  const paused = committeeMentorState(db, '2026-12-10');
  assert.equal(paused.enabled, false);
  assert.equal(paused.day, 10);
  setMeta(db, 'committee_mentor_enabled', '1');
  const resumed = committeeMentorState(db, '2026-12-10');
  assert.equal(resumed.enabled, true);
  assert.equal(resumed.start, '2026-12-01');
  assert.equal(resumed.day, 10);
});
