import { assessIssueEligibility } from './policy.js';
import { MOCK_CHECKS_BY_TYPE } from './mock-executor.js';

export class SandboxContractError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SandboxContractError';
  }
}

const DEFAULT_LIMITS = Object.freeze({
  wallClockMs: 10 * 60 * 1000,
  memoryMb: 2048,
  diskMb: 4096,
});

function isPlainRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function readStrictRecord(value, allowedKeys, description) {
  if (!isPlainRecord(value)) {
    throw new SandboxContractError(`${description} must be a plain object.`);
  }
  const output = {};
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || !allowedKeys.has(key)) {
      throw new SandboxContractError(`${description} contain unsupported fields.`);
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !Object.hasOwn(descriptor, 'value')) {
      throw new SandboxContractError(`${description} must contain data properties only.`);
    }
    output[key] = descriptor.value;
  }
  return output;
}

function validateLimits(limits) {
  const supplied = limits === undefined
    ? {}
    : readStrictRecord(limits, new Set(Object.keys(DEFAULT_LIMITS)), 'Sandbox resource limits');
  const value = { ...DEFAULT_LIMITS, ...supplied };
  if (!Number.isSafeInteger(value.wallClockMs) || value.wallClockMs < 1_000 || value.wallClockMs > 30 * 60 * 1000
    || !Number.isSafeInteger(value.memoryMb) || value.memoryMb < 256 || value.memoryMb > 8192
    || !Number.isSafeInteger(value.diskMb) || value.diskMb < 256 || value.diskMb > 16384) {
    throw new SandboxContractError('Sandbox resource limits are outside the approved bounded range.');
  }
  return Object.freeze(value);
}

function validateSandbox(handle, now) {
  const descriptor = readStrictRecord(
    handle,
    new Set(['id', 'expiresAt', 'networkPolicy', 'filesystemMode']),
    'Sandbox workspace descriptor',
  );
  const expiry = typeof descriptor.expiresAt === 'string' ? Date.parse(descriptor.expiresAt) : NaN;
  if (typeof descriptor.id !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/.test(descriptor.id)
    || !Number.isFinite(expiry) || new Date(expiry).toISOString() !== descriptor.expiresAt
    || expiry <= now.getTime()
    || descriptor.networkPolicy !== 'deny-all'
    || descriptor.filesystemMode !== 'ephemeral') {
    throw new SandboxContractError('Sandbox adapter returned an unsafe or expired workspace descriptor.');
  }
  return Object.freeze({
    id: descriptor.id,
    expiresAt: descriptor.expiresAt,
    networkPolicy: descriptor.networkPolicy,
    filesystemMode: descriptor.filesystemMode,
  });
}

function validateResults(commands, results) {
  if (!Array.isArray(results) || results.length !== commands.length) {
    throw new SandboxContractError('Sandbox returned an incomplete check result set.');
  }
  return Object.freeze(results.map((item, index) => {
    if (!item || item.command !== commands[index]
      || !Number.isSafeInteger(item.exitCode) || item.exitCode < 0 || item.exitCode > 255) {
      throw new SandboxContractError('Sandbox returned malformed or out-of-order check results.');
    }
    return Object.freeze({
      command: commands[index],
      exitCode: item.exitCode,
      summary: typeof item.summary === 'string' ? item.summary.slice(0, 240) : '',
    });
  }));
}

/**
 * Orchestrates a strict adapter contract; it does not create processes or
 * implement a sandbox. A production adapter must provide an isolated,
 * disposable environment and enforce deny-all networking itself.
 */
export function createSandboxExecutionBoundary({
  adapter,
  limits,
  clock = () => new Date(),
} = {}) {
  if (!adapter || !['createWorkspace', 'runChecks', 'destroyWorkspace'].every(key => typeof adapter[key] === 'function')) {
    throw new TypeError('Sandbox adapter must implement createWorkspace, runChecks and destroyWorkspace.');
  }
  const boundedLimits = validateLimits(limits);

  return async function executeInSandbox({ issue, assertLeaseCurrent } = {}) {
    if (typeof assertLeaseCurrent !== 'function') throw new TypeError('A lease freshness assertion is required.');
    const admission = assessIssueEligibility(issue);
    if (!admission.eligible) throw new SandboxContractError('Task is not eligible for sandbox execution.');
    const commands = MOCK_CHECKS_BY_TYPE[admission.type];
    if (!commands?.length) throw new SandboxContractError('No fixed checks are defined for this task type.');

    const assertCurrent = async () => {
      await assertLeaseCurrent();
      const now = clock();
      if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
        throw new SandboxContractError('Clock returned an invalid timestamp.');
      }
      return now;
    };

    let workspace = null;
    let primaryError = null;
    let result = null;
    try {
      const beforeCreate = await assertCurrent();
      const rawHandle = await adapter.createWorkspace(Object.freeze({
        taskId: issue.number,
        limits: boundedLimits,
        networkPolicy: 'deny-all',
        filesystemMode: 'ephemeral',
        credentials: Object.freeze([]),
      }));
      // Retain a cleanup handle as soon as its identifier is syntactically safe,
      // even if later isolation validation rejects the descriptor.
      if (rawHandle && typeof rawHandle.id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(rawHandle.id)) {
        workspace = { id: rawHandle.id };
      }
      const validatedWorkspace = validateSandbox(rawHandle, beforeCreate);
      workspace = validatedWorkspace;
      await assertCurrent();
      const rawResults = await adapter.runChecks(Object.freeze({
        workspaceId: workspace.id,
        taskId: issue.number,
        commands: Object.freeze([...commands]),
        timeoutMs: boundedLimits.wallClockMs,
        networkPolicy: 'deny-all',
      }));
      const checks = validateResults(commands, rawResults);
      await assertCurrent();
      result = Object.freeze({
        status: checks.every(check => check.exitCode === 0) ? 'checks-passed' : 'checks-failed',
        mode: 'sandbox-adapter-contract',
        issueNumber: issue.number,
        taskType: admission.type,
        workspaceId: workspace.id,
        checks,
        failedCheckCount: checks.filter(check => check.exitCode !== 0).length,
        repositoryChanged: false,
        pullRequestCreated: false,
        publishEligible: false,
      });
    } catch (error) {
      primaryError = error;
    } finally {
      if (workspace) {
        try {
          await adapter.destroyWorkspace(Object.freeze({ workspaceId: workspace.id }));
        } catch (cleanupError) {
          primaryError = primaryError
            ? new AggregateError([primaryError, cleanupError], 'Sandbox execution and workspace cleanup both failed.')
            : new SandboxContractError('Sandbox workspace cleanup failed.');
        }
      }
    }
    if (primaryError) throw primaryError;
    return result;
  };
}

export const SANDBOX_DEFAULT_LIMITS = DEFAULT_LIMITS;
