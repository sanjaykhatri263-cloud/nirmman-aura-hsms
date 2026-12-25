import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GitHubQueueClient, GitHubQueueError } from '../src/github-queue.js';

function response(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function eligibleIssue(number = 9) {
  return {
    number,
    state: 'open',
    created_at: '2026-12-24T00:00:00Z',
    labels: [{ name: 'worker:ready' }],
    body: '## Worker classification\ntype: tests\nrisk: routine\n\n## Acceptance criteria\n- Add regression coverage.\n',
  };
}

test('scans issues and PRs using read-only GET requests and selects an eligible task', async () => {
  const requests = [];
  const client = new GitHubQueueClient({
    owner: 'clearblock',
    repo: 'engineering',
    token: 'test-token',
    fetchImpl: async (url, options) => {
      requests.push({ url: String(url), options });
      return response(String(url).includes('/issues?') ? [eligibleIssue(), { number: 2, pull_request: { url: 'x' } }] : [{ number: 101 }]);
    },
  });
  const result = await client.scan();
  assert.equal(result.openIssueCount, 1);
  assert.equal(result.openPullRequestCount, 1);
  assert.equal(result.candidate.number, 9);
  assert.equal(requests.length, 2);
  assert.ok(requests.every((request) => request.options.method === 'GET'));
  assert.ok(requests.every((request) => request.options.headers.Authorization === 'Bearer test-token'));
});

test('does not select work while two PR slots are occupied', async () => {
  const client = new GitHubQueueClient({
    owner: 'clearblock', repo: 'engineering',
    fetchImpl: async (url) => response(String(url).includes('/issues?') ? [eligibleIssue()] : [{ number: 1 }, { number: 2 }]),
  });
  const result = await client.scan();
  assert.equal(result.openPullRequestCount, 2);
  assert.equal(result.candidate, null);
});

test('paginates open issues and excludes pull-request records from the issue queue', async () => {
  const pages = [];
  const client = new GitHubQueueClient({
    owner: 'clearblock', repo: 'engineering',
    fetchImpl: async (url) => {
      const page = Number(new URL(url).searchParams.get('page'));
      pages.push(page);
      return response(page === 1 ? Array.from({ length: 100 }, (_, i) => ({ number: i + 1, pull_request: { url: 'pr' } })) : [eligibleIssue(101)]);
    },
  });
  const issues = await client.listOpenIssues();
  assert.deepEqual(pages, [1, 2]);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].number, 101);
});

test('fails closed when pagination limit prevents a complete queue scan', async () => {
  const client = new GitHubQueueClient({
    owner: 'clearblock', repo: 'engineering', maxIssuePages: 1,
    fetchImpl: async () => response(Array.from({ length: 100 }, (_, i) => ({ number: i + 1 }))),
  });
  await assert.rejects(client.listOpenIssues(), /page limit/);
});

test('does not expose response bodies or credentials in HTTP errors', async () => {
  const client = new GitHubQueueClient({
    owner: 'clearblock', repo: 'engineering', token: 'secret-token',
    fetchImpl: async () => response({ message: 'private response detail' }, 403),
  });
  await assert.rejects(client.listOpenIssues(), (error) => {
    assert.ok(error instanceof GitHubQueueError);
    assert.match(error.message, /HTTP 403/);
    assert.doesNotMatch(error.message, /secret-token|private response detail/);
    return true;
  });
});

test('validates repository identity before constructing API URLs', () => {
  assert.throws(() => new GitHubQueueClient({ owner: 'bad/owner', repo: 'repo' }), /valid GitHub owner/);
});
