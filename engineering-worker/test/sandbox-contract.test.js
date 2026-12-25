import test from 'node:test';
import assert from 'node:assert/strict';
import { createSandboxExecutionBoundary, SandboxContractError } from '../src/sandbox-contract.js';

const issue = {
  number: 321,
  state: 'open',
  labels: [{ name: 'worker:ready' }],
  body: '## Worker classification\ntype: tests\nrisk: routine\n## Acceptance criteria\n- Run the focused tests\n',
};
const handle = {
  id: 'sandbox_12345678',
  expiresAt: '2027-01-01T00:00:00.000Z',
  networkPolicy: 'deny-all',
  filesystemMode: 'ephemeral',
};
const results = [{ command: 'tests:unit', exitCode: 0, summary: 'passed' }];

function makeAdapter(overrides = {}) {
  const calls = [];
  return {
    calls,
    adapter: {
      async createWorkspace(input) { calls.push(['create', input]); return handle; },
      async runChecks(input) { calls.push(['run', input]); return results; },
      async destroyWorkspace(input) { calls.push(['destroy', input]); },
      ...overrides,
    },
  };
}

test('rejects unknown sandbox limit fields before contacting the adapter', async () => {
  const { adapter, calls } = makeAdapter();
  assert.throws(
    () => createSandboxExecutionBoundary({ adapter, limits: { wallClockMs: 60_000, networkAccess: true } }),
    SandboxContractError,
  );
  assert.deepEqual(calls, []);
});

test('rejects non-object sandbox limits before contacting the adapter', async () => {
  const { adapter, calls } = makeAdapter();
  assert.throws(
    () => createSandboxExecutionBoundary({ adapter, limits: ['unbounded'] }),
    SandboxContractError,
  );
  assert.deepEqual(calls, []);
});

test('rejects inherited and accessor-based sandbox limits before contacting the adapter', () => {
  const inherited = Object.create({ wallClockMs: 60_000 });
  const accessor = Object.defineProperty({}, 'wallClockMs', { enumerable: true, get() { return 60_000; } });
  for (const limits of [inherited, accessor]) {
    const { adapter, calls } = makeAdapter();
    assert.throws(() => createSandboxExecutionBoundary({ adapter, limits }), SandboxContractError);
    assert.deepEqual(calls, []);
  }
});

test('rejects extra workspace descriptor fields and still attempts cleanup', async () => {
  const { adapter, calls } = makeAdapter({
    async createWorkspace(input) {
      calls.push(['create', input]);
      return { ...handle, credentialHint: 'must-not-pass' };
    },
  });
  const execute = createSandboxExecutionBoundary({ adapter });
  await assert.rejects(execute({ issue, assertLeaseCurrent: async () => {} }), SandboxContractError);
  assert.deepEqual(calls.map(call => call[0]), ['create', 'destroy']);
});

test('rejects non-canonical workspace expiry timestamps and still cleans up', async () => {
  const { adapter, calls } = makeAdapter({
    async createWorkspace(input) {
      calls.push(['create', input]);
      return { ...handle, expiresAt: '2027-01-01' };
    },
  });
  const execute = createSandboxExecutionBoundary({ adapter });
  await assert.rejects(execute({ issue, assertLeaseCurrent: async () => {} }), SandboxContractError);
  assert.deepEqual(calls.map(call => call[0]), ['create', 'destroy']);
});

test('runs only fixed checks in a deny-all ephemeral workspace and always destroys it', async () => {
  const { adapter, calls } = makeAdapter();
  let leaseChecks = 0;
  const execute = createSandboxExecutionBoundary({ adapter });
  const outcome = await execute({ issue, assertLeaseCurrent: async () => { leaseChecks += 1; } });

  assert.equal(outcome.status, 'checks-passed');
  assert.equal(outcome.mode, 'sandbox-adapter-contract');
  assert.equal(outcome.publishEligible, false);
  assert.equal(outcome.repositoryChanged, false);
  assert.deepEqual(calls.map(call => call[0]), ['create', 'run', 'destroy']);
  assert.equal(calls[0][1].networkPolicy, 'deny-all');
  assert.equal(calls[0][1].filesystemMode, 'ephemeral');
  assert.deepEqual(calls[0][1].credentials, []);
  assert.deepEqual(calls[1][1].commands, ['tests:unit']);
  assert.equal(leaseChecks, 3);
});

test('rejects a workspace that does not prove deny-all network isolation', async () => {
  const { adapter, calls } = makeAdapter({
    async createWorkspace(input) { calls.push(['create', input]); return { ...handle, networkPolicy: 'allow-all' }; },
  });
  const execute = createSandboxExecutionBoundary({ adapter });
  await assert.rejects(execute({ issue, assertLeaseCurrent: async () => {} }), SandboxContractError);
  assert.deepEqual(calls.map(call => call[0]), ['create', 'destroy']);
});

test('attempts cleanup for a syntactically safe but invalid short workspace ID', async () => {
  const { adapter, calls } = makeAdapter({
    async createWorkspace(input) { calls.push(['create', input]); return { ...handle, id: 'short' }; },
  });
  const execute = createSandboxExecutionBoundary({ adapter });
  await assert.rejects(execute({ issue, assertLeaseCurrent: async () => {} }), SandboxContractError);
  assert.deepEqual(calls.map(call => call[0]), ['create', 'destroy']);
  assert.equal(calls[1][1].workspaceId, 'short');
});

test('destroys workspace when check execution fails', async () => {
  const { adapter, calls } = makeAdapter({
    async runChecks(input) { calls.push(['run', input]); throw new Error('synthetic runner failure'); },
  });
  const execute = createSandboxExecutionBoundary({ adapter });
  await assert.rejects(execute({ issue, assertLeaseCurrent: async () => {} }), /synthetic runner failure/);
  assert.deepEqual(calls.map(call => call[0]), ['create', 'run', 'destroy']);
});

test('destroys workspace and rejects stale lease after checks', async () => {
  const { adapter, calls } = makeAdapter();
  let checks = 0;
  const execute = createSandboxExecutionBoundary({ adapter });
  await assert.rejects(execute({
    issue,
    assertLeaseCurrent: async () => {
      checks += 1;
      if (checks === 3) throw new Error('lease lost');
    },
  }), /lease lost/);
  assert.deepEqual(calls.map(call => call[0]), ['create', 'run', 'destroy']);
});

test('rejects malformed command results and still destroys workspace', async () => {
  const { adapter, calls } = makeAdapter({
    async runChecks(input) { calls.push(['run', input]); return [{ command: 'arbitrary-shell', exitCode: 0 }]; },
  });
  const execute = createSandboxExecutionBoundary({ adapter });
  await assert.rejects(execute({ issue, assertLeaseCurrent: async () => {} }), SandboxContractError);
  assert.deepEqual(calls.map(call => call[0]), ['create', 'run', 'destroy']);
});

test('does not attempt workspace creation for an ineligible task', async () => {
  const { adapter, calls } = makeAdapter();
  const execute = createSandboxExecutionBoundary({ adapter });
  await assert.rejects(execute({
    issue: { ...issue, labels: [{ name: 'task:security' }, { name: 'risk:high' }] },
    assertLeaseCurrent: async () => {},
  }), SandboxContractError);
  assert.deepEqual(calls, []);
});

test('surfaces cleanup failure rather than reporting successful execution', async () => {
  const { adapter } = makeAdapter({
    async destroyWorkspace(input) { throw new Error('cleanup failed'); },
  });
  const execute = createSandboxExecutionBoundary({ adapter });
  await assert.rejects(execute({ issue, assertLeaseCurrent: async () => {} }), /cleanup failed/);
});
