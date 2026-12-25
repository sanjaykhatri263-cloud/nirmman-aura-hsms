import { createHash, randomUUID } from 'node:crypto';

const API_ROOT = 'https://api.github.com';
const LEASE_FILE = '.clearblock-worker-lease.json';
const DEFAULT_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const DEFAULT_CLOCK_SKEW_MS = 60 * 1000;

export class GitHubGitDataError extends Error {
  constructor(message, status = null) {
    super(message);
    this.name = 'GitHubGitDataError';
    this.status = status;
  }
}

/** Minimal Git Data API client. Ref updates are always non-force fast-forward updates. */
export class GitHubGitDataClient {
  constructor({ owner, repo, token, fetchImpl = globalThis.fetch }) {
    if (!/^[A-Za-z0-9_.-]+$/.test(owner ?? '') || !/^[A-Za-z0-9_.-]+$/.test(repo ?? '')) {
      throw new TypeError('A valid GitHub owner and repository are required.');
    }
    if (typeof token !== 'string' || !token.trim()) throw new TypeError('A GitHub token is required for lease writes.');
    if (typeof fetchImpl !== 'function') throw new TypeError('A fetch implementation is required.');
    this.owner = owner;
    this.repo = repo;
    this.token = token;
    this.fetchImpl = fetchImpl;
  }

