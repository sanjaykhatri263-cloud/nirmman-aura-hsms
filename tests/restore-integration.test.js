import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createCipheriv, randomBytes, scryptSync } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, renameSync, symlinkSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { appendAudit, verifyAuditChain } from '../src/audit.js';
import { createBackup, FORMAT_MAGIC, restoreBackup } from '../src/backup.js';
import { encryptBuffer, keyFingerprint, sha256Hex } from '../src/crypto.js';
import { acquireProcessLock } from '../src/process-lock.js';
import { fingerprintRestorePath } from '../src/restore-engine.js';
import {
  createRestoreJournal,
  readRestoreJournal,
  RESTORE_JOURNAL_DIRNAME,
  transitionRestoreJournal,
  writeRestoreJournal,
} from '../src/restore-journal.js';
import { recoverPendingRestoreTransactions } from '../src/restore-transaction.js';
import { tarEnd, tarEntry } from '../src/tar.js';
import { makeTempDir, openTestDb, seedSociety } from './helpers.js';

const PASS = 'correct horse battery staple';
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const SERVER_PATH = fileURLToPath(new URL('../src/server.js', import.meta.url));
const RESTORE_CLI_PATH = fileURLToPath(new URL('../scripts/restore.js', import.meta.url));

function sealArchive(entries, passphrase) {
  const tar = Buffer.concat([
    ...entries.map((e) => tarEntry(e.path, e.data, 1_700_000_000)),
    tarEnd(),
  ]);
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = scryptSync(passphrase, salt, 32, SCRYPT);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(gzipSync(tar)), cipher.final()]);
  return Buffer.concat([FORMAT_MAGIC, salt, iv, cipher.getAuthTag(), ciphertext]);
}

async function createSocietyFixture(label = 'old') {
  const root = await makeTempDir();
  const dataDir = join(root, 'data');
  // Intentionally place configDir outside dataDir to avoid same-directory/fs assumptions.
  const configDir = join(root, 'separate-config');
  const backupDir = join(root, 'backups');
  const vaultDir = join(dataDir, 'vault');
  await mkdir(vaultDir, { recursive: true });
  await mkdir(configDir, { recursive: true });
  await mkdir(backupDir, { recursive: true });

  const dbPath = join(dataDir, 'hsms.db');
  const db = openTestDb(dataDir);
  seedSociety(db);
  const masterKey = randomBytes(32);
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('key_fingerprint', keyFingerprint(masterKey));
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('generation', label);
  appendAudit(db, { actorId: 1, action: 'GEN', entity: 'meta', entityId: label, payload: { label } });
  const auditHead = verifyAuditChain(db).head;
  const vaultBytes = encryptBuffer(masterKey, Buffer.from(`vault payload for ${label}`));
  await writeFile(join(vaultDir, `${label}.bin`), vaultBytes, { mode: 0o600 });
  const societyJson = JSON.stringify({ name: `Society ${label}` });
  const rulesJson = JSON.stringify({ dueDay: label === 'old' ? 10 : 15 });
  await writeFile(join(configDir, 'society.json'), societyJson, { mode: 0o600 });
  await writeFile(join(configDir, 'rules.json'), rulesJson, { mode: 0o600 });
  await writeFile(join(configDir, 'unrelated.json'), '{"keep":true}', { mode: 0o600 });
  return {
    root,
    dataDir,
    configDir,
    backupDir,
    vaultDir,
    dbPath,
    db,
    masterKey,
    auditHead,
    vaultBytes,
    societyJson,
    rulesJson,
  };
}

async function snapshotLive(f) {
  const db = new DatabaseSync(f.dbPath, { readOnly: true });
  try {
    const generation = db.prepare('SELECT value FROM meta WHERE key = ?').get('generation')?.value ?? null;
    const audit = verifyAuditChain(db);
    return {
      generation,
      audit,
      dbBytes: await readFile(f.dbPath),
      walBytes: existsSync(`${f.dbPath}-wal`) ? await readFile(`${f.dbPath}-wal`) : null,
      shmBytes: existsSync(`${f.dbPath}-shm`) ? await readFile(`${f.dbPath}-shm`) : null,
      vaultFiles: existsSync(f.vaultDir) ? (await readdir(f.vaultDir)).sort() : [],
      societyJson: existsSync(join(f.configDir, 'society.json')) ? await readFile(join(f.configDir, 'society.json'), 'utf8') : null,
      rulesJson: existsSync(join(f.configDir, 'rules.json')) ? await readFile(join(f.configDir, 'rules.json'), 'utf8') : null,
      unrelatedJson: existsSync(join(f.configDir, 'unrelated.json')) ? await readFile(join(f.configDir, 'unrelated.json'), 'utf8') : null,
    };
  } finally {
    db.close();
  }
}

