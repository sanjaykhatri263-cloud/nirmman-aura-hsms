import test from 'node:test';
import assert from 'node:assert/strict';
import { utilityRegisterSnapshot } from '../src/utility-register.js';
import { run } from '../src/db.js';
import { makeTempDir, openTestDb, seedSociety } from './helpers.js';

test('utility register calculates usage only between valid consecutive readings',async()=>{
 const dir=await makeTempDir('hsms-utility-register-'),db=openTestDb(dir);
 try{
  const {secretaryId}=seedSociety(db);
  const meter=run(db,"INSERT INTO utility_meters(meter_code,utility_type,unit,location,evidence_reference,created_by,created_at) VALUES('WTR-01','WATER','M3','Main inlet','METER-PHOTO',?,'2026-12-01')",secretaryId).lastId;
  for(const [date,n,ref] of [['2026-12-01',100000,'R1'],['2026-12-08',112500,'R2'],['2026-12-15',130000,'R3']])
   run(db,"INSERT INTO utility_records(record_type,utility_type,meter_id,record_on,quantity_milli,unit,record_reference,evidence_reference,recorded_by,created_at) VALUES('METER_READING','WATER',?, ?,?,'M3',?,?,?,'2026-12-15')",meter,date,n,ref,'PHOTO-'+ref,secretaryId);
  run(db,"INSERT INTO utility_records(record_type,utility_type,record_on,quantity_milli,unit,record_reference,evidence_reference,recorded_by,created_at) VALUES('TANKER_DELIVERY','WATER','2026-12-10',12000,'KL','TANKER-1','CHALLAN-1',?,'2026-12-10')",secretaryId);
  const s=utilityRegisterSnapshot(db,'2026-12-20');
  assert.equal(s.readingCount,3);assert.equal(s.deliveryCount,1);assert.equal(s.meterDeltas.length,2);
  assert.equal(s.latestDelta[0].quantity_milli,17500);assert.equal(s.latestDelta[0].days,7);assert.equal(s.tanker30,12000);
 }finally{db.close();}
});

test('utility register marks a meter decrease for reset review and excludes void records',async()=>{
 const dir=await makeTempDir('hsms-utility-register-reset-'),db=openTestDb(dir);
 try{
  const {secretaryId}=seedSociety(db);
  const meter=run(db,"INSERT INTO utility_meters(meter_code,utility_type,unit,location,evidence_reference,created_by,created_at) VALUES('ELEC-01','ELECTRICITY','KWH','Common panel','PANEL-PHOTO',?,'2026-12-01')",secretaryId).lastId;
  for(const [date,n,ref,status] of [['2026-12-01',900000,'E1','VALID'],['2026-12-10',100000,'E2','VALID'],['2026-12-15',120000,'E3','VOID']])
   run(db,"INSERT INTO utility_records(record_type,utility_type,meter_id,record_on,quantity_milli,unit,record_reference,evidence_reference,status,recorded_by,created_at) VALUES('METER_READING','ELECTRICITY',?, ?,?,'KWH',?,'PHOTO',?,?,'2026-12-15')",meter,date,n,ref,status,secretaryId);
  const s=utilityRegisterSnapshot(db,'2026-12-20');
  assert.equal(s.readingCount,2);assert.equal(s.voidCount,1);assert.equal(s.meterDeltas[0].reset,true);assert.equal(s.meterDeltas[0].quantity_milli,null);
 }finally{db.close();}
});