  async request(method, path, body) {
    const headers = {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${this.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    };
    let response;
    try {
      response = await this.fetchImpl(`${API_ROOT}/repos/${this.owner}/${this.repo}${path}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'error', signal: AbortSignal.timeout(10000),
      });
    } catch {
      throw new GitHubGitDataError('GitHub Git Data request failed before a response was received.');
    }
    if (!response?.ok) throw new GitHubGitDataError("GitHub Git Data returned HTTP ${response?.status ?? 'unknown'}.`, response?.status ?? null);
    if (response.status === 204) return null;
    try { return await response.json(); }
    catch { throw new GitHubGitDataError('GitHub Git Data returned invalid JSON.'); }
  }

  async getRef(ref) {
    try {
      const data = await this.request('GET', `/git/ref/${ref}`);
      return data?.object?.sha ?? null;
    } catch (error) {
      if (error.status === 404) return null;
      throw error;
    }
  }

  async getCommit(sha) {
    const data = await this.request('GET', `/git/commits/${sha}`);
    if (!data?.tree?.sha) throw new GitHubGitDataError('GitHub commit response omitted its tree SHA.');
    return { treeSha: data.tree.sha };
  }

  async getContent(path, ref) {
    const query = new URLSearchParams({ ref });
    const data = await this.request('GET', `/contents/${encodeURIComponent(path)}?${query}`);
    if (data?.encoding !== 'base64' || typeof data.content !== 'string') throw new GitHubGitDataError('Lease file was not returned as base64 content.');
    return Buffer.from(data.content.replace(/\s/g, ''), 'base64').toString('utf8');
  }

  async createBlob(content) {
    const data = await this.request('POST', '/git/blobs', { content: Buffer.from(content, 'utf8').toString('base64'), encoding: 'base64' });
    if (!data?.sha) throw new GitHubGitDataError('GitHub did not return a blob SHA.');
    return data.sha;
  }

  async createTree(baseTreeSha, blobSha) {
    const body = { tree: [{ path: LEASE_FILE, mode: '100644', type: 'blob', sha: blobSha }] };
    if (baseTreeSha) body.base_tree = baseTreeSha;
    const data = await this.request('POST', '/git/trees', body);
    if (!data?.sha) throw new GitHubGitDataError('GitHub did not return a tree SHA.');
    return data.sha;
  }

  async createCommit(message, treeSha, parentSha) {
    const data = await this.request('POST', '/git/commits', { message, tree: treeSha, parents: [parentSha] });
    if (!data?.sha) throw new GitHubGitDataError('GitHub did not return a commit SHA.');
    return data.sha;
  }

  async createRef(ref, sha) {
    return this.request('POST', '/git/refs', { ref: `refs/${ref}`, sha });
  }

  async updateRef(ref, sha) {
    return this.request('PATCH', `/git/refs/${ref}`, { sha, force: false });
  }
}

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function validLease(lease, issueNumber) {
  return lease && lease.version === 1 && lease.issueNumber === issueNumber
    && typeof lease.workerId === 'string' && typeof lease.tokenHash === 'string'
    && Number.isSafeInteger(lease.acquiredAt) && Number.isSafeInteger(lease.expiresAt)
    && ['active', 'released'].includes(lease.status);
}

/**
 * Durable per-issue leases stored on dedicated Git refs. Each update is a
 * non-force fast-forward from the exact observed head. Competing writers based
 * on the same old head cannot both advance the ref.
 */
export class GitRefLeaseStore {
  constructor({ git, repositoryDefaultBranch = 'main', clock = () => Date.now(), ttlMs = DEFAULT_TTL_MS, clockSkewMs = DEFAULT_CLOCK_SKEW_MS }) {
    if (!git || !['getRef', 'getCommit', 'getContent', 'createBlob', 'createTree', 'createCommit', 'createRef', 'updateRef'].every(name => typeof git[name] === 'function')) {
      throw new TypeError('A complete GitHub Git Data client is required.');
    }
    if (!Number.isSafeInteger(ttlMs) || ttlMs < 60000 || ttlMs > 30 * 60 * 1000) throw new RangeError('Lease TTL must be between 60 seconds and 30 minutes.');
    this.git = git;
    this.repositoryDefaultBranch = repositoryDefaultBranch;
    this.clock = clock;
    if (!Number.isSafeInteger(clockSkewMs) || clockSkewMs < 0 || clockSkewMs > 2 * 60 * 1000) throw new RangeError('Clock-skew allowance must be between 0 and 2 minutes.');
    this.ttlMs = ttlMs;
    this.clockSkewMs = clockSkewMs;
  }

  refFor(issueNumber) {
    if (!Number.isSafeInteger(issueNumber) || issueNumber < 1) throw new TypeError('A positive issue number is required.');
    return `heads/clearblock-worker-lease-issue-${issueNumber}`;
  }

  async read(issueNumber) {
    const ref = this.refFor(issueNumber);
    const sha = await this.git.getRef(ref);
    if (!sha) return null;
    const [raw, commit] = await Promise.all([
      this.git.getContent(LEASE_FILE, ref.replace(/^heads\//, '')),
      this.git.getCommit(sha),
    ]);
    let lease;
    try { lease = JSON.parse(raw); }
    catch { throw new GitHubGitDataError('Lease state is malformed; refusing to claim the task.'); }
    if (!validLease(lease, issueNumber)) throw new GitHubGitDataError('Lease state failed validation; refusing to claim the task.');
    return { lease, sha, treeSha: commit.treeSha, ref };
  }

  async write(issueNumber, current, lease) {
    const ref = this.refFor(issueNumber);
    const blobSha = await this.git.createBlob(JSON.stringify(lease));
    if (!current) {
      const mainSha = await this.git.getRef(`heads/${this.repositoryDefaultBranch}`);
      if (!mainSha) throw new GitHubGitDataError('Repository default branch could not be read.');
      const treeSha = await this.git.createTree(null, blobSha);
      const commitSha = await this.git.createCommit(`ClearBlock worker lease: issue #${issueNumber}`, treeSha, mainSha);
      await this.git.createRef(ref, commitSha);
      return { lease, sha: commitSha, ref };
    }
    const treeSha = await this.git.createTree(current.treeSha, blobSha);
    const commitSha = await this.git.createCommit(`ClearBlock worker lease: issue #${issueNumber}`, treeSha, current.sha);
    await this.git.updateRef(ref, commitSha);
    return { lease, sha: commitSha, ref };
  }

  async acquire(issueNumber, workerId, { ttlMs = this.ttlMs } = {}) {
    if (typeof workerId !== 'string' || !workerId.trim()) throw new TypeError('A worker ID is required.');
    if (!Number.isSafeInteger(ttlMs) || ttlMs < 60000 || ttlMs > 30 * 60 * 1000) throw new RangeError('Lease TTL must be between 60 seconds and 30 minutes.');
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const now = this.clock();
      const current = await this.read(issueNumber);
      if (current?.lease.status === 'active' && current.lease.expiresAt + this.clockSkewMs > now) {
        return { acquired: false, reason: 'lease-held', expiresAt: current.lease.expiresAt };
      }
      const token = randomUUID();
      const lease = {
        version: 1, issueNumber, workerId, tokenHash: hashToken(token),
        status: 'active', acquiredAt: now, expiresAt: now + ttlMs,
      };
      try {
        await this.write(issueNumber, current, lease);
        return { acquired: true, token, expiresAt: lease.expiresAt };
      } catch (error) {
        if (![409, 422].includes(error.status)) throw error;
      }
    }
    return { acquired: false, reason: 'claim-contention' };
  }

  async renew(issueNumber, workerId, token, { ttlMs = this.ttlMs } = {}) {
    if (!token || typeof workerId !== 'string') return false;
    if (!Number.isSafeInteger(ttlMs) || ttlMs < 60000 || ttlMs > 30 * 60 * 1000) throw new RangeError('Lease TTL must be between 60 seconds and 30 minutes.');
    const now = this.clock();
    const current = await this.read(issueNumber);
    if (!current || current.lease.status !== 'active' || current.lease.workerId !== workerId
      || current.lease.tokenHash !== hashToken(token) || current.lease.expiresAt + this.clockSkewMs <= now) return false;
    const lease = { ...current.lease, expiresAt: now + ttlMs };
    try { await this.write(issueNumber, current, lease); return true; }
    catch (error) { if ([409, 422].includes(error.status)) return false; throw error; }
  }

  async release(issueNumber, workerId, token) {
    if (!token || typeof workerId !== 'string') return false;
    const now = this.clock();
    const current = await this.read(issueNumber);
    if (!current || current.lease.status !== 'active' || current.lease.workerId !== workerId
      || current.lease.tokenHash !== hashToken(token)) return false;
    const lease = { ...current.lease, status: 'released', expiresAt: now, releasedAt: now };
    try { await this.write(issueNumber, current, lease); return true; }
    catch (error) { if ([409, 422].includes(error.status)) return false; throw error; }
  }

  async isCurrent(issueNumber, workerId, token, { minimumRemainingMs = 60000 } = {}) {
    if (!token || typeof workerId !== 'string' || !Number.isSafeInteger(minimumRemainingMs) || minimumRemainingMs < 0) return false;
    const current = await this.read(issueNumber);
    return Boolean(current && current.lease.status === 'active' && current.lease.workerId === workerId
      && current.lease.tokenHash === hashToken(token)
      && current.lease.expiresAt - this.clock() >= minimumRemainingMs + this.clockSkewMs);
  }
}
