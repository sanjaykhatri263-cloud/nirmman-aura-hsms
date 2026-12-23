import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { openDatabase, migrate, run } from '../src/db.js';
import { dataTrustFindings } from '../src/data-trust.js';

let db;
function setup() {
  db=openDatabase(':memory:');
  migrate(db);
  return db;
}
afterEach(()=>{ if(db){db.close();db=null;} });

function flat(wing,number) {
  return run(db,'INSERT INTO flats (wing,number,carpet_sqft,occupancy,active) VALUES (?,?,500,\'OWNER_OCCUPIED\',1)',wing,number).lastId;
}
function member(name,flatId) {
  return run(db,"INSERT INTO users (name,role,relation,flat_id,active,created_at) VALUES (?,'MEMBER','OWNER',?,1,'2026-01-01T00:00:00.000Z')",name,flatId).lastId;
}
function bill(flatId,number,paid=10000) {
  return run(db,"INSERT INTO bills (bill_no,flat_id,period,issued_on,due_on,charges_paise,total_paise,paid_paise,status,created_at) VALUES (?,?,'2026-04','2026-04-01','2026-04-10',10000,10000,?,'PAID','2026-04-01T00:00:00.000Z')",'BILL-'+number,flatId,paid).lastId;
}
function payment(flatId,receipt='R-1',amount=10000,unallocated=0) {
  return run(db,"INSERT INTO payments (receipt_no,flat_id,amount_paise,unallocated_paise,mode,received_on,purpose,status,created_at) VALUES (?,?,?,?,'UPI','2026-04-02','MAINTENANCE','CLEARED','2026-04-02T00:00:00.000Z')",receipt,flatId,amount,unallocated).lastId;
}

test('clean member, bill and receipt links produce no false positive',()=>{
  setup();
  const a=flat('A','101'); member('Demo Member',a);
  const creator=member('Demo Office Bearer',a);
  run(db,`INSERT INTO flat_ownership
    (flat_id,owner_name,relation,effective_from,evidence_reference,verification_status,created_by,created_at)
    VALUES (?,'Demo Member','OWNER','2020-01-01','DEMO-AGREEMENT-101','VERIFIED',?,'2026-04-01T00:00:00.000Z')`,a,creator);
  const b=bill(a,'A101'); const p=payment(a);
  run(db,'INSERT INTO allocations (payment_id,bill_id,amount_paise,allocated_on) VALUES (?,?,10000,?)',p,b,'2026-04-02');
  assert.deepEqual(dataTrustFindings(db,'2026-12-22'),[]);
});

test('detects a flat-to-receipt cross-link and an unlinked occupied register',()=>{
  setup();
  const a=flat('A','101'); const b=flat('A','102');
  member('Demo Member',a);
  const billId=bill(a,'A101'); const paymentId=payment(b);
  run(db,'INSERT INTO allocations (payment_id,bill_id,amount_paise,allocated_on) VALUES (?,?,10000,?)',paymentId,billId,'2026-04-02');
  const codes=dataTrustFindings(db,'2026-12-22').map(x=>x.code);
  assert.ok(codes.includes('FLAT_NO_LOGIN'));
  assert.ok(codes.includes('CROSS_FLAT_ALLOCATION'));
});

test('ownership share overages and unverified evidence appear in the trust radar',()=>{
  setup();
  const a=flat('B','201');
  const creator=member('Office Bearer',a);
  run(db,`INSERT INTO flat_ownership
    (flat_id,owner_name,relation,ownership_share_percent,effective_from,verification_status,created_by,created_at)
    VALUES (?,?,'OWNER',60,'2020-01-01','UNVERIFIED',?,'2026-04-01T00:00:00.000Z')`,a,'Owner One',creator);
  run(db,`INSERT INTO flat_ownership
    (flat_id,owner_name,relation,ownership_share_percent,effective_from,verification_status,created_by,created_at)
    VALUES (?,?,'CO_OWNER',50,'2020-01-01','REJECTED',?,'2026-04-01T00:00:00.000Z')`,a,'Owner Two',creator);
  const findings=dataTrustFindings(db,'2026-12-22');
  const overage=findings.find(x=>x.code==='OWNERSHIP_SHARE_OVER_100');
  const evidence=findings.find(x=>x.code==='OWNERSHIP_EVIDENCE_REVIEW');
  assert.equal(overage?.severity,'HIGH');
  assert.equal(overage?.count,1);
  assert.equal(evidence?.severity,'REVIEW');
  assert.equal(evidence?.count,2);
  assert.equal(overage?.href,'/admin/ownership');
});

