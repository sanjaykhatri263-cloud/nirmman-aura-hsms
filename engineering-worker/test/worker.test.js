import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runWorker } from '../src/worker.js';

test('runs repeated read-only scans and stops cleanly when signalled', async () => {
  const controller = new AbortController();
  const events = [];
  let scans = 0;
  const result = await runWorker({
    queue: {
      async scan() {
        scans += 1;
        return { openIssueCount: 4, openPullRequestCount: 1, candidate: { number: 42 } };
      },
    },
    pollIntervalMs: 1000,
    signal: controller.signal,
    logger: {
      info: (event) => events.push(event),
      error: (event) => events.push(event),
    },
    clock: () => 1_800_000_000_000 + scans,
    wait: async () => {
      if (scans === 2) controller.abort();
    },
  });
  assert.equal(scans, 2);
  assert.equal(result.cycles, 2);
  assert.ok(result.lastSuccessfulScanAt);
  assert.ok(events.some((event) => event.event === 'worker.started' && event.executionEnabled === false));
  assert.equal(events.filter((event) => event.event === 'queue.scan.completed').length, 2);
  assert.ok(events.some((event) => event.event === 'worker.stopped'));
});

test('keeps running after a transient queue failure and reports recovery', async () => {
  const controller = new AbortController();
  const events = [];
  let scans = 0;
  let waits = 0;
  const result = await runWorker({
    queue: {
      async scan() {
        scans += 1;
        if (scans === 1) throw new Error('temporary unavailable');
        return { openIssueCount: 0, openPullRequestCount: 0, candidate: null };
      },
    },
    pollIntervalMs: 1000,
    signal: controller.signal,
    logger: {
      info: (event) => events.push(event),
      error: (event) => events.push(event),
    },
    wait: async () => { waits += 1; if (waits === 2) controller.abort(); },
  });
  assert.equal(result.cycles, 2);
  assert.ok(events.some((event) => event.event === 'queue.scan.failed'));
  assert.ok(events.some((event) => event.event === 'queue.scan.completed'));
  assert.equal(result.lastErrorAt, null);
});

test('validates dependencies and poll interval before starting', async () => {
  const controller = new AbortController();
  await assert.rejects(runWorker({ queue: null, signal: controller.signal }), /queue client/);
  await assert.rejects(runWorker({
    queue: { scan: async () => ({}) }, signal: controller.signal, pollIntervalMs: 10,
  }), /at least 1000ms/);
});
