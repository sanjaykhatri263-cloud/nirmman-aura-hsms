import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { validatePullRequest } from '../scripts/validate-pr-scope.js';

function event(body, additions = 20, deletions = 5) {
  return { pull_request: { body, additions, deletions } };
}

describe('pull request scope policy', () => {
  test('accepts one valid permanent roadmap step within the size limit', () => {
    assert.deepEqual(validatePullRequest(event('Primary roadmap step: H0-03')), []);
    assert.deepEqual(validatePullRequest(event('Primary roadmap step: 42')), []);
  });

  test('rejects a missing or multiple primary step declarations', () => {
    assert.match(validatePullRequest(event('A small change'))[0], /exactly one/);
    assert.match(validatePullRequest(event('Primary roadmap step: 3\\nPrimary roadmap step: 4'))[0], /exactly one/);
  });

  test('rejects invalid step identifiers', () => {
    assert.match(validatePullRequest(event('Primary roadmap step: H0-11'))[0], /valid permanent step/);
    assert.match(validatePullRequest(event('Primary roadmap step: 101'))[0], /valid permanent step/);
  });

  test('rejects oversized changes without a specific exception', () => {
    assert.match(validatePullRequest(event('Primary roadmap step: 7', 250, 151))[0], /exceeds 400/);
  });

  test('accepts an oversized change only with a documented exception', () => {
    assert.deepEqual(validatePullRequest(event('Primary roadmap step: 7\\nDelivery exception: inseparable generated schema and matching fixture update', 250, 151)), []);
  });

  test('rejects malformed GitHub change-count metadata', () => {
    assert.match(validatePullRequest({ pull_request: { body: 'Primary roadmap step: 7', additions: '20', deletions: 1 } })[0], /metadata/);
  });
});
