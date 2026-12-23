import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { openDatabase, migrate, run } from '../src/db.js';
import { openingBalanceControlSnapshot } from '../src/opening-balance-control.js';

let db;
afterEach(()=>{if(db){db.close();db=null;}});
function setup(){
 db=openDatabase(':memory:');migrate(db);
 const maker=run(db,"INSERT INTO users(name,role,active,created_at) VALUES('Maker','TREASURER',1,'2026-12-01T00:00:00.000Z')").lastId;
 const reviewer=run(db,"INSERT INTO users(name,role,active,created_at) VALUES('Reviewer','CHAIRMAN',1,'2026-12-01T00:00:00.000Z')").lastId;
 const flat=run(db,"INSERT INTO flats(wing,number,carpet_sqft,occupancy,active) VALUES('A','101',500,'OWNER_OCCUPIED',1)").lastId;
 return {maker,reviewer,flat};
}
function entry(flat,maker,reviewer,type,date,amount,status='APPROVED'){
 run(db,"INSERT INTO opening_balance_records(flat_id,balance_type,amount_paise,as_of_date,evidence_reference,note,status,created_by,created_at,reviewed_by,reviewed_at) VALUES(?,?,?,?,?,'Source schedule verified for test record.',?,?,?,?,?)",flat,type,amount,date,'DOC-OPEN-101',status,maker,'2026-12-01T00:00:00.000Z',status==='PENDING'?null:reviewer,status==='PENDING'?null:'2026-12-02T00:00:00.000Z');
}
test('consolidates only the exact selected snapshot date and never adds older snapshots',()=>{
 const {maker,reviewer,flat}=setup();
 entry(flat,maker,reviewer,'RECEIVABLE','2025-03-31',100000);
 entry(flat,maker,reviewer,'RECEIVABLE','2026-03-31',150000);
 entry(flat,maker,reviewer,'ADVANCE','2026-03-31',25000);
 const s=openingBalanceControlSnapshot(db,'2026-03-31');
 assert.equal(s.totals.find(x=>x.type==='RECEIVABLE').amount,150000);
 assert.equal(s.totals.find(x=>x.type==='RECEIVABLE').included,1);
 assert.equal(s.totals.find(x=>x.type==='ADVANCE').amount,25000);
 assert.equal(s.rows[0].missing.includes('DEPOSIT_LIABILITY'),true);
 assert.equal(s.incompleteFlats,1);
});
test('duplicate categories are excluded from totals and reported separately',()=>{
 const {maker,reviewer,flat}=setup();
 entry(flat,maker,reviewer,'RECEIVABLE','2026-03-31',100000);
 entry(flat,maker,reviewer,'RECEIVABLE','2026-03-31',50000);
 const s=openingBalanceControlSnapshot(db,'2026-03-31');
 assert.equal(s.totals.find(x=>x.type==='RECEIVABLE').amount,0);
 assert.equal(s.totals.find(x=>x.type==='RECEIVABLE').included,0);
 assert.equal(s.totals.find(x=>x.type==='RECEIVABLE').duplicates,1);
 assert.deepEqual(s.rows[0].duplicates,['RECEIVABLE']);
});
test('pending records do not enter approved totals',()=>{
 const {maker,flat}=setup();
 entry(flat,maker,null,'RECEIVABLE','2026-03-31',100000,'PENDING');
 const s=openingBalanceControlSnapshot(db,'2026-03-31');
 assert.equal(s.pendingCount,1);
 assert.equal(s.totals.find(x=>x.type==='RECEIVABLE').amount,0);
 assert.equal(s.flatsWithoutSnapshot,1);
});
