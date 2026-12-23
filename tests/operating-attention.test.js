import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { migrate, openDatabase, run } from '../src/db.js';
import { operatingAttentionSnapshot } from '../src/guided-operations.js';

let db;
function setup() {
  db = openDatabase(':memory:');
  migrate(db);
  return db;
}
afterEach(() => {
  if (db) { db.close(); db = null; }
});

test('empty registers produce an honest empty attention queue', () => {
  setup();
  const snapshot = operatingAttentionSnapshot(db, '2026-12-23');
  assert.deepEqual(snapshot.signals, []);
  assert.equal(snapshot.highCount, 0);
  assert.equal(snapshot.reviewCount, 0);
  assert.equal(snapshot.signalGroups, 0);
});

test('data-integrity exceptions appear as grouped high-priority source-linked signals', () => {
  setup();
  run(db, "INSERT INTO users(name,role,active,created_at) VALUES('Demo Orphan Member','MEMBER',1,'2026-12-01T00:00:00.000Z')");
  const snapshot = operatingAttentionSnapshot(db, '2026-12-23');
  const signal = snapshot.signals.find(x => x.title === 'Active member login is not linked to an active flat');
  assert.ok(signal);
  assert.equal(signal.priority, 'HIGH');
  assert.equal(signal.count, 1);
  assert.equal(signal.href, '/admin/users');
  assert.equal(snapshot.highCount, 1);
});

test('signals are prioritised without turning them into source transactions', () => {
  setup();
  run(db, "INSERT INTO users(name,role,active,created_at) VALUES('Demo Orphan Member','MEMBER',1,'2026-12-01T00:00:00.000Z')");
  const snapshot = operatingAttentionSnapshot(db, '2026-12-23');
  const priorities = snapshot.signals.map(x => x.priority);
  assert.deepEqual(priorities, [...priorities].sort((a,b) => ({HIGH:0,REVIEW:1,INFO:2}[a])-({HIGH:0,REVIEW:1,INFO:2}[b])));
  assert.equal(run(db, 'SELECT COUNT(*) AS n FROM audit_observations').rows[0].n, 0);
});
