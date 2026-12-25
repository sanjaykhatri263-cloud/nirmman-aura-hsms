import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateMasterKey } from '../src/crypto.js';
import { one, openDatabase } from '../src/db.js';

const seedScript = fileURLToPath(new URL('../scripts/seed.js', import.meta.url));

test('first-time seed does not embed or import a real committee roster', () => {
  // Static guard catches accidental reintroduction of the previously embedded personal names.
  const { readFileSync } = await import('node:fs');
  const seedSource = readFileSync(seedScript, 'utf8');
  assert.doesNotMatch(seedSource, /SOURCE_ROSTER|COMMITTEE_ROSTER_SOURCE_IMPORTED/);
  assert.doesNotMatch(seedSource, /INSERT INTO committee_roster/i);
  assert.doesNotMatch(seedSource, /श्री विवेक शिंदे|श्री जयचंद देसाई|श्री नागनाथ दिंडोरे/);
  assert.doesNotMatch(seedSource, /committeeRosterImported/);
});

test('demo first-time seed creates no committee roster rows or roster-import audit event', () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'clearblock-seed-privacy-'));
  const env = {
    ...process.env,
    HSMS_DATA_DIR: dataDir,
    HSMS_MASTER_KEY: generateMasterKey(),
    NOTIFY_PROVIDER: 'memory',
    NOTIFY_DRY_RUN: '1',
  };
  let db;
  try {
    const seeded = spawnSync(process.execPath, [
      '--disable-warning=ExperimentalWarning',
      seedScript,
      '--demo',
      '--chairman-name', 'Synthetic Seed Test',
      '--chairman-contact', 'seed-test@example.invalid',
    ], { env, encoding: 'utf8', timeout: 30000 });
    assert.equal(seeded.status, 0, `seed failed: ${seeded.stderr || seeded.error || 'unknown error'}`);

    db = openDatabase(join(dataDir, 'hsms.db'));
    assert.equal(one(db, 'SELECT COUNT(*) AS n FROM committee_roster').n, 0);
    assert.equal(one(db, "SELECT COUNT(*) AS n FROM audit_log WHERE action = 'COMMITTEE_ROSTER_SOURCE_IMPORTED'").n, 0);
    const seedEvent = one(db, "SELECT payload FROM audit_log WHERE action = 'SEED' ORDER BY seq DESC LIMIT 1");
    assert.ok(seedEvent, 'seed audit event should be present');
    const payload = JSON.parse(seedEvent.payload);
    assert.equal(payload.committeeRosterImported, undefined);
    assert.equal(payload.chairman, true);
  } finally {
    db?.close();
    rmSync(dataDir, { recursive: true, force: true });
  }
});
