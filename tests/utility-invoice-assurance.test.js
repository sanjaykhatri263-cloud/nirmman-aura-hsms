import test from 'node:test';
import assert from 'node:assert/strict';
import { utilityInvoiceSnapshot } from '../src/utility-invoice-assurance.js';
import { can } from '../src/auth.js';
import { run } from '../src/db.js';
import { makeTempDir, openTestDb, seedSociety } from './helpers.js';

function verifier(db){return run(db,\"INSERT INTO users(name,role,created_at) VALUES('Chairman Sample','CHAIRMAN','2026-12-01')\").lastId;}\nfunction vendor(db,name){return run(db,"INSERT INTO vendors(name,category,active,created_at) VALUES(?,'UTILITY',1,'2026-12-01')",name).lastId;}
function voucher(db,{no,category='WATER',vendorId}) {
 return run(db,`INSERT INTO vouchers(voucher_no,vendor_name,vendor_id,payee_type,gross_paise,tds_paise,net_paise,description,invoice_no,paid_on,mode,expense_category,status,created_at)
 VALUES(?,?,?,'OTHER',100000,0,100000,'Utility bill','INV-1','2026-12-20','NEFT',?,'APPROVED','2026-12-20')`,no,'Utility Supplier',vendorId,category).lastId;
}
function meter(db,userId,{code='WTR-01',type='WATER',unit='M3'}={}) {
 return run(db,'INSERT INTO utility_meters(meter_code,utility_type,unit,location,evidence_reference,created_by,created_at) VALUES(?,?,?,\'Main panel\',\'METER-PHOTO\',?,\'2026-12-01\')',code,type,unit,userId).lastId;
}
function reading(db,userId,meterId,date,qty,ref) {
 run(db,`INSERT INTO utility_records(record_type,utility_type,meter_id,record_on,quantity_milli,unit,record_reference,evidence_reference,recorded_by,created_at)
 VALUES('METER_READING','WATER',?,?,?,'M3',?,'METER-PHOTO',?,'2026-12-20')`,meterId,date,qty,ref,userId);
}
function tanker(db,userId,voucherId,date,qty,ref) {
 run(db,`INSERT INTO utility_records(record_type,utility_type,record_on,quantity_milli,unit,record_reference,voucher_id,evidence_reference,recorded_by,created_at)
 VALUES('TANKER_DELIVERY','WATER',?,?, 'KL',?,?, 'CHALLAN',?,'2026-12-20')`,date,qty,ref,voucherId,userId);
}
function invoiceLine(db,userId,verifiedBy,{voucherId,meterId=null,from='2026-12-01',to='2026-12-10',qty=10000,unit='M3',ref='LINE-1'}) {
 run(db,`INSERT INTO utility_invoice_lines(voucher_id,utility_type,service_from,service_to,meter_id,billed_quantity_milli,unit,line_reference,evidence_reference,status,created_by,created_at,verified_by,verified_at,review_note)
 VALUES(?, 'WATER', ?, ?, ?, ?, ?, ?, 'INVOICE-SCAN', 'VERIFIED', ?, '2026-12-21', ?, '2026-12-21', 'Checked original invoice')`,voucherId,from,to,meterId,qty,unit,ref,userId,verifiedBy);
}

test('verified metered invoice compares only exact boundary readings',async()=>{
 const dir=await makeTempDir('hsms-utility-invoice-meter-'),db=openTestDb(dir);
 try{
  const {secretaryId}=seedSociety(db),chairmanId=verifier(db),supplier=vendor(db,'Water Supplier'),v=voucher(db,{no:'UV-METER',vendorId:supplier}),m=meter(db,secretaryId);
  reading(db,secretaryId,m,'2026-12-01',100000,'M-START');
  reading(db,secretaryId,m,'2026-12-10',112500,'M-END');
  invoiceLine(db,secretaryId,chairmanId,{voucherId:v,meterId:m,qty:12500});
  const s=utilityInvoiceSnapshot(db);
  assert.equal(s.verifiedCount,1);
  assert.equal(s.matchCount,1);
  assert.equal(s.comparisons[0].actual_quantity_milli,12500);
  assert.equal(s.comparisons[0].comparison,'MATCH');
 }finally{db.close();}
});

test('verified tanker invoice compares with linked valid deliveries in the invoice period',async()=>{
 const dir=await makeTempDir('hsms-utility-invoice-tanker-'),db=openTestDb(dir);
 try{
  const {secretaryId}=seedSociety(db),chairmanId=verifier(db),supplier=vendor(db,'Tanker Supplier'),v=voucher(db,{no:'UV-TANKER',vendorId:supplier});
  tanker(db,secretaryId,v,'2026-12-02',5000,'T-1');
  tanker(db,secretaryId,v,'2026-12-08',3000,'T-2');
  invoiceLine(db,secretaryId,chairmanId,{voucherId:v,meterId:null,from:'2026-12-01',to:'2026-12-10',qty:8000,unit:'KL'});
  const s=utilityInvoiceSnapshot(db);
  assert.equal(s.matchCount,1);
  assert.equal(s.comparisons[0].actual_quantity_milli,8000);
 }finally{db.close();}
});

test('meter invoice without exact boundary readings is not interpolated or estimated',async()=>{
 const dir=await makeTempDir('hsms-utility-invoice-boundary-'),db=openTestDb(dir);
 try{
  const {secretaryId}=seedSociety(db),chairmanId=verifier(db),supplier=vendor(db,'Water Supplier'),v=voucher(db,{no:'UV-NO-BOUNDARY',vendorId:supplier}),m=meter(db,secretaryId);
  reading(db,secretaryId,m,'2026-12-02',100000,'M-NEAR-START');
  reading(db,secretaryId,m,'2026-12-09',110000,'M-NEAR-END');
  invoiceLine(db,secretaryId,chairmanId,{voucherId:v,meterId:m,from:'2026-12-01',to:'2026-12-10',qty:10000});
  const s=utilityInvoiceSnapshot(db);
  assert.equal(s.reviewCount,1);
  assert.equal(s.comparisons[0].comparison,'MISSING_BOUNDARY_READINGS');
  assert.equal(s.comparisons[0].actual_quantity_milli,null);
 }finally{db.close();}
});

test('only Chairman and Treasurer can independently verify utility invoice measurements',()=>{
 assert.equal(can({role:'CHAIRMAN'},'utility.invoice.verify'),true);
 assert.equal(can({role:'TREASURER'},'utility.invoice.verify'),true);
 assert.equal(can({role:'SECRETARY'},'utility.invoice.verify'),false);
 assert.equal(can({role:'AUDITOR'},'utility.invoice.verify'),false);
});