async function buildTwoGenerationFixtures() {
  const target = await createSocietyFixture('old');
  const candidateSrc = await createSocietyFixture('new');
  // Match master keys so the candidate backup passes master-key preflight against target's key.
  candidateSrc.db.prepare('UPDATE meta SET value = ? WHERE key = ?').run(keyFingerprint(target.masterKey), 'key_fingerprint');
  const newVaultBytes = encryptBuffer(target.masterKey, Buffer.from('vault payload for new'));
  await writeFile(join(candidateSrc.vaultDir, 'new.bin'), newVaultBytes, { mode: 0o600 });
  const backup = await createBackup({
    db: candidateSrc.db,
    vaultDir: candidateSrc.vaultDir,
    configDir: candidateSrc.configDir,
    backupDir: candidateSrc.backupDir,
    passphrase: PASS,
    reason: 'milestone',
    auditHead: verifyAuditChain(candidateSrc.db).head,
  });
  candidateSrc.db.close();
  target.db.close();

  // Add synthetic stale WAL/SHM sidecars on the live society to test explicit sidecar removal/rollback.
  await writeFile(`${target.dbPath}-wal`, Buffer.from('stale-live-wal-bytes'));
  await writeFile(`${target.dbPath}-shm`, Buffer.from('stale-live-shm-bytes'));
  const prior = await snapshotLive(target);
  return { target, candidateSrc, backup, prior, newVaultBytes };
}

async function cleanupFixtures(target, candidateSrc) {
  await rm(target.root, { recursive: true, force: true });
  if (candidateSrc) await rm(candidateSrc.root, { recursive: true, force: true });
}

test('integrated restore atomically replaces db, removes stale WAL/SHM, replaces vault and config siblings, and preserves unrelated config', async () => {
  const { target, candidateSrc, backup, newVaultBytes } = await buildTwoGenerationFixtures();
  const lock = acquireProcessLock(target.dataDir, target.configDir);
  try {
    const res = await restoreBackup({
      file: backup.file,
      passphrase: PASS,
      masterKey: target.masterKey,
      dataDir: target.dataDir,
      vaultDir: target.vaultDir,
      dbPath: target.dbPath,
      configDir: target.configDir,
      safetyBackupDir: target.backupDir,
      processLock: lock,
    });
    assert.equal(res.phase, 'COMPLETE');
    assert.ok(res.preRestoreBackup && existsSync(res.preRestoreBackup));
    assert.equal((await readRestoreJournal(res.journalPath)).phase, 'COMPLETE');

    const after = await snapshotLive(target);
    assert.equal(after.generation, 'new');
    assert.equal(after.audit.ok, true);
    assert.equal(after.audit.head, backup.manifest.auditHead);
    assert.equal(after.walBytes, null, 'stale WAL must be removed');
    assert.equal(after.shmBytes, null, 'stale SHM must be removed');
    assert.deepEqual(after.vaultFiles, ['new.bin']);
    assert.deepEqual(await readFile(join(target.vaultDir, 'new.bin')), newVaultBytes);
    assert.equal(JSON.parse(after.societyJson).name, 'Society new');
    assert.equal(JSON.parse(after.rulesJson).dueDay, 15);
    assert.equal(after.unrelatedJson, '{"keep":true}', 'unrelated config file must be preserved');

    if (process.platform !== 'win32') {
      assert.equal((await stat(target.dbPath)).mode & 0o777, 0o600);
      assert.equal((await stat(join(target.configDir, 'society.json'))).mode & 0o777, 0o600);
      assert.equal((await stat(join(target.dataDir, RESTORE_JOURNAL_DIRNAME))).mode & 0o777, 0o700);
    }

    const leftovers = [
      ...(await readdir(target.dataDir)),
      ...(await readdir(target.configDir)),
    ].filter((name) => name.includes('.candidate') || name.includes('.rollback'));
    assert.deepEqual(leftovers, []);
  } finally {
    lock.release();
    await cleanupFixtures(target, candidateSrc);
  }
});

