import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase, migrate, one, run } from '../src/db.js';
import { appendWorkOrderActivity, submitWorkOrderCompletion, reviewWorkOrderAcceptance } from '../src/work-order-activity.js';

function setup() {
  const db = openDatabase(':memory:');
  migrate(db);
  const submitter = run(db, "INSERT INTO users(name,role,active,created_at) VALUES('Maintenance Demo','SECRETARY',1,'2026-01-01')").lastId;
  const reviewer = run(db, "INSERT INTO users(name,role,active,created_at) VALUES('Independent Demo','CHAIRMAN',1,'2026-01-01')").lastId;
  const workOrderId = run(db, `INSERT INTO work_orders(title,description,priority,status,opened_on,created_by,created_at,updated_at)
    VALUES('Synthetic pump repair','Synthetic test fixture','HIGH','OPEN','2026-12-01',?,'2026-12-01','2026-12-01')`, submitter).lastId;
  return { db, submitter, reviewer, workOrderId };
}

test('work-order progress creates office-only append-only history and starts work atomically', () => {
  const { db, submitter, workOrderId } = setup();
  try {
    appendWorkOrderActivity(db, { workOrderId, eventType:'WORK_STARTED', message:'Technician began inspection.', actorId:submitter, now:'2026-12-25T09:00:00.000Z' });
    assert.equal(one(db,'SELECT status FROM work_orders WHERE id=?',workOrderId).status,'IN_PROGRESS');
    const event = one(db,'SELECT * FROM work_order_events WHERE work_order_id=?',workOrderId);
    assert.equal(event.event_type,'WORK_STARTED');
    assert.equal(event.visibility,'OFFICE');
    assert.equal(event.actor_id,submitter);
    assert.throws(() => run(db,'UPDATE work_order_events SET message=? WHERE id=?','tampered',event.id),/append-only/);
    assert.throws(() => run(db,'DELETE FROM work_order_events WHERE id=?',event.id),/append-only/);
  } finally { db.close(); }
});

test('completion requires an outcome and evidence, then independent acceptance', () => {
  const { db, submitter, reviewer, workOrderId } = setup();
  try {
    appendWorkOrderActivity(db,{workOrderId,eventType:'WORK_STARTED',message:'Work started.',actorId:submitter,now:'2026-12-25T09:00:00.000Z'});
    assert.throws(() => submitWorkOrderCompletion(db,{workOrderId,outcome:'Done',evidenceReference:'',actorId:submitter}),/evidence reference/);
    assert.equal(one(db,'SELECT status FROM work_orders WHERE id=?',workOrderId).status,'IN_PROGRESS');
    submitWorkOrderCompletion(db,{workOrderId,outcome:'Pump serviced and pressure tested.',evidenceReference:'DOC-SYNTHETIC-001',actorId:submitter,now:'2026-12-25T10:00:00.000Z'});
    let work=one(db,'SELECT * FROM work_orders WHERE id=?',workOrderId);
    assert.equal(work.status,'COMPLETED');
    assert.equal(work.acceptance_status,'PENDING');
    assert.equal(work.completion_submitted_by,submitter);
    assert.equal(work.closure_evidence_reference,'DOC-SYNTHETIC-001');
    assert.throws(() => reviewWorkOrderAcceptance(db,{workOrderId,decision:'VERIFIED',note:'Self-check',actorId:submitter}),/cannot independently accept/);
    assert.equal(one(db,'SELECT acceptance_status FROM work_orders WHERE id=?',workOrderId).acceptance_status,'PENDING');
    reviewWorkOrderAcceptance(db,{workOrderId,decision:'VERIFIED',note:'Inspected service report and test result.',actorId:reviewer,now:'2026-12-25T11:00:00.000Z'});
    work=one(db,'SELECT * FROM work_orders WHERE id=?',workOrderId);
    assert.equal(work.status,'COMPLETED');
    assert.equal(work.acceptance_status,'VERIFIED');
    assert.equal(work.accepted_by,reviewer);
    assert.equal(one(db,"SELECT COUNT(*) AS n FROM work_order_events WHERE work_order_id=? AND event_type='ACCEPTED'",workOrderId).n,1);
  } finally { db.close(); }
});

test('independent reviewer can return submitted work to active delivery queue', () => {
  const { db, submitter, reviewer, workOrderId } = setup();
  try {
    appendWorkOrderActivity(db,{workOrderId,eventType:'WORK_STARTED',message:'Work started.',actorId:submitter});
    submitWorkOrderCompletion(db,{workOrderId,outcome:'Vendor reports completion.',evidenceReference:'DOC-SYNTHETIC-002',actorId:submitter});
    reviewWorkOrderAcceptance(db,{workOrderId,decision:'RETURNED',note:'Pressure test evidence is missing; repeat test.',actorId:reviewer});
    const work=one(db,'SELECT status,acceptance_status,accepted_by FROM work_orders WHERE id=?',workOrderId);
    assert.equal(work.status,'IN_PROGRESS');
    assert.equal(work.acceptance_status,'RETURNED');
    assert.equal(work.accepted_by,reviewer);
    assert.equal(one(db,"SELECT event_type FROM work_order_events WHERE work_order_id=? ORDER BY id DESC LIMIT 1",workOrderId).event_type,'RETURNED');
  } finally { db.close(); }
});

test('legacy completed jobs are never auto-accepted and must be returned or evidenced', () => {
  const { db, submitter, reviewer } = setup();
  try {
    const legacyId = run(db, `INSERT INTO work_orders(title,description,priority,status,opened_on,completed_on,closure_note,created_by,created_at,updated_at)
      VALUES('Legacy completed repair','Synthetic legacy record','MEDIUM','COMPLETED','2026-12-01','2026-12-02','Old closure note',?,'2026-12-01','2026-12-02')`, submitter).lastId;
    assert.equal(one(db,'SELECT acceptance_status FROM work_orders WHERE id=?',legacyId).acceptance_status,'NOT_SUBMITTED');
    assert.throws(() => reviewWorkOrderAcceptance(db,{workOrderId:legacyId,decision:'VERIFIED',note:'Inspected old note.',actorId:reviewer}),/evidence reference/);
    reviewWorkOrderAcceptance(db,{workOrderId:legacyId,decision:'RETURNED',note:'Legacy record lacks a traceable completion evidence reference.',actorId:reviewer});
    assert.equal(one(db,'SELECT status FROM work_orders WHERE id=?',legacyId).status,'IN_PROGRESS');
    submitWorkOrderCompletion(db,{workOrderId:legacyId,outcome:'Re-inspected and pressure tested.',evidenceReference:'DOC-SYNTHETIC-LEGACY-RECHECK',actorId:submitter});
    reviewWorkOrderAcceptance(db,{workOrderId:legacyId,decision:'VERIFIED',note:'Re-inspection evidence checked.',actorId:reviewer});
    assert.equal(one(db,'SELECT acceptance_status FROM work_orders WHERE id=?',legacyId).acceptance_status,'VERIFIED');
  } finally { db.close(); }
});
