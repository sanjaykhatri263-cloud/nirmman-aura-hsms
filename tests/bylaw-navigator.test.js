import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { openDatabase, migrate, one, run } from '../src/db.js';

let db;
afterEach(()=>{if(db){db.close();db=null;}});

test('registered bye-law clauses retain exact source text and require independent source verification',()=>{
  db=openDatabase(':memory:');
  migrate(db);
  const maker=run(db,"INSERT INTO users(name,role,created_at) VALUES('Secretary','SECRETARY','2026-12-23')").lastId;
  const reviewer=run(db,"INSERT INTO users(name,role,created_at) VALUES('Chairperson','CHAIRMAN','2026-12-23')").lastId;
  const clause=run(db,`INSERT INTO bylaw_clause_register
    (clause_ref,heading,exact_wording,source_document_reference,source_version,linked_module,operational_note,status,created_by,created_at,updated_by,updated_at)
    VALUES ('13(a)','Committee meeting','Exact registered clause wording, preserved as entered','Vault document: registered bye-laws','Stamped copy 2024','/admin/governance','Keep notice and minutes','CAPTURED',?,'2026-12-23T10:00:00.000Z',?,'2026-12-23T10:00:00.000Z')`,maker,maker).lastId;
  run(db,`INSERT INTO bylaw_clause_events(clause_id,event_type,to_status,actor_id,note,created_at)
    VALUES(?,'CLAUSE_CAPTURED','CAPTURED',?,'Source text captured','2026-12-23T10:00:00.000Z')`,clause,maker);
  assert.equal(one(db,'SELECT exact_wording FROM bylaw_clause_register WHERE id=?',clause).exact_wording,'Exact registered clause wording, preserved as entered');
  assert.throws(()=>run(db,`INSERT INTO bylaw_clause_register
    (clause_ref,heading,exact_wording,source_document_reference,created_by,created_at,updated_by,updated_at)
    VALUES ('13(a)','Duplicate','Another wording','Vault document: registered bye-laws',?,'2026-12-23',?,'2026-12-23')`,maker,maker),/UNIQUE constraint failed/);
  assert.throws(()=>run(db,`UPDATE bylaw_clause_register SET status='SOURCE_CHECKED',verified_by=?,verified_at='2026-12-23',review_note='verified' WHERE id=?`,maker,clause),/CHECK constraint failed/);
  run(db,`UPDATE bylaw_clause_register SET status='SOURCE_CHECKED',verified_by=?,verified_at='2026-12-23T11:00:00.000Z',review_note='Matched against stamped copy, page 8',updated_by=?,updated_at='2026-12-23T11:00:00.000Z' WHERE id=?`,reviewer,reviewer,clause);
  assert.equal(one(db,'SELECT status FROM bylaw_clause_register WHERE id=?',clause).status,'SOURCE_CHECKED');
  const event=run(db,`INSERT INTO bylaw_clause_events(clause_id,event_type,from_status,to_status,actor_id,note,created_at)
    VALUES(?,'SOURCE_VERIFIED','CAPTURED','SOURCE_CHECKED',?,'Matched stamped copy','2026-12-23T11:00:00.000Z')`,clause,reviewer).lastId;
  assert.throws(()=>run(db,'UPDATE bylaw_clause_events SET note=? WHERE id=?','tampered',event),/append-only/);
  assert.throws(()=>run(db,'DELETE FROM bylaw_clause_events WHERE id=?',event),/append-only/);
  assert.equal(one(db,'SELECT COUNT(*) AS n FROM bylaw_clause_events WHERE clause_id=?',clause).n,2);
});
