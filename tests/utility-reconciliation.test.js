import test from 'node:test';
import assert from 'node:assert/strict';
import { utilityReconciliationSnapshot } from '../src/utility-reconciliation.js';
import { run } from '../src/db.js';
import { makeTempDir, openTestDb, seedSociety } from './helpers.js';

function addVendor(db,name){
 return run(db,"INSERT INTO vendors(name,category,active,created_at) VALUES(?,'UTILITY',1,'2026-12-01')",name).lastId;
}
function addVoucher(db,{no,vendorName,vendorId,category='WATER',status='APPROVED',gross=100000,invoice='INV-1'}){
 return run(db,`INSERT INTO vouchers(voucher_no,vendor_name,vendor_id,payee_type,gross_paise,tds_paise,net_paise,description,invoice_no,paid_on,mode,expense_category,status,created_at)
 VALUES(?,?,?,'OTHER',?,0,?,'Utility invoice',?,'2026-12-15','NEFT',?,?, '2026-12-15')`,no,vendorName,vendorId,gross,gross,invoice,category,status).lastId;
}
function addMeter(db,userId){
 return run(db,"INSERT INTO utility_meters(meter_code,utility_type,unit,location,evidence_reference,created_by,created_at) VALUES('WTR-01','WATER','M3','Main inlet','METER-PHOTO',?,'2026-12-01')",userId).lastId;
}
function addRecord(db,{type='TANKER_DELIVERY',meterId=null,vendorId=null,voucherId=null,ref='R-1',date='2026-12-10'} ,userId){
 const unit=type==='TANKER_DELIVERY'?'KL':'M3';
 return run(db,`INSERT INTO utility_records(record_type,utility_type,meter_id,record_on,quantity_milli,unit,record_reference,vendor_id,voucher_id,evidence_reference,recorded_by,created_at)
 VALUES(?, 'WATER', ?, ?, 12000, ?, ?, ?, ?, 'SOURCE-EVIDENCE', ?, '2026-12-10')`,type,meterId,date,unit,ref,vendorId,voucherId,userId).lastId;
}

test('reconciliation joins resource evidence to approved vouchers without double-counting a shared voucher',async()=>{
 const dir=await makeTempDir('hsms-utility-recon-'),db=openTestDb(dir);
 try{
  const {secretaryId}=seedSociety(db);
  const supplier=addVendor(db,'Clear Water Services');
  const voucher=addVoucher(db,{no:'UV-001',vendorName:'Clear Water Services',vendorId:supplier,gross:250000});
  addRecord(db,{vendorId:supplier,voucherId:voucher,ref:'TANK-001'},secretaryId);
  const meter=addMeter(db,secretaryId);
  addRecord(db,{type:'METER_READING',meterId:meter,vendorId:supplier,voucherId:voucher,ref:'READ-001'},secretaryId);
  const s=utilityReconciliationSnapshot(db);
  assert.equal(s.validCount,2);
  assert.equal(s.linkedCount,2);
  assert.equal(s.approvedLinkedCount,2);
  assert.equal(s.linkedApprovedVoucherCount,1);
  assert.equal(s.linkedApprovedGross,250000);
  assert.equal(s.supplierMismatchCount,0);
 }finally{db.close();}
});

test('reconciliation flags missing links, non-approved vouchers, supplier mismatch and unlinked utility vouchers',async()=>{
 const dir=await makeTempDir('hsms-utility-recon-gaps-'),db=openTestDb(dir);
 try{
  const {secretaryId}=seedSociety(db);
  const supplierA=addVendor(db,'Supplier A'),supplierB=addVendor(db,'Supplier B');
  const pending=addVoucher(db,{no:'UV-PENDING',vendorName:'Supplier B',vendorId:supplierB,status:'PENDING_APPROVAL'});
  addVoucher(db,{no:'UV-UNLINKED',vendorName:'Supplier A',vendorId:supplierA});
  addRecord(db,{vendorId:supplierA,ref:'NO-VOUCHER'},secretaryId);
  addRecord(db,{vendorId:supplierA,voucherId:pending,ref:'MISMATCH'},secretaryId);
  const s=utilityReconciliationSnapshot(db);
  assert.equal(s.unlinkedCount,1);
  assert.equal(s.notApprovedCount,1);
  assert.equal(s.supplierMismatchCount,1);
  assert.equal(s.vouchersWithoutEvidenceCount,1);
 }finally{db.close();}
});
