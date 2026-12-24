import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { constants, existsSync } from 'node:fs';
import { copyFile, lstat, mkdir, mkdtemp, open, readdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gunzipSync, gzipSync } from 'node:zlib';
import { verifyAuditChain } from './audit.js';
import { keyFingerprint, sha256Hex } from './crypto.js';
import { assertProcessLock, getProcessLockScope } from './process-lock.js';
import { fingerprintRestorePath } from './restore-engine.js';
import { createRestoreJournal, RESTORE_JOURNAL_DIRNAME } from './restore-journal.js';
import { assertNoActiveRestoreTransaction, executeRestoreTransaction } from './restore-transaction.js';
import { readTar, tarEnd, tarEntry } from './tar.js';

/**
 * Encrypted, verifiable backups of the whole society record.
 *
 * File layout (.hsmsbak): MAGIC(8) | SALT(16) | IV(12) | TAG(16) | CIPHERTEXT.
 * Key = scrypt(passphrase, SALT). Plaintext = gzip(tar). The tar holds db/hsms.db (a consistent
 * VACUUM INTO snapshot), vault/* (already encrypted documents), config/*.json, exports/*,
 * README-RESTORE.txt and manifest.json (paths, sizes, SHA-256 and the audit-chain head).
 *
 * Restore never writes to live data until the whole archive has passed verification.
 * Live replacement runs through the journaled restore transaction so pre-commit failures
 * roll back in reverse order and post-commit interruptions resume cleanup without rollback.
 * The whole archive is held in memory, so this design suits vaults up to about 1 GB.
 */

export const FORMAT_MAGIC = Buffer.from('HSMSBK01');
const EXT = '.hsmsbak';
const MIN_PASSPHRASE = 12;
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

class ArchiveError extends Error {}

/**
 * Creates an encrypted backup of the database, vault and config.
 * @param {{ db: DatabaseSync, dbPath?: string, vaultDir: string, configDir?: string|null, backupDir: string, passphrase: string, reason?: string, mirrorDir?: string|null, appVersion?: string, exports?: { name: string, content: string|Buffer }[], auditHead?: string|null, now?: Date }} args
 * @returns {Promise<{ file: string, mirror: string|null, sha256: string, bytes: number, manifest: object }>}
 */
export async function createBackup({
  db,
  vaultDir,
  configDir = null,
  backupDir,
  passphrase,
  reason = 'manual',
  mirrorDir = null,
  appVersion = '0.0.0',
  exports = [],
  auditHead = null,
  now = new Date(),
}) {
  assertPassphrase(passphrase);
  await mkdir(backupDir, { recursive: true });
  const dbSnapshot = await snapshotDatabase(db, backupDir);
  const schemaVersion = Number(db.prepare('PRAGMA user_version').get().user_version);
  const files = [{ path: 'db/hsms.db', data: dbSnapshot }];
  files.push(...(await readFilesIn(vaultDir, 'vault/', () => true)));
  if (configDir) files.push(...(await readFilesIn(configDir, 'config/', (n) => n.endsWith('.json'))));
  for (const ex of exports) {
    files.push({ path: `exports/${safeName(ex.name)}`, data: Buffer.isBuffer(ex.content) ? ex.content : Buffer.from(String(ex.content), 'utf8') });
  }
  files.push({ path: 'README-RESTORE.txt', data: Buffer.from(restoreReadme(), 'utf8') });

  const manifest = {
    format: 'hsms-backup',
    formatVersion: 1,
    appVersion,
    schemaVersion,
    createdAt: now.toISOString(),
    reason,
    auditHead,
    entries: files.map((f) => ({ path: f.path, size: f.data.length, sha256: sha256Hex(f.data) })),
  };
  const mtime = Math.floor(now.getTime() / 1000);
  const manifestBytes = Buffer.from(JSON.stringify(manifest, null, 2), 'utf8');
  const tar = Buffer.concat([...files.map((f) => tarEntry(f.path, f.data, mtime)), tarEntry('manifest.json', manifestBytes, mtime), tarEnd()]);
  const sealed = sealArchive(tar, passphrase);

  const name = `hsms-${stamp(now)}-${slug(reason)}-${randomBytes(3).toString('hex')}${EXT}`;
  const target = join(backupDir, name);
  await writeFile(`${target}.tmp`, sealed, { mode: 0o600 });
  await rename(`${target}.tmp`, target);

  let mirror = null;
  if (mirrorDir) {
    await mkdir(mirrorDir, { recursive: true });
    mirror = join(mirrorDir, name);
    await copyFile(target, mirror);
    if (sha256Hex(await readFile(mirror)) !== sha256Hex(sealed)) throw new Error('The mirror copy does not match the backup');
  }
  return { file: target, mirror, sha256: sha256Hex(sealed), bytes: sealed.length, manifest };
}

