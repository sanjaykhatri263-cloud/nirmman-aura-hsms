import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { openDatabase, migrate, one, run } from '../src/db.js';
import { committeeCompanionSnapshot, seedCommitteeCompanionTasks } from '../src/committee-companion.js';

let db;
function setup() {
  db=openDatabase(':memory:'); migrate(db);
  run(db,"INSERT INTO users(name,role,active,created_at) VALUES('Secretary Demo','SECRETARY',1,'2026-01-01')");
  return db;
}
afterEach(()=>{if(db){db.close();db=null;}});

test('committee companion seeds a stable Marathi task catalogue and is idempotent',()=>{
  setup();
  seedCommitteeCompanionTasks(db,'2026-12-23T00:00:00.000Z');
  seedCommitteeCompanionTasks(db,'2026-12-24T00:00:00.000Z');
  const snapshot=committeeCompanionSnapshot(db,'2026-12-23');
  assert.equal(snapshot.total,17);
  assert.equal(snapshot.verified,0);
  assert.equal(snapshot.percent,0);
  assert.equal(snapshot.tasks.filter(x=>x.status==='OPEN').length,17);
  assert.ok(snapshot.tasks.some(x=>x.title==='नोंदणीकृत उपविधी व दुरुस्त्या निश्चित करा'));
  assert.equal(one(db,'SELECT COUNT(*) AS n FROM committee_onboarding_tasks').n,17);
  assert.ok(one(db,"SELECT name FROM sqlite_master WHERE type='table' AND name='committee_onboarding_task_events'"));
  assert.ok(db.prepare('PRAGMA index_list(committee_onboarding_tasks)').all().some(x=>x.name==='committee_onboarding_tasks_status_idx'));
});

test('committee companion snapshot keeps evidence, owner, review status and overdue counts distinct',()=>{
  setup();
  const owner=one(db,"SELECT id FROM users WHERE role='SECRETARY'").id;
  seedCommitteeCompanionTasks(db);
  run(db,`UPDATE committee_onboarding_tasks SET status='READY_FOR_REVIEW',owner_user_id=?,due_on='2026-12-20',evidence_reference='RES-2026-04',updated_by=?,updated_at='2026-12-22T10:00:00.000Z' WHERE task_key='BYLAWS'`,owner,owner);
  run(db,`UPDATE committee_onboarding_tasks SET status='NEEDS_HELP',due_on='2026-12-21',note='मूळ उपविधी प्रत उपलब्ध नाही',updated_by=?,updated_at='2026-12-22T10:00:00.000Z' WHERE task_key='MEMBERS'`,owner);
  const snapshot=committeeCompanionSnapshot(db,'2026-12-23');
  assert.equal(snapshot.ready,1);
  assert.equal(snapshot.help,1);
  assert.equal(snapshot.overdue,2);
  const bylaws=snapshot.tasks.find(x=>x.task_key==='BYLAWS');
  assert.equal(bylaws.owner_name,'Secretary Demo');
  assert.equal(bylaws.evidence_reference,'RES-2026-04');
  assert.equal(bylaws.status,'READY_FOR_REVIEW');
});
