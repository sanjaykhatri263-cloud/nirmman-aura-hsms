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

  test('rejects duplicate dependencies and dependency cycles', () => {
    const duplicate = structuredClone(data);
    duplicate.steps[0].dependencies = [2, 2];
    assert.ok(validateRegister(duplicate).some(error => /duplicate IDs/.test(error)));

    const cycle = structuredClone(data);
    cycle.steps[0].dependencies = [2];
    cycle.steps[1].dependencies = [1];
    assert.ok(validateRegister(cycle).some(error => /cycles/.test(error)));
  });

  test('rejects missing policy objects and malformed policy fields', () => {
    const missing = structuredClone(data);
    delete missing.pilot_policy;
    assert.ok(validateRegister(missing).some(error => /Pilot policy must be an object/.test(error)));

    const malformed = structuredClone(data);
    malformed.status_policy.verified_done_requires = 'not-an-array';
    assert.ok(validateRegister(malformed).some(error => /Status policy requires/.test(error)));
  });

  test('rejects null entries and non-string required fields without throwing', () => {
    const nullControl = structuredClone(data);
    nullControl.delivery_system_head.items[0] = null;
    assert.doesNotThrow(() => validateRegister(nullControl));
    assert.ok(validateRegister(nullControl).some(error => /H0 control must be an object/.test(error)));

    const nullStep = structuredClone(data);
    nullStep.steps[0] = null;
    assert.doesNotThrow(() => validateRegister(nullStep));
    assert.ok(validateRegister(nullStep).some(error => /roadmap step must be an object/.test(error)));

    const wrongType = structuredClone(data);
    wrongType.steps[0].title = 123;
    assert.ok(validateRegister(wrongType).some(error => /non-empty text fields/.test(error)));
  });

  test('never accepts authored completion status', () => {
    const invalid = structuredClone(data);
    invalid.steps[0].status = 'done';
    assert.ok(validateRegister(invalid).some(error => /Completion status/.test(error)));
  });

  test('renders deterministic planning output without claiming completion', () => {
    const first = renderRegister(data);
    const second = renderRegister(data);
    assert.equal(first, second);
    assert.match(first, /Generated from project\\/steps\\.yml/);
    assert.match(first, /\\| 100 \\| H10 \\|/);
    assert.match(first, /Planning classification is not completion status/);
    assert.doesNotMatch(first, /100 steps complete/i);
  });
});
