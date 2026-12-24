import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { loadPrivateCommitteeRoster } from '../src/private-committee-roster.js';

test('loads validated roster records from outside the source repository', () => {
  const root = mkdtempSync(join(tmpdir(), 'private-roster-test-'));
  try {
    const repository = join(root, 'repository');
    const privateDir = join(root, 'private');
    mkdirSync(repository);
    mkdirSync(privateDir);
    const file = join(privateDir, 'committee-roster.json');
    const record = {
      person_name: 'Sample Person',
      office_role: 'SECRETARY',
      membership_kind: 'OFFICE_BEARER',
      source_reference: 'Private source document',
      note: 'Verify appointment details before relying on this record.',
    };
    writeFileSync(file, JSON.stringify([record]));
    assert.deepEqual(loadPrivateCommitteeRoster(file, repository), [record]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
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
  const root = mkdtempSync(join(tmpdir(), 'private-roster-test-'));
  try {
    const repository = join(root, 'repository');
    const privateDir = join(root, 'private');
    mkdirSync(repository);
    mkdirSync(privateDir);
    const file = join(privateDir, 'committee-roster.json');
    writeFileSync(file, JSON.stringify([{ person_name: 'Sample Person' }]));
    assert.throws(
      () => loadPrivateCommitteeRoster(file, repository),
      /needs a non-empty office_role/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('an omitted private roster path means no source roster is imported', () => {
  assert.deepEqual(loadPrivateCommitteeRoster('', process.cwd()), []);
});
