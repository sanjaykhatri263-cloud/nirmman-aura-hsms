import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { renderRegister, validateRegister } from '../scripts/generate-delivery-register.js';

const data = JSON.parse(readFileSync(new URL('../project/steps.yml', import.meta.url), 'utf8'));

describe('single-source delivery register', () => {
  test('contains ten delivery controls and all one hundred permanent roadmap IDs', () => {
    assert.deepEqual(validateRegister(data), []);
    assert.equal(data.delivery_system_head.items.length, 10);
    assert.equal(data.steps.length, 100);
    assert.deepEqual(data.steps.map(item => item.id), Array.from({ length: 100 }, (_, i) => i + 1));
  });

  test('rejects missing and duplicate permanent step IDs', () => {
    const missing = structuredClone(data);
    missing.steps.pop();
    assert.ok(validateRegister(missing).some(error => /100 permanent/.test(error)));
    const duplicate = structuredClone(data);
    duplicate.steps[1].id = duplicate.steps[0].id;
    assert.ok(validateRegister(duplicate).some(error => /unique and cover/.test(error)));
  });

  test('rejects invalid dependencies and unsupported planning labels', () => {
    const invalid = structuredClone(data);
    invalid.steps[0].dependencies = [101];
    assert.ok(validateRegister(invalid).some(error => /dependencies/.test(error)));
    const disposition = structuredClone(data);
    disposition.steps[0].disposition = 'done';
    assert.ok(validateRegister(disposition).some(error => /disposition/.test(error)));
  });

  test('never accepts authored completion status', () => {
    const invalid = structuredClone(data);
    invalid.steps[0].status = 'done';
    assert.ok(validateRegister(invalid).some(error => /Completion status/.test(error)));
  });

  test('renders deterministic planning output without claiming completion', () => {
    const output = renderRegister(data);
    assert.match(output, /Generated from project\/steps\.yml/);
    assert.match(output, /\| 100 \| H10 \|/);
    assert.match(output, /Planning classification is not completion status/);
    assert.doesNotMatch(output, /100 steps complete/i);
  });
});
