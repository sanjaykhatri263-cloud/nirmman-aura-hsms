import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSerializedPublisher, GLOBAL_PUBLISHER_LOCK_ID, PublishBlockedError } from '../src/publisher.js';

function issue(number, extra = {}) {
  return {
    number, state: 'open', created_at: '2026-12-25T00:00:00Z',
    labels: [{ name: 'worker:ready' }],
    body: '## Worker classification\ntype: tests\nrisk: routine\n\n## Acceptance criteria\n- Add a regression test.\n',
    ...extra,
  };
}
function queue(issues = [issue(7)], prs = 0, onCount = null) {
  return {
    async listOpenIssues() { return issues; },
    async countOpenPullRequests() { return onCount ? onCount() : prs; },
  };
}
function leaseStore(current = true, onCheck = null, shared = { held: false }) {
  return {
    async acquire(number, workerId) {
      if (number === GLOBAL_PUBLISHER_LOCK_ID) {
        if (shared.held) return { acquired: false, reason: 'lease-held' };
        shared.held = true;
        return { acquired: true, token: `global:${workerId}` };
      }
      return { acquired: true, token: 'synthetic-issue-token' };
    },
    async isCurrent(number, workerId, token) {
      onCheck?.(number, workerId, token);
      if (number === GLOBAL_PUBLISHER_LOCK_ID) return shared.held && token === `global:${workerId}`;
      return current;
    },
    async release(number) {
      if (number === GLOBAL_PUBLISHER_LOCK_ID) { shared.held = false; return true; }
      return true;
    },
    shared,
  };
}
function input(overrides = {}) {
  return {
    issue: issue(7), workerId: 'builder:issue-7', leaseToken: 'synthetic-lease-token',
    headBranch: 'clearblock/worker/issue-7/add-regression-test',
    ...overrides,
  };
}
function adapter(result = { number: 300, draft: true, state: 'open', merged: false }, onCall = null) {
  return async args => { onCall?.(args); return result; };
}
function publisher(options = {}) {
  return createSerializedPublisher({
    queue: queue(), leases: leaseStore(), createDraftPullRequest: adapter(),
    enabled: true, ...options,
  });
}

test('publication is disabled by default and never invokes the adapter', async () => {
  let writes = 0;
  const subject = createSerializedPublisher({
    queue: queue(), leases: leaseStore(), createDraftPullRequest: adapter(undefined, () => writes++),
  });
  assert.deepEqual(await subject.publishDraft(input()), { status: 'disabled', published: false });
  assert.equal(writes, 0);
});

test('publishes only a confirmed draft after fresh queue and lease checks', async () => {
  const order = [];
  const subject = publisher({
    queue: queue([issue(7)], 1, () => { order.push('pr-count'); return 1; }),
    leases: leaseStore(true, () => order.push('lease-check')),
    createDraftPullRequest: adapter(undefined, args => {
      order.push('publish');
      assert.equal(args.draft, true);
      assert.equal(args.headBranch, input().headBranch);
      assert.equal(args.issueNumber, 7);
    }),
  });
  const result = await subject.publishDraft(input());
  assert.deepEqual(result, { status: 'published', published: true, pullRequestNumber: 300 });
  assert.deepEqual(order, ['pr-count', 'lease-check', 'lease-check', 'publish']);
});

test('does not publish while another host holds the durable global publisher lease', async () => {
  let writes = 0;
  const leases = leaseStore(true, null, { held: true });
  const subject = publisher({ leases, createDraftPullRequest: adapter(undefined, () => writes++) });
  await assert.rejects(subject.publishDraft(input()), /another publisher holds/);
  assert.equal(writes, 0);
  assert.equal(leases.shared.held, true);
});

test('releases the global publisher lease when the injected adapter fails', async () => {
  const leases = leaseStore();
  const subject = publisher({
    leases,
    createDraftPullRequest: async () => { throw new Error('synthetic adapter failure'); },
  });
  await assert.rejects(subject.publishDraft(input()), /synthetic adapter failure/);
  assert.equal(leases.shared.held, false);
});