test('staging failure cleans only candidate files, creates no journal, and leaves live state untouched', async () => {
  const { target, candidateSrc, backup, prior } = await buildTwoGenerationFixtures();
  const lock = acquireProcessLock(target.dataDir, target.configDir);
  try {
    await assert.rejects(
      () => restoreBackup({
        file: backup.file,
        passphrase: PASS,
        masterKey: target.masterKey,
        dataDir: target.dataDir,
        vaultDir: target.vaultDir,
        dbPath: target.dbPath,
        configDir: target.configDir,
        processLock: lock,
        onStep: async (step) => {
          if (step === 'after-stage') throw new Error('injected staging failure');
        },
      }),
      /injected staging failure/,
    );
    assert.equal(existsSync(join(target.dataDir, RESTORE_JOURNAL_DIRNAME)), false);
    const dataLeftovers = (await readdir(target.dataDir)).filter((n) => n.startsWith('.restore-'));
    const cfgLeftovers = (await readdir(target.configDir)).filter((n) => n.startsWith('.restore-'));
    assert.deepEqual(dataLeftovers, []);
    assert.deepEqual(cfgLeftovers, []);

    const after = await snapshotLive(target);
    assert.equal(after.generation, 'old');
    assert.deepEqual(after.dbBytes, prior.dbBytes);
    assert.deepEqual(after.walBytes, prior.walBytes);
    assert.deepEqual(after.shmBytes, prior.shmBytes);
    assert.deepEqual(after.vaultFiles, prior.vaultFiles);
    assert.equal(after.societyJson, prior.societyJson);
    assert.equal(after.unrelatedJson, prior.unrelatedJson);
  } finally {
    lock.release();
    await cleanupFixtures(target, candidateSrc);
  }
});

test('post-rename journal failure preserves every referenced candidate and recovery rolls back safely', async () => {
  const { target, candidateSrc, backup, prior } = await buildTwoGenerationFixtures();
  const lock = acquireProcessLock(target.dataDir, target.configDir);
  let journalPath = null;
  const stagedPaths = [];
  try {
    await assert.rejects(
      () => restoreBackup({
        file: backup.file,
        passphrase: PASS,
        masterKey: target.masterKey,
        dataDir: target.dataDir,
        vaultDir: target.vaultDir,
        dbPath: target.dbPath,
        configDir: target.configDir,
        processLock: lock,
        onStep: async (step, details) => {
          if (step === 'after-stage') stagedPaths.push(...details.stagedPaths);
          if (step === 'after-journal-rename') {
            journalPath = join(target.dataDir, RESTORE_JOURNAL_DIRNAME, `${details.transactionId}.json`);
            throw new Error('injected failure after final journal rename');
          }
        },
      }),
      /injected failure after final journal rename/,
    );

    assert.ok(journalPath, 'the final journal path must have been captured');
    const installed = await readRestoreJournal(journalPath);
    assert.equal(installed.phase, 'PREPARED');
    assert.ok(stagedPaths.length > 0);
    for (const path of stagedPaths) {
      assert.equal(existsSync(path), true, `staged candidate must be preserved: ${path}`);
    }
    for (const component of installed.components.filter((item) => item.candidateExists)) {
      assert.equal(
        await fingerprintRestorePath(component.staged),
        component.candidateSha256,
        `journal candidate must remain intact: ${component.name}`,
      );
    }

    const recovered = await recoverPendingRestoreTransactions({ processLock: lock });
    assert.equal(recovered.recovered, true);
    assert.equal(recovered.phase, 'ROLLED_BACK');
    assert.equal((await readRestoreJournal(journalPath)).phase, 'ROLLED_BACK');

    const after = await snapshotLive(target);
    assert.equal(after.generation, 'old');
    assert.equal(after.audit.ok, true);
    assert.equal(after.audit.head, prior.audit.head);
    assert.deepEqual(after.dbBytes, prior.dbBytes);
    assert.deepEqual(after.walBytes, prior.walBytes);
    assert.deepEqual(after.shmBytes, prior.shmBytes);
    assert.deepEqual(after.vaultFiles, prior.vaultFiles);
    assert.equal(after.societyJson, prior.societyJson);
    assert.equal(after.rulesJson, prior.rulesJson);
    assert.equal(after.unrelatedJson, prior.unrelatedJson);
  } finally {
    lock.release();
    await cleanupFixtures(target, candidateSrc);
  }
});

