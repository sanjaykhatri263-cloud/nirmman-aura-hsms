import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertRestoreJournalPath, createRestoreJournal, readRestoreJournal, transitionRestoreJournal, transitionRestoreComponent, writeRestoreJournal } from '../src/restore-journal.js';
import { fingerprintRestorePath } from '../src/restore-engine.js';
import { executeRestoreTransaction, recoverRestoreTransaction } from '../src/restore-transaction.js';
import { acquireProcessLock } from '../src/process-lock.js';
import { cleanupRestoreComponent, installRestoreComponent, preserveRestoreComponent, rollbackRestoreComponent } from '../src/restore-engine.js';

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'restore-transaction-'));
  const data = join(root, 'data');
  const config = join(root, 'config');
  const journalDir = join(data, '.restore-transactions');
  await mkdir(data, { recursive: true });
  await mkdir(config, { recursive: true });
  const processLock = acquireProcessLock(data, config);
  await mkdir(journalDir, { recursive: true, mode: 0o700 });
  const specs = [
    { name: 'database', target: join(data, 'hsms.db'), staged: join(data, '.hsms.db.candidate'), rollback: join(data, '.hsms.db.rollback'), prior: 'old database', candidate: 'new database' },
    { name: 'society-config', target: join(config, 'society.json'), staged: join(config, '.society.json.candidate'), rollback: join(config, '.society.json.rollback'), prior: '{"name":"old"}', candidate: '{"name":"new"}' },
  ];
  for (const item of specs) {
    await writeFile(item.target, item.prior);
    await writeFile(item.staged, item.candidate);
  }
  const components = await Promise.all(specs.map(async (item) => ({
    name: item.name, target: item.target, staged: item.staged, rollback: item.rollback,
    priorExists: true, priorSha256: await fingerprintRestorePath(item.target),
    candidateExists: true, candidateSha256: await fingerprintRestorePath(item.staged),
  })));
  const journal = createRestoreJournal({
    transactionId: 'a'.repeat(32),
    target: { dataDir: data, configDir: config },
    candidate: {
      backupSha256: '1'.repeat(64),
      databaseSha256: components[0].candidateSha256,
      vaultInventorySha256: '2'.repeat(64),
      configInventorySha256: '3'.repeat(64),
    },
    components,
  });
  return { root, data, config, journalDir, journal, specs, processLock };
}

test('transaction runner durably journals each stage and completes after verification', async () => {
  const f = await fixture();
  const journalPath = join(f.journalDir, 'transaction.json');
  try {
    const result = await executeRestoreTransaction({
      journalPath, journal: f.journal, processLock: f.processLock,
      verifyCandidate: async ({ journal }) => {
        assert.equal(journal.phase, 'VERIFYING');
        assert.equal(await readFile(f.specs[0].target, 'utf8'), 'new database');
        assert.equal(await readFile(f.specs[1].target, 'utf8'), '{"name":"new"}');
      },
    });
    assert.equal(result.phase, 'COMPLETE');
    assert.equal((await readRestoreJournal(journalPath)).phase, 'COMPLETE');
    for (const item of f.specs) {
      await assert.rejects(() => readFile(item.rollback), { code: 'ENOENT' });
    }
  } finally {
    f.processLock.release();
    await rm(f.root, { recursive: true, force: true });
  }
});

test('verification failure rolls back all components and retains the failed transaction journal', async () => {
  const f = await fixture();
  const journalPath = join(f.journalDir, 'transaction.json');
  try {
    await assert.rejects(() => executeRestoreTransaction({
      journalPath, journal: f.journal, processLock: f.processLock,
      verifyCandidate: async () => { throw new Error('synthetic integrity failure'); },
    }), /synthetic integrity failure/);
    assert.equal((await readFile(f.specs[0].target, 'utf8')), 'old database');
    assert.equal((await readFile(f.specs[1].target, 'utf8')), '{"name":"old"}');
    assert.equal((await readRestoreJournal(journalPath)).phase, 'ROLLED_BACK');
  } finally {
    f.processLock.release();
    await rm(f.root, { recursive: true, force: true });
  }
});