test('refuses a full PR queue using the fresh count and performs no write', async () => {
  let writes = 0;
  const subject = publisher({
    queue: queue([issue(7)], 2),
    createDraftPullRequest: adapter(undefined, () => writes++),
  });
  await assert.rejects(subject.publishDraft(input()), error =>
    error instanceof PublishBlockedError && /capacity is full/.test(error.reason));
  assert.equal(writes, 0);
});

test('rejects a stale issue lease immediately before publishing', async () => {
  let writes = 0;
  const subject = publisher({ leases: leaseStore(false), createDraftPullRequest: adapter(undefined, () => writes++) });
  await assert.rejects(subject.publishDraft(input()), /task lease is stale/);
  assert.equal(writes, 0);
});

test('rejects publication if the durable global publisher lease is lost before the write', async () => {
  let writes = 0;
  const leases = leaseStore(true, (number, workerId) => {
    if (number === GLOBAL_PUBLISHER_LOCK_ID) leases.shared.held = false;
  });
  const subject = publisher({ leases, createDraftPullRequest: adapter(undefined, () => writes++) });
  await assert.rejects(subject.publishDraft(input()), /global publisher lease is stale/);
  assert.equal(writes, 0);
  assert.equal(leases.shared.held, false);
});

test('releases the durable global publisher lease after a completed publication', async () => {
  const leases = leaseStore();
  const subject = publisher({ leases });
  const result = await subject.publishDraft(input());
  assert.equal(result.status, 'published');
  assert.equal(leases.shared.held, false);
});

test('rejects branch/task mismatch and unsafe branch path segments', async () => {
  const subject = publisher();
  for (const headBranch of [
    'clearblock/worker/issue-8/not-this-task',
    'clearblock/worker/issue-7/../main',
    'clearblock/worker/issue-7//bad',
    'worker/issue-7/legacy',
  ]) {
    await assert.rejects(subject.publishDraft(input({ headBranch })), /branch is invalid/);
  }
});

test('fails closed for founder-approval work even if it is otherwise labelled ready', async () => {
  const subject = publisher();
  await assert.rejects(
    subject.publishDraft(input({ issue: issue(7, { requiresFounderApproval: true }) })),
    /founder approval is required/,
  );
});

test('rechecks issue state and admission policy at publication time', async () => {
  const subject = publisher({ queue: queue([issue(7, { state: 'closed' })]) });
  await assert.rejects(subject.publishDraft(input()), /no longer open and eligible/);
});

test('serializes concurrent publications and re-counts PR capacity for each', async () => {
  let count = 0;
  let active = 0;
  let peak = 0;
  let writes = 0;
  const subject = publisher({
    queue: queue([issue(7), issue(8)], 0, () => count++ === 0 ? 1 : 2),
    createDraftPullRequest: async () => {
      active++;
      peak = Math.max(peak, active);
      writes++;
      await new Promise(resolve => setTimeout(resolve, 5));
      active--;
      return { number: 400 + writes, draft: true, state: 'open', merged: false };
    },
  });
  const results = await Promise.allSettled([
    subject.publishDraft(input()),
    subject.publishDraft(input({ issue: issue(8), workerId: 'builder:issue-8', headBranch: 'clearblock/worker/issue-8/docs' })),
  ]);
  assert.equal(peak, 1);
  assert.equal(writes, 1);
  assert.equal(results.filter(item => item.status === 'fulfilled' && item.value.status === 'published').length, 1);
  assert.equal(results.filter(item => item.status === 'rejected' && /capacity is full/.test(item.reason.message)).length, 1);
});

test('rejects malformed adapter responses rather than reporting success', async () => {
  const subject = publisher({ createDraftPullRequest: adapter({ number: 2, draft: false, state: 'open', merged: false }) });
  await assert.rejects(subject.publishDraft(input()), /did not confirm an open, unmerged draft/);
});

test('rejects incomplete queue reads and invalid PR limits', async () => {
  const subject = publisher({ queue: { listOpenIssues: async () => null, countOpenPullRequests: async () => 0 } });
  await assert.rejects(subject.publishDraft(input()), /queue state is incomplete/);
  assert.throws(() => createSerializedPublisher({
    queue: queue(), leases: leaseStore(), createDraftPullRequest: adapter(), prLimit: 3,
  }), /fixed at two/);
});