for (const faultStep of [
  'after-preserve-fs:database',
  'after-install-fs:database',
  'after-install-fs:vault',
  'after-preserve-fs:config-1-rules',
  'after-preserve-fs:config-2-society',
  'after-install-fs:config-1-rules',
  // The first config file is already installed when this later component fails.
  'after-install-fs:config-2-society',
  'before-commit-save',
]) {
  test(`pre-commit fault at ${faultStep} rolls back db, WAL/SHM, vault, and config cleanly`, async () => {
    const { target, candidateSrc, backup, prior } = await buildTwoGenerationFixtures();
    const lock = acquireProcessLock(target.dataDir, target.configDir);
    try {
      await assert.rejects(
        () => restoreBackup({
          file: backup.file,
          passphrase: PASS,
          masterKey: target.masterKey,
          dataDir: target.dataDir,
          vaultDir: target.vaultDir,
          dbPath: target.dbPath,
          configDir: target.configDir,
          processLock: lock,
          onStep: async (step) => {
            if (step === faultStep) throw new Error(`injected fault at ${step}`);
          },
        }),
        new RegExp(`injected fault at ${faultStep}`),
      );
      const after = await snapshotLive(target);
      assert.equal(after.generation, 'old');
      assert.equal(after.audit.ok, true);
      assert.equal(after.audit.head, prior.audit.head);
      assert.deepEqual(after.dbBytes, prior.dbBytes);
      assert.deepEqual(after.walBytes, prior.walBytes);
      assert.deepEqual(after.shmBytes, prior.shmBytes);
      assert.deepEqual(after.vaultFiles, ['old.bin']);
      assert.deepEqual(await readFile(join(target.vaultDir, 'old.bin')), target.vaultBytes);
      assert.equal(after.societyJson, prior.societyJson);
      assert.equal(after.rulesJson, prior.rulesJson);
      assert.equal(after.unrelatedJson, '{"keep":true}');

      // Repeated recovery is idempotent and leaves terminal ROLLED_BACK evidence intact.
      const second = await recoverPendingRestoreTransactions({ processLock: lock });
      assert.equal(second.recovered, false);
      assert.equal(second.active, false);
    } finally {
      lock.release();
      await cleanupFixtures(target, candidateSrc);
    }
  });
}

test('candidate verification failures (auditHead mismatch, broken audit chain, invalid config JSON) trigger rollback', async () => {
  const cases = [
    { name: 'auditHead mismatch', mode: 'auditHead', pattern: /auditHead/i },
    { name: 'broken audit chain', mode: 'brokenAudit', pattern: /audit chain verification failed/i },
    { name: 'invalid config JSON', mode: 'badConfig', pattern: /not valid JSON/i },
  ];

  for (const tc of cases) {
    const { target, candidateSrc, prior } = await buildTwoGenerationFixtures();
    const lock = acquireProcessLock(target.dataDir, target.configDir);
    try {
      const craftedDir = await makeTempDir();
      const craftedDb = openTestDb(craftedDir);
      seedSociety(craftedDb);
      craftedDb.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('key_fingerprint', keyFingerprint(target.masterKey));
      craftedDb.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('generation', 'crafted');
      appendAudit(craftedDb, { actorId: 1, action: 'GEN', entity: 'meta', entityId: 'crafted', payload: { ok: true } });
      const validHead = verifyAuditChain(craftedDb).head;
      if (tc.mode === 'brokenAudit') {
        craftedDb.prepare('UPDATE audit_log SET payload = ? WHERE seq = 1').run('{"tampered":true}');
      }
      craftedDb.close();

      const dbBytes = await readFile(join(craftedDir, 'hsms.db'));
      const vaultBytes = encryptBuffer(target.masterKey, Buffer.from('crafted vault'));
      const societyBytes = Buffer.from(tc.mode === 'badConfig' ? '{not-json' : '{"name":"Crafted"}');
      const fileEntries = [
        { path: 'db/hsms.db', data: dbBytes },
        { path: 'vault/crafted.bin', data: vaultBytes },
        { path: 'config/society.json', data: societyBytes },
      ];
      const manifest = {
        format: 'hsms-backup',
        formatVersion: 1,
        appVersion: '1.0.0',
        schemaVersion: 47,
        createdAt: new Date().toISOString(),
        reason: tc.mode,
        auditHead: tc.mode === 'auditHead' ? 'f'.repeat(64) : validHead,
        entries: fileEntries.map((e) => ({ path: e.path, size: e.data.length, sha256: sha256Hex(e.data) })),
      };
      const archivePath = join(craftedDir, 'crafted.hsmsbak');
      await writeFile(archivePath, sealArchive([...fileEntries, { path: 'manifest.json', data: Buffer.from(JSON.stringify(manifest)) }], PASS));

      await assert.rejects(
        () => restoreBackup({
          file: archivePath,
          passphrase: PASS,
          masterKey: target.masterKey,
          dataDir: target.dataDir,
          vaultDir: target.vaultDir,
          dbPath: target.dbPath,
          configDir: target.configDir,
          processLock: lock,
        }),
        tc.pattern,
        tc.name,
      );

      const after = await snapshotLive(target);
      assert.equal(after.generation, 'old', `${tc.name}: generation must roll back`);
      assert.equal(after.audit.ok, true, `${tc.name}: original audit chain intact`);
      assert.equal(after.audit.head, prior.audit.head);
      assert.deepEqual(after.dbBytes, prior.dbBytes);
      assert.deepEqual(after.walBytes, prior.walBytes);
      assert.deepEqual(after.shmBytes, prior.shmBytes);
      assert.deepEqual(after.vaultFiles, ['old.bin']);
      assert.equal(after.societyJson, prior.societyJson);
      await rm(craftedDir, { recursive: true, force: true });
    } finally {
      lock.release();
      await cleanupFixtures(target, candidateSrc);
    }
  }
});

