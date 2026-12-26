import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import {
  applyVerifiedProviderEvent,
  createPaymentIntentSnapshot,
  expirePaymentIntent,
  startPaymentIntent,
  verifyNormalizedWebhook,
} from '../src/payment-intents.js';

const now = Date.parse('2026-12-26T12:00:00.000Z');
const secret = 'test-only-secret-material-at-least-32-bytes';
const base = {
  id: 'intent_12345678', orderId: 'order_12345678', idempotencyKey: 'idem_12345678',
  provider: 'SANDBOX', merchantAccountRef: 'merchant_sandbox_01', userId: 12, flatId: 304, billIds: [10, 11],
  amountPaise: 845000, currency: 'INR',
  createdAt: '2026-12-26T11:59:00.000Z', expiresAt: '2026-12-26T12:09:00.000Z',
};
function intent() { return createPaymentIntentSnapshot(base); }
function signedEvent(overrides = {}, timestamp = Math.floor(now / 1000)) {
  const rawBody = JSON.stringify({
    provider: base.provider, merchantAccountRef: base.merchantAccountRef,
    eventId: 'event_12345678', orderId: base.orderId, transactionId: 'txn_12345678',
    amountPaise: base.amountPaise, currency: 'INR', status: 'SUCCESS', ...overrides,
  });
  const signature = createHmac('sha256', secret).update(String(timestamp)).update('.').update(rawBody).digest('hex');
  return verifyNormalizedWebhook({ rawBody, signature, timestamp, secret, now });
}

test('payment intent snapshot validates and freezes ownership, bill and amount references', () => {
  const value = intent();
  assert.equal(value.status, 'CREATED');
  assert.equal(value.amountPaise, 845000);
  assert.ok(Object.isFrozen(value));
  assert.ok(Object.isFrozen(value.billIds));
  assert.deepEqual(value.billIds, [10, 11]);
  assert.throws(() => value.billIds.push(12), TypeError);
});

test('payment intent rejects invalid amounts, currency, ids, duplicate bills and unsafe expiry', () => {
  for (const patch of [
    { amountPaise: 0 }, { amountPaise: 1.2 }, { amountPaise: Number.MAX_SAFE_INTEGER + 1 },
    { currency: 'USD' }, { billIds: [1, 1] }, { billIds: [] }, { flatId: 0 },
    { expiresAt: '2026-12-26T13:00:01.000Z' }, { expiresAt: '2026-12-26T11:59:00.000Z' },
  ]) assert.throws(() => createPaymentIntentSnapshot({ ...base, ...patch }));
});

test('frozen caller-created objects cannot impersonate trusted payment intents', () => {
  const forged = Object.freeze({
    ...base,
    billIds: Object.freeze([...base.billIds]),
    status: 'CREATED',
    providerTransactionId: null,
  });
  assert.throws(() => startPaymentIntent(forged, now), /valid immutable payment intent/);
  assert.throws(() => applyVerifiedProviderEvent(Object.freeze({
    ...forged,
    status: 'PENDING',
  }), signedEvent()), /valid immutable payment intent/);
});

test('only a newly created unexpired intent can enter pending', () => {
  assert.equal(startPaymentIntent(intent(), now).status, 'PENDING');
  assert.throws(() => startPaymentIntent(intent(), now + 10 * 60 * 1000), /expired/);
  assert.throws(() => startPaymentIntent(startPaymentIntent(intent(), now), now), /newly created/);
});

test('expiry is explicit and does not change an unexpired intent', () => {
  const pending = startPaymentIntent(intent(), now);
  assert.throws(() => expirePaymentIntent(pending, now), /not expired/);
  assert.equal(expirePaymentIntent(pending, now + 10 * 60 * 1000).status, 'EXPIRED');
});

