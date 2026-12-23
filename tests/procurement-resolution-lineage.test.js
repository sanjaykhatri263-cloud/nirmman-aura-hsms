import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { openDatabase, migrate, one, run } from '../src/db.js';
import { approvedProcurementResolution } from '../src/procurement.js';

let db;
afterEach(()=>{if(db){db.close();db=null;}});

function setup(){
  db=openDatabase(':memory:');
  migrate(db);
  const user=run(db,"INSERT INTO users(name,role,created_at) VALUES('Governance Officer','SECRETARY','2026-12-01')").lastId;
  const meeting=run(db,"INSERT INTO committee_meetings(meeting_type,title,meeting_on,minutes,created_by,created_at) VALUES('COMMITTEE','Procurement approval meeting','2026-12-10','Minutes recorded',?,'2026-12-01')",user).lastId;
  const add=(no,outcome)=>run(db,`INSERT INTO meeting_resolutions(resolution_no,meeting_id,title,motion_text,outcome,evidence_reference,recorded_by,created_at)
    VALUES(?,?,?,'Approve procurement requirement',?,'MINUTES-REF',?,'2026-12-10')`,no,meeting,no,outcome,user).lastId;
  return {add};
}

test('procurement resolution selector is optional for requests with another documented authority',()=>{
  setup();
  assert.equal(approvedProcurementResolution(db,''),null);
  assert.equal(approvedProcurementResolution(db,null),null);
});

test('only an existing PASSED resolution can be linked as procurement authority',()=>{
  const {add}=setup();
  const passed=add('RES/2026/0001','PASSED');
  const deferred=add('RES/2026/0002','DEFERRED');
  const rejected=add('RES/2026/0003','REJECTED');
  const source=approvedProcurementResolution(db,String(passed));
  assert.equal(source.resolution_no,'RES/2026/0001');
  assert.equal(source.outcome,'PASSED');
  assert.throws(()=>approvedProcurementResolution(db,'not-an-id'),/valid passed committee resolution/i);
  assert.throws(()=>approvedProcurementResolution(db,'999999'),/Only an existing PASSED/i);
  assert.throws(()=>approvedProcurementResolution(db,String(deferred)),/Only an existing PASSED/i);
  assert.throws(()=>approvedProcurementResolution(db,String(rejected)),/Only an existing PASSED/i);
});

test('procurement requirement resolution foreign key rejects a dangling source reference',()=>{
  const {add}=setup();
  const officer=one(db,"SELECT id FROM users WHERE name='Governance Officer'").id;
  assert.throws(()=>run(db,`INSERT INTO procurement_requests(request_no,title,scope,budget_paise,resolution_id,created_by,created_at)
    VALUES('PRQ/2026/0001','Invalid source','Test scope',100000,999999,?,'2026-12-11')`,officer),/FOREIGN KEY constraint failed/);
  const source=add('RES/2026/0004','PASSED');
  run(db,`INSERT INTO procurement_requests(request_no,title,scope,budget_paise,resolution_id,created_by,created_at)
    VALUES('PRQ/2026/0002','Linked source','Test scope',100000,? ,?,'2026-12-11')`,source,officer);
  assert.equal(one(db,"SELECT resolution_id FROM procurement_requests WHERE request_no='PRQ/2026/0002'").resolution_id,source);
});
