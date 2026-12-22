import { sha256Hex } from './crypto.js';
import { many, one, run } from './db.js';

/**
 * Hash-chained audit log. Each row stores the SHA-256 of the previous row's hash plus its own
 * content, so editing or deleting any row in the middle breaks verifyAuditChain(). The chain
 * head is written into every backup manifest, so truncating the tail is also detectable.
 */

export const GENESIS_HASH = '0'.repeat(64);
const SEP = '\u001f';

/**
 * Appends one event. Call inside the same transaction as the change it records.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ actorId?: number|null, action: string, entity: string, entityId?: string|number|null, payload?: object, ts?: string }} event
 * @returns {{ seq: number, hash: string }}
 */
export function appendAudit(db, { actorId = null, action, entity, entityId = null, payload = {}, ts = new Date().toISOString() }) {
  const prev = one(db, 'SELECT hash FROM audit_log ORDER BY seq DESC LIMIT 1');
  const prevHash = prev ? prev.hash : GENESIS_HASH;
  const payloadJson = JSON.stringify(payload);
  const entityIdStr = entityId == null ? null : String(entityId);
  const hash = computeHash({ prevHash, ts, actorId, action, entity, entityId: entityIdStr, payloadJson });
  const { lastId } = run(
    db,
    'INSERT INTO audit_log (ts, actor_id, action, entity, entity_id, payload, prev_hash, hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ts,
    actorId,
    action,
    entity,
    entityIdStr,
    payloadJson,
    prevHash,
    hash,
  );
  return { seq: lastId, hash };
}

/**
 * Recomputes every hash and checks that the links connect.
 * @param {import('node:sqlite').DatabaseSync} db
 * @returns {{ ok: boolean, rows: number, head: string, brokenAt: number|null, reason: string|null }}
 */
export function verifyAuditChain(db) {
  const rows = many(db, 'SELECT * FROM audit_log ORDER BY seq ASC');
  let expectedPrev = GENESIS_HASH;
  for (const row of rows) {
    if (row.prev_hash !== expectedPrev) {
      return result(false, rows, row.seq, 'previous-hash link broken (a row was edited, inserted or removed)');
    }
    const hash = computeHash({
      prevHash: row.prev_hash,
      ts: row.ts,
      actorId: row.actor_id,
      action: row.action,
      entity: row.entity,
      entityId: row.entity_id,
      payloadJson: row.payload,
    });
    if (hash !== row.hash) {
      return result(false, rows, row.seq, 'row content does not match its hash (the row was edited)');
    }
    expectedPrev = row.hash;
  }
  return result(true, rows, null, null);
}

function result(ok, rows, brokenAt, reason) {
  return { ok, rows: rows.length, head: rows.length ? rows[rows.length - 1].hash : GENESIS_HASH, brokenAt, reason };
}

function computeHash({ prevHash, ts, actorId, action, entity, entityId, payloadJson }) {
  const material = [prevHash, ts, actorId ?? '', action, entity, entityId ?? '', payloadJson].join(SEP);
  return sha256Hex(material);
}
