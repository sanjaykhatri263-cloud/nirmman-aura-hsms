import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const seedSource = readFileSync(new URL('../scripts/seed.js', import.meta.url), 'utf8');

test('first-time seed does not embed or import a real committee roster', () => {
  assert.doesNotMatch(seedSource, /SOURCE_ROSTER|COMMITTEE_ROSTER_SOURCE_IMPORTED/);
  assert.doesNotMatch(seedSource, /INSERT INTO committee_roster/i);
  assert.doesNotMatch(seedSource, /श्री विवेक शिंदे|श्री जयचंद देसाई|श्री नागनाथ दिंडोरे/);
  assert.match(seedSource, /action: 'SEED'/);
  assert.doesNotMatch(seedSource, /committeeRosterImported/);
});
