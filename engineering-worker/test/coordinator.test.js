import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LeaseLostError, runCoordinatorCycle } from '../src/coordinator.js';

function issue(number, createdAt = `2026-12-${String(number).padStart(2, '0')}T00:00:00Z`) {
  return {
    number, state: 'open', created_at: createdAt,
    labels: [{ name: 'worker:ready' }],
    body: '## Worker classification\ntype: tests\nrisk: routine\n\n## Acceptance criteria\n- Add a regression test.\n',
  };
}

function leaseDouble({ unavailable = [], stale = [], releaseFails = [] } = {}) {
  const held = new Map();
  return {
    async acquire(number, workerId) {
      if (unavailable.includes(number) || held.has(number)) return { acquired: false, reason: 'lease-held' };
      held.set(number, workerId);
      return { acquired: true, token: `secret-token-${number}` };
    },
    async isCurrent(number, workerId) { return held.get(number) === workerId && !stale.includes(number); },
    async renew(number, workerId) { return held.get(number) === workerId && !stale.includes(number); },
    async release(number, workerId) {
      if (releaseFails.includes(number) || held.get(number) !== workerId) return false;
      held.delete(number);
      return true;
    },
    held,
  };
}

function queue(issues, prs = 0) {
  return {
    async listOpenIssues() { return issues; },
    async countOpenPullRequests() { return prs; },
  };
}

test('runs at most two independent builders concurrently and releases every lease', async () => {
  const leases = leaseDouble();
  const workerIds = new Set();
  let active = 0;
  let peak = 0;
  const report = await runCoordinatorCycle({
    queue: queue([issue(1), issue(2), issue(3)]),
    leases, workerId: 'coordinator-test',
    executeTask: async ({ issue: task, workerId }) => {
      workerIds.add(workerId);
      active += 1;
      peak = Math.max(peak, active);
      await new Promise(resolve => setTimeout(resolve, 10));
      active -= 1;
      assert.ok([1, 2].includes(task.number));
    },
    logger: { info() {} },
  });
  assert.equal(peak, 2);
  assert.equal(report.assigned, 2);
  assert.equal(report.completed, 2);
  assert.equal(report.failed, 0);
  assert.equal(workerIds.size, 2);
  assert.ok([...workerIds].every(id => id.startsWith('coordinator-test:issue-')));
  assert.equal(leases.held.size, 0);
});

test('reduces builder slots to the remaining global PR capacity', async () => {
  const seen = [];
  const report = await runCoordinatorCycle({
    queue: queue([issue(1), issue(2), issue(3)], 1),
    leases: leaseDouble(), workerId: 'one-slot',
    executeTask: async ({ issue: task }) => seen.push(task.number),
    logger: { info() {} },
  });
  assert.equal(report.availableSlots, 1);
  assert.equal(report.assigned, 1);
  assert.deepEqual(seen, [1]);
});

test('does no work when two PRs are already open', async () => {
  let executions = 0;
  const report = await runCoordinatorCycle({
    queue: queue([issue(1)], 2),
    leases: leaseDouble(), workerId: 'full-capacity',
    executeTask: async () => { executions += 1; },
    logger: { info() {} },
  });
  assert.equal(report.status, 'pr-capacity-full');
  assert.equal(report.assigned, 0);
  assert.equal(executions, 0);
});

test('skips leased tasks and continues to the next eligible issue', async () => {
  const seen = [];
  const report = await runCoordinatorCycle({
    queue: queue([issue(1), issue(2), issue(3)]),
    leases: leaseDouble({ unavailable: [1] }), workerId: 'skip-held',
    executeTask: async ({ issue: task }) => seen.push(task.number),
    logger: { info() {} },
  });
  assert.deepEqual(seen, [2, 3]);
  assert.equal(report.assigned, 2);
});

test('fails closed if lease is stale before task execution', async () => {
  let executions = 0;
  const report = await runCoordinatorCycle({
    queue: queue([issue(1)]),
    leases: leaseDouble({ stale: [1] }), workerId: 'stale-worker',
    executeTask: async () => { executions += 1; },
    logger: { info() {} },
  });
  assert.equal(executions, 0);
  assert.equal(report.failed, 1);
  assert.match(report.outcomes[0].error, /lease.*no longer current/i);
  assert.ok(report.outcomes[0].error.includes('#1'));
});

test('exposes a lease assertion for an executor to recheck before side effects', async () => {
  const leases = leaseDouble();
  let assertion;
  await runCoordinatorCycle({
    queue: queue([issue(1)]), leases, workerId: 'guard-test',
    executeTask: async context => {
      assertion = context.assertLeaseCurrent;
      assert.equal(await assertion(), true);
      assert.equal(typeof context.renewLease, 'function');
      assert.equal(await context.renewLease(), true);
    },
    logger: { info() {} },
  });
  assert.equal(typeof assertion, 'function');
});

test('reports executor failures and still releases their leases', async () => {
  const leases = leaseDouble();
  const report = await runCoordinatorCycle({
    queue: queue([issue(1)]), leases, workerId: 'failure-test',
    executeTask: async () => { throw new Error('synthetic builder failure'); },
    logger: { info() {} },
  });
  assert.equal(report.failed, 1);
  assert.match(report.outcomes[0].error, /synthetic builder failure/);
  assert.equal(leases.held.size, 0);
});

test('reports a lease-release failure instead of silently declaring success', async () => {
  const report = await runCoordinatorCycle({
    queue: queue([issue(1)]),
    leases: leaseDouble({ releaseFails: [1] }), workerId: 'release-test',
    executeTask: async () => {},
    logger: { info() {} },
  });
  assert.equal(report.failed, 1);
  assert.match(report.outcomes[0].error, /manual reconciliation/);
});

test('rejects invalid concurrency and any changed PR limit', async () => {
  const args = {
    queue: queue([]), leases: leaseDouble(), workerId: 'invalid-config',
    executeTask: async () => {}, logger: { info() {} },
  };
  await assert.rejects(runCoordinatorCycle({ ...args, maxConcurrentBuilders: 3 }), /1 or 2/);
  await assert.rejects(runCoordinatorCycle({ ...args, prLimit: 3 }), /fixed at two/);
});

test('rejects malformed queue results rather than assigning from partial data', async () => {
  await assert.rejects(runCoordinatorCycle({
    queue: { listOpenIssues: async () => null, countOpenPullRequests: async () => 0 },
    leases: leaseDouble(), workerId: 'bad-queue', executeTask: async () => {},
  }), /incomplete or malformed/);
});

test('provides a typed lease-loss error for downstream executor guards', () => {
  const error = new LeaseLostError(123);
  assert.equal(error.name, 'LeaseLostError');
  assert.match(error.message, /#123/);
});

test('fails closed when a lease cannot be renewed during execution', async () => {
  const leases = leaseDouble();
  leases.renew = async () => false;
  const report = await runCoordinatorCycle({
    queue: queue([issue(1)]), leases, workerId: 'renewal-lost',
    executeTask: async context => context.renewLease(),
    logger: { info() {} },
  });
  assert.equal(report.failed, 1);
  assert.match(report.outcomes[0].error, /lease.*no longer current/i);
});
