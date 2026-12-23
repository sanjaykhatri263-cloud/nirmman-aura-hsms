import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOutcomeAssurance } from '../src/outcome-assurance.js';

const empty = { resolutions:[],actions:[],requests:[],orders:[],deliveries:[],invoices:[],obligations:[],today:'2026-12-23' };

test('surfaces overdue actions and done actions without closure evidence',()=>{
  const snapshot=buildOutcomeAssurance({...empty,actions:[
    {id:1,title:'Repair terrace pump',status:'IN_PROGRESS',due_on:'2026-12-01',officer:'Officer A'},
    {id:2,title:'Renew fire equipment',status:'DONE',due_on:'2026-12-20',closure_note:'  '},
  ]});
  assert.deepEqual(snapshot.signals.map(x=>x.code),['ACTION_OVERDUE','ACTION_CLOSED_WITHOUT_NOTE']);
  assert.equal(snapshot.counts.high,1);
  assert.equal(snapshot.counts.review,1);
});

test('flags unpassed procurement authority, awarded request without PO and overdue required-by date',()=>{
  const snapshot=buildOutcomeAssurance({...empty,requests:[
    {id:4,request_no:'PRQ/4',title:'Pump replacement',status:'AWARDED',required_by:'2026-12-10',resolution_id:8,resolution_outcome:'REJECTED'},
  ]});
  assert.deepEqual(snapshot.signals.map(x=>x.code),[
    'PROCUREMENT_AUTHORITY_NOT_PASSED','AWARD_WITHOUT_PURCHASE_ORDER',
  ]);
  assert.equal(snapshot.counts.blockers,1);
  assert.equal(snapshot.counts.high,1);
});


test('required-by date signal requires an actually linked order that remains open',()=>{
  const snapshot=buildOutcomeAssurance({...empty,
    requests:[{id:5,request_no:'PRQ/5',title:'Waterproofing',status:'AWARDED',required_by:'2026-12-10'}],
    orders:[{id:11,request_id:5,po_no:'PO/11',status:'IN_PROGRESS'}],
  });
  assert.deepEqual(snapshot.signals.map(x=>x.code),['REQUIRED_BY_DATE_PASSED']);
});

test('keeps receipt, acceptance, invoice verification and contract aftercare distinct',()=>{
  const snapshot=buildOutcomeAssurance({...empty,
    orders:[{id:10,request_id:4,po_no:'PO/10',status:'COMPLETED'}],
    deliveries:[{purchase_order_id:10,status:'RECEIVED',received_paise:100000,accepted_paise:40000}],
    invoices:[{purchase_order_id:10,status:'PENDING_REVIEW',total_paise:80000}],
    obligations:[{purchase_order_id:10,title:'Quarterly maintenance',status:'OPEN',due_on:'2026-12-01'}],
  });
  assert.deepEqual(snapshot.signals.map(x=>x.code),[
    'INVOICE_VALUE_EXCEEDS_ACCEPTANCE','RECEIPT_AWAITING_INSPECTION',
    'CONTRACT_OBLIGATION_OVERDUE','ORDER_COMPLETED_WITH_ACCEPTANCE_GAP',
  ]);
  assert.equal(snapshot.counts.blockers,1);
  assert.equal(snapshot.counts.high,2);
  assert.equal(snapshot.counts.review,1);
});

test('passed informational resolution with no execution link is a review prompt, not a blocker',()=>{
  const snapshot=buildOutcomeAssurance({...empty,resolutions:[{id:1,resolution_no:'RES/1',outcome:'PASSED'}]});
  assert.equal(snapshot.signals[0].code,'PASSED_RESOLUTION_NO_EXECUTION_LINK');
  assert.equal(snapshot.signals[0].level,'REVIEW');
});

test('linked action satisfies execution-link check and empty registers remain empty',()=>{
  const snapshot=buildOutcomeAssurance({...empty,
    resolutions:[{id:1,resolution_no:'RES/1',outcome:'PASSED'}],
    actions:[{id:2,title:'Publish notice',status:'OPEN',resolution_id:1}],
  });
  assert.equal(snapshot.signals.length,0);
  assert.deepEqual(snapshot.counts,{total:0,blockers:0,high:0,review:0});
});

test('snapshot generation never mutates source records and preserves stage-specific counts',()=>{
  const input={...empty,
    resolutions:[{id:1,resolution_no:'RES/1',outcome:'PASSED'}],
    actions:[{id:2,title:'Inspect lift',status:'IN_PROGRESS',due_on:'2026-12-01',resolution_id:1}],
    orders:[{id:10,request_id:4,po_no:'PO/10',status:'IN_PROGRESS'}],
    deliveries:[{purchase_order_id:10,status:'RECEIVED',received_paise:50000,accepted_paise:0}],
  };
  const before=JSON.stringify(input);
  const snapshot=buildOutcomeAssurance(input);
  assert.equal(JSON.stringify(input),before);
  assert.equal(snapshot.stageCounts.EXECUTION,1);
  assert.equal(snapshot.stageCounts.ACCEPTANCE,1);
});
