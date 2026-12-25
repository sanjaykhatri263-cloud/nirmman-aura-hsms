import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assessIssueEligibility, hasPrCapacity, selectNextEligibleIssue } from '../src/policy.js';

function task(overrides = {}) {
  return {
    number: 12,
    state: 'open',
    created_at: '2026-12-25T00:00:00Z',
    labels: [{ name: 'worker:ready' }],
    body: `## Worker classification
type: tests
risk: routine

## Acceptance criteria
- Regression test proves the expected behaviour.
`,
    ...overrides,
  };
}

test('accepts only explicitly labelled routine tasks with a supported classification and acceptance criteria', () => {
  assert.deepEqual(assessIssueEligibility(task()), {
    eligible: true,
    reason: 'eligible-routine-task',
    type: 'tests',
  });
});

test('fails closed when the ready label is absent', () => {
  assert.equal(assessIssueEligibility(task({ labels: [] })).reason, 'missing-worker-ready-label');
});

test('matches task labels case-insensitively and trims surrounding whitespace', () => {
  assert.equal(assessIssueEligibility(task({ labels: [{ name: ' WORKER:READY ' }] })).eligible, true);
  const blocked = assessIssueEligibility(task({
    labels: [{ name: 'worker:ready' }, { name: ' SECURITY-SENSITIVE ' }],
  }));
  assert.equal(blocked.eligible, false);
  assert.equal(blocked.reason, 'approval-or-blocker-label');
});

test('blocks founder approval and sensitive-work labels even when ready is present', () => {
  for (const label of ['worker:approval-required', 'financial-rules', 'security-sensitive', 'security', 'permissions', 'accounting', 'migration', 'restore', 'production', 'payment', 'notifications', 'api-credentials', 'real-member-data']) {
    const result = assessIssueEligibility(task({ labels: [{ name: 'worker:ready' }, { name: label }] }));
    assert.equal(result.eligible, false, label);
    assert.equal(result.reason, 'approval-or-blocker-label', label);
  }
});

test('blocks non-routine or unknown classifications', () => {
  assert.equal(assessIssueEligibility(task({ body: task().body.replace('risk: routine', 'risk: elevated') })).eligible, false);
  assert.equal(assessIssueEligibility(task({ body: task().body.replace('type: tests', 'type: accounting') })).eligible, false);
});

test('rejects duplicate or ambiguous worker classification fields', () => {
  const duplicate = task().body.replace('risk: routine', 'risk: routine\ntype: docs');
  assert.equal(assessIssueEligibility(task({ body: duplicate })).reason, 'classification-not-allowlisted');
});

test('blocks tasks without concrete acceptance criteria', () => {
  const body = '## Worker classification\ntype: docs\nrisk: routine\n\n## Acceptance criteria\nTo be decided.';
  assert.equal(assessIssueEligibility(task({ body })).reason, 'missing-acceptance-criteria');
});

test('never treats pull requests or closed issues as tasks', () => {
  assert.equal(assessIssueEligibility(task({ pull_request: { url: 'https://example.invalid' } })).reason, 'pull-request-not-task');
  assert.equal(assessIssueEligibility(task({ state: 'closed' })).reason, 'issue-not-open');
});

test('enforces the two-open-PR capacity boundary', () => {
  assert.equal(hasPrCapacity(0), true);
  assert.equal(hasPrCapacity(1), true);
  assert.equal(hasPrCapacity(2), false);
  assert.equal(hasPrCapacity(3), false);
  assert.equal(hasPrCapacity(-1), false);
  assert.equal(hasPrCapacity(1.5), false);
});

test('selects the oldest eligible issue and returns none when PR capacity is full', () => {
  const newer = task({ number: 20, created_at: '2026-12-26T00:00:00Z' });
  const older = task({ number: 10, created_at: '2026-12-24T00:00:00Z' });
  const blocked = task({ number: 5, labels: [{ name: 'worker:ready' }, { name: 'worker:approval-required' }] });
  assert.equal(selectNextEligibleIssue([newer, blocked, older], 1).number, 10);
  assert.equal(selectNextEligibleIssue([newer, older], 2), null);
});