test('detects overlapping owner history and missing current source references',()=>{
  setup();
  const a=flat('C','301');
  const creator=member('Office Bearer',a);
  run(db,`INSERT INTO flat_ownership
    (flat_id,owner_name,relation,effective_from,effective_to,verification_status,created_by,created_at)
    VALUES (?,'Same Owner','OWNER','2025-01-01','2026-01-01','VERIFIED',?,'2025-01-01T00:00:00.000Z')`,a,creator);
  run(db,`INSERT INTO flat_ownership
    (flat_id,owner_name,relation,effective_from,verification_status,created_by,created_at)
    VALUES (?,'same owner','OWNER','2025-06-01','UNVERIFIED',?,'2025-06-01T00:00:00.000Z')`,a,creator);
  const findings=dataTrustFindings(db,'2026-12-22');
  const overlap=findings.find(x=>x.code==='OWNERSHIP_PERIOD_OVERLAP');
  const evidence=findings.find(x=>x.code==='OWNERSHIP_EVIDENCE_REFERENCE_MISSING');
  assert.equal(overlap?.severity,'REVIEW');
  assert.equal(overlap?.count,1);
  assert.equal(evidence?.severity,'REVIEW');
  assert.equal(evidence?.count,1);
});

test('detects receipt arithmetic mismatch and active member without a flat',()=>{
  setup();
  const a=flat('A','101'); member('Demo Member',a); member('Unlinked Demo',null);
  payment(a,'R-2',10000,1000);
  const codes=dataTrustFindings(db,'2026-12-22').map(x=>x.code);
  assert.ok(codes.includes('MEMBER_FLAT_LINK'));
  assert.ok(codes.includes('PAYMENT_ALLOCATION_GAP'));
});


test('flags active flats with no current ownership information without alleging a title defect',()=>{
  setup();
  flat('D','401');
  const findings=dataTrustFindings(db,'2026-12-22');
  const gap=findings.find(x=>x.code==='OWNERSHIP_NOT_CAPTURED');
  assert.equal(gap?.severity,'INFO');
  assert.equal(gap?.count,1);
  assert.match(gap?.title||'',/not captured/i);
  assert.equal(gap?.href,'/admin/ownership');
});


test('checks latest approved opening snapshots for unknown and repeated categories and pending review',()=>{
  setup();
  const a=flat('E','501');
  const b=flat('E','502');
  const maker=member('Opening balance maker',a);
  const reviewer=member('Opening balance reviewer',b);
  const insert=(flatId,type,date,status='APPROVED',suffix=type)=>{
    const approved=status==='APPROVED';
    return run(db,`INSERT INTO opening_balance_records
      (flat_id,balance_type,amount_paise,as_of_date,evidence_reference,note,status,created_by,created_at,reviewed_by,reviewed_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      flatId,type,10000,date,'DEMO-OPEN-'+flatId+'-'+suffix,'Controlled test opening balance record.',status,maker,'2026-04-01T00:00:00.000Z',
      approved?reviewer:null,approved?'2026-04-02T00:00:00.000Z':null).lastId;
  };
  insert(a,'RECEIVABLE','2026-03-31','APPROVED','R1');
  insert(a,'RECEIVABLE','2026-03-31','APPROVED','R2');
  insert(a,'ADVANCE','2025-03-31','APPROVED','OLD-ADV');
  insert(b,'DEPOSIT_LIABILITY','2026-03-31','PENDING','PENDING-DEP');

  const findings=dataTrustFindings(db,'2026-12-22');
  const incomplete=findings.find(x=>x.code==='OPENING_BALANCE_SNAPSHOT_INCOMPLETE');
  const duplicate=findings.find(x=>x.code==='OPENING_BALANCE_DUPLICATE_CATEGORY');
  const pending=findings.find(x=>x.code==='OPENING_BALANCE_PENDING_REVIEW');
  assert.equal(incomplete?.count,1);
  assert.match(incomplete?.detail||'',/E-501/);
  assert.match(incomplete?.detail||'',/ADVANCE/);
  assert.equal(duplicate?.count,1);
  assert.match(duplicate?.detail||'',/RECEIVABLE/);
  assert.equal(pending?.count,1);
  assert.equal(pending?.href,'/admin/member-ledger');
});

test('a complete single-date opening snapshot is not flagged as incomplete',()=>{
  setup();
  const a=flat('F','601');
  const maker=member('Snapshot maker',a);
  const reviewer=member('Snapshot reviewer',a);
  for(const [i,type] of ['RECEIVABLE','ADVANCE','DEPOSIT_LIABILITY','CREDIT'].entries()){
    run(db,`INSERT INTO opening_balance_records
      (flat_id,balance_type,amount_paise,as_of_date,evidence_reference,note,status,created_by,created_at,reviewed_by,reviewed_at)
      VALUES (?,?,?,'2026-03-31',?,'Controlled test opening balance record.','APPROVED',?,'2026-04-01T00:00:00.000Z',?,'2026-04-02T00:00:00.000Z')`,
      a,type,10000,'DEMO-COMPLETE-'+i,maker,reviewer);
  }
  assert.equal(dataTrustFindings(db,'2026-12-22').some(x=>x.code==='OPENING_BALANCE_SNAPSHOT_INCOMPLETE'),false);
});
