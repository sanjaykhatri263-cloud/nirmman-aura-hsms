import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRestoreJournal, readRestoreJournal, transitionRestoreJournal, transitionRestoreComponent, writeRestoreJournal } from '../src/restore-journal.js';
import { fingerprintRestorePath } from '../src/restore-engine.js';
import { executeRestoreTransaction, recoverRestoreTransaction } from '../src/restore-transaction.js';

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'restore-transaction-'));
  const data = join(root, 'data');
  const config = join(root, 'config');
  const journalDir = join(data, '.restore-transactions');
  await mkdir(data, { recursive: true });
  await mkdir(config, { recursive: true });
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
  return { root, data, config, journalDir, journal, specs };
}

test('transaction runner durably journals each stage and completes after verification', async () => {
  const f = await fixture();
  const journalPath = join(f.journalDir, 'transaction.json');
  try {
    const result = await executeRestoreTransaction({
      journalPath, journal: f.journal,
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
    await rm(f.root, { recursive: true, force: true });
  }
});

test('verification failure rolls back all components and retains the failed transaction journal', async () => {
  const f = await fixture();
  const journalPath = join(f.journalDir, 'transaction.json');
  try {
    await assert.rejects(() => executeRestoreTransaction({
      journalPath, journal: f.journal,
      verifyCandidate: async () => { throw new Error('synthetic integrity failure'); },
    }), /synthetic integrity failure/);
    assert.equal((await readFile(f.specs[0].target, 'utf8')), 'old database');
    assert.equal((await readFile(f.specs[1].target, 'utf8')), '{"name":"old"}');
    assert.equal((await readRestoreJournal(journalPath)).phase, 'ROLLED_BACK');
  } finally {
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
    const { preserveRestoreComponent } = await import('../src/restore-engine.js');
    await preserveRestoreComponent(first);
    journal = transitionRestoreComponent(journal, first.name, 'PRESERVED');
    await writeRestoreJournal(journalPath, journal);
    const result = await recoverRestoreTransaction({ journalPath });
    assert.equal(result.phase, 'ROLLED_BACK');
    assert.equal(await readFile(f.specs[0].target, 'utf8'), 'old database');
    assert.equal(await readFile(f.specs[1].target, 'utf8'), '{"name":"old"}');
  } finally {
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
      const { preserveRestoreComponent } = await import('../src/restore-engine.js');
      await preserveRestoreComponent(c);
      journal = transitionRestoreComponent(journal, c.name, 'PRESERVED');
      await writeRestoreJournal(journalPath, journal);
    }
    journal = transitionRestoreJournal(journal, 'INSTALLING');
    await writeRestoreJournal(journalPath, journal);
    for (const c of journal.components) {
      const { installRestoreComponent } = await import('../src/restore-engine.js');
      const { installRestoreComponent: install } = await import('../src/restore-engine.js');
      await install(c);
      journal = transitionRestoreComponent(journal, c.name, 'INSTALLED');
      await writeRestoreJournal(journalPath, journal);
    }
    journal = transitionRestoreJournal(journal, 'VERIFYING');
    await writeRestoreJournal(journalPath, journal);
    journal = transitionRestoreJournal(journal, 'COMMITTED');
    await writeRestoreJournal(journalPath, journal);
    journal = transitionRestoreJournal(journal, 'CLEANING');
    await writeRestoreJournal(journalPath, journal);
    const result = await recoverRestoreTransaction({ journalPath });
    assert.equal(result.phase, 'COMPLETE');
    assert.equal(await readFile(f.specs[0].target, 'utf8'), 'new database');
    assert.equal(await readFile(f.specs[1].target, 'utf8'), '{"name":"new"}');
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});