test('startup recovery rolls back a crash after one component was preserved', async () => {
  const f = await fixture();
  const journalPath = join(f.journalDir, 'transaction.json');
  try {
    let journal = f.journal;
    await writeRestoreJournal(journalPath, journal);
    journal = transitionRestoreJournal(journal, 'PRESERVED');
    await writeRestoreJournal(journalPath, journal);
    const first = journal.components[0];
    await preserveRestoreComponent(first);
    // Simulate process death after the rename but before the component state is journaled.
    const result = await recoverRestoreTransaction({ journalPath, processLock: f.processLock });
    assert.equal(result.phase, 'ROLLED_BACK');
    assert.equal(await readFile(f.specs[0].target, 'utf8'), 'old database');
    assert.equal(await readFile(f.specs[1].target, 'utf8'), '{"name":"old"}');
  } finally {
    f.processLock.release();
    await rm(f.root, { recursive: true, force: true });
  }
});

test('startup recovery resumes committed cleanup without rolling back the candidate', async () => {
  const f = await fixture();
  const journalPath = join(f.journalDir, 'transaction.json');
  try {
    let journal = f.journal;
    await writeRestoreJournal(journalPath, journal);
    journal = transitionRestoreJournal(journal, 'PRESERVED');
    await writeRestoreJournal(journalPath, journal);
    for (const c of journal.components) {
      await preserveRestoreComponent(c);
      journal = transitionRestoreComponent(journal, c.name, 'PRESERVED');
      await writeRestoreJournal(journalPath, journal);
    }
    journal = transitionRestoreJournal(journal, 'INSTALLING');
    await writeRestoreJournal(journalPath, journal);
    for (const c of journal.components) {
      await installRestoreComponent(c);
      journal = transitionRestoreComponent(journal, c.name, 'INSTALLED');
      await writeRestoreJournal(journalPath, journal);
    }
    journal = transitionRestoreJournal(journal, 'VERIFYING');
    await writeRestoreJournal(journalPath, journal);
    journal = transitionRestoreJournal(journal, 'COMMITTED');
    await writeRestoreJournal(journalPath, journal);
    journal = transitionRestoreJournal(journal, 'CLEANING');
    await writeRestoreJournal(journalPath, journal);
    const result = await recoverRestoreTransaction({ journalPath, processLock: f.processLock });
    assert.equal(result.phase, 'COMPLETE');
    assert.equal(await readFile(f.specs[0].target, 'utf8'), 'new database');
    assert.equal(await readFile(f.specs[1].target, 'utf8'), '{"name":"new"}');
  } finally {
    f.processLock.release();
    await rm(f.root, { recursive: true, force: true });
  }
});


test('startup recovery rolls back a crash after install rename but before journal progress update', async () => {
  const f = await fixture();
  const journalPath = join(f.journalDir, 'transaction.json');
  try {
    let journal = f.journal;
    await writeRestoreJournal(journalPath, journal);
    journal = transitionRestoreJournal(journal, 'PRESERVED');
    await writeRestoreJournal(journalPath, journal);
    for (const component of journal.components) {
      await preserveRestoreComponent(component);
      journal = transitionRestoreComponent(journal, component.name, 'PRESERVED');
      await writeRestoreJournal(journalPath, journal);
    }
    journal = transitionRestoreJournal(journal, 'INSTALLING');
    await writeRestoreJournal(journalPath, journal);
    await installRestoreComponent(journal.components[0]);
    // Simulate process death after candidate rename and before INSTALLED is persisted.
    const result = await recoverRestoreTransaction({ journalPath, processLock: f.processLock });
    assert.equal(result.phase, 'ROLLED_BACK');
    assert.equal(await readFile(f.specs[0].target, 'utf8'), 'old database');
    assert.equal(await readFile(f.specs[1].target, 'utf8'), '{"name":"old"}');
  } finally {
    f.processLock.release();
    await rm(f.root, { recursive: true, force: true });
  }
});

test('transaction runner refuses to overwrite an existing recovery journal', async () => {
  const f = await fixture();
  const journalPath = join(f.journalDir, 'transaction.json');
  try {
    await writeRestoreJournal(journalPath, f.journal);
    await assert.rejects(() => executeRestoreTransaction({
      journalPath, journal: f.journal, processLock: f.processLock, verifyCandidate: async () => {},
    }), /refusing to overwrite recovery evidence/);
    assert.equal((await readRestoreJournal(journalPath)).phase, 'PREPARED');
  } finally {
    f.processLock.release();
    await rm(f.root, { recursive: true, force: true });
  }
});


