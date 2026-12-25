const ROUTINE_TYPES = new Set(['docs', 'tests', 'ui', 'refactor', 'dependency-patch']);
const BLOCKING_LABELS = new Set([
  'worker:blocked',
  'worker:approval-required',
  'founder-approval-required',
  'security-sensitive',
  'security',
  'permissions',
  'access-control',
  'accounting',
  'finance',
  'financial-rules',
  'real-member-data',
  'destructive-migration',
  'migration',
  'backup-restore',
  'restore',
  'production-deployment',
  'production',
  'deployment',
  'payments',
  'payment',
  'external-notifications',
  'notifications',
  'external-communications',
  'paid-infrastructure',
  'credentials',
  'api-credentials',
  'real-data',
  'permission-expansion',
]);

function labelsOf(issue) {
  if (!Array.isArray(issue.labels)) return new Set();
  return new Set(issue.labels.map((label) =>
    typeof label === 'string' ? label : label?.name,
  ).filter((label) => typeof label === 'string')
    .map((label) => label.trim().toLowerCase())
    .filter(Boolean));
}

function section(body, heading) {
  const lines = String(body ?? '').split(/\r?\n/);
  const target = `## ${heading}`.toLowerCase();
  const matches = lines.flatMap((line, index) => line.trim().toLowerCase() === target ? [index] : []);
  if (matches.length !== 1) return null;
  const start = matches[0];
  const end = lines.findIndex((line, index) => index > start && /^##\s+/.test(line));
  return lines.slice(start + 1, end < 0 ? lines.length : end).join('\n').trim();
}

function workerClassification(body) {
  const content = section(body, 'Worker classification');
  if (!content) return null;
  const fields = content.split('\n').map((line) => line.trim()).filter(Boolean);
  if (fields.length !== 2) return null;
  const types = fields.filter((line) => /^type:\s*[a-z-]+$/i.test(line));
  const risks = fields.filter((line) => /^risk:\s*[a-z-]+$/i.test(line));
  if (types.length !== 1 || risks.length !== 1) return null;
  const type = types[0].match(/^type:\s*([a-z-]+)$/i)[1].toLowerCase();
  const risk = risks[0].match(/^risk:\s*([a-z-]+)$/i)[1].toLowerCase();
  return { type, risk };
}

function hasAcceptanceCriteria(body) {
  const content = section(body, 'Acceptance criteria');
  if (content === null) return false;
  return content.split('\n').some((line) => /^\s*(?:[-*]|\d+\.)\s+\S/.test(line));
}

/** Fail-closed task gate. AI output cannot grant eligibility or override founder approval labels. */
export function assessIssueEligibility(issue) {
  if (!issue || typeof issue !== 'object') return { eligible: false, reason: 'invalid-issue' };
  if (issue.pull_request) return { eligible: false, reason: 'pull-request-not-task' };
  if (issue.state !== 'open') return { eligible: false, reason: 'issue-not-open' };

  const labels = labelsOf(issue);
  if ([...BLOCKING_LABELS].some((label) => labels.has(label))) {
    return { eligible: false, reason: 'approval-or-blocker-label' };
  }
  if (!labels.has('worker:ready')) return { eligible: false, reason: 'missing-worker-ready-label' };

  const classification = workerClassification(issue.body);
  if (!classification || classification.risk !== 'routine' || !ROUTINE_TYPES.has(classification.type)) {
    return { eligible: false, reason: 'classification-not-allowlisted' };
  }
  if (!hasAcceptanceCriteria(issue.body)) {
    return { eligible: false, reason: 'missing-acceptance-criteria' };
  }

  return { eligible: true, reason: 'eligible-routine-task', type: classification.type };
}

/** Never start or publish work while the repository's two-PR capacity is occupied. */
export function hasPrCapacity(openPullRequestCount, limit = 2) {
  return Number.isSafeInteger(openPullRequestCount)
    && openPullRequestCount >= 0
    && Number.isSafeInteger(limit)
    && limit > 0
    && openPullRequestCount < limit;
}

export function selectNextEligibleIssue(issues, openPullRequestCount, limit = 2) {
  if (!hasPrCapacity(openPullRequestCount, limit)) return null;
  return [...(issues ?? [])]
    .filter((issue) => assessIssueEligibility(issue).eligible)
    .sort((a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? '') || a.number - b.number)[0] ?? null;
}
