import test from 'node:test';
import assert from 'node:assert/strict';
import { procurementAssuranceSnapshot } from '../src/procurement-assurance.js';
import { one, run } from '../src/db.js';
import { makeTempDir, openTestDb, seedSociety } from './helpers.js';

function seedAward(db,{budget=200000,poAmount=120000,quoteAmount=120000,quoteTax=0,quoteEvidence='QUOTE-DOC-01',quoteValid='2026-12-31',resolutionOutcome='PASSED',withPo=true,deliveryStatus='RECEIVED',received=100000,accepted=0,rejected=0,invoiceTotal=150000,invoiceStatus='PENDING_REVIEW',requiredBy='2026-12-20'}={}){
  const {secretaryId}=seedSociety(db);
  const vendor=run(db,"INSERT INTO vendors(name,category,created_at) VALUES('Sample Lift Services','LIFT','2026-12-01')").lastId;
  const meeting=run(db,"INSERT INTO committee_meetings(meeting_type,title,meeting_on,minutes,created_by,created_at) VALUES('COMMITTEE','Procurement approval','2026-12-10','Minutes recorded',?,'2026-12-01')",secretaryId).lastId;
  const resolution=run(db,`INSERT INTO meeting_resolutions(resolution_no,meeting_id,title,motion_text,outcome,evidence_reference,recorded_by,created_at)
    VALUES('RES/2026/0001',?,'Approve lift procurement','Approve sourcing','?','MINUTES-REF',?,'2026-12-10')`.replace("'?'",'?'),meeting,resolutionOutcome,secretaryId).lastId;
  const request=run(db,`INSERT INTO procurement_requests(request_no,title,scope,budget_paise,required_by,status,created_by,resolution_id,created_at,awarded_at)
    VALUES('PRQ/2026/0001','Lift maintenance','Annual service scope',?,?,'AWARDED',?,?, '2026-12-01','2026-12-22')`,budget,requiredBy,secretaryId,resolution).lastId;
  const quote=run(db,`INSERT INTO procurement_quotes(request_id,vendor_id,quote_ref,amount_paise,tax_paise,validity_until,evidence_reference,submitted_by,created_at)
    VALUES(?,?,'Q-001',?,?,?,?,?,'2026-12-02')`,request,vendor,quoteAmount,quoteTax,quoteValid,quoteEvidence,secretaryId).lastId;
  run(db,'UPDATE procurement_requests SET awarded_quote_id=? WHERE id=?',quote,request);
  let po=null;
  if(withPo){
    po=run(db,`INSERT INTO purchase_orders(po_no,request_id,quote_id,vendor_id,approved_amount_paise,status,issued_by,issued_at)
      VALUES('PO/2026/0001',?,?,?,?,'IN_PROGRESS',?,'2026-12-23')`,request,quote,vendor,poAmount,secretaryId).lastId;
    if(received>0)run(db,`INSERT INTO purchase_order_deliveries(delivery_ref,purchase_order_id,delivered_on,received_paise,accepted_paise,rejected_paise,status,delivery_note,evidence_reference,received_by,created_at)
      VALUES('DLV/2026/0001',?,'2026-12-23',?,?,?,?, 'Lift service milestone','DELIVERY-DOC',?,'2026-12-23')`,po,received,accepted,rejected,deliveryStatus,secretaryId);
    if(invoiceTotal>0)run(db,`INSERT INTO vendor_invoices(purchase_order_id,vendor_id,invoice_ref,invoice_date,base_paise,tax_paise,total_paise,evidence_reference,status,created_by,created_at,reviewed_by,reviewed_at,review_note)
      VALUES(?,?,'INV-001','2026-12-23',?,0,?,'INVOICE-DOC',?,?, '2026-12-23',?, '2026-12-23','Reviewed')`,po,vendor,invoiceTotal,invoiceTotal,invoiceStatus,secretaryId,invoiceStatus==='VERIFIED'?secretaryId:null);
  }
  return {request,po,secretaryId};
}

