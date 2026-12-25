import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scanOnce } from '../src/scan-once.js';

test('one-shot scan reports a candidate without enabling execution', async () => {
  const events = [];
  const candidate = {
    number: 42,
    title: 'Add routine docs',
    created_at: '2026-12-25T00:00:00Z',
    state: 'open',
    labels: [{ name: 'worker:ready' }],
    body: '## Worker classification\ntype: docs\nrisk: routine\n\n## Acceptance criteria\n- Add docs',
  };
  const report = await scanOnce({
    queue: { scan: async () => ({ openIssueCount: 3, openPullRequestCount: 1, candidate }) },
    logger: { info: value => events.push(value) },
  });
  assert.equal(report.executionEnabled, false);
  assert.equal(report.candidate.number, 42);
  assert.equal(report.candidate.classification, 'docs');
  assert.equal(events.length, 1);
  assert.match(events[0], /"executionEnabled":false/);
});

test('one-shot scan reports idle when no eligible candidate exists', async () => {
  const report = await scanOnce({
    queue: { scan: async () => ({ openIssueCount: 0, openPullRequestCount: 2, candidate: null }) },
    logger: { info() {} },
  });
  assert.equal(report.candidate, null);
  assert.equal(report.action, 'idle');
});

test('one-shot scan fails closed without a queue client', async () => {
  await assert.rejects(scanOnce({ queue: null }), /queue client/);
});
