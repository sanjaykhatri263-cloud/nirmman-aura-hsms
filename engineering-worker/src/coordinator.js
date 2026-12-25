import { assessIssueEligibility, hasPrCapacity } from './policy.js';

export class WorkerCoordinatorError extends Error {
  constructor(message) {
    super(message);
    this.name = 'WorkerCoordinatorError';
  }
}

export class LeaseLostError extends Error {
  constructor(issueNumber) {
    super(`Worker lease for issue #${issueNumber} is no longer current.`);
    this.name = 'LeaseLostError';
  }
}

function sortOldestFirst(issues) {
  return [...issues].sort((a, b) =>
    (a.created_at ?? '').localeCompare(b.created_at ?? '') || a.number - b.number);
}

/**
 * One coordinator cycle. A single coordinator invocation reserves bounded,
 * independent issue leases, then runs isolated executors concurrently.
 *
 * The executor is injected deliberately: this module has no model, shell,
 * GitHub-write, or sandbox implementation. Every executor receives a
 * lease-freshness assertion it must call before publishing any side effect.
 */
export async function runCoordinatorCycle({
  queue,
  leases,
  executeTask,
  workerId,
  maxConcurrentBuilders = 2,
  prLimit = 2,
  minimumLeaseRemainingMs = 60_000,
  logger = console,
}) {
  if (!queue || typeof queue.listOpenIssues !== 'function'
    || typeof queue.countOpenPullRequests !== 'function') {
    throw new TypeError('A complete read-only queue client is required.');
  }
  if (!leases || !['acquire', 'isCurrent', 'renew', 'release'].every(name => typeof leases[name] === 'function')) {
    throw new TypeError('A lease store with acquire, isCurrent, renew and release is required.');
  }
  if (typeof executeTask !== 'function') throw new TypeError('A task executor is required.');
  if (typeof workerId !== 'string' || !workerId.trim()) throw new TypeError('A worker ID is required.');
  if (!Number.isSafeInteger(maxConcurrentBuilders) || maxConcurrentBuilders < 1 || maxConcurrentBuilders > 2) {
    throw new RangeError('maxConcurrentBuilders must be 1 or 2 until higher concurrency is reviewed.');
  }
  if (!Number.isSafeInteger(prLimit) || prLimit !== 2) {
    throw new RangeError('The ClearBlock PR limit is fixed at two.');
  }
  if (!Number.isSafeInteger(minimumLeaseRemainingMs) || minimumLeaseRemainingMs < 0) {
    throw new RangeError('minimumLeaseRemainingMs must be a non-negative integer.');
  }

  const [issues, openPullRequestCount] = await Promise.all([
    queue.listOpenIssues(),
    queue.countOpenPullRequests(),
  ]);
  if (!Array.isArray(issues) || !Number.isSafeInteger(openPullRequestCount) || openPullRequestCount < 0) {
    throw new WorkerCoordinatorError('Queue scan was incomplete or malformed; refusing to assign work.');
  }
  if (!hasPrCapacity(openPullRequestCount, prLimit)) {
    const report = { status: 'pr-capacity-full', openPullRequestCount, assigned: 0, completed: 0, failed: 0 };
    logger.info?.(JSON.stringify({ event: 'worker.coordinator.idle', ...report }));
    return report;
  }

  const availableSlots = Math.min(maxConcurrentBuilders, prLimit - openPullRequestCount);
  const eligible = sortOldestFirst(issues.filter(issue => assessIssueEligibility(issue).eligible));
  const assignments = [];

  for (const issue of eligible) {
    if (assignments.length >= availableSlots) break;
    const taskWorkerId = `${workerId}:issue-${issue.number}`;
    const lease = await leases.acquire(issue.number, taskWorkerId);
    if (lease?.acquired && typeof lease.token === 'string' && lease.token.length > 0) {
      assignments.push({ issue, token: lease.token, taskWorkerId });
    }
  }

  const outcomes = await Promise.all(assignments.map(async ({ issue, token, taskWorkerId }) => {
    let status = 'completed';
    let error = null;
    const assertLeaseCurrent = async () => {
      const current = await leases.isCurrent(issue.number, taskWorkerId, token, {
        minimumRemainingMs: minimumLeaseRemainingMs,
      });
      if (!current) throw new LeaseLostError(issue.number);
      return true;
    };
    const renewLease = async ({ ttlMs } = {}) => {
      const renewed = await leases.renew(issue.number, taskWorkerId, token, { ttlMs });
      if (!renewed) throw new LeaseLostError(issue.number);
      await assertLeaseCurrent();
      return true;
    };

    try {
      await assertLeaseCurrent();
      await executeTask({
        issue, workerId: taskWorkerId, coordinatorId: workerId,
        leaseToken: token, assertLeaseCurrent, renewLease,
      });
    } catch (cause) {
      status = 'failed';
      error = cause instanceof Error ? cause.message : 'Unknown task execution failure';
    } finally {
      try {
        const released = await leases.release(issue.number, taskWorkerId, token);
        if (!released && status === 'completed') {
          status = 'failed';
          error = 'Lease could not be released; manual reconciliation is required.';
        }
      } catch (cause) {
        status = 'failed';
        error = cause instanceof Error ? `Lease release failed: ${cause.message}` : 'Lease release failed.';
      }
    }
    return { issueNumber: issue.number, workerId: taskWorkerId, status, error };
  }));

  const completed = outcomes.filter(item => item.status === 'completed').length;
  const failed = outcomes.length - completed;
  const report = {
    status: failed ? 'completed-with-errors' : 'completed',
    openPullRequestCount,
    availableSlots,
    assigned: assignments.length,
    completed,
    failed,
    outcomes,
  };
  logger.info?.(JSON.stringify({ event: 'worker.coordinator.cycle.completed', ...report }));
  return report;
}
