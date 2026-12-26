import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAccountingSourceEvent } from '../src/accounting-events.js';

const validEvent = (overrides = {}) => ({
  eventKey: 'receipt:synthetic:001',
  sourceType: 'RECEIPT',
  eventType: 'RECEIPT_ALLOCATED',
  eventVersion: 1,
  effectiveDate: '2026-12-25',
  actorId: 7,
  evidenceRefs: ['synthetic://receipt/001'],
  payload: {
    receiptRef: 'SYNTHETIC-001',
    allocatedPaise: 125050,
    allocations: [{ billRef: 'BILL-SYNTHETIC-001', amountPaise: 125050 }],
  },
  ...overrides,
});

test('builds a frozen policy-neutral source event with a SHA-256 payload hash', () => {
  const event = buildAccountingSourceEvent(validEvent());
  assert.equal(event.eventKey, 'receipt:synthetic:001');
  assert.match(event.payloadHash, /^[a-f0-9]{64}$/);
  assert.equal(event.payload.allocations[0].amountPaise, 125050);
  assert.equal(Object.isFrozen(event), true);
  assert.equal(Object.isFrozen(event.payload), true);
  assert.equal(Object.isFrozen(event.payload.allocations), true);
  assert.throws(() => { event.payload.allocatedPaise = 1; }, TypeError);
});

test('payload hash is stable when object key order changes', () => {
  const first = buildAccountingSourceEvent(validEvent({ payload: { a: 1, b: { x: 2, y: 3 } } }));
  const second = buildAccountingSourceEvent(validEvent({ payload: { b: { y: 3, x: 2 }, a: 1 } }));
  assert.equal(first.payloadHash, second.payloadHash);
});

test('payload changes produce a different hash', () => {
  const first = buildAccountingSourceEvent(validEvent());
  const second = buildAccountingSourceEvent(validEvent({
    payload: { receiptRef: 'SYNTHETIC-001', allocatedPaise: 125051 },
  }));
  assert.notEqual(first.payloadHash, second.payloadHash);
});

test('rejects missing evidence and duplicate evidence references', () => {
  assert.throws(() => buildAccountingSourceEvent(validEvent({ evidenceRefs: [] })), /evidenceRefs/);
  assert.throws(() => buildAccountingSourceEvent(validEvent({
    evidenceRefs: ['synthetic://same', 'synthetic://same'],
  })), /must not contain duplicates/);
});

test('rejects invalid identifiers, dates, actors and versions', () => {
  assert.throws(() => buildAccountingSourceEvent(validEvent({ sourceType: 'receipt' })), /uppercase identifier/);
  assert.throws(() => buildAccountingSourceEvent(validEvent({ effectiveDate: '2026-02-30' })), /real YYYY-MM-DD/);
  assert.throws(() => buildAccountingSourceEvent(validEvent({ actorId: 0 })), /actorId/);
  assert.throws(() => buildAccountingSourceEvent(validEvent({ eventVersion: 1.5 })), /eventVersion/);
});

test('rejects floating-point and unsafe numeric payload values', () => {
  assert.throws(() => buildAccountingSourceEvent(validEvent({ payload: { amount: 12.5 } })), /safe integers/);
  assert.throws(() => buildAccountingSourceEvent(validEvent({ payload: { amount: Number.MAX_SAFE_INTEGER + 1 } })), /safe integers/);
});

test('rejects non-JSON payload objects and forbidden property names', () => {
  assert.throws(() => buildAccountingSourceEvent(validEvent({ payload: new Date() })), /plain JSON values/);
  const payload = {};
  Object.defineProperty(payload, '__proto__', { value: 'unsafe', enumerable: true });
  assert.throws(() => buildAccountingSourceEvent(validEvent({ payload })), /forbidden object key/);
});

test('does not persist or post an event as a side effect', () => {
  const event = buildAccountingSourceEvent(validEvent());
  assert.equal(event.status, undefined);
  assert.equal(event.journalId, undefined);
});

test('rejects sparse arrays, symbol keys and accessor properties', () => {
  const sparse = [];
  sparse.length = 2;
  sparse[1] = 'value';
  assert.throws(() => buildAccountingSourceEvent(validEvent({ payload: { values: sparse } })), /dense|holes/);

  const withSymbol = { value: 1 };
  withSymbol[Symbol('hidden')] = 'not JSON';
  assert.throws(() => buildAccountingSourceEvent(validEvent({ payload: withSymbol })), /symbol keys/);

  const withGetter = {};
  Object.defineProperty(withGetter, 'value', { enumerable: true, get() { return 1; } });
  assert.throws(() => buildAccountingSourceEvent(validEvent({ payload: withGetter })), /accessor properties/);
});


test('rejects payloads that exceed the canonical JSON byte limit',()=>{
 const large=Array.from({length:30},()=> 'x'.repeat(10000));
 assert.throws(()=>buildAccountingSourceEvent(validEvent({payload:{large}})),/256 KiB/);
});

test('rejects hidden, accessor and symbol properties on arrays',()=>{
 const hidden=[];hidden.push('visible');
 Object.defineProperty(hidden,'secret',{value:'hidden',enumerable:false});
 assert.throws(()=>buildAccountingSourceEvent(validEvent({payload:{items:hidden}})),/dense|custom properties/);
 const symbolArray=['value'];symbolArray[Symbol('hidden')]='x';
 assert.throws(()=>buildAccountingSourceEvent(validEvent({payload:{items:symbolArray}})),/symbol keys/);
 const getterArray=[];
 Object.defineProperty(getterArray,'0',{enumerable:true,get(){throw new Error('must not execute');}});
 getterArray.length=1;
 assert.throws(()=>buildAccountingSourceEvent(validEvent({payload:{items:getterArray}})),/accessor or hidden properties/);
});


test('rejects accessor, hidden, symbol and unknown source-event envelope fields without executing getters',()=>{
 const withGetter={...validEvent()};
 Object.defineProperty(withGetter,'eventKey',{enumerable:true,get(){throw new Error('must not execute');}});
 assert.throws(()=>buildAccountingSourceEvent(withGetter),/accessor or hidden properties/);
 const withSymbol=validEvent();
 withSymbol[Symbol('hidden')]='x';
 assert.throws(()=>buildAccountingSourceEvent(withSymbol),/symbol keys/);
 assert.throws(()=>buildAccountingSourceEvent({...validEvent(),unexpected:'value'}),/unsupported field/);
 const evidence=[];
 Object.defineProperty(evidence,'0',{enumerable:true,get(){throw new Error('must not execute');}});
 evidence.length=1;
 assert.throws(()=>buildAccountingSourceEvent(validEvent({evidenceRefs:evidence})),/accessor or hidden properties/);
});
