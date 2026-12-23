import test from 'node:test';
import assert from 'node:assert/strict';
import { decisionDossierSnapshot } from '../src/decision-dossiers.js';
import { one, run } from '../src/db.js';
import { makeTempDir, openTestDb, seedSociety } from './helpers.js';

test('empty decision dossier is explicit and creates no synthetic decisions',async()=>{
  const dir=await makeTempDir('hsms-decision-dossier-empty-');
  const db=openTestDb(dir);
  try{
    const before=one(db,'SELECT COUNT(*) n FROM procurement_requests').n;
    const snapshot=decisionDossierSnapshot(db,'2026-12-23');
    assert.equal(snapshot.requestCount,0);
    assert.equal(snapshot.awardedCount,0);
    assert.deepEqual(snapshot.signalCounts,{BLOCKER:0,HIGH:0,REVIEW:0});
    assert.deepEqual(snapshot.dossiers,[]);
    assert.equal(one(db,'SELECT COUNT(*) n FROM procurement_requests').n,before);
  }finally{db.close();}
});

test('dossier links alternatives, authority, PO, inspection and invoice stages without collapsing money',async()=>{
  const dir=await makeTempDir('hsms-decision-dossier-chain-');
  const db=openTestDb(dir);
  try{
    const {secretaryId}=seedSociety(db);
    const vendor=run(db,"INSERT INTO vendors(name,category,created_at) VALUES('Dossier Sample Vendor','LIFT','2026-12-01')").lastId;
    const meeting=run(db,"INSERT INTO committee_meetings(meeting_type,title,meeting_on,minutes,created_by,created_at) VALUES('COMMITTEE','Sample sourcing meeting','2026-12-10','Recorded minutes',?,'2026-12-01')",secretaryId).lastId;
    const resolution=run(db,"INSERT INTO meeting_resolutions(resolution_no,meeting_id,title,motion_text,outcome,evidence_reference,recorded_by,created_at) VALUES('RES/DOSSIER/1',?,'Approve sourcing','Proceed subject to checks','PASSED','MINUTES-DOSSIER',?,'2026-12-10')",meeting,secretaryId).lastId;
    const request=run(db,"INSERT INTO procurement_requests(request_no,title,scope,budget_paise,required_by,status,created_by,resolution_id,created_at,awarded_at) VALUES('PRQ/DOSSIER/1','Lift service decision','Annual maintenance scope',200000,'2026-12-20','AWARDED',?,?,'2026-12-01','2026-12-22')",secretaryId,resolution).lastId;
    const quote=run(db,"INSERT INTO procurement_quotes(request_id,vendor_id,quote_ref,amount_paise,tax_paise,delivery_days,validity_until,terms,evidence_reference,submitted_by,created_at) VALUES(?,?,'Q-DOSSIER-1',180000,18000,14,'2026-12-31','Includes quarterly visits','QUOTE-DOSSIER',?,'2026-12-02')",request,vendor,secretaryId).lastId;
    const po=run(db,"INSERT INTO purchase_orders(po_no,request_id,quote_id,vendor_id,approved_amount_paise,status,issued_by,issued_at) VALUES('PO/DOSSIER/1',?,?,?,220000,'IN_PROGRESS',?,'2026-12-23')",request,quote,vendor,secretaryId).lastId;
    run(db,"INSERT INTO purchase_order_deliveries(delivery_ref,purchase_order_id,delivered_on,received_paise,accepted_paise,rejected_paise,status,delivery_note,evidence_reference,received_by,created_at) VALUES('DLV/DOSSIER/1',?,'2026-12-23',100000,60000,0,'PARTIALLY_ACCEPTED','First service milestone','DELIVERY-DOSSIER',?,'2026-12-23')",po,secretaryId);
    run(db,"INSERT INTO vendor_invoices(purchase_order_id,vendor_id,invoice_ref,invoice_date,base_paise,tax_paise,total_paise,evidence_reference,status,created_by,created_at) VALUES(?,?,'INV-DOSSIER/1','2026-12-23',80000,0,80000,'INVOICE-DOSSIER','PENDING_REVIEW',?,'2026-12-23')",po,vendor,secretaryId);

    const before={quotes:one(db,'SELECT COUNT(*) n FROM procurement_quotes').n,orders:one(db,'SELECT COUNT(*) n FROM purchase_orders').n,deliveries:one(db,'SELECT COUNT(*) n FROM purchase_order_deliveries').n,invoices:one(db,'SELECT COUNT(*) n FROM vendor_invoices').n};
    const snapshot=decisionDossierSnapshot(db,'2026-12-23');
    const dossier=snapshot.dossiers[0];
    assert.equal(dossier.request.id,request);
    assert.equal(dossier.request.resolution_no,'RES/DOSSIER/1');
    assert.equal(dossier.quotes.length,1);
    assert.equal(dossier.fulfilment.length,1);
    assert.equal(dossier.fulfilment[0].receivedPaise,100000);
    assert.equal(dossier.fulfilment[0].acceptedPaise,60000);
    assert.equal(dossier.fulfilment[0].invoicedPaise,80000);
    assert.equal(dossier.fulfilment[0].verifiedInvoicePaise,0);
    assert.ok(dossier.signals.some(x=>x.code==='COMMITMENT_OVER_CEILING'));
    assert.ok(dossier.signals.some(x=>x.code==='ALTERNATIVES_LIMITED'));
    assert.ok(dossier.signals.some(x=>x.code==='INVOICE_ACCEPTANCE_VARIANCE'));
    assert.deepEqual({
      quotes:one(db,'SELECT COUNT(*) n FROM procurement_quotes').n,
      orders:one(db,'SELECT COUNT(*) n FROM purchase_orders').n,
      deliveries:one(db,'SELECT COUNT(*) n FROM purchase_order_deliveries').n,
      invoices:one(db,'SELECT COUNT(*) n FROM vendor_invoices').n
    },before);
  }finally{db.close();}
});

test('missing authority link is a review prompt rather than a legal invalidity finding',async()=>{
  const dir=await makeTempDir('hsms-decision-dossier-authority-');
  const db=openTestDb(dir);
  try{
    const {secretaryId}=seedSociety(db);
    run(db,"INSERT INTO procurement_requests(request_no,title,scope,budget_paise,status,created_by,created_at) VALUES('PRQ/DOSSIER/2','Authority review sample','Scope',100000,'AWARDED',?,'2026-12-01')",secretaryId);
    const dossier=decisionDossierSnapshot(db,'2026-12-23').dossiers[0];
    const signal=dossier.signals.find(x=>x.code==='AUTHORITY_LINK_MISSING');
    assert.equal(signal.level,'REVIEW');
    assert.equal(dossier.request.resolution_no,null);
  }finally{db.close();}
});
