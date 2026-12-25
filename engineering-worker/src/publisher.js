import { assessIssueEligibility } from './policy.js';

let publishTail = Promise.resolve();
export const GLOBAL_PUBLISHER_LOCK_ID = Number.MAX_SAFE_INTEGER;
const GLOBAL_PUBLISHER_LOCK_TTL_MS = 10 * 60 * 1000;

export class PublishBlockedError extends Error {
  constructor(reason) {
    super(`Draft publication blocked: ${reason}`);
    this.name = 'PublishBlockedError';
    this.reason = reason;
  }
}

function withPublisherLock(operation) {
  const run = publishTail.then(operation, operation);
  publishTail = run.then(() => undefined, () => undefined);
  return run;
}

function validTaskBranch(branch, issueNumber) {
  if (typeof branch !== 'string') return false;
  const prefix = `clearblock/worker/issue-${issueNumber}/`;
  if (!branch.startsWith(prefix) || branch.length <= prefix.length) return false;
  const suffix = branch.slice(prefix.length);
  return /^[a-z0-9][a-z0-9._/-]*$/.test(suffix)
    && !suffix.includes('..') && !suffix.includes('//') && !suffix.endsWith('/');
}

/**
 * Process-serialized, fail-closed draft publisher.
 *
 * This module deliberately has no GitHub write adapter. A caller must inject
 * one and explicitly enable publication. Production activation additionally
 * requires a single publisher replica until a distributed global lock exists.
 */
export function createSerializedPublisher({
  queue,
  leases,
  createDraftPullRequest,
  enabled = false,
  prLimit = 2,
  minimumLeaseRemainingMs = 60_000,
}) {
  if (!queue || typeof queue.listOpenIssues !== 'function'
    || typeof queue.countOpenPullRequests !== 'function') {
    throw new TypeError('A complete read-only queue client is required.');
  }
  if (!leases || !['acquire', 'isCurrent', 'release'].every(name => typeof leases[name] === 'function')) {
    throw new TypeError('A lease store with acquire, isCurrent and release is required.');
  }
  if (typeof createDraftPullRequest !== 'function') {
    throw new TypeError('An injected draft-PR adapter is required.');
  }
  if (typeof enabled !== 'boolean') throw new TypeError('enabled must be boolean.');
  if (prLimit !== 2) throw new RangeError('The ClearBlock PR limit is fixed at two.');
  if (!Number.isSafeInteger(minimumLeaseRemainingMs) || minimumLeaseRemainingMs < 0) {
    throw new RangeError('minimumLeaseRemainingMs must be a non-negative integer.');
  }

  return Object.freeze({
    publishDraft(input) {
      return withPublisherLock(async () => {
        if (!enabled) return { status: 'disabled', published: false };
        const { issue, workerId, leaseToken, headBranch } = input ?? {};
        const issueNumber = issue?.number;
        if (!Number.isSafeInteger(issueNumber) || issueNumber < 1
          || typeof workerId !== 'string' || !workerId.trim()
          || typeof leaseToken !== 'string' || !leaseToken
          || !validTaskBranch(headBranch, issueNumber)) {
          throw new PublishBlockedError('task identity, lease capability, or issue-bound branch is invalid');
        }
        if (issue.requiresFounderApproval === true || issue.approvalRequired === true) {
          throw new PublishBlockedError('founder approval is required and no trusted approver is configured');
        }
        if (!assessIssueEligibility(issue).eligible) {
          throw new PublishBlockedError('task no longer satisfies the routine-task admission policy');
        }

        // A durable synthetic lease serializes publishers across worker hosts.
        // The reserved MAX_SAFE_INTEGER key cannot collide with a real GitHub issue.
        const publisherWorkerId = `publisher:${workerId}`;
        const publisherLease = await leases.acquire(GLOBAL_PUBLISHER_LOCK_ID, publisherWorkerId, {
          ttlMs: GLOBAL_PUBLISHER_LOCK_TTL_MS,
        });
        if (!publisherLease?.acquired || typeof publisherLease.token !== 'string' || !publisherLease.token) {
          throw new PublishBlockedError('another publisher holds the durable global publication lease');
        }

        try {
        // Re-read both queue dimensions inside the serialized critical section.
        const [openIssues, openPullRequestCount] = await Promise.all([
          queue.listOpenIssues(),
          queue.countOpenPullRequests(),
        ]);
        if (!Array.isArray(openIssues) || !Number.isSafeInteger(openPullRequestCount)
          || openPullRequestCount < 0) {
          throw new PublishBlockedError('fresh queue state is incomplete or malformed');
        }
        if (openPullRequestCount >= prLimit) {
          throw new PublishBlockedError('the two-open-PR capacity is full');
        }
        const currentIssue = openIssues.find(item => item?.number === issueNumber);
        if (!currentIssue || currentIssue.state !== 'open'
          || currentIssue.requiresFounderApproval === true || currentIssue.approvalRequired === true
          || !assessIssueEligibility(currentIssue).eligible) {
          throw new PublishBlockedError('the issue is no longer open and eligible');
        }

        // Lease check is intentionally the final awaited guard before the write.
        const leaseCurrent = await leases.isCurrent(issueNumber, workerId, leaseToken, {
          minimumRemainingMs: minimumLeaseRemainingMs,
        });
        if (!leaseCurrent) throw new PublishBlockedError('the task lease is stale or has insufficient remaining time');
        const publisherLeaseCurrent = await leases.isCurrent(
          GLOBAL_PUBLISHER_LOCK_ID, publisherWorkerId, publisherLease.token,
          { minimumRemainingMs: minimumLeaseRemainingMs },
        );
        if (!publisherLeaseCurrent) throw new PublishBlockedError('the global publisher lease is stale or has insufficient remaining time');

        const result = await createDraftPullRequest({
          issue: currentIssue,
          issueNumber,
          headBranch,
          draft: true,
        });
        if (!result || result.draft !== true || result.state !== 'open'
          || result.merged === true || !Number.isSafeInteger(result.number)) {
          throw new PublishBlockedError('the adapter did not confirm an open, unmerged draft pull request');
        }
        return { status: 'published', published: true, pullRequestNumber: result.number };
        } finally {
          const released = await leases.release(GLOBAL_PUBLISHER_LOCK_ID, publisherWorkerId, publisherLease.token);
          if (!released) throw new PublishBlockedError('global publisher lease release failed; manual reconciliation is required');
        }
      });
    },
  });
}
