import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assessIssueEligibility } from './policy.js';
import { GitHubQueueClient } from './github-queue.js';

function requiredEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

/** Run exactly one read-only queue scan; suitable for an ephemeral GitHub Actions runner. */
export async function scanOnce({ queue, logger = console }) {
  if (!queue || typeof queue.scan !== 'function') throw new TypeError('A queue client is required.');
  const result = await queue.scan();
  const candidate = result.candidate;
  const report = {
    event: 'queue.scan.completed',
    mode: 'read-only',
    executionEnabled: false,
    openIssueCount: result.openIssueCount,
    openPullRequestCount: result.openPullRequestCount,
    candidate: candidate ? {
      number: candidate.number,
      title: candidate.title ?? null,
      createdAt: candidate.created_at ?? null,
      classification: assessIssueEligibility(candidate).type,
    } : null,
    action: candidate ? 'awaiting-execution-adapter' : 'idle',
  };
  logger.info?.(JSON.stringify(report));
  return report;
}

async function main() {
  const queue = new GitHubQueueClient({
    owner: requiredEnv('GITHUB_OWNER'),
    repo: requiredEnv('GITHUB_REPO'),
    token: process.env.GITHUB_READ_TOKEN?.trim() || null,
  });
  await scanOnce({ queue });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((error) => {
    console.error(JSON.stringify({
      event: 'queue.scan.failed',
      executionEnabled: false,
      error: error instanceof Error ? error.message : 'Unknown queue scan error',
    }));
    process.exitCode = 1;
  });
}
