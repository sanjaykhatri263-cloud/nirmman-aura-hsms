import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createRestoreJournal,
  readRestoreJournal,
  transitionRestoreJournal,
  transitionRestoreComponent,
  validateRestoreJournal,
  writeRestoreJournal,
} from '../src/restore-journal.js';

const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);
const HASH_C = 'c'.repeat(64);
const HASH_D = 'd'.repeat(64);

function makeJournal(root) {
  return createRestoreJournal({
    transactionId: '1'.repeat(32),
    target: { dataDir: join(root, 'data'), configDir: join(root, 'config') },
    candidate: {
      backupSha256: HASH_A,
      databaseSha256: HASH_B,
      vaultInventorySha256: HASH_C,
      configInventorySha256: HASH_D,
    },
    components: [
      { name: 'database', target: join(root, 'data', 'hsms.db'), staged: join(root, 'data', '.hsms.db.candidate'), rollback: join(root, 'data', '.hsms.db.rollback'), priorExists: true, priorSha256: HASH_B, candidateExists: true, candidateSha256: HASH_A },
      { name: 'vault', target: join(root, 'data', 'vault'), staged: join(root, 'data', '.vault.candidate'), rollback: join(root, 'data', '.vault.rollback'), priorExists: false, priorSha256: null, candidateExists: true, candidateSha256: HASH_C },
      { name: 'config-society', target: join(root, 'config', 'society.json'), staged: join(root, 'config', '.society.json.candidate'), rollback: join(root, 'config', '.society.json.rollback'), priorExists: true, priorSha256: HASH_D, candidateExists: true, candidateSha256: HASH_A },
      { name: 'sqlite-wal', target: join(root, 'data', 'hsms.db-wal'), staged: join(root, 'data', '.hsms.db-wal.candidate'), rollback: join(root, 'data', '.hsms.db-wal.rollback'), priorExists: true, priorSha256: HASH_A, candidateExists: false, candidateSha256: null },
    ],
    now: new Date('2026-12-24T08:00:00.000Z'),
  });
}

