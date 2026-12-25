import { readFileSync } from 'node:fs';

const STEP = /^(?:H0-(?:0[1-9]|10)|(?:[1-9]|[1-9]\\d|100))$/;

export function validatePullRequest(event) {
  const pr = event?.pull_request;
  if (!pr || typeof pr !== 'object') return ['GitHub pull_request event is required.'];

  const body = typeof pr.body === 'string' ? pr.body : '';
  const declarations = body.match(/^Primary roadmap step:.*$/gim) ?? [];
  const errors = [];

  if (declarations.length !== 1) {
    errors.push('Declare exactly one "Primary roadmap step: H0-01..H0-10 or 1..100" in the PR body.');
  } else {
    const match = /^Primary roadmap step:\\s*(H0-(?:0[1-9]|10)|(?:[1-9]|[1-9]\\d|100))\\s*$/i.exec(declarations[0]);
    if (!match || !STEP.test(match[1])) {
      errors.push('Primary roadmap step must be one valid permanent step ID (H0-01..H0-10 or 1..100).');
    }
  }

  const additions = pr.additions;
  const deletions = pr.deletions;
  if (!Number.isInteger(additions) || !Number.isInteger(deletions) || additions < 0 || deletions < 0) {
    errors.push('GitHub PR additions/deletions metadata is missing or invalid.');
  } else if (additions + deletions > 400) {
    const exception = /^Delivery exception:\\s*(.{15,})$/im.exec(body);
    if (!exception) errors.push('PR exceeds 400 changed lines; split it or document a specific delivery exception (at least 15 characters).');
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
        for (const error of errors) process.stderr.write(`::error::${error}\\n`);
        process.exitCode = 1;
      } else {
        process.stdout.write('PR scope and size policy passed.\\n');
      }
    } catch (error) {
      process.stderr.write(`Unable to validate GitHub event: ${error.message}\\n`);
      process.exitCode = 2;
    }
  }
}
