import { assessIssueEligibility } from './policy.js';

// Symbolic check IDs are metadata only. This adapter never invokes a shell,
// model provider, filesystem, Git client, or network API.
const CHECKS_BY_TYPE = Object.freeze({
  docs: Object.freeze(['docs:validate']),
  tests: Object.freeze(['tests:unit']),
  ui: Object.freeze(['ui:static-check']),
  refactor: Object.freeze(['tests:unit', 'static:diff-check']),
  'dependency-patch': Object.freeze(['tests:unit', 'dependency:diff-check']),
});

export class MockExecutionError extends Error {
  constructor(message) {
    super(message);
    this.name = 'MockExecutionError';
  }
}

function validateCheckResults(commands, results) {
  if (!Array.isArray(results) || results.length !== commands.length) {
    throw new MockExecutionError('Mock check runner returned an incomplete result set.');
  }
  return results.map((result, index) => {
    if (!result || result.command !== commands[index]
      || !Number.isSafeInteger(result.exitCode) || result.exitCode < 0
      || result.exitCode > 255) {
      throw new MockExecutionError('Mock check runner returned a malformed or out-of-order result.');
    }
    return Object.freeze({
      command: commands[index],
      exitCode: result.exitCode,
      summary: typeof result.summary === 'string' ? result.summary.slice(0, 240) : '',
    });
  });
}

/**
 * Deterministic mock-only executor. runChecks is an injected test double for
 * symbolic check IDs; it must not be wired to a process, shell, network, or
 * repository writer. This module itself has no such capabilities.
 */
export function createMockTaskExecutor({
  runChecks,
  clock = () => new Date(),
} = {}) {
  if (typeof runChecks !== 'function') throw new TypeError('A mock check runner is required.');

  return async function executeMockTask({
    issue,
    assertLeaseCurrent,
    renewLease,
  } = {}) {
    if (typeof assertLeaseCurrent !== 'function') {
      throw new TypeError('A lease freshness assertion is required.');
    }
    const admission = assessIssueEligibility(issue);
    if (!admission.eligible) {
      throw new MockExecutionError('Task is no longer eligible for mock execution.');
    }
    const commands = CHECKS_BY_TYPE[admission.type];
    if (!commands) throw new MockExecutionError('No fixed checks exist for this task type.');

    await assertLeaseCurrent();
    if (typeof renewLease === 'function') await renewLease();
    const rawResults = await runChecks(Object.freeze({
      issueNumber: issue.number,
      type: admission.type,
      commands,
      mode: 'mock-only',
    }));
    const checks = validateCheckResults(commands, rawResults);
    if (typeof renewLease === 'function') await renewLease();
    else await assertLeaseCurrent();

    const failed = checks.filter(check => check.exitCode !== 0);
    const timestamp = clock();
    if (!(timestamp instanceof Date) || !Number.isFinite(timestamp.getTime())) {
      throw new MockExecutionError('Clock returned an invalid timestamp.');
    }
    return Object.freeze({
      status: failed.length ? 'checks-failed' : 'checks-passed',
      mode: 'mock-only',
      issueNumber: issue.number,
      taskType: admission.type,
      completedAt: timestamp.toISOString(),
      checks,
      failedCheckCount: failed.length,
      artifacts: Object.freeze([]),
      repositoryChanged: false,
      pullRequestCreated: false,
      publishEligible: false,
    });
  };
}

export const MOCK_CHECKS_BY_TYPE = CHECKS_BY_TYPE;
