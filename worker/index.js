import { pathToFileURL } from 'node:url';

export function loadConfig(env = process.env) {
  const repository = env.GITHUB_REPOSITORY || 'sanjaykhatri263-cloud/nirmman-aura-hsms';
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) throw new Error('GITHUB_REPOSITORY must use owner/repository format');
  const pollIntervalMs = Number(env.WORKER_POLL_INTERVAL_MS || 300000);
  if (!Number.isSafeInteger(pollIntervalMs) || pollIntervalMs < 60000) throw new Error('WORKER_POLL_INTERVAL_MS must be an integer >= 60000');
  if ((env.WORKER_MODE || 'observe') !== 'observe' || env.WORKER_EXECUTION_ENABLED === 'true') {
    throw new Error('Only read-only observe mode is implemented; task execution is deliberately disabled');
  }
  return Object.freeze({
    repository, pollIntervalMs, mode: 'observe', token: env.GITHUB_TOKEN || null,
    readyLabel: env.WORKER_READY_LABEL || 'worker:ready',
    approvalLabel: env.WORKER_APPROVAL_LABEL || 'worker:approved',
  });
}

export function createQueueClient({ repository, token = null, fetchImpl = fetch }) {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository || '')) throw new Error('A valid GitHub repository is required');
  return Object.freeze({
    async listReadyTasks({ readyLabel, approvalLabel, signal } = {}) {
      if (!readyLabel || !approvalLabel) throw new Error('Both queue labels are required');
      const url = new URL(`https://api.github.com/repos/${repository}/issues`);
      url.search = new URLSearchParams({ state: 'open', labels: `${readyLabel},${approvalLabel}`, per_page: '100', sort: 'updated', direction: 'asc' });
      const headers = { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'ClearBlock-Coding-Worker/0.1' };
      if (token) headers.authorization = `Bearer ${token}`;
      const timeout = AbortSignal.timeout(10000);
      const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
      const response = await fetchImpl(url, { method: 'GET', headers, signal: requestSignal });
      if (!response.ok) {
        const error = new Error(`GitHub queue read failed with HTTP ${response.status}`);
        error.status = response.status;
        throw error;
      }
      const payload = await response.json();
      if (!Array.isArray(payload)) throw new Error('GitHub queue response was not an issue array');
      return payload
        .filter(issue => issue && !issue.pull_request && issue.state === 'open' && !issue.locked)
        .filter(issue => {
          const labels = new Set((issue.labels || []).map(label => typeof label === 'string' ? label : label.name));
          return labels.has(readyLabel) && labels.has(approvalLabel);
        })
        .map(issue => ({ number: issue.number, url: issue.html_url, updatedAt: issue.updated_at }));
    },
  });
}

function emit(logger, event, fields = {}) {
  logger(JSON.stringify({ service: 'clearblock-coding-worker', event, at: new Date().toISOString(), ...fields }));
}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason || new Error('aborted'));
    const abort = () => { clearTimeout(timer); signal.removeEventListener('abort', abort); reject(signal.reason || new Error('aborted')); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}

export function createWorker({ queue, config, logger = line => process.stdout.write(`${line}\n`) }) {
  if (!queue || typeof queue.listReadyTasks !== 'function') throw new Error('A queue client is required');
  if (!config || config.mode !== 'observe') throw new Error('The worker supports observe mode only');
  const controller = new AbortController();
  let running = false;
  let stopped = false;

  async function pollOnce() {
    const tasks = await queue.listReadyTasks({ readyLabel: config.readyLabel, approvalLabel: config.approvalLabel, signal: controller.signal });
    emit(logger, 'queue_scan_complete', { readyTaskCount: tasks.length });
    emit(logger, 'worker_heartbeat', { mode: config.mode, readyTaskCount: tasks.length });
    for (const task of tasks) emit(logger, 'approved_task_observed', { issueNumber: task.number, issueUrl: task.url });
    return tasks;
  }

  async function run() {
    if (running) throw new Error('Worker loop is already running');
    running = true;
    emit(logger, 'worker_started', { repository: config.repository, mode: config.mode, pollIntervalMs: config.pollIntervalMs });
    try {
      while (!stopped) {
        try { await pollOnce(); }
        catch (error) {
          if (controller.signal.aborted) break;
          emit(logger, 'queue_scan_failed', { message: error.message, status: error.status || null });
        }
        if (stopped) break;
        try { await wait(config.pollIntervalMs, controller.signal); } catch { break; }
      }
    } finally {
      running = false;
      emit(logger, 'worker_stopped');
    }
  }

  function stop(reason = 'shutdown requested') {
    if (stopped) return;
    stopped = true;
    controller.abort(new Error(reason));
  }
  return Object.freeze({ run, stop, pollOnce, get running() { return running; }, get stopped() { return stopped; } });
}

export async function startWorker({ env = process.env, logger } = {}) {
  const config = loadConfig(env);
  const queue = createQueueClient({ repository: config.repository, token: config.token });
  const worker = createWorker({ queue, config, logger });
  let shuttingDown = false;
  const shutdown = signal => {
    if (shuttingDown) return;
    shuttingDown = true;
    emit(logger || (line => process.stdout.write(`${line}\n`)), 'shutdown_signal', { signal });
    worker.stop(`${signal} received`);
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  await worker.run();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startWorker().catch(error => {
    process.stderr.write(`${JSON.stringify({ service: 'clearblock-coding-worker', event: 'fatal', message: error.message, at: new Date().toISOString() })}\n`);
    process.exitCode = 1;
  });
}
