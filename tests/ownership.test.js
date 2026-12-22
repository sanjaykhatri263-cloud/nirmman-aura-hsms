import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { openDatabase, migrate, one, run } from '../src/db.js';

let db;
function setup(){db=openDatabase(':memory:');migrate(db);return db;}
afterEach(()=>{if(db){db.close();db=null;}});
function base(){
 const flatId=run(db,"INSERT INTO flats (wing,number,carpet_sqft) VALUES ('A','101',500)").lastId;
 const userId=run(db,"INSERT INTO users (name,role,created_at) VALUES ('Demo Secretary','SECRETARY','2026-01-01T00:00:00.000Z')").lastId;
 return {flatId,userId};
}
function add(flatId,userId,name,from,share=null){
 return run(db,`INSERT INTO flat_ownership (flat_id,owner_name,relation,ownership_share_percent,effective_from,evidence_reference,created_by,created_at)
 VALUES (?,?,'OWNER',?,?, 'Agreement ref A101',?,'2026-12-22T00:00:00.000Z')`,flatId,name,share,from,userId).lastId;
}

test('current schema retains the separate ownership register with evidence and verification fields',()=>{
 setup();
 const cols=db.prepare('PRAGMA table_info(flat_ownership)').all().map(x=>x.name);
 for(const c of ['flat_id','owner_name','relation','ownership_share_percent','effective_from','effective_to','evidence_reference','verification_status','verified_by','verified_at'])assert.ok(cols.includes(c),c);
 assert.equal(one(db,'PRAGMA user_version').user_version,22);
});

test('ownership periods retain history and can be closed without deleting the record',()=>{
 setup();const {flatId,userId}=base();
 const id=add(flatId,userId,'Asha Demo','2020-01-01',60);
 run(db,'UPDATE flat_ownership SET effective_to=? WHERE id=?','2024-03-31',id);
 const old=one(db,'SELECT * FROM flat_ownership WHERE id=?',id);
 assert.equal(old.effective_to,'2024-03-31');
 assert.equal(old.verification_status,'UNVERIFIED');
 assert.equal(old.evidence_reference,'Agreement ref A101');
 add(flatId,userId,'Ravi Demo','2024-04-01',40);
 assert.equal(one(db,'SELECT COUNT(*) n FROM flat_ownership WHERE flat_id=?',flatId).n,2);
});

test('database refuses invalid share percentages and end dates before start dates',()=>{
 setup();const {flatId,userId}=base();
 assert.throws(()=>add(flatId,userId,'Bad Share','2020-01-01',101),/CHECK constraint failed/);
 const id=add(flatId,userId,'Valid Owner','2020-01-01',100);
 assert.throws(()=>run(db,'UPDATE flat_ownership SET effective_to=? WHERE id=?','2019-12-31',id),/CHECK constraint failed/);
});

test('ownership history is linked to a real flat and accountable creator',()=>{
 setup();const {flatId,userId}=base();
 assert.throws(()=>add(999,userId,'Unknown Flat','2020-01-01',100),/FOREIGN KEY constraint failed/);
 assert.throws(()=>add(flatId,999,'Unknown Creator','2020-01-01',100),/FOREIGN KEY constraint failed/);
});
