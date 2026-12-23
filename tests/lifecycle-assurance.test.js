import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLifecycleAssurance } from '../src/lifecycle-assurance.js';

const base = {
  id:1,name:'Passenger Lift A',category:'LIFT',status:'ACTIVE',
  next_service_on:'2026-12-01',warranty_until:'2026-11-01',
  last_service_on:'2026-10-01',cost_events_12m:3,service_spend_12m:300000,
};
const reliability = {
  id:1,open_work_orders:1,breakdown_events_365:2,downtime_hours_365:8.5,
  noncompleted_visits_365:1,service_event_cost_365:300000,vendor_name:'Lift Services Ltd',
};

test('combines source snapshots into explicit review reasons without an opaque score',()=>{
  const snapshot=buildLifecycleAssurance({
    lifecycleRows:[base],
    reliabilityRows:[reliability],
    today:'2026-12-23',
    dueHorizon:'2027-01-22',
  });
  const asset=snapshot.rows[0];
  assert.equal(asset.band,'REVIEW_NOW');
  assert.deepEqual(asset.reasons.map(x=>x.code),['overdue','repeat','amc','work','warranty']);
  assert.equal(asset.downtimeHours,8.5);
  assert.equal(asset.serviceCostPaise,300000);
  assert.equal(snapshot.summary.reviewNow,1);
  assert.equal(snapshot.summary.openWorkOrders,1);
  assert.equal(Object.hasOwn(asset,'score'),false);
});

test('missing schedule, service history and cost evidence remain visible as separate gaps',()=>{
  const asset={...base,id:2,name:'Water Pump B',next_service_on:null,warranty_until:null,last_service_on:null,cost_events_12m:0,service_spend_12m:0};
  const snapshot=buildLifecycleAssurance({
    lifecycleRows:[asset],
    reliabilityRows:[],
    today:'2026-12-23',
    dueHorizon:'2027-01-22',
  });
  assert.equal(snapshot.rows[0].band,'DATA_GAP');
  assert.deepEqual(snapshot.rows[0].reasons.map(x=>x.code),['schedule','history','cost']);
  assert.equal(snapshot.summary.dataGaps,1);
});

test('due-soon service is follow-up, not overdue; no missing data is treated as a defect',()=>{
  const asset={...base,id:3,name:'Generator C',next_service_on:'2027-01-10',warranty_until:null,last_service_on:'2026-10-01',cost_events_12m:2};
  const snapshot=buildLifecycleAssurance({
    lifecycleRows:[asset],
    reliabilityRows:[{id:3,open_work_orders:0,breakdown_events_365:0,downtime_hours_365:0,noncompleted_visits_365:0}],
    today:'2026-12-23',
    dueHorizon:'2027-01-22',
  });
  assert.equal(snapshot.rows[0].band,'FOLLOW_UP');
  assert.deepEqual(snapshot.rows[0].reasons.map(x=>x.code),['due']);
});

test('clean record set is not labelled safe or certified',()=>{
  const asset={...base,id:4,name:'Water Tank Motor',next_service_on:'2027-02-01',warranty_until:'2027-05-01',last_service_on:'2026-11-01',cost_events_12m:4};
  const snapshot=buildLifecycleAssurance({
    lifecycleRows:[asset],
    reliabilityRows:[{id:4,open_work_orders:0,breakdown_events_365:0,downtime_hours_365:0,noncompleted_visits_365:0}],
    today:'2026-12-23',
    dueHorizon:'2027-01-22',
  });
  assert.equal(snapshot.rows[0].band,'NO_RECORDED_FLAG');
  assert.equal(snapshot.summary.noRecordedFlag,1);
  assert.equal(snapshot.rows[0].reasons.length,0);
});

test('records without matching reliability snapshot are retained and never silently discarded',()=>{
  const snapshot=buildLifecycleAssurance({
    lifecycleRows:[{...base,id:5,name:'Fire Pump',next_service_on:null,warranty_until:null,last_service_on:null,cost_events_12m:0}],
    reliabilityRows:[],
    today:'2026-12-23',
    dueHorizon:'2027-01-22',
  });
  assert.equal(snapshot.rows.length,1);
  assert.equal(snapshot.rows[0].workOrders,0);
  assert.equal(snapshot.rows[0].band,'DATA_GAP');
});
