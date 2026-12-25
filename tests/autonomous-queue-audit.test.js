import test from 'node:test';
import assert from 'node:assert/strict';
import { buildQueueSnapshot, classifyIssue, markdownReport } from '../scripts/autonomous-queue-audit.js';

const readyIssue = (overrides = {}) => ({
  number: 12,
  title: 'Add safe onboarding regression tests',
  html_url: 'https://github.com/example/repo/issues/12',
  state: 'open',
  created_at: '2026-12-25T00:00:00Z',
  body: [
    '<!-- clearblock:queue:ready -->',
    'Priority: P1',
    'Risk: routine',
    'Acceptance criteria: tests cover success and denied access.',
  ].join('\n'),
  ...overrides,
});

test('only explicitly marked open issues enter the ready queue', () => {
  const snapshot = buildQueueSnapshot({
    issues: [
      readyIssue(),
      readyIssue({ number: 13, body: 'ordinary issue without an approval marker' }),
      readyIssue({ number: 14, body: '<!-- clearblock:queue:ready -->\n<!-- clearblock:queue:blocked -->' }),
      readyIssue({ number: 15, state: 'closed' }),
      { ...readyIssue({ number: 16 }), pull_request: { url: 'https://api.github.com/pulls/16' } },
    ],
    pullRequests: [],
  });
  assert.deepEqual(snapshot.readyTasks.map((task) => task.number), [12]);
});

test('missing priority and risk metadata fail conservatively to P2 and gated', () => {
  const task = classifyIssue(readyIssue({ body: '<!-- clearblock:queue:ready -->' }));
  assert.equal(task.priority, 'P2');
  assert.equal(task.risk, 'gated');
});

test('ready tasks are ordered by priority then creation time', () => {
  const snapshot = buildQueueSnapshot({
    issues: [
      readyIssue({ number: 20, body: '<!-- clearblock:queue:ready -->\nPriority: P2', created_at: '2026-12-24T00:00:00Z' }),
      readyIssue({ number: 21, body: '<!-- clearblock:queue:ready -->\nPriority: P0', created_at: '2026-12-25T00:00:00Z' }),
      readyIssue({ number: 22, body: '<!-- clearblock:queue:ready -->\nPriority: P1', created_at: '2026-12-23T00:00:00Z' }),
    ],
    pullRequests: [],
  });
  assert.deepEqual(snapshot.readyTasks.map((task) => task.number), [21, 22, 20]);
});

test('two open PRs close capacity without changing or closing either PR', () => {
  const snapshot = buildQueueSnapshot({
    issues: [readyIssue()],
    pullRequests: [
      { number: 205, state: 'open' },
      { number: 206, state: 'open' },
    ],
  });
  assert.equal(snapshot.openPullRequestCount, 2);
  assert.equal(snapshot.prLimitReached, true);
  assert.equal(snapshot.canStartRoutineWork, false);
});

test('one open PR leaves capacity available when an approved task exists', () => {
  const snapshot = buildQueueSnapshot({
    issues: [readyIssue()],
    pullRequests: [{ number: 206, state: 'open' }],
  });
  assert.equal(snapshot.prLimitReached, false);
  assert.equal(snapshot.canStartRoutineWork, true);
});

test('report explicitly identifies read-only mode and PR capacity', () => {
  const report = markdownReport(buildQueueSnapshot({
    issues: [readyIssue()],
    pullRequests: [{ number: 205, state: 'open' }, { number: 206, state: 'open' }],
  }));
  assert.match(report, /read-only-audit/);
  assert.match(report, /FULL/);
  assert.match(report, /#12 — Add safe onboarding regression tests/);
  assert.match(report, /does not claim tasks, edit code/);
});
