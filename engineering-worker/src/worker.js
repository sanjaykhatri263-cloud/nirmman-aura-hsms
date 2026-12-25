import { setTimeout as sleep } from 'node:timers/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GitHubQueueClient } from './github-queue.js';

// Five-minute default keeps unauthenticated public-repository polling below GitHub's 60-request/hour limit.
const DEFAULT_POLL_INTERVAL_MS = 5 * 60_000;

function safeLog(logger, level, event, fields = {}) {
  logger[level]?.({ time: new Date().toISOString(), event, ...fields });
}

/**
 * Long-lived, read-only queue monitor. It deliberately does not claim issues,
 * invoke a model, write to GitHub, or execute repository code.
 */
export async function runWorker({
  queue,
  pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
  logger = console,
  signal,
  clock = () => Date.now(),
  wait = (ms, options) => sleep(ms, undefined, options),
}) {
  if (!queue || typeof queue.scan !== 'function') throw new TypeError('A queue client is required.');
  if (!Number.isSafeInteger(pollIntervalMs) || pollIntervalMs < 1_000) {
    throw new TypeError('pollIntervalMs must be an integer of at least 1000ms.');
  }
  if (!signal) throw new TypeError('An AbortSignal is required for graceful shutdown.');

  let cycle = 0;
  let lastSuccessfulScanAt = null;
  let lastErrorAt = null;
  safeLog(logger, 'info', 'worker.started', {
    mode: 'read-only-monitor',
    pollIntervalMs,
    executionEnabled: false,
  });

  while (!signal.aborted) {
    cycle += 1;
    const startedAt = clock();
    try {
      const result = await queue.scan();
      lastSuccessfulScanAt = new Date(clock()).toISOString();
      lastErrorAt = null;
      safeLog(logger, 'info', 'queue.scan.completed', {
        cycle,
        durationMs: Math.max(0, clock() - startedAt),
        openIssueCount: result.openIssueCount,
        openPullRequestCount: result.openPullRequestCount,
        candidateIssue: result.candidate?.number ?? null,
        action: result.candidate ? 'awaiting-execution-adapter' : 'idle',
      });
    } catch (error) {
      lastErrorAt = new Date(clock()).toISOString();
      safeLog(logger, 'error', 'queue.scan.failed', {
        cycle,
        error: error instanceof Error ? error.message : 'Unknown queue scan error',
      });
    }

    if (signal.aborted) break;
    try {
      await wait(pollIntervalMs, { signal });
    } catch (error) {
      if (signal.aborted || error?.name === 'AbortError') break;
      throw error;
    }
  }

  safeLog(logger, 'info', 'worker.stopped', {
    cycles: cycle,
    lastSuccessfulScanAt,
    lastErrorAt,
  });
  return { cycles: cycle, lastSuccessfulScanAt, lastErrorAt };
}

function requiredEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

async function main() {
  const owner = requiredEnv('GITHUB_OWNER');
  const repo = requiredEnv('GITHUB_REPO');
  const token = process.env.GITHUB_READ_TOKEN?.trim() || null;
  const pollIntervalMs = Number(process.env.WORKER_POLL_INTERVAL_MS || DEFAULT_POLL_INTERVAL_MS);
  const queue = new GitHubQueueClient({ owner, repo, token });
  const controller = new AbortController();
  const stop = (signalName) => {
    safeLog(console, 'info', 'worker.shutdown.requested', { signal: signalName });
    controller.abort();
  };
  process.once('SIGTERM', () => stop('SIGTERM'));
  process.once('SIGINT', () => stop('SIGINT'));
  await runWorker({ queue, pollIntervalMs, signal: controller.signal });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((error) => {
    safeLog(console, 'error', 'worker.fatal', {
      error: error instanceof Error ? error.message : 'Unknown startup error',
    });
    process.exitCode = 1;
  });
}
