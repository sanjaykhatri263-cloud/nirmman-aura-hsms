import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GitHubGitDataClient, GitHubGitDataError, GitRefLeaseStore } from '../src/git-ref-lease.js';

class FakeGitDataClient {
  constructor() {
    this.refs = new Map([['heads/main', 'main-sha']]);
    this.commits = new Map([['main-sha', { treeSha: 'main-tree', parentSha: null }]]);
    this.trees = new Map([['main-tree', new Map()]]);
    this.blobs = new Map();
    this.sequence = 0;
  }
  async getRef(ref) { return this.refs.get(ref) ?? null; }
  async getCommit(sha) { return { treeSha: this.commits.get(sha).treeSha }; }
  async getContent(path, branch) {
    const ref = `heads/${branch}`;
    const sha = this.refs.get(ref);
    const commit = this.commits.get(sha);
    const blobSha = this.trees.get(commit.treeSha).get(path);
    if (!blobSha) throw new GitHubGitDataError('content missing', 404);
    return this.blobs.get(blobSha);
  }
  async createBlob(content) { const sha = `blob-${++this.sequence}`; this.blobs.set(sha, content); return sha; }
  async createTree(baseTreeSha, blobSha) {
    const tree = baseTreeSha ? new Map(this.trees.get(baseTreeSha)) : new Map();
    tree.set('.clearblock-worker-lease.json', blobSha);
    const sha = `tree-${++this.sequence}`; this.trees.set(sha, tree); return sha;
  }
  async createCommit(_message, treeSha, parentSha) {
    const sha = `commit-${++this.sequence}`; this.commits.set(sha, { treeSha, parentSha }); return sha;
  }
  async createRef(ref, sha) {
    if (this.refs.has(ref)) throw new GitHubGitDataError('reference exists', 422);
    this.refs.set(ref, sha);
  }
  async updateRef(ref, sha) {
    const current = this.refs.get(ref);
    if (!current || this.commits.get(sha)?.parentSha !== current) throw new GitHubGitDataError('non-fast-forward', 409);
    this.refs.set(ref, sha);
  }
  latestLease(issueNumber) {
    const ref = `heads/clearblock-worker-lease-issue-${issueNumber}`;
    const sha = this.refs.get(ref);
    if (!sha) return null;
    const tree = this.trees.get(this.commits.get(sha).treeSha);
    const content = this.blobs.get(tree.get('.clearblock-worker-lease.json'));
    return JSON.parse(content);
  }
}

function setup({ now = 1000000, ttlMs = 600000, clockSkewMs = 60000 } = {}) {
  const git = new FakeGitDataClient();
  let time = now;
  const clock = () => time;
  const storeA = new GitRefLeaseStore({ git, clock, ttlMs, clockSkewMs });
  const storeB = new GitRefLeaseStore({ git, clock, ttlMs, clockSkewMs });
  return { git, storeA, storeB, setTime(value) { time = value; } };
}

test('only one worker can acquire an issue lease concurrently', async () => {
  const { storeA, storeB } = setup();
  const results = await Promise.all([storeA.acquire(207, 'worker-a'), storeB.acquire(207, 'worker-b')]);
  assert.equal(results.filter(result => result.acquired).length, 1);
  assert.equal(results.filter(result => !result.acquired).length, 1);
});

test('active lease blocks another worker until expiry', async () => {
  const { storeA, storeB } = setup();
  const first = await storeA.acquire(12, 'worker-a');
  const second = await storeB.acquire(12, 'worker-b');
  assert.equal(first.acquired, true);
  assert.deepEqual(second, { acquired: false, reason: 'lease-held', expiresAt: first.expiresAt });
});

test('expired lease can be reclaimed and the previous owner becomes stale', async () => {
  const { storeA, storeB, setTime } = setup();
  const first = await storeA.acquire(13, 'worker-a');
  setTime(first.expiresAt + 60001);
  const second = await storeB.acquire(13, 'worker-b');
  assert.equal(second.acquired, true);
  assert.equal(await storeA.renew(13, 'worker-a', first.token), false);
  assert.equal(await storeA.release(13, 'worker-a', first.token), false);
  assert.equal(await storeA.isCurrent(13, 'worker-a', first.token), false);
  assert.equal(await storeB.isCurrent(13, 'worker-b', second.token), true);
});

