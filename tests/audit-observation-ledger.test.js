import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { openDatabase, migrate, one, run } from '../src/db.js';

let db;
afterEach(() => { if (db) { db.close(); db = null; } });

test('audit observation event history is append-only and linked to its source finding', () => {
  db = openDatabase(':memory:');
  migrate(db);
  const actor = run(db, "INSERT INTO users(name,role,active,created_at) VALUES('Audit Officer','SECRETARY',1,'2026-12-23')").lastId;
  const observation = run(db, `INSERT INTO audit_observations
    (reference_no,title,finding,severity,area,financial_year,audit_report_reference,amount_paise,statutory_reference,created_by,created_at)
    VALUES ('OBS/2026/0001','Test finding','A sufficiently detailed original audit finding','HIGH','FINANCE','2026-27','AUD-26/para-4',125000,'Section reference to be verified',?,'2026-12-23T10:00:00.000Z')`, actor).lastId;
  const event = run(db, `INSERT INTO audit_observation_events
    (observation_id,event_type,to_status,note,metadata_json,actor_id,created_at)
    VALUES (?,'CREATED','OPEN','Original finding captured','{}',?,'2026-12-23T10:00:00.000Z')`, observation, actor).lastId;
  assert.equal(one(db,'SELECT financial_year FROM audit_observations WHERE id=?',observation).financial_year,'2026-27');
  assert.equal(one(db,'SELECT observation_id FROM audit_observation_events WHERE id=?',event).observation_id,observation);
  assert.throws(() => run(db,'UPDATE audit_observation_events SET note=? WHERE id=?','tampered',event),/append-only/);
  assert.throws(() => run(db,'DELETE FROM audit_observation_events WHERE id=?',event),/append-only/);
  assert.equal(one(db,'SELECT COUNT(*) AS n FROM audit_observation_events WHERE observation_id=?',observation).n,1);
});
