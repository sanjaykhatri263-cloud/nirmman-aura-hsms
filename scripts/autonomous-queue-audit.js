#!/usr/bin/env node
/**
 * Read-only ClearBlock engineering queue auditor.
 *
 * Reads open GitHub issues and pull requests, recognises explicitly queued work,
 * and refuses to mark work startable while the repository PR limit is full.
 * It never claims issues, writes labels/comments, creates branches, or changes PRs.
 */
const READY_MARKER = '<!-- clearblock:queue:ready -->';
const BLOCKED_MARKER = '<!-- clearblock:queue:blocked -->';
const MAX_PAGES = 10;
const PAGE_SIZE = 100;
const MAX_OPEN_PRS = 2;

export function classifyIssue(issue) {
  const body = typeof issue?.body === 'string' ? issue.body : '';
  const isReady = body.includes(READY_MARKER);
  const isBlocked = body.includes(BLOCKED_MARKER);
  if (isBlocked || !isReady) return null;

  const priorityMatch = body.match(/^Priority:\s*(P0|P1|P2|P3)\s*$/im);
  const riskMatch = body.match(/^Risk:\s*(routine|gated)\s*$/im);
  return {
    number: issue.number,
    title: String(issue.title || `Issue #${issue.number}`),
    url: issue.html_url || '',
    priority: priorityMatch?.[1] || 'P2',
    risk: riskMatch?.[1] || 'gated',
    createdAt: issue.created_at || '',
  };
}

export function buildQueueSnapshot({ issues = [], pullRequests = [] } = {}) {
  const openIssues = issues.filter((item) => !item.pull_request && item.state === 'open');
  const ready = openIssues.map(classifyIssue).filter(Boolean);
  const priorityRank = { P0: 0, P1: 1, P2: 2, P3: 3 };
  ready.sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority]
    || a.createdAt.localeCompare(b.createdAt)
    || a.number - b.number);

  const openPrs = pullRequests.filter((pr) => pr.state === 'open');
  const prLimitReached = openPrs.length >= MAX_OPEN_PRS;
  return {
    generatedAt: new Date().toISOString(),
    openIssueCount: openIssues.length,
    readyTasks: ready,
    openPullRequestCount: openPrs.length,
    maxOpenPullRequests: MAX_OPEN_PRS,
    prLimitReached,
    canStartRoutineWork: !prLimitReached && ready.length > 0,
    mode: 'read-only-audit',
  };
}

async function githubGet(url, token) {
  const response = await fetch(url, {
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${token}`,
      'x-github-api-version': '2022-11-28',
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(`GitHub API ${response.status} for ${url}: ${detail}`);
  }
  return response.json();
}

async function listAll(url, token) {
  const all = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const separator = url.includes('?') ? '&' : '?';
    const batch = await githubGet(`${url}${separator}per_page=${PAGE_SIZE}&page=${page}`, token);
    if (!Array.isArray(batch)) throw new Error('GitHub API returned a non-list response.');
    all.push(...batch);
    if (batch.length < PAGE_SIZE) return all;
  }
  throw new Error(`Safety stop: more than ${MAX_PAGES * PAGE_SIZE} records; refusing an incomplete queue audit.`);
}

function markdownReport(snapshot) {
  const lines = [
    '# ClearBlock autonomous queue audit',
    '',
    `- Generated: ${snapshot.generatedAt}`,
    `- Mode: ${snapshot.mode} (no writes performed)`,
    `- Open issues: ${snapshot.openIssueCount}`,
    `- Open pull requests: ${snapshot.openPullRequestCount}/${snapshot.maxOpenPullRequests}`,
    `- PR capacity: ${snapshot.prLimitReached ? 'FULL — no new implementation PR may be opened' : 'available'}`,
    `- Ready tasks: ${snapshot.readyTasks.length}`,
    `- Routine work startable by a future worker: ${snapshot.canStartRoutineWork ? 'yes' : 'no'}`,
    '',
    '## Explicitly queued tasks',
  ];
  if (!snapshot.readyTasks.length) lines.push('- None. Add the ready marker and required metadata to an approved issue.');
  for (const task of snapshot.readyTasks) {
    lines.push(`- [#${task.number} — ${task.title}](${task.url}) · ${task.priority} · ${task.risk}`);
  }
  lines.push('', 'This audit is read-only. It does not claim tasks, edit code, create branches or PRs, merge, or deploy.');
  return lines.join('\n');
}

async function main() {
  const repository = process.env.GITHUB_REPOSITORY || '';
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  const outputPath = process.env.GITHUB_OUTPUT;
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) {
    throw new Error('GITHUB_REPOSITORY must be set to owner/repository.');
  }
  if (!token) throw new Error('A read-only GitHub token is required.');

  const root = `https://api.github.com/repos/${repository}`;
  const [issues, pullRequests] = await Promise.all([
    listAll(`${root}/issues?state=open`, token),
    listAll(`${root}/pulls?state=open`, token),
  ]);
  const snapshot = buildQueueSnapshot({ issues, pullRequests });
  const report = markdownReport(snapshot);

  console.log(JSON.stringify(snapshot, null, 2));
  if (summaryPath) {
    const { appendFileSync } = await import('node:fs');
    appendFileSync(summaryPath, `${report}\n`, 'utf8');
  }
  if (outputPath) {
    const { appendFileSync } = await import('node:fs');
    appendFileSync(outputPath, [
      `ready_count=${snapshot.readyTasks.length}`,
      `open_pr_count=${snapshot.openPullRequestCount}`,
      `pr_limit_reached=${snapshot.prLimitReached}`,
      `can_start_routine_work=${snapshot.canStartRoutineWork}`,
    ].join('\n') + '\n', 'utf8');
  }
}

const isDirectRun = process.argv[1]
  && new URL(import.meta.url).pathname === new URL(`file://${process.argv[1]}`).pathname;
if (isDirectRun) {
  main().catch((error) => {
    console.error(`Queue audit failed closed: ${error.message}`);
    process.exitCode = 1;
  });
}

export { markdownReport };
