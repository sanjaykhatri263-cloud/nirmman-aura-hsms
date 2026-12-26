import { createHmac } from 'node:crypto';
import { safeEqual } from './crypto.js';

/**
 * Pure payment-intent rules. This module does not persist money, issue receipts, or call a gateway.
 * Provider adapters must verify the provider's exact documented signing scheme before using the
 * normalized webhook verifier below. A browser redirect is never settlement evidence.
 */

const verifiedEvents = new WeakSet();
const validIntents = new WeakSet();
const CURRENCIES = new Set(['INR']);
const STATUSES = new Set(['CREATED', 'PENDING', 'CONFIRMED', 'FAILED', 'EXPIRED']);

function isoMillis(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(value)) throw new Error(`${label} must be an ISO timestamp`);
  const ms = Date.parse(value);
  if (!Number.isFinite(ms) || new Date(ms).toISOString() !== value) throw new Error(`${label} must be a valid canonical ISO timestamp`);
  return ms;
}

function positiveSafeInteger(value, label) {
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${label} must be a positive safe integer`);
}

/**
 * Creates an immutable snapshot. The caller must derive userId, flatId and billIds from the
 * authenticated server-side session and current statement, never from untrusted checkout fields.
 */
export function createPaymentIntentSnapshot(input) {
  const {
    id, orderId, idempotencyKey, provider, merchantAccountRef, userId, flatId, billIds,
    amountPaise, currency = 'INR', createdAt, expiresAt,
  } = input ?? {};
  for (const [value, label] of [[id, 'id'], [orderId, 'orderId'], [idempotencyKey, 'idempotencyKey']]) {
    if (typeof value !== 'string' || value.length < 8 || value.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(value)) throw new Error(`${label} is invalid`);
  }
  if (typeof provider !== 'string' || !/^[A-Za-z0-9_-]{2,32}$/.test(provider)) throw new Error('provider is invalid');
  if (typeof merchantAccountRef !== 'string' || merchantAccountRef.length < 8 || merchantAccountRef.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(merchantAccountRef)) throw new Error('merchantAccountRef is invalid');
  positiveSafeInteger(userId, 'userId');
  positiveSafeInteger(flatId, 'flatId');
  positiveSafeInteger(amountPaise, 'amountPaise');
  if (!CURRENCIES.has(currency)) throw new Error('Unsupported payment currency');
  if (!Array.isArray(billIds) || billIds.length < 1 || billIds.length > 120 || billIds.some((idValue) => !Number.isSafeInteger(idValue) || idValue <= 0)) {
    throw new Error('billIds must contain valid bill identifiers');
  }
  if (new Set(billIds).size !== billIds.length) throw new Error('billIds must be unique');
  const createdMs = isoMillis(createdAt, 'createdAt');
  const expiresMs = isoMillis(expiresAt, 'expiresAt');
  if (expiresMs <= createdMs || expiresMs - createdMs > 60 * 60 * 1000) throw new Error('Payment intent expiry must be within one hour of creation');
  return registerIntent({
    id, orderId, idempotencyKey, provider, merchantAccountRef, userId, flatId,
    billIds: Object.freeze([...billIds]), amountPaise, currency,
    createdAt, expiresAt, status: 'CREATED', providerTransactionId: null,
  });
}

export function startPaymentIntent(intent, now = Date.now()) {
  assertIntent(intent);
  if (intent.status !== 'CREATED') throw new Error('Only a newly created intent can be started');
  if (now >= isoMillis(intent.expiresAt, 'expiresAt')) throw new Error('Payment intent has expired');
  return registerIntent({ ...intent, status: 'PENDING' });
}

export function expirePaymentIntent(intent, now = Date.now()) {
  assertIntent(intent);
  if (!['CREATED', 'PENDING'].includes(intent.status)) return intent;
  if (now < isoMillis(intent.expiresAt, 'expiresAt')) throw new Error('Payment intent has not expired');
  return registerIntent({ ...intent, status: 'EXPIRED' });
}

/**
 * Verifies a normalized timestamped HMAC-SHA256 webhook.
 * Signature input is `<unix-seconds>.<raw-body>`; provider adapters must use this helper only
 * where that exactly matches the provider's documented signing format. Returns an opaque,
 * frozen event object accepted by applyVerifiedProviderEvent.
 */
export function verifyNormalizedWebhook({ rawBody, signature, timestamp, secret, now = Date.now(), toleranceMs = 5 * 60 * 1000 }) {
  if (!(typeof rawBody === 'string' || Buffer.isBuffer(rawBody))) throw new Error('Webhook raw body is required');
  const body = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody;
  if (Buffer.byteLength(body, 'utf8') < 2 || Buffer.byteLength(body, 'utf8') > 64 * 1024) throw new Error('Webhook body size is invalid');
  if (!Number.isSafeInteger(timestamp) || timestamp <= 0) throw new Error('Webhook timestamp is invalid');
  if (!Number.isSafeInteger(now) || !Number.isSafeInteger(toleranceMs) || toleranceMs < 1000 || toleranceMs > 15 * 60 * 1000) throw new Error('Webhook verification clock or tolerance is invalid');
  if (Math.abs(now - timestamp * 1000) > toleranceMs) throw new Error('Webhook timestamp is outside the replay window');
  if (!(typeof secret === 'string' || Buffer.isBuffer(secret)) || Buffer.byteLength(secret) < 32) throw new Error('Webhook secret must contain at least 32 bytes');
  const supplied = String(signature ?? '').replace(/^sha256=/i, '');
  if (!/^[a-f0-9]{64}$/i.test(supplied)) throw new Error('Webhook signature format is invalid');
  const expected = createHmac('sha256', secret).update(String(timestamp)).update('.').update(body).digest('hex');
  if (!safeEqual(expected.toLowerCase(), supplied.toLowerCase())) throw new Error('Webhook signature verification failed');
  let event;
  try { event = JSON.parse(body); } catch { throw new Error('Webhook body is not valid JSON'); }
  if (!event || typeof event !== 'object' || Array.isArray(event)) throw new Error('Webhook event is invalid');
  const normalized = Object.freeze({
    provider: event.provider,
    merchantAccountRef: event.merchantAccountRef,
    eventId: event.eventId,
    orderId: event.orderId,
    transactionId: event.transactionId,
    amountPaise: event.amountPaise,
    currency: event.currency,
    status: event.status,
  });
  if (typeof normalized.provider !== 'string' || !/^[A-Za-z0-9_-]{2,32}$/.test(normalized.provider)) throw new Error('Webhook provider is invalid');
  if (typeof normalized.merchantAccountRef !== 'string' || normalized.merchantAccountRef.length < 8 || normalized.merchantAccountRef.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(normalized.merchantAccountRef)) throw new Error('Webhook merchant account is invalid');
  if (typeof normalized.eventId !== 'string' || normalized.eventId.length < 8 || normalized.eventId.length > 128) throw new Error('Webhook eventId is invalid');
  if (typeof normalized.orderId !== 'string' || typeof normalized.transactionId !== 'string' || normalized.transactionId.length < 8 || normalized.transactionId.length > 128) throw new Error('Webhook order or transaction reference is invalid');
  if (!Number.isSafeInteger(normalized.amountPaise) || normalized.amountPaise <= 0) throw new Error('Webhook amount is invalid');
  if (normalized.currency !== 'INR' || !['SUCCESS', 'FAILED'].includes(normalized.status)) throw new Error('Webhook currency or status is unsupported');
  verifiedEvents.add(normalized);
  return normalized;
}

/** Applies only an event object returned by verifyNormalizedWebhook in this process. */
export function applyVerifiedProviderEvent(intent, event) {
  assertIntent(intent);
  if (!event || !verifiedEvents.has(event)) throw new Error('Provider event has not been cryptographically verified');
  if (event.provider !== intent.provider) throw new Error('Provider does not match payment intent');
  if (event.merchantAccountRef !== intent.merchantAccountRef) throw new Error('Merchant account does not match payment intent');
  if (event.orderId !== intent.orderId) throw new Error('Provider order does not match payment intent');
  if (event.amountPaise !== intent.amountPaise || event.currency !== intent.currency) throw new Error('Provider amount or currency does not match payment intent');
  if (intent.status === 'CONFIRMED') {
    if (event.status === 'SUCCESS' && event.transactionId === intent.providerTransactionId) return { intent, applied: false, duplicate: true };
    throw new Error('A confirmed payment cannot be changed by another provider event');
  }
  if (intent.status !== 'PENDING') throw new Error('Provider event can only settle a pending payment intent');
  if (event.status === 'FAILED') return { intent: registerIntent({ ...intent, status: 'FAILED' }), applied: true, duplicate: false };
  return {
    intent: registerIntent({ ...intent, status: 'CONFIRMED', providerTransactionId: event.transactionId }),
    applied: true,
    duplicate: false,
  };
}

function registerIntent(value) {
  const intent = Object.freeze(value);
  validIntents.add(intent);
  return intent;
}

function assertIntent(intent) {
  if (!intent || typeof intent !== 'object' || !validIntents.has(intent) || !STATUSES.has(intent.status) || !Object.isFrozen(intent) || !Object.isFrozen(intent.billIds)) {
    throw new Error('A valid immutable payment intent is required');
  }
}
