import { selectNextEligibleIssue } from './policy.js';

const API_ROOT = 'https://api.github.com';

export class GitHubQueueError extends Error {
  constructor(message, status = null) {
    super(message);
    this.name = 'GitHubQueueError';
    this.status = status;
  }
}

/** Read-only GitHub Issues/PR scanner. It never claims work or writes to GitHub. */
export class GitHubQueueClient {
  constructor({ owner, repo, token = null, fetchImpl = globalThis.fetch, maxIssuePages = 10 }) {
    if (!/^[A-Za-z0-9_.-]+$/.test(owner ?? '') || !/^[A-Za-z0-9_.-]+$/.test(repo ?? '')) {
      throw new TypeError('A valid GitHub owner and repository are required.');
    }
    if (typeof fetchImpl !== 'function') throw new TypeError('A fetch implementation is required.');
    if (!Number.isSafeInteger(maxIssuePages) || maxIssuePages < 1 || maxIssuePages > 10) {
      throw new TypeError('maxIssuePages must be between 1 and 10.');
    }
    this.owner = owner;
    this.repo = repo;
    this.token = token;
    this.fetchImpl = fetchImpl;
    this.maxIssuePages = maxIssuePages;
  }

  async #get(resource, params) {
    const url = new URL(`/repos/${this.owner}/${this.repo}/${resource}`, API_ROOT);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
    const headers = {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    let response;
    try {
      response = await this.fetchImpl(url, { method: 'GET', headers, redirect: 'error' });
    } catch {
      throw new GitHubQueueError('GitHub API request failed before a response was received.');
    }
    if (!response?.ok) throw new GitHubQueueError(`GitHub API returned HTTP ${response?.status ?? 'unknown'}.`, response?.status ?? null);
    try {
      return await response.json();
    } catch {
      throw new GitHubQueueError('GitHub API returned invalid JSON.');
    }
  }

  async listOpenIssues() {
    const issues = [];
    for (let page = 1; page <= this.maxIssuePages; page += 1) {
      const result = await this.#get('issues', { state: 'open', per_page: 100, page });
      if (!Array.isArray(result)) throw new GitHubQueueError('GitHub Issues response was not a list.');
      issues.push(...result.filter((item) => !item.pull_request));
      if (result.length < 100) return issues;
    }
    throw new GitHubQueueError('GitHub Issues scan reached its page limit; refusing to select from a potentially incomplete queue.');
  }

  async countOpenPullRequests() {
    const result = await this.#get('pulls', { state: 'open', per_page: 100, page: 1 });
    if (!Array.isArray(result)) throw new GitHubQueueError('GitHub Pull Requests response was not a list.');
    // 100 is a safe saturated value: it always closes the worker's PR-capacity gate.
    return result.length;
  }

  async scan() {
    const [issues, openPullRequestCount] = await Promise.all([
      this.listOpenIssues(),
      this.countOpenPullRequests(),
    ]);
    return {
      openIssueCount: issues.length,
      openPullRequestCount,
      candidate: selectNextEligibleIssue(issues, openPullRequestCount),
    };
  }
}
