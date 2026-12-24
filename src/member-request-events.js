import { many, run } from './db.js';

const EVENT_TYPES = new Set([
  'REQUEST_RECEIVED',
  'OWNER_ASSIGNED',
  'PROGRESS_UPDATED',
  'WORK_ORDER_LINKED',
  'WORK_ORDER_STATUS_CHANGED',
  'RESOLVED',
]);

function positiveId(value, label) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new TypeError(`${label} must be a positive integer.`);
  }
  return value;
}

/** Append one explicitly member-safe event inside the caller's database transaction. */
export function appendMemberRequestEvent(db, {
  requestId,
  eventType,
  actorUserId = null,
  memberMessage,
  workOrderId = null,
  eventKey = null,
  createdAt = new Date().toISOString(),
}) {
  positiveId(requestId, 'Request ID');
  if (!EVENT_TYPES.has(eventType)) throw new TypeError('Unsupported member-request event type.');
  if (actorUserId !== null) positiveId(actorUserId, 'Actor user ID');
  if (workOrderId !== null) positiveId(workOrderId, 'Work-order ID');
  if (typeof memberMessage !== 'string' || !memberMessage.trim() || memberMessage.length > 1000) {
    throw new TypeError('A concise member-safe event message is required (maximum 1,000 characters).');
  }
  if (eventKey !== null && (typeof eventKey !== 'string' || !eventKey.trim() || eventKey.length > 180)) {
    throw new TypeError('Event key must be a non-empty string of at most 180 characters.');
  }
  if (typeof createdAt !== 'string' || !Number.isFinite(Date.parse(createdAt))) {
    throw new TypeError('A valid event timestamp is required.');
  }

  const saved = run(db, `INSERT INTO member_request_events
    (request_id, event_type, actor_user_id, member_message, work_order_id, event_key, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(event_key) DO NOTHING`,
  requestId, eventType, actorUserId, memberMessage.trim(), workOrderId, eventKey, createdAt);
  return saved.lastId ?? null;
}

/**
 * Resident history is always joined through request ownership and selects only the
 * explicitly member-safe projection. Request IDs alone never grant access.
 */
export function listMemberRequestEventsForResident(db, requestIds, userId) {
  positiveId(userId, 'Resident user ID');
  const ids = [...new Set((requestIds || []).map((id) => positiveId(id, 'Request ID')))];
  if (!ids.length) return [];
  const placeholders = ids.map(() => '?').join(',');
  return many(db, `SELECT e.id, e.request_id, e.event_type, e.member_message, e.work_order_id, e.created_at
    FROM member_request_events e
    JOIN member_requests q ON q.id = e.request_id
    WHERE q.user_id = ? AND q.id IN (${placeholders}) AND e.member_message IS NOT NULL
    ORDER BY e.created_at ASC, e.id ASC`, userId, ...ids);
}

/** Office chronology exposes actor context, never raw audit payloads or work-order internals. */
export function listMemberRequestEventsForOffice(db, requestIds) {
  const ids = [...new Set((requestIds || []).map((id) => positiveId(id, 'Request ID')))];
  if (!ids.length) return [];
  const placeholders = ids.map(() => '?').join(',');
  return many(db, `SELECT e.id, e.request_id, e.event_type, e.member_message, e.work_order_id,
      e.actor_user_id, u.name AS actor_name, e.created_at
    FROM member_request_events e
    LEFT JOIN users u ON u.id = e.actor_user_id
    WHERE e.request_id IN (${placeholders})
    ORDER BY e.created_at ASC, e.id ASC`, ...ids);
}
