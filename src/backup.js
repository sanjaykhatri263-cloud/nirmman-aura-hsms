import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gunzipSync, gzipSync } from 'node:zlib';
import { keyFingerprint, sha256Hex } from './crypto.js';
import { assertProcessLock } from './process-lock.js';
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

/**
 * Checks a backup completely: decryption (authentication tag), every entry's size and hash,
 * path safety, and the database's integrity check. Bad data returns ok:false; it does not throw.
 * @param {{ file: string, passphrase: string, scratchDir?: string }} args
 * @returns {Promise<{ ok: boolean, manifest: object|null, errors: string[], dbIntegrity: string|null }>}
 */
export async function verifyBackup({ file, passphrase, scratchDir = tmpdir() }) {
  const errors = [];
  let manifest = null;
  let dbIntegrity = null;
  try {
    const entries = openArchive(await readFile(file), passphrase);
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
  return { ok: errors.length === 0, manifest, errors, dbIntegrity };
}

/**
 * Checks that the configured application master key matches the key fingerprint stored
 * in the backup database. This is separate from the backup archive passphrase.
 * Backups containing vault files are refused when the key is absent or does not match.
 * @param {{ file: string, passphrase: string, masterKey: Buffer|null, scratchDir?: string }} args
 */
export async function verifyBackupMasterKey({ file, passphrase, masterKey, scratchDir = tmpdir() }) {
  const entries = openArchive(await readFile(file), passphrase);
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
    await writeFile(dbPath, dbEntry.data);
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
 * Restores a verified backup over the live data. The application must be stopped first.
 * Before touching live data it writes a 'pre-restore' backup (when safetyBackupDir is given),
 * stages everything in a folder inside dataDir, and only then swaps it into place.
 * @param {{ file: string, passphrase: string, masterKey: Buffer|null, dataDir: string, vaultDir: string, dbPath: string, processLock: object, configDir?: string|null, safetyBackupDir?: string|null, appVersion?: string }} args
 */
export async function restoreBackup({ file, passphrase, masterKey = null, dataDir, vaultDir, dbPath, processLock, configDir = null, safetyBackupDir = null, appVersion = '0.0.0' }) {
  assertProcessLock(processLock, dataDir, configDir);
  const canonicalDataDir = resolve(dataDir);
  if (resolve(dbPath) !== join(canonicalDataDir, 'hsms.db') || resolve(vaultDir) !== join(canonicalDataDir, 'vault')) {
    throw new Error('Restore database and vault paths must belong to the locked society data directory.');
  }
  const check = await verifyBackup({ file, passphrase, scratchDir: dataDir });
  if (!check.ok) throw new Error(`Backup failed verification: ${check.errors.join('; ')}`);
  await verifyBackupMasterKey({ file, passphrase, masterKey, scratchDir: dataDir });
  const entries = openArchive(await readFile(file), passphrase);

  let preRestoreBackup = null;
  if (existsSync(dbPath) && safetyBackupDir) {
    const live = new DatabaseSync(dbPath);
    try {
      preRestoreBackup = (await createBackup({ db: live, vaultDir, configDir, backupDir: safetyBackupDir, passphrase, reason: 'pre-restore', appVersion })).file;
    } finally {
      live.close();
    }
  }

  const staging = join(dataDir, `.restore-${randomBytes(6).toString('hex')}`);
  await mkdir(join(staging, 'vault'), { recursive: true });
  await mkdir(join(staging, 'config'), { recursive: true });
  let vaultFiles = 0;
  let configFiles = 0;
  try {
    for (const e of entries) {
      if (e.path === 'db/hsms.db') await writeFile(join(staging, 'hsms.db'), e.data);
      else if (e.path.startsWith('vault/')) { await writeFile(join(staging, e.path), e.data); vaultFiles += 1; }
      else if (e.path.startsWith('config/') && configDir) { await writeFile(join(staging, e.path), e.data); configFiles += 1; }
    }
    await rm(`${dbPath}-wal`, { force: true });
    await rm(`${dbPath}-shm`, { force: true });
    await rm(dbPath, { force: true });
    await rename(join(staging, 'hsms.db'), dbPath);
    await rm(vaultDir, { recursive: true, force: true });
    await rename(join(staging, 'vault'), vaultDir);
    if (configDir && configFiles) {
      await mkdir(configDir, { recursive: true });
      for (const name of await readdir(join(staging, 'config'))) {
        await copyFile(join(staging, 'config', name), join(configDir, name));
      }
    }
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  return { restoredDb: dbPath, vaultFiles, configFiles, preRestoreBackup, appVersion };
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