test('renewal extends only the current owner lease; release permits a new claim', async () => {
  const { storeA, storeB, setTime } = setup();
  const first = await storeA.acquire(14, 'worker-a');
  setTime(first.expiresAt - 10000);
  assert.equal(await storeA.renew(14, 'worker-a', first.token), true);
  assert.equal(await storeA.isCurrent(14, 'worker-a', first.token, { minimumRemainingMs: 60000 }), true);
  assert.equal(await storeB.release(14, 'worker-b', first.token), false);
  assert.equal(await storeA.release(14, 'worker-a', first.token), true);
  const second = await storeB.acquire(14, 'worker-b');
  assert.equal(second.acquired, true);
});

test('two workers racing to reclaim an expired lease cannot both win', async () => {
  const { storeA, storeB, setTime } = setup();
  const first = await storeA.acquire(15, 'worker-original');
  setTime(first.expiresAt + 60001);
  const results = await Promise.all([storeA.acquire(15, 'worker-a'), storeB.acquire(15, 'worker-b')]);
  assert.equal(results.filter(result => result.acquired).length, 1);
  assert.equal(results.filter(result => !result.acquired).length, 1);
});

test('clock-skew allowance prevents premature reclaim and publish near expiry', async () => {
  const { storeA, storeB, setTime } = setup({ ttlMs: 300000, clockSkewMs: 60000 });
  const first = await storeA.acquire(18, 'worker-a');
  setTime(first.expiresAt + 1);
  const early = await storeB.acquire(18, 'worker-b');
  assert.equal(early.acquired, false);
  assert.equal(await storeA.isCurrent(18, 'worker-a', first.token), false);
  assert.equal(await storeA.renew(18, 'worker-a', first.token), true);
});

test('lease capability token is hashed before durable storage', async () => {
  const { git, storeA } = setup();
  const result = await storeA.acquire(16, 'worker-a');
  const stored = git.latestLease(16);
  assert.equal(stored.tokenHash.length, 64);
  assert.equal(JSON.stringify(stored).includes(result.token), false);
});

test('lease TTL bounds and issue identifiers are validated', () => {
  const git = new FakeGitDataClient();
  assert.throws(() => new GitRefLeaseStore({ git, ttlMs: 1000 }), /between 60 seconds and 30 minutes/);
  assert.throws(() => new GitRefLeaseStore({ git, clockSkewMs: 999999 }), /Clock-skew allowance/);
  const store = new GitRefLeaseStore({ git });
  assert.throws(() => store.refFor(0), /positive issue number/);
});

test('GitHub ref updates explicitly request a non-force fast-forward', async () => {
  let request;
  const client = new GitHubGitDataClient({
    owner: 'owner', repo: 'repo', token: 'test-token',
    fetchImpl: async (url, options) => {
      request = { url, options };
      return { ok: true, status: 200, json: async () => ({}) };
    },
  });
  await client.updateRef('heads/clearblock-worker-lease-issue-17', 'new-sha');
  assert.equal(request.options.method, 'PATCH');
  assert.deepEqual(JSON.parse(request.options.body), { sha: 'new-sha', force: false });
  assert.equal(request.options.headers.Authorization, 'Bearer test-token');
});

test('GitHub transport errors are redacted instead of echoing network details', async () => {
  const client = new GitHubGitDataClient({
    owner: 'owner', repo: 'repo', token: 'sensitive-token',
    fetchImpl: async () => { throw new Error('request failed with sensitive-token'); },
  });
  await assert.rejects(client.getRef('heads/main'), error => {
    assert.equal(error instanceof GitHubGitDataError, true);
    assert.equal(error.message.includes('sensitive-token'), false);
    return true;
  });
});