test('invalid signatures, stale timestamps, malformed bodies and short secrets fail closed', () => {
  const rawBody = JSON.stringify({ eventId: 'event_12345678' });
  const timestamp = Math.floor(now / 1000);
  const good = createHmac('sha256', secret).update(String(timestamp)).update('.').update(rawBody).digest('hex');
  assert.throws(() => verifyNormalizedWebhook({ rawBody, signature: '0'.repeat(64), timestamp, secret, now }), /signature verification failed/);
  assert.throws(() => verifyNormalizedWebhook({ rawBody, signature: good, timestamp: timestamp - 600, secret, now }), /replay window/);
  assert.throws(() => verifyNormalizedWebhook({ rawBody: '{x', signature: good, timestamp, secret, now }), /signature verification failed/);
  assert.throws(() => verifyNormalizedWebhook({ rawBody, signature: good, timestamp, secret: 'short', now }), /32 bytes/);
});

test('a provider event cannot be applied unless it was verified in this process', () => {
  const pending = startPaymentIntent(intent(), now);
  assert.throws(() => applyVerifiedProviderEvent(pending, {
    eventId: 'event_12345678', orderId: base.orderId, transactionId: 'txn_12345678',
    amountPaise: base.amountPaise, currency: 'INR', status: 'SUCCESS',
  }), /not been cryptographically verified/);
});

test('verified matching success confirms once; duplicate event is idempotent', () => {
  const pending = startPaymentIntent(intent(), now);
  const event = signedEvent();
  const applied = applyVerifiedProviderEvent(pending, event);
  assert.equal(applied.intent.status, 'CONFIRMED');
  assert.equal(applied.intent.providerTransactionId, 'txn_12345678');
  assert.equal(applied.applied, true);
  const duplicate = applyVerifiedProviderEvent(applied.intent, event);
  assert.equal(duplicate.applied, false);
  assert.equal(duplicate.duplicate, true);
});

test('verified mismatched provider, merchant, order, amount, currency and failure cannot settle as success', () => {
  const pending = startPaymentIntent(intent(), now);
  for (const patch of [
    { provider: 'OTHER' }, { merchantAccountRef: 'merchant_other_01' },
    { orderId: 'other_order_1234' }, { amountPaise: 845001 }, { currency: 'USD' },
  ]) assert.throws(() => applyVerifiedProviderEvent(pending, signedEvent(patch)));
  const failed = applyVerifiedProviderEvent(pending, signedEvent({ status: 'FAILED' }));
  assert.equal(failed.intent.status, 'FAILED');
});

test('expired and failed intents reject late success without changing terminal state', () => {
  const pending = startPaymentIntent(intent(), now);
  const expired = expirePaymentIntent(pending, now + 10 * 60 * 1000);
  assert.throws(() => applyVerifiedProviderEvent(expired, signedEvent()), /only settle a pending/);
  assert.equal(expired.status, 'EXPIRED');

  const failed = applyVerifiedProviderEvent(pending, signedEvent({ status: 'FAILED' })).intent;
  assert.throws(() => applyVerifiedProviderEvent(failed, signedEvent()), /only settle a pending/);
  assert.equal(failed.status, 'FAILED');
});

test('a verified event for another order cannot be applied to this flat-bound intent', () => {
  const pending = startPaymentIntent(intent(), now);
  const event = signedEvent({ orderId: 'another_order_12345' });
  assert.throws(() => applyVerifiedProviderEvent(pending, event), /order does not match/);
  assert.equal(pending.status, 'PENDING');
  assert.equal(pending.flatId, base.flatId);
});

test('confirmed intent cannot be overwritten by a different transaction', () => {
  const pending = startPaymentIntent(intent(), now);
  const confirmed = applyVerifiedProviderEvent(pending, signedEvent()).intent;
  assert.throws(() => applyVerifiedProviderEvent(confirmed, signedEvent({ transactionId: 'txn_different_1234' })), /cannot be changed/);
});

test('webhook rejects a payload with the wrong amount or unsupported state before application', () => {
  assert.throws(() => signedEvent({ amountPaise: -1 }), /amount is invalid/);
  assert.throws(() => signedEvent({ status: 'PENDING' }), /status is unsupported/);
});