test('startup recovery resumes rollback after filesystem restoration but before journal state update', async () => {
  const f = await fixture();
  const journalPath = join(f.journalDir, 'transaction.json');
  try {
    let journal = f.journal;
    await writeRestoreJournal(journalPath, journal);
    journal = transitionRestoreJournal(journal, 'PRESERVED');
    await writeRestoreJournal(journalPath, journal);
    for (const component of journal.components) {
      await preserveRestoreComponent(component);
      journal = transitionRestoreComponent(journal, component.name, 'PRESERVED');
      await writeRestoreJournal(journalPath, journal);
    }
    journal = transitionRestoreJournal(journal, 'INSTALLING');
    await writeRestoreJournal(journalPath, journal);
    for (const component of journal.components) {
      await installRestoreComponent(component);
      journal = transitionRestoreComponent(journal, component.name, 'INSTALLED');
      await writeRestoreJournal(journalPath, journal);
    }
    journal = transitionRestoreJournal(journal, 'VERIFYING');
    await writeRestoreJournal(journalPath, journal);
    journal = transitionRestoreJournal(journal, 'ROLLING_BACK');
    await writeRestoreJournal(journalPath, journal);

    const last = [...journal.components].reverse()[0];
    await rollbackRestoreComponent(last);
    // Simulate process death after prior bytes are restored but before RESTORED is journaled.
    const result = await recoverRestoreTransaction({ journalPath, processLock: f.processLock });
    assert.equal(result.phase, 'ROLLED_BACK');
    assert.equal(await readFile(f.specs[0].target, 'utf8'), 'old database');
    assert.equal(await readFile(f.specs[1].target, 'utf8'), '{"name":"old"}');
  } finally {
    f.processLock.release();
    await rm(f.root, { recursive: true, force: true });
  }
});

test('startup recovery resumes committed cleanup after one rollback copy was deleted', async () => {
  const f = await fixture();
  const journalPath = join(f.journalDir, 'transaction.json');
  try {
    let journal = f.journal;
    await writeRestoreJournal(journalPath, journal);
    journal = transitionRestoreJournal(journal, 'PRESERVED');
    await writeRestoreJournal(journalPath, journal);
    for (const component of journal.components) {
      await preserveRestoreComponent(component);
      journal = transitionRestoreComponent(journal, component.name, 'PRESERVED');
      await writeRestoreJournal(journalPath, journal);
    }
    journal = transitionRestoreJournal(journal, 'INSTALLING');
    await writeRestoreJournal(journalPath, journal);
    for (const component of journal.components) {
      await installRestoreComponent(component);
      journal = transitionRestoreComponent(journal, component.name, 'INSTALLED');
      await writeRestoreJournal(journalPath, journal);
    }
    journal = transitionRestoreJournal(journal, 'VERIFYING');
    await writeRestoreJournal(journalPath, journal);
    journal = transitionRestoreJournal(journal, 'COMMITTED');
    await writeRestoreJournal(journalPath, journal);
    journal = transitionRestoreJournal(journal, 'CLEANING');
    await writeRestoreJournal(journalPath, journal);

    await cleanupRestoreComponent(journal.components[0]);
    // Simulate process death after deletion and before any separate cleanup progress marker.
    const result = await recoverRestoreTransaction({ journalPath, processLock: f.processLock });
    assert.equal(result.phase, 'COMPLETE');
    assert.equal(await readFile(f.specs[0].target, 'utf8'), 'new database');
    assert.equal(await readFile(f.specs[1].target, 'utf8'), '{"name":"new"}');
  } finally {
    f.processLock.release();
    await rm(f.root, { recursive: true, force: true });
  }
});


test('restore execution and startup recovery refuse to run without the active society lock', async () => {
  const f = await fixture();
  const journalPath = join(f.journalDir, 'transaction.json');
  try {
    await assert.rejects(() => executeRestoreTransaction({
      journalPath, journal: f.journal,
      verifyCandidate: async () => {},
    }), /active society process lock is required/i);
    await writeRestoreJournal(journalPath, f.journal);
    await assert.rejects(() => recoverRestoreTransaction({ journalPath }), /active society process lock is required/i);
    assert.equal((await readRestoreJournal(journalPath)).phase, 'PREPARED');
    assert.equal(await readFile(f.specs[0].target, 'utf8'), 'old database');
  } finally {
    f.processLock.release();
    await rm(f.root, { recursive: true, force: true });
  }
});


