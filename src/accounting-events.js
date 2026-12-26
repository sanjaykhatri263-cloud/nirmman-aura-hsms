import { createHash } from 'node:crypto';

const IDENTIFIER = /^[A-Z][A-Z0-9_]{1,39}$/;
const EVENT_KEY = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,179}$/;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const MAX_PAYLOAD_BYTES = 256 * 1024;

/**
 * Validate and freeze a policy-neutral source event.
 *
 * This function does not persist, approve, map, enqueue, or post anything.
 * Callers must store the returned envelope in the same transaction as the
 * source workflow transition before an outbox processor can consume it.
 */
export function buildAccountingSourceEvent(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('Source event must be an object');
  }

  const eventKey = requiredString(input.eventKey, 'eventKey', 180);
  if (!EVENT_KEY.test(eventKey)) throw new TypeError('eventKey contains unsupported characters');

  const sourceType = requiredString(input.sourceType, 'sourceType', 40);
  if (!IDENTIFIER.test(sourceType)) throw new TypeError('sourceType must be an uppercase identifier');

  const eventType = requiredString(input.eventType, 'eventType', 40);
  if (!IDENTIFIER.test(eventType)) throw new TypeError('eventType must be an uppercase identifier');

  if (!Number.isSafeInteger(input.eventVersion) || input.eventVersion < 1) {
    throw new TypeError('eventVersion must be a positive safe integer');
  }
  if (!Number.isSafeInteger(input.actorId) || input.actorId < 1) {
    throw new TypeError('actorId must be a positive safe integer');
  }
  const effectiveDate = requiredString(input.effectiveDate, 'effectiveDate', 10);
  if (!isRealIsoDay(effectiveDate)) throw new TypeError('effectiveDate must be a real YYYY-MM-DD date');

  if (!Array.isArray(input.evidenceRefs) || input.evidenceRefs.length < 1 || input.evidenceRefs.length > 50) {
    throw new TypeError('evidenceRefs must contain between 1 and 50 references');
  }
  const evidenceRefs = input.evidenceRefs.map((value, index) => {
    const ref = requiredString(value, 'evidenceRefs[' + index + ']', 300);
    if (ref.length < 3) throw new TypeError('evidence reference is too short');
    return ref;
  });
  if (new Set(evidenceRefs).size !== evidenceRefs.length) {
    throw new TypeError('evidenceRefs must not contain duplicates');
  }

  const payload = cloneSafePayload(input.payload);
  const canonicalPayload = canonicalJson(payload);
  if (Buffer.byteLength(canonicalPayload, 'utf8') > MAX_PAYLOAD_BYTES) throw new TypeError('payload exceeds the 256 KiB canonical JSON limit');
  const payloadHash = createHash('sha256').update(canonicalPayload, 'utf8').digest('hex');

  return deepFreeze({
    eventKey,
    sourceType,
    eventType,
    eventVersion: input.eventVersion,
    effectiveDate,
    actorId: input.actorId,
    evidenceRefs,
    payload,
    payloadHash,
  });
}

function requiredString(value, label, maxLength) {
  if (typeof value !== 'string') throw new TypeError(label + ' must be a string');
  const clean = value.trim();
  if (!clean || clean.length > maxLength) {
    throw new TypeError(label + ' must contain 1 to ' + maxLength + ' characters');
  }
  return clean;
}

function cloneSafePayload(value) {
  let nodes = 0;
  let sourceBytes = 0;
  function consumeBytes(value) {
    sourceBytes += Buffer.byteLength(value, 'utf8');
    if (sourceBytes > MAX_PAYLOAD_BYTES) throw new TypeError('payload exceeds the 256 KiB canonical JSON limit');
  }
  function visit(item, depth) {
    nodes += 1;
    if (nodes > 10000 || depth > 12) throw new TypeError('payload exceeds the supported size or nesting depth');
    if (item === null || typeof item === 'boolean') return item;
    if (typeof item === 'string') {
      if (item.length > 10000) throw new TypeError('payload string is too long');
      consumeBytes(item);
      return item;
    }
    if (typeof item === 'number') {
      if (!Number.isSafeInteger(item)) throw new TypeError('payload numbers must be safe integers; store money as integer paise');
      consumeBytes(String(item));
      return item;
    }
    if (Array.isArray(item)) {
      if (Object.getPrototypeOf(item) !== Array.prototype) throw new TypeError('payload arrays must use the standard array prototype');
      const ownKeys = Reflect.ownKeys(item);
      if (ownKeys.some(key => typeof key === 'symbol')) throw new TypeError('payload arrays must not contain symbol keys');
      const descriptors = Object.getOwnPropertyDescriptors(item);
      const indexKeys = ownKeys.filter(key => key !== 'length');
      if (indexKeys.length !== item.length || item.length > 1000) throw new TypeError('payload arrays must be dense and contain no custom properties');
      return Array.from({ length: item.length }, (_, index) => {
        const descriptor = descriptors[String(index)];
        if (!descriptor) throw new TypeError('payload arrays must not contain holes');
        if (!descriptor.enumerable || !Object.hasOwn(descriptor, 'value')) throw new TypeError('payload arrays must not contain accessor or hidden properties');
        return visit(descriptor.value, depth + 1);
      });
    }
    if (!item || typeof item !== 'object' || Object.getPrototypeOf(item) !== Object.prototype) {
      throw new TypeError('payload must contain only plain JSON values');
    }
    const ownKeys = Reflect.ownKeys(item);
    if (ownKeys.some(key => typeof key === 'symbol')) throw new TypeError('payload must not contain symbol keys');
    const output = {};
    const descriptors = Object.getOwnPropertyDescriptors(item);
    for (const key of ownKeys.sort()) {
      if (FORBIDDEN_KEYS.has(key)) throw new TypeError('payload contains a forbidden object key');
      const descriptor = descriptors[key];
      if (!descriptor.enumerable || !Object.hasOwn(descriptor, 'value')) throw new TypeError('payload must not contain accessor or hidden properties');
      consumeBytes(key);
      output[key] = visit(descriptor.value, depth + 1);
    }
    return output;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('payload must be a JSON object');
  }
  return visit(value, 0);
}

function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonicalJson(value[key])).join(',') + '}';
}

function isRealIsoDay(value) {
  if (!ISO_DAY.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}
