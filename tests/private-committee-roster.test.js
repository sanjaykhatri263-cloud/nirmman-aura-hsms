import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { loadPrivateCommitteeRoster } from '../src/private-committee-roster.js';

const validRecord = {
  person_name: 'Sample Person',
  office_role: 'SECRETARY',
  membership_kind: 'OFFICE_BEARER',
  source_reference: 'Private source document',
  note: 'Verify appointment details before relying on this record.',
};

function withRoster(records, callback) {
  const root = mkdtempSync(join(tmpdir(), 'private-roster-test-'));
  try {
    const repository = join(root, 'repository');
    const privateDir = join(root, 'private');
    mkdirSync(repository);
    mkdirSync(privateDir);
    const file = join(privateDir, 'committee-roster.json');
    writeFileSync(file, JSON.stringify(records));
    return callback(file, repository);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('loads validated roster records from outside the source repository', () => {
  withRoster([validRecord], (file, repository) => {
    assert.deepEqual(loadPrivateCommitteeRoster(file, repository), [validRecord]);
  });
});

test('does not load a roster stored inside the source repository', () => {
  const root = mkdtempSync(join(tmpdir(), 'private-roster-test-'));
  try {
    const repository = join(root, 'repository');
    mkdirSync(repository);
    const file = join(repository, 'committee-roster.json');
    writeFileSync(file, '[]');
    assert.throws(
      () => loadPrivateCommitteeRoster(file, repository),
      /inside the source repository/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('rejects malformed private roster records', () => {
  withRoster([{ person_name: 'Sample Person' }], (file, repository) => {
    assert.throws(
      () => loadPrivateCommitteeRoster(file, repository),
      /unsupported office_role/,
    );
  });
});

test('rejects office roles and membership kinds outside the database enums', () => {
  for (const [field, value, expected] of [
    ['office_role', 'ADMIN', /unsupported office_role/],
    ['membership_kind', 'GUEST', /unsupported membership_kind/],
  ]) {
    withRoster([{ ...validRecord, [field]: value }], (file, repository) => {
      assert.throws(() => loadPrivateCommitteeRoster(file, repository), expected);
    });
  }
});

test('rejects values outside database length constraints', () => {
  const invalidRecords = [
    [{ ...validRecord, person_name: 'A' }, /person_name between 2 and 120/],
    [{ ...validRecord, person_name: 'P'.repeat(121) }, /person_name between 2 and 120/],
    [{ ...validRecord, source_reference: 'abc' }, /source_reference of at least 4/],
    [{ ...validRecord, note: 'short' }, /note of at least 8/],
  ];
  for (const [record, expected] of invalidRecords) {
    withRoster([record], (file, repository) => {
      assert.throws(() => loadPrivateCommitteeRoster(file, repository), expected);
    });
  }
});

test('an omitted private roster path means no source roster is imported', () => {
  assert.deepEqual(loadPrivateCommitteeRoster('', process.cwd()), []);
});