for (const faultStep of ['after-commit-save', 'after-cleanup:database']) {
  test(`post-commit interruption at ${faultStep} preserves the candidate and recovery completes cleanup without rollback`, async () => {
    const { target, candidateSrc, backup, newVaultBytes } = await buildTwoGenerationFixtures();
    const lock = acquireProcessLock(target.dataDir, target.configDir);
    try {
      await assert.rejects(
        () => restoreBackup({
          file: backup.file,
          passphrase: PASS,
          masterKey: target.masterKey,
          dataDir: target.dataDir,
          vaultDir: target.vaultDir,
          dbPath: target.dbPath,
          configDir: target.configDir,
          processLock: lock,
          onStep: async (step) => {
            if (step === faultStep) throw new Error(`simulated post-commit crash at ${step}`);
          },
        }),
        /committed but cleanup needs recovery/i,
      );

      // Simulate restart: discover and resume pending committed transaction.
      const recovered = await recoverPendingRestoreTransactions({ processLock: lock });
      assert.equal(recovered.recovered, true);
      assert.equal(recovered.phase, 'COMPLETE');

      const after = await snapshotLive(target);
      assert.equal(after.generation, 'new');
      assert.equal(after.audit.ok, true);
      assert.equal(after.audit.head, backup.manifest.auditHead);
      assert.equal(after.walBytes, null);
      assert.equal(after.shmBytes, null);
      assert.deepEqual(after.vaultFiles, ['new.bin']);
      assert.deepEqual(await readFile(join(target.vaultDir, 'new.bin')), newVaultBytes);
      assert.equal(JSON.parse(after.societyJson).name, 'Society new');
      assert.equal(after.unrelatedJson, '{"keep":true}');

      // Calling recovery again is a safe no-op.
      const repeat = await recoverPendingRestoreTransactions({ processLock: lock });
      assert.equal(repeat.recovered, false);
      assert.equal(repeat.phase, null);
    } finally {
      lock.release();
      await cleanupFixtures(target, candidateSrc);
    }
  });
}

