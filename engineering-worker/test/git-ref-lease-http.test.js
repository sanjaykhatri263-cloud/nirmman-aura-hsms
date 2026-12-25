import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GitHubGitDataClient, GitRefLeaseStore } from '../src/git-ref-lease.js';

/**
 * Stateful, in-memory implementation of only the Git Data API routes used by
 * GitRefLeaseStore. This exercises the production HTTP client and store
 * together without credentials, network access, or GitHub writes.
 */
class MockGitHubGitDataApi {
  constructor() {
    this.refs = new Map([['heads/main', 'commit-main']]);
    this.commits = new Map([['commit-main', { tree: 'tree-main', parents: [] }]]);
    this.trees = new Map([['tree-main', new Map()]]);
    this.blobs = new Map();
    this.sequence = 0;
    this.requests = [];
  }

  response(status, body = {}) {
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  }

  async fetch(url, options = {}) {
    const parsed = new URL(url);
    const method = options.method ?? 'GET';
    const path = parsed.pathname.replace(/^\/repos\/[^/]+\/[^/]+/, '');
    const body = options.body ? JSON.parse(options.body) : undefined;
    this.requests.push({ method, path, body });

    if (method === 'GET' && path.startsWith('/git/ref/')) {
      const ref = path.slice('/git/ref/'.length);
      const sha = this.refs.get(ref);
      return sha ? this.response(200, { object: { sha } }) : this.response(404);
    }

    if (method === 'GET' && path.startsWith('/git/commits/')) {
      const sha = path.slice('/git/commits/'.length);
      const commit = this.commits.get(sha);
      return commit ? this.response(200, { tree: { sha: commit.tree } }) : this.response(404);
    }

    if (method === 'GET' && path === '/contents/.clearblock-worker-lease.json') {
      const ref = parsed.searchParams.get('ref');
      const commitSha = this.refs.get(`heads/${ref}`);
      const commit = this.commits.get(commitSha);
      const blobSha = commit && this.trees.get(commit.tree)?.get('.clearblock-worker-lease.json');
      const content = blobSha && this.blobs.get(blobSha);
      return content === undefined
        ? this.response(404)
        : this.response(200, { encoding: 'base64', content: Buffer.from(content, 'utf8').toString('base64') });
    }

    if (method === 'POST' && path === '/git/blobs') {
      const sha = `blob-${++this.sequence}`;
      this.blobs.set(sha, Buffer.from(body.content, 'base64').toString('utf8'));
      return this.response(201, { sha });
    }

    if (method === 'POST' && path === '/git/trees') {
      const tree = body.base_tree ? new Map(this.trees.get(body.base_tree)) : new Map();
      for (const entry of body.tree) tree.set(entry.path, entry.sha);
      const sha = `tree-${++this.sequence}`;
      this.trees.set(sha, tree);
      return this.response(201, { sha });
    }

    if (method === 'POST' && path === '/git/commits') {
      const sha = `commit-${++this.sequence}`;
      this.commits.set(sha, { tree: body.tree, parents: body.parents });
      return this.response(201, { sha });
    }

    if (method === 'POST' && path === '/git/refs') {
      const ref = body.ref.replace(/^refs\//, '');
      if (this.refs.has(ref)) return this.response(422, { message: 'Reference already exists' });
      this.refs.set(ref, body.sha);
      return this.response(201, { ref: body.ref, object: { sha: body.sha } });
    }

    if (method === 'PATCH' && path.startsWith('/git/refs/')) {
      const ref = path.slice('/git/refs/'.length);
      const current = this.refs.get(ref);
      const next = this.commits.get(body.sha);
      // GitHub's force:false update rejects a sibling commit based on a stale
      // ref head; the new commit must descend from the current head.
      if (!current || body.force !== false || !next?.parents.includes(current)) {
        return this.response(422, { message: 'Update is not a fast-forward' });
      }
      this.refs.set(ref, body.sha);
      return this.response(200, { ref: `refs/${ref}`, object: { sha: body.sha } });
    }

    return this.response(404, { message: `Unhandled mock route: ${method} ${path}` });
  }
}

function setup({ now = 1_000_000, ttlMs = 600_000, clockSkewMs = 60_000 } = {}) {
  const api = new MockGitHubGitDataApi();
  let time = now;
  const git = new GitHubGitDataClient({
    owner: 'clearblock-test',
    repo: 'synthetic-repository',
    token: 'synthetic-test-token',
    fetchImpl: api.fetch.bind(api),
  });
  const makeStore = () => new GitRefLeaseStore({
    git,
    clock: () => time,
    ttlMs,
    clockSkewMs,
  });
  return {
    api,
    storeA: makeStore(),
    storeB: makeStore(),
    setTime(value) { time = value; },
  };
}

test('HTTP-backed stores allow only one winner for concurrent first claims', async () => {
  const { api, storeA, storeB } = setup();
  const results = await Promise.all([
    storeA.acquire(301, 'coordinator-a:issue-301'),
    storeB.acquire(301, 'coordinator-b:issue-301'),
  ]);

  assert.equal(results.filter(result => result.acquired).length, 1);
  assert.equal(results.filter(result => !result.acquired).length, 1);
  assert.equal(api.refs.has('heads/clearblock-worker-lease-issue-301'), true);
  assert.equal(api.requests.some(request => request.method === 'PATCH' && request.body?.force === false), false);
});

test('HTTP-backed expired-lease race fences the stale owner', async () => {
  const { storeA, storeB, setTime } = setup();
  const original = await storeA.acquire(302, 'builder-original');
  assert.equal(original.acquired, true);

  setTime(original.expiresAt + 60_001);
  const contenders = await Promise.all([
    storeA.acquire(302, 'builder-a'),
    storeB.acquire(302, 'builder-b'),
  ]);
  assert.equal(contenders.filter(result => result.acquired).length, 1);
  assert.equal(contenders.filter(result => !result.acquired).length, 1);

  const winner = contenders.find(result => result.acquired);
  const winnerId = contenders[0].acquired ? 'builder-a' : 'builder-b';
  assert.equal(await storeA.isCurrent(302, 'builder-original', original.token), false);
  assert.equal(await storeA.renew(302, 'builder-original', original.token), false);
  assert.equal(await storeA.release(302, 'builder-original', original.token), false);
  assert.equal(await storeB.isCurrent(302, winnerId, winner.token), true);
});

test('HTTP-backed release is owner-bound and allows a subsequent claim', async () => {
  const { storeA, storeB } = setup();
  const first = await storeA.acquire(303, 'builder-a');
  assert.equal(first.acquired, true);
  assert.equal(await storeB.release(303, 'builder-b', first.token), false);
  assert.equal(await storeA.release(303, 'builder-a', first.token), true);

  const next = await storeB.acquire(303, 'builder-b');
  assert.equal(next.acquired, true);
  assert.equal(await storeA.isCurrent(303, 'builder-a', first.token), false);
  assert.equal(await storeB.isCurrent(303, 'builder-b', next.token), true);
});

test('HTTP-backed durable lease contains only the token hash', async () => {
  const { api, storeA } = setup();
  const result = await storeA.acquire(304, 'builder-a');
  assert.equal(result.acquired, true);

  const ref = api.refs.get('heads/clearblock-worker-lease-issue-304');
  const commit = api.commits.get(ref);
  const blobSha = api.trees.get(commit.tree).get('.clearblock-worker-lease.json');
  const durable = JSON.parse(api.blobs.get(blobSha));
  assert.equal(durable.tokenHash.length, 64);
  assert.equal(JSON.stringify(durable).includes(result.token), false);
});

test('HTTP-backed ref updates use force:false and reject stale sibling commits', async () => {
  const { api, storeA } = setup();
  const first = await storeA.acquire(305, 'builder-a');
  assert.equal(first.acquired, true);

  assert.equal(await storeA.renew(305, 'builder-a', first.token), true);
  const patch = api.requests.findLast(request => request.method === 'PATCH');
  assert.equal(patch.body.force, false);
  assert.match(patch.path, /^\/git\/refs\/heads\/clearblock-worker-lease-issue-305$/);
});