test('PREPARED recovery preserves live data when prior and candidate fingerprints are identical', async () => {
  const f = await fixture();
  const journalPath = join(f.journalDir, 'transaction.json');
  try {
    await writeFile(f.specs[0].staged, 'old database');
    const sameHash = await fingerprintRestorePath(f.specs[0].staged);
    const components = f.journal.components.map((component) => component.name === 'database'
      ? { ...component, candidateSha256: sameHash }
      : component);
    const journal = createRestoreJournal({
      transactionId: 'b'.repeat(32),
      target: f.journal.target,
      candidate: {
        backupSha256: '4'.repeat(64),
        databaseSha256: sameHash,
        vaultInventorySha256: '5'.repeat(64),
        configInventorySha256: '6'.repeat(64),
      },
      components,
    });
    await writeRestoreJournal(journalPath, journal);
    const result = await recoverRestoreTransaction({ journalPath, processLock: f.processLock });
    assert.equal(result.phase, 'ROLLED_BACK');
    assert.equal(await readFile(f.specs[0].target, 'utf8'), 'old database');
    assert.equal(await readFile(f.specs[0].staged, 'utf8'), 'old database');
  } finally {
    f.processLock.release();
    await rm(f.root, { recursive: true, force: true });
  }
});


test('rollback refuses an unknown rollback copy before touching the live target', async () => {
  const f = await fixture();
  try {
    await writeFile(f.specs[0].rollback, 'unknown generation');
    await assert.rejects(
      () => rollbackRestoreComponent(f.journal.components[0]),
      /does not match the recorded prior generation/i,
    );
    assert.equal(await readFile(f.specs[0].target, 'utf8'), 'old database');
    assert.equal(await readFile(f.specs[0].rollback, 'utf8'), 'unknown generation');
  } finally {
    f.processLock.release();
    await rm(f.root, { recursive: true, force: true });
  }
});

test('journal path confinement accepts only private direct .restore-transactions .json paths', async () => {
  const f = await fixture();
  try {
    const valid = join(f.journalDir, 'tx-01_recovery.json');
    const confined = await assertRestoreJournalPath(valid, f.data);
    assert.equal(confined.journalPath, valid);
    assert.equal(confined.dirPath, f.journalDir);
    assert.equal(typeof confined.dev, 'number');
    assert.equal(typeof confined.ino, 'number');

    const badFilenames = [
      join(f.journalDir, '.hidden.json'),
      join(f.journalDir, 'transaction.txt'),
      join(f.journalDir, 'transaction.json.tmp'),
      join(f.journalDir, 'sub', 'transaction.json'),
    ];
    for (const bad of badFilenames) {
      await assert.rejects(() => executeRestoreTransaction({
        journalPath: bad, journal: f.journal, processLock: f.processLock, verifyCandidate: async () => {},
      }), /restore journal/i);
      await assert.rejects(() => recoverRestoreTransaction({
        journalPath: bad, processLock: f.processLock,
      }), /restore journal/i);
    }

    if (process.platform !== 'win32') {
      await chmod(f.journalDir, 0o755);
      await assert.rejects(() => executeRestoreTransaction({
        journalPath: valid, journal: f.journal, processLock: f.processLock, verifyCandidate: async () => {},
      }), /private/i);
      await assert.rejects(() => recoverRestoreTransaction({
        journalPath: valid, processLock: f.processLock,
      }), /private/i);
    }
  } finally {
    f.processLock.release();
    await rm(f.root, { recursive: true, force: true });
  }
});

