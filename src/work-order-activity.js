import { appendAudit } from './audit.js';
import { one, run, transaction } from './db.js';
import { istDate } from './dates.js';

export const WORK_ORDER_ACTIVITY_TYPES = Object.freeze([
  'CREATED', 'VENDOR_ACKNOWLEDGED', 'INSPECTION_COMPLETED', 'WORK_STARTED',
  'VISIT_UPDATE', 'BLOCKED', 'COMPLETION_SUBMITTED', 'ACCEPTED', 'RETURNED', 'STATUS_CHANGED',
]);

function requiredText(value, max, label) {
  const text = String(value ?? '').trim();
  if (!text || text.length > max) throw new TypeError(`${label} is required and must be at most ${max} characters.`);
  return text;
}

export function appendWorkOrderActivity(db, { workOrderId, eventType, message, evidenceReference = null, actorId, now = new Date().toISOString() }) {
  if (!WORK_ORDER_ACTIVITY_TYPES.includes(eventType) || eventType === 'COMPLETION_SUBMITTED' || eventType === 'ACCEPTED' || eventType === 'RETURNED') {
    throw new TypeError('Choose a valid progress activity type.');
  }
  const note = requiredText(message, 1500, 'Activity message');
  const evidence = evidenceReference == null || String(evidenceReference).trim() === '' ? null : requiredText(evidenceReference, 240, 'Evidence reference');
  const work = one(db, 'SELECT id,status FROM work_orders WHERE id=?', workOrderId);
  if (!work) throw new Error('Work order not found.');
  if (!['OPEN','IN_PROGRESS'].includes(work.status)) throw new Error('Progress updates are allowed only for open or in-progress work orders.');
  transaction(db, () => {
    if (eventType === 'WORK_STARTED' && work.status === 'OPEN') run(db, "UPDATE work_orders SET status='IN_PROGRESS',updated_at=? WHERE id=?", now, workOrderId);
    run(db, 'INSERT INTO work_order_events(work_order_id,event_type,visibility,message,evidence_reference,actor_id,created_at) VALUES(?,?,\'OFFICE\',?,?,?,?)',
      workOrderId, eventType, note, evidence, actorId, now);
    appendAudit(db, { actorId, action: 'WORK_ORDER_ACTIVITY_ADDED', entity: 'work_orders', entityId: workOrderId,
      payload: { eventType, evidenceReferencePresent: Boolean(evidence), statusChanged: eventType === 'WORK_STARTED' && work.status === 'OPEN' } });
  });
}

export function submitWorkOrderCompletion(db, { workOrderId, outcome, evidenceReference, actorId, now = new Date().toISOString() }) {
  const note = requiredText(outcome, 1500, 'Completion outcome');
  const evidence = requiredText(evidenceReference, 240, 'Completion evidence reference');
  const work = one(db, 'SELECT id,status FROM work_orders WHERE id=?', workOrderId);
  if (!work) throw new Error('Work order not found.');
  if (work.status !== 'IN_PROGRESS') throw new Error('Only in-progress work can be submitted for completion.');
  transaction(db, () => {
    run(db, `UPDATE work_orders SET status='COMPLETED',completed_on=?,closure_note=?,closure_evidence_reference=?,
      completion_submitted_by=?,acceptance_status='PENDING',accepted_by=NULL,accepted_at=NULL,acceptance_note=NULL,updated_at=? WHERE id=?`,
      istDate(), note, evidence, actorId, now, workOrderId);
    run(db, "INSERT INTO work_order_events(work_order_id,event_type,visibility,message,evidence_reference,actor_id,created_at) VALUES(?,'COMPLETION_SUBMITTED','OFFICE',?,?,?,?)",
      workOrderId, note, evidence, actorId, now);
    appendAudit(db, { actorId, action: 'WORK_ORDER_COMPLETION_SUBMITTED', entity: 'work_orders', entityId: workOrderId,
      payload: { evidenceReferencePresent: true, acceptanceStatus: 'PENDING' } });
  });
}

export function reviewWorkOrderAcceptance(db, { workOrderId, decision, note, actorId, now = new Date().toISOString() }) {
  if (!['VERIFIED','RETURNED'].includes(decision)) throw new TypeError('Choose VERIFIED or RETURNED.');
  const reviewNote = requiredText(note, 1500, 'Independent review note');
  const work = one(db, 'SELECT id,status,acceptance_status,completion_submitted_by,closure_evidence_reference FROM work_orders WHERE id=?', workOrderId);
  if (!work) throw new Error('Work order not found.');
  if (work.status !== 'COMPLETED' || !['PENDING','NOT_SUBMITTED','LEGACY'].includes(work.acceptance_status)) throw new Error('Work order is not awaiting independent acceptance.');
  if (decision === 'VERIFIED' && !work.closure_evidence_reference) throw new Error('Completion needs a traceable evidence reference before it can be accepted. Return it for further work.');
  if (work.completion_submitted_by === actorId) throw new Error('The completion submitter cannot independently accept the same work order.');
  const nextStatus = decision === 'RETURNED' ? 'IN_PROGRESS' : 'COMPLETED';
  const eventType = decision === 'VERIFIED' ? 'ACCEPTED' : 'RETURNED';
  transaction(db, () => {
    run(db, 'UPDATE work_orders SET status=?,acceptance_status=?,accepted_by=?,accepted_at=?,acceptance_note=?,updated_at=? WHERE id=?',
      nextStatus, decision, actorId, now, reviewNote, now, workOrderId);
    run(db, 'INSERT INTO work_order_events(work_order_id,event_type,visibility,message,actor_id,created_at) VALUES(?,?,\'OFFICE\',?,?,?)',
      workOrderId, eventType, reviewNote, actorId, now);
    appendAudit(db, { actorId, action: decision === 'VERIFIED' ? 'WORK_ORDER_ACCEPTED' : 'WORK_ORDER_RETURNED',
      entity: 'work_orders', entityId: workOrderId, payload: { decision, completionSubmittedBy: work.completion_submitted_by, independentReviewer: actorId } });
  });
}