test('restore journal validates required identity, absolute targets and candidate fingerprints', async () => {
  const root = await mkdtemp(join(tmpdir(), 'restore-journal-'));
  try {
    const journal = makeJournal(root);
    assert.equal(validateRestoreJournal(journal), journal);
    assert.throws(() => validateRestoreJournal({ ...journal, version: 99 }), /version/);
    assert.throws(() => validateRestoreJournal({ ...journal, phase: 'COMMITTED' }), /inconsistent with transaction phase/);
    assert.throws(() => validateRestoreJournal({ ...journal, passphrase: 'must-not-be-persisted' }), /unsupported fields/);
    assert.throws(() => validateRestoreJournal({ ...journal, components: [{ ...journal.components[0], staged: join(root, 'other', 'candidate') }] }), /distinct siblings/);
    assert.throws(() => validateRestoreJournal({ ...journal, components: [{ ...journal.components[0], priorSha256: null }] }), /fingerprints or state/);
    assert.throws(() => validateRestoreJournal({ ...journal, components: [{ ...journal.components[0], candidateSha256: null }] }), /fingerprints or state/);
    assert.throws(() => validateRestoreJournal({ ...journal, components: [{ ...journal.components[0], target: join(root, 'outside', 'hsms.db'), staged: join(root, 'outside', '.candidate'), rollback: join(root, 'outside', '.rollback') }] }), /outside the locked society directories/);
    assert.throws(() => validateRestoreJournal({ ...journal, transactionId: 'not-an-id' }), /transaction ID/);
    assert.throws(() => validateRestoreJournal({ ...journal, target: { dataDir: 'relative', configDir: '/tmp/config' } }), /absolute/);
    assert.throws(() => validateRestoreJournal({ ...journal, candidate: { ...journal.candidate, databaseSha256: 'bad' } }), /fingerprints/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('restore journal permits only forward commit or explicit rollback transitions', async () => {
  const root = await mkdtemp(join(tmpdir(), 'restore-journal-'));
  try {
    let journal = makeJournal(root);
    journal = transitionRestoreJournal(journal, 'PRESERVED', new Date('2026-12-24T08:01:00.000Z'));
    for (const component of journal.components) {
      journal = transitionRestoreComponent(journal, component.name, 'PRESERVED', new Date('2026-12-24T08:01:10.000Z'));
    }
    journal = transitionRestoreJournal(journal, 'INSTALLING', new Date('2026-12-24T08:01:20.000Z'));
    for (const component of journal.components) {
      journal = transitionRestoreComponent(journal, component.name, 'INSTALLED', new Date('2026-12-24T08:01:30.000Z'));
    }
    for (const phase of ['VERIFYING', 'COMMITTED', 'CLEANING', 'COMPLETE']) {
      journal = transitionRestoreJournal(journal, phase, new Date('2026-12-24T08:02:00.000Z'));
      assert.equal(journal.phase, phase);
    }
    assert.throws(() => transitionRestoreJournal(journal, 'ROLLING_BACK'), /Invalid restore journal transition/);
    assert.throws(() => transitionRestoreJournal(makeJournal(root), 'COMMITTED'), /Invalid restore journal transition/);

    let componentJournal = transitionRestoreJournal(makeJournal(root), 'PRESERVED', new Date('2026-12-24T08:01:00.000Z'));
    for (const component of componentJournal.components) {
      componentJournal = transitionRestoreComponent(componentJournal, component.name, 'PRESERVED', new Date('2026-12-24T08:01:10.000Z'));
    }
    componentJournal = transitionRestoreJournal(componentJournal, 'INSTALLING', new Date('2026-12-24T08:01:15.000Z'));
    componentJournal = transitionRestoreComponent(componentJournal, 'database', 'INSTALLED', new Date('2026-12-24T08:01:20.000Z'));
    componentJournal = transitionRestoreJournal(componentJournal, 'ROLLING_BACK', new Date('2026-12-24T08:01:25.000Z'));
    componentJournal = transitionRestoreComponent(componentJournal, 'database', 'RESTORED', new Date('2026-12-24T08:01:30.000Z'));
    assert.equal(componentJournal.components.find((item) => item.name === 'database').state, 'RESTORED');
    assert.throws(() => transitionRestoreJournal(componentJournal, 'ROLLED_BACK'), /Every restore component must be restored/);
    componentJournal = transitionRestoreComponent(componentJournal, 'vault', 'RESTORED', new Date('2026-12-24T08:01:40.000Z'));
    componentJournal = transitionRestoreComponent(componentJournal, 'config-society', 'RESTORED', new Date('2026-12-24T08:01:40.000Z'));
    componentJournal = transitionRestoreComponent(componentJournal, 'sqlite-wal', 'RESTORED', new Date('2026-12-24T08:01:40.000Z'));
    componentJournal = transitionRestoreJournal(componentJournal, 'ROLLED_BACK', new Date('2026-12-24T08:01:50.000Z'));
    assert.equal(componentJournal.phase, 'ROLLED_BACK');
    assert.throws(() => transitionRestoreComponent(componentJournal, 'vault', 'RESTORED'), /Invalid component transition/);

    let rollback = transitionRestoreJournal(makeJournal(root), 'ROLLING_BACK', new Date('2026-12-24T08:00:30.000Z'));
    for (const component of rollback.components) {
      rollback = transitionRestoreComponent(rollback, component.name, 'RESTORED', new Date('2026-12-24T08:00:40.000Z'));
    }
    rollback = transitionRestoreJournal(rollback, 'ROLLED_BACK', new Date('2026-12-24T08:01:00.000Z'));
    assert.equal(rollback.phase, 'ROLLED_BACK');
    assert.throws(() => transitionRestoreJournal(rollback, 'PREPARED'), /Invalid restore journal transition/);
    assert.throws(
      () => transitionRestoreJournal(makeJournal(root), 'PRESERVED', new Date('2026-12-23T08:00:00.000Z')),
      /time cannot move backwards/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('journal write is durable, private and round-trips validated state', async () => {
  const root = await mkdtemp(join(tmpdir(), 'restore-journal-'));
  try {
    const directory = join(root, 'transactions');
    await mkdir(directory, { mode: 0o700 });
    const path = join(directory, 'restore.json');
    const journal = makeJournal(root);
    await writeRestoreJournal(path, journal);
    const saved = await readRestoreJournal(path);
    assert.deepEqual(saved, journal);
    const stat = await (await import('node:fs/promises')).stat(path);
    assert.equal(stat.mode & 0o777, 0o600);
    const updated = transitionRestoreJournal(journal, 'ROLLING_BACK', new Date('2026-12-24T08:01:00.000Z'));
    await writeRestoreJournal(path, updated);
    assert.equal((await readRestoreJournal(path)).phase, 'ROLLING_BACK');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('journal reader rejects symlinks, malformed JSON and oversized files', async () => {
  const root = await mkdtemp(join(tmpdir(), 'restore-journal-'));
  try {
    const target = join(root, 'target.json');
    const link = join(root, 'link.json');
    await writeFile(target, '{}');
    await symlink(target, link);
    await assert.rejects(() => readRestoreJournal(link), /regular file/);

    const malformed = join(root, 'malformed.json');
    await writeFile(malformed, '{');
    await assert.rejects(() => readRestoreJournal(malformed), /unreadable or malformed/);

    const large = join(root, 'large.json');
    await writeFile(large, ' '.repeat(64 * 1024 + 1));
    await assert.rejects(() => readRestoreJournal(large), /size limit/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('journal writer refuses to replace a symbolic-link target', async () => {
  const root = await mkdtemp(join(tmpdir(), 'restore-journal-'));
  try {
    const target = join(root, 'target.json');
    const link = join(root, 'link.json');
    await writeFile(target, 'untouched');
    await symlink(target, link);
    await assert.rejects(() => writeRestoreJournal(link, makeJournal(root)), /regular file/);
    assert.equal(await readFile(target, 'utf8'), 'untouched');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('journal reader and writer reject a symlinked parent directory', async () => {
  const root = await mkdtemp(join(tmpdir(), 'restore-journal-'));
  try {
    const realDir = join(root, 'real');
    const linkDir = join(root, 'link-dir');
    await mkdir(realDir, { mode: 0o700 });
    await symlink(realDir, linkDir);
    const realPath = join(realDir, 'restore.json');
    const linkPath = join(linkDir, 'restore.json');
    const journal = makeJournal(root);
    await writeRestoreJournal(realPath, journal);
    await assert.rejects(() => readRestoreJournal(linkPath), /not a regular directory/);
    await assert.rejects(() => writeRestoreJournal(join(linkDir, 'new.json'), journal), /not a regular directory/);
    await assert.rejects(() => readFile(join(realDir, 'new.json')), { code: 'ENOENT' });
    assert.equal((await readRestoreJournal(realPath)).phase, 'PREPARED');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

