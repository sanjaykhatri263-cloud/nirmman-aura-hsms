import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig, createQueueClient, createWorker } from '../worker/index.js';

const env = { GITHUB_REPOSITORY: 'sanjaykhatri263-cloud/nirmman-aura-hsms', WORKER_MODE: 'observe', WORKER_POLL_INTERVAL_MS: '60000' };

test('config defaults to read-only observe mode without a credential', () => {
  const config = loadConfig(env);
  assert.equal(config.mode, 'observe');
  assert.equal(config.token, null);
  assert.equal(config.pollIntervalMs, 60000);
  assert.equal(config.readyLabel, 'worker:ready');
  assert.equal(config.approvalLabel, 'worker:approved');
});

test('config rejects malformed repository, unsafe polling and execution mode', () => {
  assert.throws(() => loadConfig({ ...env, GITHUB_REPOSITORY: 'bad' }), /owner\/repository/);
  assert.throws(() => loadConfig({ ...env, WORKER_POLL_INTERVAL_MS: '1000' }), /integer >= 60000/);
  assert.throws(() => loadConfig({ ...env, WORKER_EXECUTION_ENABLED: 'true' }), /observe mode/);
  assert.throws(() => loadConfig({ ...env, WORKER_MODE: 'execute' }), /observe mode/);
});

test('queue scan includes only open, unlocked issues with both queue labels', async () => {
  let request;
  const client = createQueueClient({
    repository: env.GITHUB_REPOSITORY,
    fetchImpl: async (url, options) => {
      request = { url: String(url), options };
      return { ok: true, json: async () => [
        { number: 10, state: 'open', locked: false, html_url: 'https://github.com/o/r/issues/10', labels: [{ name: 'worker:ready' }, { name: 'worker:approved' }] },
        { number: 11, state: 'open', locked: false, pull_request: {}, labels: [{ name: 'worker:ready' }, { name: 'worker:approved' }] },
        { number: 12, state: 'open', locked: true, labels: [{ name: 'worker:ready' }, { name: 'worker:approved' }] },
        { number: 13, state: 'open', locked: false, labels: [{ name: 'worker:ready' }] },
      ] };
    },
  });
  const tasks = await client.listReadyTasks({ readyLabel: 'worker:ready', approvalLabel: 'worker:approved' });
  assert.deepEqual(tasks.map(task => task.number), [10]);
  assert.match(request.url, /labels=worker%3Aready%2Cworker%3Aapproved/);
  assert.equal(request.options.method, 'GET');
  assert.equal(request.options.headers.authorization, undefined);
});

test('GitHub bearer token is sent only when explicitly configured', async () => {
  let authorization;
  const client = createQueueClient({
    repository: env.GITHUB_REPOSITORY, token: 'test-token',
    fetchImpl: async (_url, options) => { authorization = options.headers.authorization; return { ok: true, json: async () => [] }; },
  });
  await client.listReadyTasks({ readyLabel: 'worker:ready', approvalLabel: 'worker:approved' });
  assert.equal(authorization, 'Bearer test-token');
});

test('worker logs task identifiers only and does not execute or mutate queue items', async () => {
  const events = [];
  const worker = createWorker({
    queue: { listReadyTasks: async () => [{ number: 42, url: 'https://github.com/o/r/issues/42', body: 'private body must not be logged' }] },
    config: { repository: env.GITHUB_REPOSITORY, mode: 'observe', pollIntervalMs: 60000, readyLabel: 'worker:ready', approvalLabel: 'worker:approved' },
    logger: line => events.push(JSON.parse(line)),
  });
  const tasks = await worker.pollOnce();
  assert.equal(tasks[0].number, 42);
  assert.equal(events.some(event => JSON.stringify(event).includes('private body must not be logged')), false);
  assert.equal(events.at(-1).event, 'approved_task_observed');
  worker.stop('test complete');
  assert.equal(worker.stopped, true);
});

test('worker loop exits cleanly after shutdown request', async () => {
  const events = [];
  const worker = createWorker({
    queue: { listReadyTasks: async () => [] },
    config: { repository: env.GITHUB_REPOSITORY, mode: 'observe', pollIntervalMs: 60000, readyLabel: 'worker:ready', approvalLabel: 'worker:approved' },
    logger: line => events.push(JSON.parse(line)),
  });
  const run = worker.run();
  await new Promise(resolve => setTimeout(resolve, 20));
  worker.stop('test SIGTERM');
  await run;
  assert.equal(worker.running, false);
  assert.equal(events.at(-1).event, 'worker_stopped');
});
