import assert from 'node:assert/strict';
import { afterEach,test } from 'node:test';
import { openDatabase,migrate,run } from '../src/db.js';
import { committeeIdentitySnapshot } from '../src/committee-identity.js';

let db;
afterEach(()=>{if(db){db.close();db=null;}});
function setup(){
  db=openDatabase(':memory:');migrate(db);
  const maker=run(db,"INSERT INTO users(name,role,active,created_at) VALUES('Maker','SECRETARY',1,'2026-01-01')").lastId;
  const reviewer=run(db,"INSERT INTO users(name,role,active,created_at) VALUES('Reviewer','CHAIRMAN',1,'2026-01-01')").lastId;
  const member=run(db,"INSERT INTO users(name,role,active,created_at) VALUES('Existing member','MEMBER',1,'2026-01-01')").lastId;
  const roster=run(db,"INSERT INTO committee_roster(person_name,office_role,membership_kind,term_start,term_end,source_reference,note,review_status,created_by,created_at,verified_by,verified_at) VALUES('Verified person','COMMITTEE_MEMBER','COMMITTEE_MEMBER','2026-04-01','2027-03-31','AGM-2026','Confirmed against signed appointment resolution','VERIFIED',?,?,?,?)",maker,'2026-01-02',reviewer,'2026-01-03').lastId;
  return {maker,reviewer,member,roster};
}
function addLink({maker,member,roster,status='PENDING',reviewer=null}){
  return run(db,"INSERT INTO committee_roster_user_links(roster_id,user_id,status,purpose_note,created_by,created_at,reviewed_by,reviewed_at) VALUES(?,?,?,'Matching checked with account holder',?,'2026-01-04',?,?)",roster,member,status,maker,reviewer,reviewer?'2026-01-05':null).lastId;
}
test('only verified current appointments and unlinked active accounts are offered for matching',()=>{
  const {maker,reviewer,member,roster}=setup();
  run(db,"INSERT INTO committee_roster(person_name,office_role,membership_kind,term_start,source_reference,note,review_status,created_by,created_at) VALUES('Pending person','COMMITTEE_MEMBER','COMMITTEE_MEMBER',NULL,'WhatsApp image','Awaiting confirmation','PENDING',?,'2026-01-01')",maker);
  const s=committeeIdentitySnapshot(db,'2026-12-23');
  assert.equal(s.eligibleRoster.length,1);
  assert.equal(s.eligibleRoster[0].id,roster);
  assert.equal(s.availableAccounts.length,3);
  assert.equal(s.pending.length,0);
});
test('pending links are not treated as verified identity matches',()=>{
  const ids=setup();addLink({...ids,reviewer:null});
  const s=committeeIdentitySnapshot(db,'2026-12-23');
  assert.equal(s.pending.length,1);assert.equal(s.verified.length,0);
});
test('a verified person can have only one verified account link',()=>{
  const ids=setup();addLink({...ids,status:'VERIFIED',reviewer:ids.reviewer});
  assert.throws(()=>addLink({...ids,maker:ids.reviewer,member:ids.reviewer,status:'VERIFIED',reviewer:ids.maker}),/UNIQUE constraint failed/);
});
test('database prevents self-review of identity links',()=>{
  const ids=setup();
  assert.throws(()=>addLink({...ids,status:'VERIFIED',reviewer:ids.maker}),/CHECK constraint failed/);
});
test('linking a committee identity never changes the existing account role',()=>{
  const ids=setup();addLink({...ids,status:'VERIFIED',reviewer:ids.reviewer});
  assert.equal(db.prepare('SELECT role FROM users WHERE id=?').get(ids.member).role,'MEMBER');
});