async function verifyArchiveBytes(archiveBytes, passphrase, scratchDir) {
  const errors = [];
  let manifest = null;
  let dbIntegrity = null;
  let entries = null;
  try {
    entries = openArchive(archiveBytes, passphrase);
    const checked = checkEntries(entries);
    manifest = checked.manifest;
    errors.push(...checked.errors);
    const dbEntry = entries.find((e) => e.path === 'db/hsms.db');
    if (dbEntry) {
      dbIntegrity = await integrityCheck(dbEntry.data, scratchDir);
      if (dbIntegrity !== 'ok') errors.push(`Database integrity check failed: ${dbIntegrity}`);
    } else {
      errors.push('Database snapshot is missing');
    }
  } catch (err) {
    errors.push(err instanceof ArchiveError ? err.message : `Could not read backup: ${err.message}`);
  }
  return { ok: errors.length === 0, manifest, errors, dbIntegrity, entries };
}

async function verifyMasterKeyEntries(entries, masterKey, scratchDir) {
  const vaultFiles = entries.filter((entry) => entry.path.startsWith('vault/'));
  if (vaultFiles.length === 0) return { checked: false, vaultFiles: 0 };
  if (!Buffer.isBuffer(masterKey) || masterKey.length !== 32) {
    throw new Error('HSMS_MASTER_KEY is required to restore a backup containing encrypted documents.');
  }
  const dbEntry = entries.find((entry) => entry.path === 'db/hsms.db');
  if (!dbEntry) throw new Error('Backup database is missing; cannot verify the document encryption key.');
  await mkdir(scratchDir, { recursive: true });
  const dir = await mkdtemp(join(scratchDir, 'hsms-key-check-'));
  const dbPath = join(dir, 'check.db');
  let db;
  try {
    await writeFile(dbPath, dbEntry.data, { mode: 0o600 });
    db = new DatabaseSync(dbPath, { readOnly: true });
    const stored = db.prepare('SELECT value FROM meta WHERE key = ?').get('key_fingerprint')?.value ?? null;
    if (!stored) throw new Error('Backup has no stored master-key fingerprint; refusing to restore encrypted documents.');
    if (stored !== keyFingerprint(masterKey)) {
      throw new Error('Configured HSMS_MASTER_KEY does not match this backup; live data was not changed.');
    }
    return { checked: true, vaultFiles: vaultFiles.length };
  } finally {
    db?.close();
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Checks a backup completely: decryption (authentication tag), every entry's size and hash,
 * path safety, and the database's integrity check. Bad data returns ok:false; it does not throw.
 * @param {{ file: string, passphrase: string, scratchDir?: string }} args
 * @returns {Promise<{ ok: boolean, manifest: object|null, errors: string[], dbIntegrity: string|null }>}
 */
export async function verifyBackup({ file, passphrase, scratchDir = tmpdir() }) {
  try {
    const { ok, manifest, errors, dbIntegrity } = await verifyArchiveBytes(await readFile(file), passphrase, scratchDir);
    return { ok, manifest, errors, dbIntegrity };
  } catch (err) {
    return { ok: false, manifest: null, errors: [`Could not read backup: ${err.message}`], dbIntegrity: null };
  }
}

/**
 * Checks that the configured application master key matches the key fingerprint stored
 * in the backup database. This is separate from the backup archive passphrase.
 * Backups containing vault files are refused when the key is absent or does not match.
 * @param {{ file: string, passphrase: string, masterKey: Buffer|null, scratchDir?: string }} args
 */
export async function verifyBackupMasterKey({ file, passphrase, masterKey, scratchDir = tmpdir() }) {
  const entries = openArchive(await readFile(file), passphrase);
  return verifyMasterKeyEntries(entries, masterKey, scratchDir);
}

function entryLeafName(entryPath, prefix, { requireJson = false } = {}) {
  const name = entryPath.slice(prefix.length);
  if (!name || name.startsWith('.') || name.includes('/') || name.includes('\\') || name.includes('\0') || name === '..') {
    throw new Error(`Unsafe archive component path: ${entryPath}`);
  }
  if (requireJson && !name.endsWith('.json')) {
    throw new Error(`Unsupported configuration entry in archive: ${entryPath}`);
  }
  return name;
}

function configComponentName(index, fileName) {
  const base = fileName.replace(/\.json$/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'file';
  return `config-${index + 1}-${base}`.slice(0, 40).replace(/-+$/g, '');
}

async function writePrivateFileDurable(targetPath, data) {
  const handle = await open(targetPath, 'wx', 0o600);
  try {
    await handle.writeFile(data);
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function syncDirectoryPath(dirPath) {
  const flags = constants.O_RDONLY | (constants.O_DIRECTORY || 0);
  const handle = await open(dirPath, flags);
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function readRegularFileNoFollow(filePath) {
  if (!constants.O_NOFOLLOW) throw new Error('No-follow file opening is unavailable; refusing to verify restored file.');
  const before = await lstat(filePath);
  if (before.isSymbolicLink() || !before.isFile()) {
    throw new Error(`Restored path is not a regular file: ${filePath}`);
  }
  const handle = await open(filePath, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.dev !== before.dev || info.ino !== before.ino) {
      throw new Error(`Restored file changed during verification: ${filePath}`);
    }
    return await handle.readFile();
  } finally {
    await handle.close();
  }
}

function computeConfigInventoryHash(items) {
  const sorted = [...items].sort((a, b) => Buffer.compare(Buffer.from(a.name), Buffer.from(b.name)));
  return sha256Hex(sorted.map((item) => `${item.name}:${item.sha256}`).join('\n'));
}

/**
 * Restores a verified backup over the live data through a durable, failure-atomic restore
 * transaction. The application must be stopped first and the caller must hold the shared
 * society process lock.
 *
 * All candidate components are staged as siblings of their respective targets (never
 * assuming dataDir and configDir share a filesystem) and fingerprinted before any journal
 * is created. Candidate verification opens the restored SQLite database independently and
 * checks PRAGMA integrity_check, verifyAuditChain(), manifest.auditHead (when present),
 * config JSON validity, vault inventory and file hashes, and master-key fingerprint before
 * the durable COMMITTED transition.
 *
 * @param {{ file: string, passphrase: string, masterKey: Buffer|null, dataDir: string, vaultDir: string, dbPath: string, processLock: object, configDir?: string|null, safetyBackupDir?: string|null, appVersion?: string, onStep?: Function|null }} args
 */
export async function restoreBackup({
  file,
  passphrase,
  masterKey = null,
  dataDir,
  vaultDir,
  dbPath,
  processLock,
  configDir = null,
  safetyBackupDir = null,
  appVersion = '0.0.0',
  onStep = null,
}) {
  assertProcessLock(processLock, dataDir, configDir);
  const resolvedDataDir = resolve(dataDir);
  if (resolve(dbPath) !== join(resolvedDataDir, 'hsms.db') || resolve(vaultDir) !== join(resolvedDataDir, 'vault')) {
    throw new Error('Restore database and vault paths must belong to the locked society data directory.');
  }
  await assertNoActiveRestoreTransaction({ processLock });

  const realDataDir = await realpath(resolvedDataDir);
  const resolvedConfigDir = getProcessLockScope(processLock).configDir;
  const liveDbPath = join(realDataDir, 'hsms.db');
  const liveWalPath = join(realDataDir, 'hsms.db-wal');
  const liveShmPath = join(realDataDir, 'hsms.db-shm');
  const liveVaultDir = join(realDataDir, 'vault');

  const archiveBytes = await readFile(file);
  const backupSha256 = sha256Hex(archiveBytes);
  const check = await verifyArchiveBytes(archiveBytes, passphrase, realDataDir);
  if (!check.ok) throw new Error(`Backup failed verification: ${check.errors.join('; ')}`);
  const entries = check.entries;
  const manifest = check.manifest;
  await verifyMasterKeyEntries(entries, masterKey, realDataDir);

  const dbEntry = entries.find((e) => e.path === 'db/hsms.db');
  if (!dbEntry) throw new Error('Backup failed verification: Database snapshot is missing');
  const vaultEntries = entries
    .filter((e) => e.path.startsWith('vault/'))
    .map((e) => ({ name: entryLeafName(e.path, 'vault/'), data: e.data, sha256: sha256Hex(e.data) }));
  const configEntries = entries
    .filter((e) => e.path.startsWith('config/'))
    .map((e) => ({ name: entryLeafName(e.path, 'config/', { requireJson: true }), data: e.data, sha256: sha256Hex(e.data) }))
    .sort((a, b) => Buffer.compare(Buffer.from(a.name), Buffer.from(b.name)));

  let preRestoreBackup = null;
  if (existsSync(liveDbPath) && safetyBackupDir) {
    const live = new DatabaseSync(liveDbPath);
    try {
      preRestoreBackup = (await createBackup({ db: live, vaultDir: liveVaultDir, configDir: resolvedConfigDir, backupDir: safetyBackupDir, passphrase, reason: 'pre-restore', appVersion })).file;
    } finally {
      live.close();
    }
  }

  const transactionId = randomBytes(16).toString('hex');
  const txShort = transactionId.slice(0, 12);
  const dbStaged = join(realDataDir, `.restore-${txShort}-hsms.db.candidate`);
  const dbRollback = join(realDataDir, `.restore-${txShort}-hsms.db.rollback`);
  const walStaged = join(realDataDir, `.restore-${txShort}-hsms.db-wal.candidate`);
  const walRollback = join(realDataDir, `.restore-${txShort}-hsms.db-wal.rollback`);
  const shmStaged = join(realDataDir, `.restore-${txShort}-hsms.db-shm.candidate`);
  const shmRollback = join(realDataDir, `.restore-${txShort}-hsms.db-shm.rollback`);
  const vaultStaged = join(realDataDir, `.restore-${txShort}-vault.candidate`);
  const vaultRollback = join(realDataDir, `.restore-${txShort}-vault.rollback`);

  const stagedPaths = [];
  let journalCreated = false;
  let result;
  try {
    await writePrivateFileDurable(dbStaged, dbEntry.data);
    stagedPaths.push(dbStaged);

    await mkdir(vaultStaged, { mode: 0o700 });
    stagedPaths.push(vaultStaged);
    for (const v of vaultEntries) {
      await writePrivateFileDurable(join(vaultStaged, v.name), v.data);
    }
    await syncDirectoryPath(vaultStaged);
    await syncDirectoryPath(realDataDir);

    const configPlans = [];
    if (configEntries.length > 0) {
      await mkdir(resolvedConfigDir, { recursive: true, mode: 0o700 });
      for (const [index, cfg] of configEntries.entries()) {
        const target = join(resolvedConfigDir, cfg.name);
        const staged = join(resolvedConfigDir, `.restore-${txShort}-${cfg.name}.candidate`);
        const rollback = join(resolvedConfigDir, `.restore-${txShort}-${cfg.name}.rollback`);
        await writePrivateFileDurable(staged, cfg.data);
        stagedPaths.push(staged);
        configPlans.push({ name: configComponentName(index, cfg.name), fileName: cfg.name, target, staged, rollback, expectedSha256: cfg.sha256 });
      }
      await syncDirectoryPath(resolvedConfigDir);
    }

    if (typeof onStep === 'function') await onStep('after-stage', { transactionId, stagedPaths: [...stagedPaths] });

    const [
      priorWalHash,
      priorShmHash,
      priorDbHash,
      candidateDbHash,
      priorVaultHash,
      candidateVaultHash,
    ] = await Promise.all([
      fingerprintRestorePath(liveWalPath),
      fingerprintRestorePath(liveShmPath),
      fingerprintRestorePath(liveDbPath),
      fingerprintRestorePath(dbStaged),
      fingerprintRestorePath(liveVaultDir),
      fingerprintRestorePath(vaultStaged),
    ]);

    const components = [
      { name: 'sqlite-wal', target: liveWalPath, staged: walStaged, rollback: walRollback, priorExists: priorWalHash !== null, priorSha256: priorWalHash, candidateExists: false, candidateSha256: null },
      { name: 'sqlite-shm', target: liveShmPath, staged: shmStaged, rollback: shmRollback, priorExists: priorShmHash !== null, priorSha256: priorShmHash, candidateExists: false, candidateSha256: null },
      { name: 'database', target: liveDbPath, staged: dbStaged, rollback: dbRollback, priorExists: priorDbHash !== null, priorSha256: priorDbHash, candidateExists: true, candidateSha256: candidateDbHash },
      { name: 'vault', target: liveVaultDir, staged: vaultStaged, rollback: vaultRollback, priorExists: priorVaultHash !== null, priorSha256: priorVaultHash, candidateExists: true, candidateSha256: candidateVaultHash },
    ];

    const configInventoryItems = [];
    for (const cfg of configPlans) {
      const [priorHash, candidateHash] = await Promise.all([
        fingerprintRestorePath(cfg.target),
        fingerprintRestorePath(cfg.staged),
      ]);
      components.push({
        name: cfg.name,
        target: cfg.target,
        staged: cfg.staged,
        rollback: cfg.rollback,
        priorExists: priorHash !== null,
        priorSha256: priorHash,
        candidateExists: true,
        candidateSha256: candidateHash,
      });
      configInventoryItems.push({ name: cfg.fileName, sha256: candidateHash });
    }
    const configInventorySha256 = computeConfigInventoryHash(configInventoryItems);

    const journal = createRestoreJournal({
      transactionId,
      target: { dataDir: realDataDir, configDir: resolvedConfigDir },
      candidate: {
        backupSha256,
        databaseSha256: candidateDbHash,
        vaultInventorySha256: candidateVaultHash,
        configInventorySha256,
      },
      components,
    });

    const journalDir = join(realDataDir, RESTORE_JOURNAL_DIRNAME);
    await mkdir(journalDir, { recursive: true, mode: 0o700 });
    const journalPath = join(journalDir, `${transactionId}.json`);
    if (typeof onStep === 'function') await onStep('before-journal-create', { transactionId, journalPath });

    // Mark staged files as journal-owned only after the first journal write has
    // completed successfully. If journal creation itself fails, the catch block
    // must remove the private candidate files because no recovery record exists yet.
    const transactionOnStep = async (step, details) => {
      if (step === 'after-journal-create' || step === 'journal-state-uncertain') journalCreated = true;
      if (typeof onStep === 'function') await onStep(step, details);
    };
    result = await executeRestoreTransaction({
      journalPath,
      journal,
      processLock,
      onStep: transactionOnStep,
      verifyCandidate: async () => {
        if ((await fingerprintRestorePath(liveWalPath)) !== null || (await fingerprintRestorePath(liveShmPath)) !== null) {
          throw new Error('Stale SQLite WAL/SHM sidecar files remain after candidate install.');
        }
        const installedDbHash = await fingerprintRestorePath(liveDbPath);
        if (installedDbHash !== candidateDbHash) {
          throw new Error('Restored database fingerprint does not match the staged candidate.');
        }

        const verifyDir = await mkdtemp(join(realDataDir, '.hsms-verify-'));
        const verifyDbPath = join(verifyDir, 'verify.db');
        let verifyDb;
        try {
          // Verify an isolated copy of the exact installed bytes so SQLite cannot leave
          // behind WAL/SHM sidecars in dataDir if a candidate uses WAL journal mode.
          await writePrivateFileDurable(verifyDbPath, await readRegularFileNoFollow(liveDbPath));
          verifyDb = new DatabaseSync(verifyDbPath, { readOnly: true });
          const integrityRows = verifyDb.prepare('PRAGMA integrity_check').all();
          const integrityValues = integrityRows.map((row) => String(Object.values(row)[0]));
          if (integrityValues.length !== 1 || integrityValues[0] !== 'ok') {
            throw new Error(`Restored database integrity check failed: ${integrityValues.join('; ')}`);
          }
          const audit = verifyAuditChain(verifyDb);
          if (!audit.ok) {
            throw new Error(`Restored audit chain verification failed at row ${audit.brokenAt}: ${audit.reason}`);
          }
          if (manifest.auditHead && audit.head !== manifest.auditHead) {
            throw new Error('Restored audit chain head does not match the backup manifest auditHead.');
          }
          if (vaultEntries.length > 0) {
            const storedKey = verifyDb.prepare('SELECT value FROM meta WHERE key = ?').get('key_fingerprint')?.value ?? null;
            if (!storedKey || storedKey !== keyFingerprint(masterKey)) {
              throw new Error('Restored database master-key fingerprint does not match HSMS_MASTER_KEY.');
            }
          }
        } finally {
          verifyDb?.close();
          await rm(verifyDir, { recursive: true, force: true });
        }

        for (const cfg of configPlans) {
          const actualCfgHash = await fingerprintRestorePath(cfg.target);
          if (actualCfgHash !== cfg.expectedSha256) {
            throw new Error(`Restored configuration file fingerprint mismatch: ${cfg.fileName}`);
          }
          const cfgBytes = await readRegularFileNoFollow(cfg.target);
          try {
            JSON.parse(cfgBytes.toString('utf8'));
          } catch (err) {
            throw new Error(`Restored configuration file is not valid JSON (${cfg.fileName}): ${err.message}`);
          }
        }

        const installedVaultHash = await fingerprintRestorePath(liveVaultDir);
        if (installedVaultHash !== candidateVaultHash) {
          throw new Error('Restored vault inventory fingerprint does not match the staged candidate.');
        }
        for (const v of vaultEntries) {
          const vaultBytes = await readRegularFileNoFollow(join(liveVaultDir, v.name));
          if (vaultBytes.length !== v.data.length || sha256Hex(vaultBytes) !== v.sha256) {
            throw new Error(`Restored vault file integrity check failed: ${v.name}`);
          }
        }
      },
    });
  } catch (err) {
    if (!journalCreated) {
      for (const path of stagedPaths.reverse()) {
        await rm(path, { recursive: true, force: true }).catch(() => {});
      }
    }
    throw err;
  }

  return {
    restoredDb: liveDbPath,
    vaultFiles: vaultEntries.length,
    configFiles: configEntries.length,
    preRestoreBackup,
    appVersion,
    transactionId: result.transactionId,
    phase: result.phase,
    journalPath: join(realDataDir, RESTORE_JOURNAL_DIRNAME, `${result.transactionId}.json`),
  };
}

/**
 * Lists backups in a folder, newest first (by the timestamp in the file name).
 * @param {string} backupDir
 * @returns {Promise<{ file: string, name: string, bytes: number, mtime: Date }[]>}
 */
export async function listBackups(backupDir) {
  if (!existsSync(backupDir)) return [];
  const names = (await readdir(backupDir)).filter((n) => n.endsWith(EXT));
  const rows = await Promise.all(
    names.map(async (name) => {
      const info = await stat(join(backupDir, name));
      return { file: join(backupDir, name), name, bytes: info.size, mtime: info.mtime };
    }),
  );
  return rows.sort((a, b) => (a.name < b.name ? 1 : -1));
}

/**
 * Keeps the newest backup of each of the most recent keepDaily days that have a backup, and the
 * first backup of each of the most recent keepMonthly months. Protected files are never deleted.
 * @param {{ backupDir: string, keepDaily?: number, keepMonthly?: number, protect?: string[] }} args
 * @returns {Promise<{ kept: string[], deleted: string[] }>}
 */
export async function applyRetention({ backupDir, keepDaily = 30, keepMonthly = 12, protect = [] }) {
  const list = (await listBackups(backupDir)).filter((b) => /^hsms-\d{8}T/.test(b.name));
  const keep = new Set();
  const days = new Set();
  const months = new Set();
  for (const b of list) {
    const day = b.name.slice(5, 13);
    const month = day.slice(0, 6);
    if (!days.has(day) && days.size < keepDaily) {
      days.add(day);
      keep.add(b.file);
    }
    if (!months.has(month) && months.size < keepMonthly) {
      months.add(month);
      keep.add(b.file);
    }
  }
  const kept = [];
  const deleted = [];
  for (const b of list) {
    if (keep.has(b.file) || protect.includes(b.file)) {
      kept.push(b.file);
    } else {
      await rm(b.file, { force: true });
      deleted.push(b.file);
    }
  }
  return { kept, deleted };
}

function sealArchive(tar, passphrase) {
  const gz = gzipSync(tar, { level: 9 });
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = scryptSync(passphrase, salt, 32, SCRYPT);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(gz), cipher.final()]);
  return Buffer.concat([FORMAT_MAGIC, salt, iv, cipher.getAuthTag(), ciphertext]);
}

function openArchive(file, passphrase) {
  if (file.length < 52) throw new ArchiveError('The file is too short to be a backup');
  if (!file.subarray(0, 8).equals(FORMAT_MAGIC)) throw new ArchiveError('Not an HSMS backup (bad header)');
  const salt = file.subarray(8, 24);
  const iv = file.subarray(24, 36);
  const tag = file.subarray(36, 52);
  const ciphertext = file.subarray(52);
  const key = scryptSync(String(passphrase ?? ''), salt, 32, SCRYPT);
  let gz;
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    gz = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new ArchiveError('Decryption failed: wrong passphrase, or the file has been altered');
  }
  try {
    return readTar(gunzipSync(gz));
  } catch (err) {
    throw new ArchiveError(`Archive is corrupt: ${err.message}`);
  }
}

function checkEntries(entries) {
  const errors = [];
  const seen = new Set();
  for (const e of entries) {
    if (seen.has(e.path)) errors.push(`Duplicate entry: ${e.path}`);
    seen.add(e.path);
    if (!isSafePath(e.path)) errors.push(`Unsafe path in archive: ${e.path}`);
  }
  const manifestEntry = entries.find((e) => e.path === 'manifest.json');
  if (!manifestEntry) return { manifest: null, errors: [...errors, 'Manifest is missing'] };
  let manifest;
  try {
    manifest = JSON.parse(manifestEntry.data.toString('utf8'));
  } catch {
    return { manifest: null, errors: [...errors, 'Manifest is not valid JSON'] };
  }
  if (manifest.format !== 'hsms-backup' || manifest.formatVersion !== 1) errors.push('Unsupported backup format or version');
  const byPath = new Map(entries.map((e) => [e.path, e]));
  for (const m of manifest.entries ?? []) {
    const e = byPath.get(m.path);
    if (!e) errors.push(`Missing entry: ${m.path}`);
    else if (e.data.length !== m.size) errors.push(`Size mismatch: ${m.path}`);
    else if (sha256Hex(e.data) !== m.sha256) errors.push(`Checksum mismatch: ${m.path}`);
  }
  const listed = new Set((manifest.entries ?? []).map((m) => m.path));
  for (const e of entries) {
    if (e.path !== 'manifest.json' && !listed.has(e.path)) errors.push(`Unlisted entry: ${e.path}`);
  }
  return { manifest, errors };
}

async function integrityCheck(bytes, scratchDir) {
  await mkdir(scratchDir, { recursive: true });
  const dir = await mkdtemp(join(scratchDir, 'hsms-verify-'));
  const path = join(dir, 'check.db');
  try {
    await writeFile(path, bytes);
    const db = new DatabaseSync(path);
    try {
      return String(Object.values(db.prepare('PRAGMA integrity_check').get())[0]);
    } finally {
      db.close();
    }
  } catch (err) {
    return `error: ${err.message}`;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function snapshotDatabase(db, dir) {
  const tmp = join(dir, `.snapshot-${randomBytes(6).toString('hex')}.db`);
  try {
    db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    return await readFile(tmp);
  } finally {
    await rm(tmp, { force: true });
  }
}

async function readFilesIn(dir, prefix, accept) {
  if (!existsSync(dir)) return [];
  const names = (await readdir(dir)).filter((n) => !n.startsWith('.') && !n.endsWith('.tmp') && accept(n)).sort();
  const out = [];
  for (const name of names) {
    const info = await stat(join(dir, name));
    if (info.isFile()) out.push({ path: `${prefix}${safeName(name)}`, data: await readFile(join(dir, name)) });
  }
  return out;
}

function isSafePath(p) {
  return p.length > 0 && !p.startsWith('/') && !p.includes('..') && !p.includes('\\') && !/^[A-Za-z]:/.test(p);
}

function assertPassphrase(passphrase) {
  if (typeof passphrase !== 'string' || passphrase.length < MIN_PASSPHRASE) {
    throw new Error(`The backup passphrase must be at least ${MIN_PASSPHRASE} characters`);
  }
}

function stamp(date) {
  const iso = date.toISOString();
  return `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}Z`;
}

function slug(reason) {
  return String(reason).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'manual';
}

/** Keeps archive paths under the 100-byte ustar limit: prefix (8 or 7 bytes) + 80 characters. */
function safeName(name) {
  return String(name).replace(/[^\w.\-]+/g, '_').slice(0, 80);
}

function restoreReadme() {
  return [
    'HSMS backup: restore instructions',
    '',
    '1. Keep two secrets apart: BACKUP_PASSPHRASE decrypts this file; HSMS_MASTER_KEY decrypts the vault.',
    '2. Stop the application. Restoring while it runs can corrupt the database.',
    '3. Run: node scripts/restore.js <this-file> --yes',
    '4. Start the application and check /admin/backup and /admin/audit.',
    '',
    'The file is protected by AES-256-GCM and scrypt. A changed byte makes verification fail.',
    '',
  ].join('\n');
}
