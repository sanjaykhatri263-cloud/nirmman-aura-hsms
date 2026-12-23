import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { openDatabase, migrate, getMeta, setMeta } from '../src/db.js';
import { committeeMentorState } from '../src/committee-mentor.js';
import { indiaDateString, mentorGuidanceState } from '../src/guidance-preferences.js';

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

test('guidance preferences default to enabled and can be independently switched off', async () => {
  const { guidancePreferences, setGuidancePreference } = await import('../src/guidance-preferences.js');
  setup();
  assert.deepEqual(guidancePreferences(db, 11), { handholding: true, tips: true, traps: true });
  setGuidancePreference(db, 'handholding', false, 11);
  setGuidancePreference(db, 'traps', false, 11);
  assert.deepEqual(guidancePreferences(db, 11), { handholding: false, tips: true, traps: false });
  setGuidancePreference(db, 'handholding', true, 11);
  assert.deepEqual(guidancePreferences(db, 11), { handholding: true, tips: true, traps: false });
});

test('guidance preferences and Mentor are isolated per signed-in member', async () => {
  const { guidancePreferences, setGuidancePreference, mentorGuidanceState, setMentorGuidanceEnabled } = await import('../src/guidance-preferences.js');
  setup();
  assert.equal(mentorGuidanceState(db, 11, '2026-12-23').enabled, true);
  assert.equal(mentorGuidanceState(db, 12, '2026-12-23').enabled, true);
  setGuidancePreference(db, 'handholding', false, 11);
  setMentorGuidanceEnabled(db, 11, false, '2026-12-23');
  assert.equal(guidancePreferences(db, 11).handholding, false);
  assert.equal(guidancePreferences(db, 12).handholding, true);
  assert.equal(mentorGuidanceState(db, 11, '2026-12-24').enabled, false);
  assert.equal(mentorGuidanceState(db, 12, '2026-12-24').enabled, true);
});

test('Independent Mode turns off every guidance layer and Guided Mode restores them for this user only', async () => {
  const { guidancePreferences, setGuidanceMode } = await import('../src/guidance-preferences.js');
  setup();
  setGuidanceMode(db, 'INDEPENDENT', 11);
  assert.deepEqual(guidancePreferences(db, 11), { handholding: false, tips: false, traps: false });
  assert.equal(mentorGuidanceState(db, 11).enabled, false);
  assert.deepEqual(guidancePreferences(db, 12), { handholding: true, tips: true, traps: true });
  assert.equal(mentorGuidanceState(db, 12).enabled, true);
  setGuidanceMode(db, 'GUIDED', 11);
  assert.deepEqual(guidancePreferences(db, 11), { handholding: true, tips: true, traps: true });
  assert.equal(mentorGuidanceState(db, 11).enabled, true);
  assert.throws(() => setGuidanceMode(db, 'NONE', 11), /काम करण्याची पद्धत निवडा/);
});

test('India-local date is used even when UTC date is still the previous day', () => {
  assert.equal(indiaDateString(new Date('2026-12-23T18:45:00.000Z')), '2026-12-24');
  assert.equal(indiaDateString(new Date('2026-12-23T18:29:59.000Z')), '2026-12-23');
});

test('personal mentor rejects impossible calendar dates instead of silently resetting progress', () => {
  setup();
  assert.throws(() => mentorGuidanceState(db, 11, '2026-02-30'), /दिनांक वैध नाही/);
  setMeta(db, 'guidance_user_11_mentor_enabled', '1');
  setMeta(db, 'guidance_user_11_mentor_start_date', '2026-02-30');
  assert.throws(() => mentorGuidanceState(db, 11, '2026-03-01'), /प्रारंभ दिनांक तपासणे आवश्यक/);
});

test('personal mentor start date uses a real India calendar day', () => {
  setup();
  const state = mentorGuidanceState(db, 99, '2026-12-24');
  assert.equal(state.start, '2026-12-24');
  assert.equal(state.day, 1);
});

test('mentor step completion is persistent per user, reversible, and isolated', async () => {
 const { mentorStepState, setMentorStepComplete } = await import('../src/committee-mentor.js'); setup();
 assert.equal(mentorStepState(db, 11, 0, 0), false);
 assert.deepEqual(setMentorStepComplete(db, 11, 0, 0, true), { previous: false, complete: true });
 assert.equal(mentorStepState(db, 11, 0, 0), true); assert.equal(mentorStepState(db, 12, 0, 0), false);
 assert.deepEqual(setMentorStepComplete(db, 11, 0, 0, false), { previous: true, complete: false });
 assert.equal(mentorStepState(db, 11, 0, 0), false);
});
test('mentor step completion rejects unknown steps and invalid users', async () => {
 const { mentorStepState, setMentorStepComplete } = await import('../src/committee-mentor.js'); setup();
 assert.throws(() => mentorStepState(db, 11, 99, 0), /कृती ओळखता आली नाही/);
 assert.throws(() => setMentorStepComplete(db, 0, 0, 0, true), /वापरकर्ता ओळख पडताळता आली नाही/);
 assert.throws(() => setMentorStepComplete(db, 11, 0, 0, 'yes'), /स्थिती वैध नाही/);
});