test('assurance radar identifies cross-stage gaps without changing source records',async()=>{
  const dir=await makeTempDir('hsms-procurement-radar-');
  const db=openTestDb(dir);
  try{
    seedAward(db);
    const before={
      requests:one(db,'SELECT COUNT(*) n FROM procurement_requests').n,
      deliveries:one(db,'SELECT COUNT(*) n FROM purchase_order_deliveries').n,
      invoices:one(db,'SELECT COUNT(*) n FROM vendor_invoices').n
    };
    const snapshot=procurementAssuranceSnapshot(db,'2026-12-23');
    const codes=snapshot.signals.map(x=>x.code);
    assert.ok(codes.includes('LIMITED_QUOTATION_SET'));
    assert.ok(codes.includes('RECEIPT_AWAITING_INSPECTION'));
    assert.ok(codes.includes('INVOICES_EXCEED_ACCEPTED'));
    assert.ok(codes.includes('INVOICE_REVIEW_PENDING'));
    assert.ok(codes.includes('DELIVERY_DATE_PASSED'));
    assert.equal(snapshot.requestCount,1);
    assert.equal(snapshot.purchaseOrderCount,1);
    assert.equal(snapshot.openInspectionCount,1);
    assert.equal(snapshot.counts.BLOCKER,1);
    assert.deepEqual({
      requests:one(db,'SELECT COUNT(*) n FROM procurement_requests').n,
      deliveries:one(db,'SELECT COUNT(*) n FROM purchase_order_deliveries').n,
      invoices:one(db,'SELECT COUNT(*) n FROM vendor_invoices').n
    },before);
  }finally{db.close();}
});

test('radar raises blocker signals for rejected authority, over-budget commitment and accepted/invoice overruns',async()=>{
  const dir=await makeTempDir('hsms-procurement-radar-blockers-');
  const db=openTestDb(dir);
  try{
    seedAward(db,{budget:90000,poAmount:100000,quoteAmount:100000,resolutionOutcome:'REJECTED',received:150000,accepted:150000,invoiceTotal:180000,invoiceStatus:'VERIFIED',requiredBy:'2027-01-30'});
    const snapshot=procurementAssuranceSnapshot(db,'2026-12-23');
    const codes=snapshot.signals.filter(x=>x.severity==='BLOCKER').map(x=>x.code);
    assert.ok(codes.includes('SOURCE_RESOLUTION_NOT_PASSED'));
    assert.ok(codes.includes('PO_EXCEEDS_BUDGET'));
    assert.ok(codes.includes('ACCEPTANCE_EXCEEDS_PO'));
    assert.ok(codes.includes('INVOICES_EXCEED_ACCEPTED'));
    assert.ok(codes.includes('VERIFIED_INVOICES_EXCEED_ACCEPTED'));
    assert.equal(snapshot.counts.BLOCKER,5);
  }finally{db.close();}
});

test('radar treats a missing source-resolution link as review, not proof of an invalid award',async()=>{
  const dir=await makeTempDir('hsms-procurement-radar-authority-');
  const db=openTestDb(dir);
  try{
    const {request}=seedAward(db,{withPo:false});
    run(db,'UPDATE procurement_requests SET resolution_id=NULL WHERE id=?',request);
    const snapshot=procurementAssuranceSnapshot(db,'2026-12-23');
    const signal=snapshot.signals.find(x=>x.code==='AUTHORITY_NOT_LINKED');
    assert.equal(signal.severity,'REVIEW');
    assert.ok(snapshot.signals.some(x=>x.code==='AWARD_WITHOUT_PO'));
  }finally{db.close();}
});

test('empty procurement register produces zero signals and zero financial totals',async()=>{
  const dir=await makeTempDir('hsms-procurement-radar-empty-');
  const db=openTestDb(dir);
  try{
    const snapshot=procurementAssuranceSnapshot(db,'2026-12-23');
    assert.equal(snapshot.requestCount,0);
    assert.equal(snapshot.signals.length,0);
    assert.equal(snapshot.committedPaise,0);
    assert.equal(snapshot.acceptedPaise,0);
    assert.equal(snapshot.invoicedPaise,0);
  }finally{db.close();}
});