test('server startup recovers an interrupted pre-commit restore before reading mutable config', async () => {
  const { target, candidateSrc, backup, prior } = await buildTwoGenerationFixtures();
  // Create a crashed mid-install state with an unreadable live society.json, then start src/server.js.
  const txId = 'c'.repeat(32);
  const journalDir = join(target.dataDir, RESTORE_JOURNAL_DIRNAME);
  await mkdir(journalDir, { recursive: true, mode: 0o700 });
  const journalPath = join(journalDir, `${txId}.json`);
  const dbRollback = join(target.dataDir, `.restore-c-hsms.db.rollback`);
  const dbStaged = join(target.dataDir, `.restore-c-hsms.db.candidate`);
  const cfgRollback = join(target.configDir, `.restore-c-society.json.rollback`);
  const cfgStaged = join(target.configDir, `.restore-c-society.json.candidate`);
  const priorDbHash = await fingerprintRestorePath(target.dbPath);
  const priorCfgHash = await fingerprintRestorePath(join(target.configDir, 'society.json'));
  const candidateCfgBytes = Buffer.from('{corrupt-during-crash');
  await writeFile(dbStaged, prior.dbBytes);
  await writeFile(cfgStaged, candidateCfgBytes);
  const candidateDbHash = await fingerprintRestorePath(dbStaged);
  const candidateCfgHash = await fingerprintRestorePath(cfgStaged);
  const journal = createRestoreJournal({
    transactionId: txId,
    target: { dataDir: target.dataDir, configDir: target.configDir },
    candidate: {
      backupSha256: backup.sha256,
      databaseSha256: candidateDbHash,
      vaultInventorySha256: '1'.repeat(64),
      configInventorySha256: candidateCfgHash,
    },
    components: [
      { name: 'database', target: target.dbPath, staged: dbStaged, rollback: dbRollback, priorExists: true, priorSha256: priorDbHash, candidateExists: true, candidateSha256: candidateDbHash },
      { name: 'config-society', target: join(target.configDir, 'society.json'), staged: cfgStaged, rollback: cfgRollback, priorExists: true, priorSha256: priorCfgHash, candidateExists: true, candidateSha256: candidateCfgHash },
    ],
  });
  // Simulate crash after config society.json was preserved and replaced with corrupt bytes, before journaling.
  await writeFile(cfgRollback, prior.societyJson);
  await writeFile(join(target.configDir, 'society.json'), candidateCfgBytes);
  await writeRestoreJournal(journalPath, transitionRestoreJournal(journal, 'ROLLING_BACK'));

  try {
    const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', SERVER_PATH], {
      env: {
        ...process.env,
        HSMS_DATA_DIR: target.dataDir,
        HSMS_CONFIG_DIR: target.configDir,
        // Omit HSMS_MASTER_KEY so server exits cleanly right after recovery and loadConfig().
        HSMS_MASTER_KEY: '',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    const [code] = await once(child, 'exit');
    assert.notEqual(code, 0);
    assert.match(stdout, /Recovered restore transaction/i);
    assert.match(stderr, /HSMS_MASTER_KEY is not set/i, 'loadConfig() must succeed after recovery restores society.json');
    assert.equal(await readFile(join(target.configDir, 'society.json'), 'utf8'), prior.societyJson);
    assert.equal((await readRestoreJournal(journalPath)).phase, 'ROLLED_BACK');
  } finally {
    await cleanupFixtures(target, candidateSrc);
  }
});

test('restore CLI resumes a committed transaction before reading mutable config', async () => {
  const { target, candidateSrc, backup } = await buildTwoGenerationFixtures();
  const txId = 'd'.repeat(32);
  const journalDir = join(target.dataDir, RESTORE_JOURNAL_DIRNAME);
  await mkdir(journalDir, { recursive: true, mode: 0o700 });
  const journalPath = join(journalDir, `${txId}.json`);
  const cfgTarget = join(target.configDir, 'society.json');
  const cfgRollback = join(target.configDir, '.restore-d-society.json.rollback');
  const cfgStaged = join(target.configDir, '.restore-d-society.json.candidate');
  const oldCfg = await readFile(cfgTarget);
  const newCfg = Buffer.from('{"name":"Committed Society"}');
  const oldHash = sha256Hex(oldCfg);
  const newHash = sha256Hex(newCfg);
  await writeFile(cfgRollback, oldCfg);
  await writeFile(cfgTarget, newCfg);

  let journal = createRestoreJournal({
    transactionId: txId,
    target: { dataDir: target.dataDir, configDir: target.configDir },
    candidate: {
      backupSha256: backup.sha256,
      databaseSha256: '2'.repeat(64),
      vaultInventorySha256: '3'.repeat(64),
      configInventorySha256: newHash,
    },
    components: [
      { name: 'config-society', target: cfgTarget, staged: cfgStaged, rollback: cfgRollback, priorExists: true, priorSha256: oldHash, candidateExists: true, candidateSha256: newHash },
    ],
  });
  journal = transitionRestoreJournal(journal, 'PRESERVED');
  journal = { ...journal, phase: 'COMMITTED', components: journal.components.map((c) => ({ ...c, state: 'INSTALLED' })) };
  await writeRestoreJournal(journalPath, journal);

  try {
    const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', RESTORE_CLI_PATH, join(target.root, 'missing.hsmsbak'), '--yes'], {
      env: {
        ...process.env,
        HSMS_DATA_DIR: target.dataDir,
        HSMS_CONFIG_DIR: target.configDir,
        BACKUP_PASSPHRASE: '',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    const [code] = await once(child, 'exit');
    assert.notEqual(code, 0);
    assert.match(stdout, /Recovered previous restore transaction .* COMPLETE/i);
    assert.match(stderr, /BACKUP_PASSPHRASE is not set/i);
    assert.equal(await readFile(cfgTarget, 'utf8'), '{"name":"Committed Society"}');
    assert.equal(existsSync(cfgRollback), false, 'committed rollback copy must be cleaned');
    assert.equal((await readRestoreJournal(journalPath)).phase, 'COMPLETE');
  } finally {
    await cleanupFixtures(target, candidateSrc);
  }
});

test('recovery and restore fail closed on malformed journal, unexpected file, ambiguous active journals, and unknown target generation', async () => {
  const { target, candidateSrc, backup } = await buildTwoGenerationFixtures();
  const journalDir = join(target.dataDir, RESTORE_JOURNAL_DIRNAME);
  await mkdir(journalDir, { recursive: true, mode: 0o700 });
  const lock = acquireProcessLock(target.dataDir, target.configDir);
  try {
    // 1. Unexpected .tmp file must fail closed and stay untouched.
    const orphanTmp = join(journalDir, '.tx.abcdef.tmp');
    await writeFile(orphanTmp, 'partial');
    await assert.rejects(() => recoverPendingRestoreTransactions({ processLock: lock }), /Unexpected or unsafe entry/i);
    assert.equal(await readFile(orphanTmp, 'utf8'), 'partial');
    await rm(orphanTmp);

    // 2. Malformed journal JSON must fail closed and stay untouched.
    const badJson = join(journalDir, 'malformed.json');
    await writeFile(badJson, '{bad');
    await assert.rejects(() => recoverPendingRestoreTransactions({ processLock: lock }), /unreadable or malformed/i);
    assert.equal(await readFile(badJson, 'utf8'), '{bad');
    await rm(badJson);

    // 3. Two active journals must fail closed (refuse to guess).
    const mkTx = async (id) => {
      const dbHash = await fingerprintRestorePath(target.dbPath);
      const j = createRestoreJournal({
        transactionId: id,
        target: { dataDir: target.dataDir, configDir: target.configDir },
        candidate: { backupSha256: backup.sha256, databaseSha256: dbHash, vaultInventorySha256: '1'.repeat(64), configInventorySha256: '2'.repeat(64) },
        components: [{
          name: 'database',
          target: target.dbPath,
          staged: join(target.dataDir, `.${id.slice(0, 8)}-db.candidate`),
          rollback: join(target.dataDir, `.${id.slice(0, 8)}-db.rollback`),
          priorExists: true,
          priorSha256: dbHash,
          candidateExists: true,
          candidateSha256: '3'.repeat(64),
        }],
      });
      await writeRestoreJournal(join(journalDir, `${id}.json`), j);
    };
    await mkTx('e'.repeat(32));
    await mkTx('f'.repeat(32));
    await assert.rejects(() => recoverPendingRestoreTransactions({ processLock: lock }), /Multiple active restore transactions/i);
    await assert.rejects(() => restoreBackup({
      file: backup.file,
      passphrase: PASS,
      masterKey: target.masterKey,
      dataDir: target.dataDir,
      vaultDir: target.vaultDir,
      dbPath: target.dbPath,
      configDir: target.configDir,
      processLock: lock,
    }), /Multiple active restore transactions/i);

    // 4. Single active transaction with unknown target bytes refuses to delete/overwrite them.
    await rm(join(journalDir, `${'f'.repeat(32)}.json`));
    await writeFile(target.dbPath, 'UNKNOWN OPERATOR BYTES');
    await assert.rejects(
      () => recoverPendingRestoreTransactions({ processLock: lock }),
      (err) => err instanceof AggregateError
        && /Restore rollback is incomplete/i.test(err.message)
        && err.errors.some((inner) => /unknown generation/i.test(inner.message)),
    );
    assert.equal(await readFile(target.dbPath, 'utf8'), 'UNKNOWN OPERATOR BYTES');
  } finally {
    lock.release();
    await cleanupFixtures(target, candidateSrc);
  }
});

test('server startup fails closed when .restore-transactions contains a malformed journal', async () => {
  const { target, candidateSrc } = await buildTwoGenerationFixtures();
  const journalDir = join(target.dataDir, RESTORE_JOURNAL_DIRNAME);
  await mkdir(journalDir, { recursive: true, mode: 0o700 });
  await writeFile(join(journalDir, 'corrupt.json'), '{not-valid-json');
  try {
    const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', SERVER_PATH], {
      env: { ...process.env, HSMS_DATA_DIR: target.dataDir, HSMS_CONFIG_DIR: target.configDir },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    const [code] = await once(child, 'exit');
    assert.notEqual(code, 0);
    assert.match(stderr, /unreadable or malformed/i);
    assert.equal(await readFile(join(journalDir, 'corrupt.json'), 'utf8'), '{not-valid-json');
  } finally {
    await cleanupFixtures(target, candidateSrc);
  }
});


test('restore refuses to commit when the config root is substituted during candidate verification', { skip: process.platform === 'win32' }, async () => {
  const { target, candidateSrc, backup, prior } = await buildTwoGenerationFixtures();
  const lock = acquireProcessLock(target.dataDir, target.configDir);
  const movedConfig = join(target.root, 'config-original');
  const replacementConfig = join(target.root, 'replacement-config');
  await mkdir(replacementConfig, { mode: 0o700 });
  let swapped = false;
  try {
    await assert.rejects(
      () => restoreBackup({
        file: backup.file,
        passphrase: PASS,
        masterKey: target.masterKey,
        dataDir: target.dataDir,
        vaultDir: target.vaultDir,
        dbPath: target.dbPath,
        configDir: target.configDir,
        processLock: lock,
        onStep: async (step) => {
          if (step === 'before-verify') {
            renameSync(target.configDir, movedConfig);
            symlinkSync(replacementConfig, target.configDir, 'dir');
            swapped = true;
          }
        },
      }),
      (error) => error instanceof AggregateError
        && /Restore rollback is incomplete/i.test(error.message),
    );

    assert.equal(swapped, true, 'the fault injection must replace the config root after installation');
    assert.equal(existsSync(join(target.dataDir, '.restore-transactions')), true);
    await rm(target.configDir, { force: true });
    renameSync(movedConfig, target.configDir);

    const recovery = await recoverPendingRestoreTransactions({ processLock: lock });
    assert.equal(recovery.phase, 'ROLLED_BACK');
    const after = await snapshotLive(target);
    assert.equal(after.generation, 'old');
    assert.deepEqual(after.dbBytes, prior.dbBytes);
    assert.deepEqual(after.walBytes, prior.walBytes);
    assert.deepEqual(after.shmBytes, prior.shmBytes);
    assert.deepEqual(after.vaultFiles, prior.vaultFiles);
    assert.equal(after.societyJson, prior.societyJson);
    assert.equal(after.rulesJson, prior.rulesJson);
  } finally {
    if (swapped && existsSync(movedConfig)) {
      await rm(target.configDir, { force: true });
      renameSync(movedConfig, target.configDir);
    }
    lock.release();
    await cleanupFixtures(target, candidateSrc);
  }
});

test('initial journal write failure removes staged candidates and leaves the live society untouched', async () => {
  const { target, candidateSrc, backup, prior } = await buildTwoGenerationFixtures();
  const lock = acquireProcessLock(target.dataDir, target.configDir);
  let collisionPath = null;
  try {
    await assert.rejects(
      () => restoreBackup({
        file: backup.file,
        passphrase: PASS,
        masterKey: target.masterKey,
        dataDir: target.dataDir,
        vaultDir: target.vaultDir,
        dbPath: target.dbPath,
        configDir: target.configDir,
        processLock: lock,
        onStep: async (step, details) => {
          if (step === 'before-journal-create') {
            // Force the first durable journal write to fail safely: the intended
            // filename is occupied by a directory, not a regular journal file.
            collisionPath = details.journalPath;
            await mkdir(collisionPath, { mode: 0o700 });
          }
        },
      }),
      /restore journal already exists at this path|journal path is not a regular file/i,
    );

    assert.ok(collisionPath, 'the test must reach initial journal creation');
    assert.equal(existsSync(collisionPath), true, 'the deliberate collision remains untouched');
    assert.equal(existsSync(join(target.dataDir, RESTORE_JOURNAL_DIRNAME, 'placeholder.json')), false);

    const dataCandidates = (await readdir(target.dataDir)).filter((name) => name.startsWith('.restore-'));
    const configCandidates = (await readdir(target.configDir)).filter((name) => name.startsWith('.restore-'));
    assert.deepEqual(dataCandidates, [RESTORE_JOURNAL_DIRNAME]);
    assert.deepEqual(configCandidates, []);

    const after = await snapshotLive(target);
    assert.equal(after.generation, 'old');
    assert.deepEqual(after.dbBytes, prior.dbBytes);
    assert.deepEqual(after.walBytes, prior.walBytes);
    assert.deepEqual(after.shmBytes, prior.shmBytes);
    assert.deepEqual(after.vaultFiles, prior.vaultFiles);
    assert.equal(after.societyJson, prior.societyJson);
    assert.equal(after.rulesJson, prior.rulesJson);
    assert.equal(after.unrelatedJson, prior.unrelatedJson);

    await rm(collisionPath, { recursive: true, force: true });
    assert.deepEqual(await readdir(join(target.dataDir, RESTORE_JOURNAL_DIRNAME)), []);
  } finally {
    if (collisionPath) await rm(collisionPath, { recursive: true, force: true });
    lock.release();
    await cleanupFixtures(target, candidateSrc);
  }
});
