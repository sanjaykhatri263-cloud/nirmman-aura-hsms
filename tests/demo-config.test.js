import test from 'node:test';
import assert from 'node:assert/strict';
import { assertPublicSafeSocietyConfig } from '../src/demo-config.js';

const safeSociety = {
  name: 'Sample Housing Society',
  address: 'Sample location, India',
  registration_no: '',
  gstin: '',
  pan: '',
  upi_id: '',
  email: '',
  phone: '',
};

test('accepts the public-safe synthetic society configuration', () => {
  assert.equal(assertPublicSafeSocietyConfig(safeSociety), true);
});

test('rejects a missing or malformed society configuration', () => {
  for (const value of [null, undefined, [], 'not-an-object']) {
    assert.throws(
      () => assertPublicSafeSocietyConfig(value),
      /valid society configuration object/,
    );
  }
});

test('rejects a non-synthetic society name', () => {
  assert.throws(
    () => assertPublicSafeSocietyConfig({ ...safeSociety, name: 'A real society' }),
    /synthetic society name/,
  );
});

test('rejects a non-synthetic society address', () => {
  assert.throws(
    () => assertPublicSafeSocietyConfig({ ...safeSociety, address: 'A real address' }),
    /synthetic sample address/,
  );
});

for (const field of ['registration_no', 'gstin', 'pan', 'upi_id', 'email', 'phone']) {
  test(`rejects a populated customer identity field: ${field}`, () => {
    assert.throws(
      () => assertPublicSafeSocietyConfig({ ...safeSociety, [field]: 'must-not-be-public' }),
      new RegExp(field),
    );
  });

  test(`rejects a missing customer identity field: ${field}`, () => {
    const incomplete = { ...safeSociety };
    delete incomplete[field];
    assert.throws(
      () => assertPublicSafeSocietyConfig(incomplete),
      new RegExp(`identity field ${field}`),
    );
  });

  test(`rejects a non-string customer identity field: ${field}`, () => {
    assert.throws(
      () => assertPublicSafeSocietyConfig({ ...safeSociety, [field]: null }),
      new RegExp(`identity field ${field}`),
    );
  });
}
