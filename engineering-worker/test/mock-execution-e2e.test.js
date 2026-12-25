import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runCoordinatorCycle } from '../src/coordinator.js';
import { createMockTaskExecutor } from '../src/mock-executor.js';
import { createSerializedPublisher } from '../src/publisher.js';

function issue(number = 27) {
  return {
    number,
    state: 'open',
    created_at: '2026-12-25T00:00:00Z',
    labels: [{ name: 'worker:ready' }],
    body: '## Worker classification\ntype: tests\nrisk: routine\n\n## Acceptance criteria\n- Verify end-to-end mock orchestration.\n',
  };
}

function leaseStore() {
  const held = new Map();
  return {
    async acquire(number, workerId) {
      if (held.has(number)) return { acquired: false };
      const token = `synthetic-${number}-${workerId}`;
      held.set(number, { workerId, token });
      return { acquired: true, token };
    },
    async isCurrent(number, workerId, token) {
      const lease = held.get(number);
      return lease?.workerId === workerId && lease?.token === token;
    },
    async renew(number, workerId, token) {
      const lease = held.get(number);
      return lease?.workerId === workerId && lease?.token === token;
    },
    async release(number, workerId, token) {
      const lease = held.get(number);
      if (lease?.workerId !== workerId || lease?.token !== token) return false;
      held.delete(number);
      return true;
    },
    held,
  };
}

test('completes queue admission -> lease -> mock checks -> disabled publication without writes', async () => {
  const task = issue();
  const leases = leaseStore();
  const events = [];
  let adapterWrites = 0;
  const queue = {
    async listOpenIssues() { return [task]; },
    async countOpenPullRequests() { return 0; },
  };
  const executeTask = createMockTaskExecutor({
    runChecks: async input => {
      events.push(`checks:${input.commands.join(',')}`);
      return input.commands.map(command => ({ command, exitCode: 0, summary: 'Synthetic success.' }));
    },
  });
  const report = await runCoordinatorCycle({
    queue,
    leases,
    workerId: 'e2e-mock-coordinator',
    executeTask: async context => {
      events.push('execution-start');
      const result = await executeTask(context);
      events.push(`execution:${result.status}`);
      assert.equal(result.publishEligible, false);
      const publisher = createSerializedPublisher({
        queue,
        leases,
        createDraftPullRequest: async () => { adapterWrites++; },
      });
      const publication = await publisher.publishDraft({
        issue: task,
        workerId: context.workerId,
        leaseToken: context.leaseToken,
        headBranch: `clearblock/worker/issue-${task.number}/mock-check`,
      });
      events.push(`publication:${publication.status}`);
      assert.deepEqual(publication, { status: 'disabled', published: false });
    },
    logger: { info() {} },
  });

  assert.equal(report.status, 'completed');
  assert.equal(report.assigned, 1);
  assert.equal(report.completed, 1);
  assert.equal(report.failed, 0);
  assert.deepEqual(events, [
    'execution-start',
    'checks:tests:unit',
    'execution:checks-passed',
    'publication:disabled',
  ]);
  assert.equal(adapterWrites, 0);
  assert.equal(leases.held.size, 0);
});
