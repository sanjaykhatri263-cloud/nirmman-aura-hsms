import { readFileSync } from 'node:fs';

const STEP = /^(?:H0-(?:0[1-9]|10)|(?:[1-9]|[1-9]\\d|100))$/;
const MIN_EXCEPTION_DETAIL = 20;
const VAGUE_EXCEPTION = /\\b(?:large change|just not possible|not possible to split|because needed|tbd|n\\/a)\\b/i;

export function validatePullRequest(event) {
  const pr = event?.pull_request;
  if (!pr || typeof pr !== 'object') return ['GitHub pull_request event is required.'];

  const body = typeof pr.body === 'string' ? pr.body : '';
  const declarations = body.match(/^Primary roadmap step:.*$/gim) ?? [];
  const errors = [];

  if (declarations.length !== 1) {
    errors.push('Declare exactly one "Primary roadmap step: H0-01..H0-10 or 1..100" in the PR body.');
  } else {
    const match = /^Primary roadmap step:\\s*(H0-(?:0[1-9]|10)|(?:[1-9]|[1-9]\\d|100))\\s*$/.exec(declarations[0]);
    if (!match || !STEP.test(match[1])) {
      errors.push('Primary roadmap step must use a canonical valid ID (H0-01..H0-10 or 1..100).');
    }
  }

  const additions = pr.additions;
  const deletions = pr.deletions;
  if (!Number.isInteger(additions) || !Number.isInteger(deletions) || additions < 0 || deletions < 0) {
    errors.push('GitHub PR additions/deletions metadata is missing or invalid.');
  } else if (additions + deletions > 400) {
    const reasons = body.match(/^Delivery exception:\\s*(.*)$/gim) ?? [];
    const splitReasons = body.match(/^Why it cannot be split:\\s*(.*)$/gim) ?? [];
    const reason = reasons.length === 1 ? reasons[0].replace(/^Delivery exception:\\s*/i, '').trim() : '';
    const splitReason = splitReasons.length === 1 ? splitReasons[0].replace(/^Why it cannot be split:\\s*/i, '').trim() : '';
    const vague = VAGUE_EXCEPTION.test(reason) || VAGUE_EXCEPTION.test(splitReason);
    if (reason.length < MIN_EXCEPTION_DETAIL || splitReason.length < MIN_EXCEPTION_DETAIL || vague) {
      errors.push('PR exceeds 400 changed lines; provide one specific delivery exception and one explanation of why it cannot be split (20 characters minimum each, no placeholder wording).');
    }
  }

  return errors;
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  const eventPath = process.argv[2];
  if (!eventPath) {
    process.stderr.write('Usage: node scripts/validate-pr-scope.js <github-event.json>\\n');
    process.exitCode = 2;
  } else {
    try {
      const event = JSON.parse(readFileSync(eventPath, 'utf8'));
      const errors = validatePullRequest(event);
      if (errors.length) {
        for (const error of errors) process.stderr.write('::error::' + error + '\\n');
        process.exitCode = 1;
      } else {
        process.stdout.write('PR scope and size policy passed.\\n');
      }
    } catch (error) {
      process.stderr.write('Unable to validate GitHub event: ' + error.message + '\\n');
      process.exitCode = 2;
    }
  }
}