test('transaction execution and recovery reject traversal and out-of-root journal paths', async () => {
  const f = await fixture();
  try {
    const outsidePath = join(f.root, 'outside.json');
    const configPath = join(f.config, 'transaction.json');
    const dataRootPath = join(f.data, 'transaction.json');
    const traversalFromJournalDir = `${f.journalDir}/../outside.json`;
    const dotSegmentPath = `${f.journalDir}/./transaction.json`;
    await writeRestoreJournal(outsidePath, f.journal);

    const rejected = [
      '../outside.json',
      traversalFromJournalDir,
      dotSegmentPath,
      outsidePath,
      configPath,
      dataRootPath,
    ];
    for (const badPath of rejected) {
      await assert.rejects(() => executeRestoreTransaction({
        journalPath: badPath, journal: f.journal, processLock: f.processLock, verifyCandidate: async () => {},
      }), /restore journal/i);
      await assert.rejects(() => recoverRestoreTransaction({
        journalPath: badPath, processLock: f.processLock,
      }), /restore journal/i);
    }
    assert.equal((await readRestoreJournal(outsidePath)).phase, 'PREPARED');
    await assert.rejects(() => readFile(configPath), { code: 'ENOENT' });
    await assert.rejects(() => readFile(dataRootPath), { code: 'ENOENT' });
    assert.equal(await readFile(f.specs[0].target, 'utf8'), 'old database');
  } finally {
    f.processLock.release();
    await rm(f.root, { recursive: true, force: true });
  }
});

test('transaction execution and recovery reject a symlinked .restore-transactions directory', async () => {
  const f = await fixture();
  try {
    const outsideDir = join(f.root, 'outside-journals');
    await mkdir(outsideDir, { mode: 0o700 });
    const outsideJournal = join(outsideDir, 'transaction.json');
    await writeRestoreJournal(outsideJournal, f.journal);
    await rm(f.journalDir, { recursive: true, force: true });
    await symlink(outsideDir, f.journalDir);

    const symlinkedPath = join(f.journalDir, 'transaction.json');
    const symlinkedNewPath = join(f.journalDir, 'created.json');
    await assert.rejects(() => executeRestoreTransaction({
      journalPath: symlinkedNewPath, journal: f.journal, processLock: f.processLock, verifyCandidate: async () => {},
    }), /symbolic link/i);
    await assert.rejects(() => recoverRestoreTransaction({
      journalPath: symlinkedPath, processLock: f.processLock,
    }), /symbolic link/i);
    await assert.rejects(() => readFile(join(outsideDir, 'created.json')), { code: 'ENOENT' });
    assert.equal((await readRestoreJournal(outsideJournal)).phase, 'PREPARED');
  } finally {
    f.processLock.release();
    await rm(f.root, { recursive: true, force: true });
  }
});

test('transaction execution fails closed if .restore-transactions is substituted mid-transaction', async () => {
  const f = await fixture();
  const journalPath = join(f.journalDir, 'transaction.json');
  const originalSavedDir = join(f.root, 'original-journal-dir');
  try {
    await assert.rejects(() => executeRestoreTransaction({
      journalPath,
      journal: f.journal,
      processLock: f.processLock,
      verifyCandidate: async () => {
        // Substitute the validated directory with a new private directory having a different inode.
        await rename(f.journalDir, originalSavedDir);
        await mkdir(f.journalDir, { mode: 0o700 });
      },
    }), /directory changed/i);
    // Neither COMMITTED nor ROLLING_BACK should be written into the substituted directory.
    await assert.rejects(() => readFile(join(f.journalDir, 'transaction.json')), { code: 'ENOENT' });
    assert.equal((await readRestoreJournal(join(originalSavedDir, 'transaction.json'))).phase, 'VERIFYING');
  } finally {
    f.processLock.release();
    await rm(f.root, { recursive: true, force: true });
  }
});

test('recovery refuses a missing .restore-transactions directory and a cross-society journal', async () => {
  const f = await fixture();
  const other = await fixture();
  try {
    const copiedJournalPath = join(f.journalDir, 'other.json');
    await writeRestoreJournal(copiedJournalPath, other.journal);
    await assert.rejects(() => recoverRestoreTransaction({
      journalPath: copiedJournalPath, processLock: f.processLock,
    }), /active society process lock is required/i);

    await rm(f.journalDir, { recursive: true, force: true });
    await assert.rejects(() => executeRestoreTransaction({
      journalPath: join(f.journalDir, 'transaction.json'),
      journal: f.journal,
      processLock: f.processLock,
      verifyCandidate: async () => {},
    }), /does not exist/i);
    await assert.rejects(() => recoverRestoreTransaction({
      journalPath: join(f.journalDir, 'transaction.json'),
      processLock: f.processLock,
    }), /does not exist/i);
  } finally {
    other.processLock.release();
    f.processLock.release();
    await rm(other.root, { recursive: true, force: true });
    await rm(f.root, { recursive: true, force: true });
  }
});

