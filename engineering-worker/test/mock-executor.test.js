import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMockTaskExecutor, MockExecutionError, MOCK_CHECKS_BY_TYPE } from '../src/mock-executor.js';

function issue(type = 'tests') {
  return {
    number: 17,
    state: 'open',
    labels: [{ name: 'worker:ready' }],
    body: `## Worker classification\ntype: ${type}\nrisk: routine\n\n## Acceptance criteria\n- Verify the mock task lifecycle.\n`,
  };
}

const fixedDate = new Date('2026-12-25T10:00:00.000Z');

test('runs only the fixed symbolic checks for an eligible task and rechecks lease afterwards', async () => {
  const events = [];
  const execute = createMockTaskExecutor({
    clock: () => fixedDate,
    runChecks: async input => {
      events.push('checks');
      assert.deepEqual(input, {
        issueNumber: 17, type: 'tests', commands: ['tests:unit'], mode: 'mock-only',
      });
      return [{ command: 'tests:unit', exitCode: 0, summary: 'Synthetic tests passed.' }];
    },
  });
  const result = await execute({
    issue: issue(),
    assertLeaseCurrent: async () => { events.push('lease'); return true; },
  });
  assert.deepEqual(events, ['lease', 'checks', 'lease']);
  assert.equal(result.status, 'checks-passed');
  assert.equal(result.mode, 'mock-only');
  assert.equal(result.completedAt, fixedDate.toISOString());
  assert.equal(result.repositoryChanged, false);
  assert.equal(result.pullRequestCreated, false);
  assert.equal(result.publishEligible, false);
  assert.deepEqual(result.artifacts, []);
});

test('uses only fixed symbolic check IDs for every allow-listed routine task type', async () => {
  for (const [type, commands] of Object.entries(MOCK_CHECKS_BY_TYPE)) {
    let observed;
    const execute = createMockTaskExecutor({
      runChecks: async input => {
        observed = input.commands;
        return commands.map(command => ({ command, exitCode: 0 }));
      },
    });
    const result = await execute({ issue: issue(type), assertLeaseCurrent: async () => true });
    assert.deepEqual(observed, commands);
    assert.equal(result.status, 'checks-passed');
  }
});

test('fails closed when lease is stale before checks begin', async () => {
  let checks = 0;
  const execute = createMockTaskExecutor({ runChecks: async () => { checks++; return []; } });
  await assert.rejects(execute({
    issue: issue(),
    assertLeaseCurrent: async () => { throw new Error('lease lost'); },
  }), /lease lost/);
  assert.equal(checks, 0);
});

test('fails closed when lease is lost after checks', async () => {
  let assertions = 0;
  const execute = createMockTaskExecutor({
    runChecks: async () => [{ command: 'tests:unit', exitCode: 0 }],
  });
  await assert.rejects(execute({
    issue: issue(),
    assertLeaseCurrent: async () => {
      assertions++;
      if (assertions === 2) throw new Error('lease lost after checks');
      return true;
    },
  }), /lease lost after checks/);
  assert.equal(assertions, 2);
});

test('reports failing fixed checks without producing publishable work', async () => {
  const execute = createMockTaskExecutor({
    runChecks: async () => [{ command: 'tests:unit', exitCode: 1, summary: 'Synthetic failure.' }],
  });
  const result = await execute({ issue: issue(), assertLeaseCurrent: async () => true });
  assert.equal(result.status, 'checks-failed');
  assert.equal(result.failedCheckCount, 1);
  assert.equal(result.publishEligible, false);
  assert.equal(result.repositoryChanged, false);
});

test('rejects unknown, missing, duplicated and out-of-order mock results', async () => {
  for (const results of [
    [],
    [{ command: 'unapproved:shell', exitCode: 0 }],
    [{ command: 'tests:unit', exitCode: 0 }, { command: 'tests:unit', exitCode: 0 }],
    [{ command: 'tests:unit', exitCode: -1 }],
  ]) {
    const execute = createMockTaskExecutor({ runChecks: async () => results });
    await assert.rejects(execute({
      issue: issue(), assertLeaseCurrent: async () => true,
    }), MockExecutionError);
  }
});

test('rejects unapproved task types and invalid dependencies', async () => {
  assert.throws(() => createMockTaskExecutor({}), /mock check runner/);
  const execute = createMockTaskExecutor({ runChecks: async () => [] });
  await assert.rejects(execute({
    issue: issue('accounting'), assertLeaseCurrent: async () => true,
  }), /no longer eligible/);
  await assert.rejects(execute({ issue: issue() }), /lease freshness/);
});
