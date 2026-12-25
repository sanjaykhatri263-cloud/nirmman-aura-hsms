import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { validatePullRequest } from '../scripts/validate-pr-scope.js';

function event(body, additions = 20, deletions = 5) {
  return { pull_request: { body, additions, deletions } };
}

describe('pull request scope policy', () => {
  test('accepts one canonical valid permanent roadmap step within the size limit', () => {
    assert.deepEqual(validatePullRequest(event('Primary roadmap step: H0-03')), []);
    assert.deepEqual(validatePullRequest(event('Primary roadmap step: 42')), []);
  });

  test('rejects lowercase H0 identifiers rather than inconsistently normalizing them', () => {
    assert.match(validatePullRequest(event('Primary roadmap step: h0-03'))[0], /canonical valid ID/);
  });

  test('rejects a missing or multiple primary step declarations', () => {
    assert.match(validatePullRequest(event('A small change'))[0], /exactly one/);
    assert.match(validatePullRequest(event('Primary roadmap step: 3\\nPrimary roadmap step: 4'))[0], /exactly one/);
  });

  test('rejects invalid step identifiers', () => {
    assert.match(validatePullRequest(event('Primary roadmap step: H0-11'))[0], /valid ID/);
    assert.match(validatePullRequest(event('Primary roadmap step: 101'))[0], /valid ID/);
  });

  test('accepts exactly 400 changed lines and rejects 401 without an exception', () => {
    assert.deepEqual(validatePullRequest(event('Primary roadmap step: 7', 250, 150)), []);
    assert.match(validatePullRequest(event('Primary roadmap step: 7', 250, 151))[0], /exceeds 400/);
  });

  test('rejects an exception that omits why the work cannot be split', () => {
    const body = 'Primary roadmap step: 7\\nDelivery exception: inseparable generated schema and matching fixture update';
    assert.match(validatePullRequest(event(body, 250, 151))[0], /why it cannot be split/);
  });

  test('rejects vague or duplicate oversized-change exceptions', () => {
    const vague = 'Primary roadmap step: 7\\nDelivery exception: this is a large change\\nWhy it cannot be split: this is just not possible to split';
    assert.match(validatePullRequest(event(vague, 250, 151))[0], /why it cannot be split/);
    const duplicate = 'Primary roadmap step: 7\\nDelivery exception: generated schema and matching fixture update are inseparable\\nDelivery exception: another reason\\nWhy it cannot be split: shared schema and fixture need one atomic compatibility change';
    assert.match(validatePullRequest(event(duplicate, 250, 151))[0], /why it cannot be split/);
  });

  test('accepts a documented oversized change while leaving approval to human review', () => {
    const body = 'Primary roadmap step: 7\\nDelivery exception: generated schema and matching fixture update are inseparable\\nWhy it cannot be split: separating these files would leave the generated schema and its required fixture inconsistent';
    assert.deepEqual(validatePullRequest(event(body, 250, 151)), []);
  });

  test('rejects malformed GitHub change-count metadata', () => {
    assert.match(validatePullRequest({ pull_request: { body: 'Primary roadmap step: 7', additions: '20', deletions: 1 } })[0], /metadata/);
  });
});
