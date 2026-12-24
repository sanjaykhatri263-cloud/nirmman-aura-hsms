import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv, randomBytes, scryptSync } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gzipSync } from 'node:zlib';
import { appendAudit, verifyAuditChain } from '../src/audit.js';
import { applyRetention, createBackup, FORMAT_MAGIC, listBackups, restoreBackup, verifyBackup } from '../src/backup.js';
import { encryptBuffer, keyFingerprint, sha256Hex } from '../src/crypto.js';
import { acquireProcessLock } from '../src/process-lock.js';
import { tarEnd, tarEntry } from '../src/tar.js';
import { makeTempDir, openTestDb, seedSociety } from './helpers.js';

const PASS = 'correct horse battery staple';
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

/** A live society: database with one flat and an audit entry, a vault file, and a config file. */
async function liveSociety(dir) {
  const db = openTestDb(dir);
  seedSociety(db);
  appendAudit(db, { actorId: 1, action: 'SEEDED', entity: 'flats', entityId: 1, payload: { note: 'test' } });
  const vaultDir = join(dir, 'vault');
  await mkdir(vaultDir, { recursive: true });
  const vaultKey = randomBytes(32);
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('key_fingerprint', keyFingerprint(vaultKey));
  await writeFile(join(vaultDir, 'sample.bin'), encryptBuffer(vaultKey, Buffer.from('secret document bytes')));
  const configDir = join(dir, 'config');
  await mkdir(configDir, { recursive: true });
  await writeFile(join(configDir, 'society.json'), '{"name":"Sample Society"}');
  return { db, vaultDir, configDir, vaultKey };
}

/** Runs the restore engine only while holding its required society process lock. */
async function restoreWithLock(args) {
  const processLock = acquireProcessLock(args.dataDir, args.configDir);
  try {
    return await restoreBackup({ ...args, processLock });
  } finally {
    processLock.release();
  }
}

/** Seals a hand-made tar with the same layout as createBackup, so tests can craft bad archives. */
function sealRaw(tar, passphrase) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = scryptSync(passphrase, salt, 32, SCRYPT);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(gzipSync(tar)), cipher.final()]);
  return Buffer.concat([FORMAT_MAGIC, salt, iv, cipher.getAuthTag(), ciphertext]);
}

test('backup is sealed, verifies, and restores into a fresh folder with identical data', async () => {
  const src = await makeTempDir();
  const { db, vaultDir, configDir, vaultKey } = await liveSociety(src);
  try {
    const backupDir = join(src, 'backups');
    const out = await createBackup({
      db,
      vaultDir,
      configDir,
      backupDir,
      passphrase: PASS,
      reason: 'test run',
      appVersion: '1.0.0',
      exports: [{ name: 'members.csv', content: 'flat,name\nA-304,Member Sample' }],
      auditHead: verifyAuditChain(db).head,
    });
    assert.match(basename(out.file), /^hsms-\d{8}T\d{6}Z-test-run-[0-9a-f]{6}\.hsmsbak$/);
    const raw = await readFile(out.file);
    assert.ok(raw.subarray(0, 8).equals(FORMAT_MAGIC));
    assert.equal(raw.includes(Buffer.from('Sample Society')), false, 'config is encrypted, not plain');
    assert.equal(raw.includes(Buffer.from('Member Sample')), false, 'database and exports are encrypted, not plain');

    const check = await verifyBackup({ file: out.file, passphrase: PASS, scratchDir: src });
    assert.equal(check.ok, true, check.errors.join('; '));
    assert.equal(check.dbIntegrity, 'ok');
    assert.equal(check.manifest.schemaVersion, 47);
    assert.equal(check.manifest.auditHead, verifyAuditChain(db).head);
    assert.ok(check.manifest.entries.some((e) => e.path === 'exports/members.csv'));

    const dst = await makeTempDir();
    const dbPath = join(dst, 'hsms.db');
    const restored = await restoreWithLock({
      file: out.file,
      passphrase: PASS,
      masterKey: vaultKey,
      dataDir: dst,
      vaultDir: join(dst, 'vault'),
      dbPath,
      configDir: join(dst, 'config'),
      appVersion: '1.0.0',
    });
    assert.equal(restored.vaultFiles, 1);
    assert.equal(restored.configFiles, 1);

    const copy = new DatabaseSync(dbPath);
    try {
      assert.equal(copy.prepare('SELECT COUNT(*) AS n FROM flats').get().n, 1);
      assert.equal(verifyAuditChain(copy).ok, true, 'restored audit chain is intact');
    } finally {
      copy.close();
    }
    assert.ok((await readFile(join(dst, 'vault', 'sample.bin'))).equals(await readFile(join(vaultDir, 'sample.bin'))));
    assert.equal(await readFile(join(dst, 'config', 'society.json'), 'utf8'), '{"name":"Sample Society"}');
    await rm(dst, { recursive: true, force: true });
  } finally {
    db.close();
    await rm(src, { recursive: true, force: true });
  }
});

test('wrong passphrase and altered bytes both fail verification', async () => {
  const src = await makeTempDir();
  const { db, vaultDir, configDir } = await liveSociety(src);
  try {
    const out = await createBackup({ db, vaultDir, configDir, backupDir: join(src, 'b'), passphrase: PASS });
    const wrong = await verifyBackup({ file: out.file, passphrase: 'this is not the passphrase' });
    assert.equal(wrong.ok, false);
    assert.match(wrong.errors.join(' '), /Decryption failed/);

    const bytes = await readFile(out.file);
    bytes[bytes.length - 5] ^= 0xff;
    await writeFile(out.file, bytes);
    const altered = await verifyBackup({ file: out.file, passphrase: PASS });
    assert.equal(altered.ok, false);
    assert.match(altered.errors.join(' '), /Decryption failed/);

    await writeFile(out.file, Buffer.from('not a backup at all, just some text'));
    const notBackup = await verifyBackup({ file: out.file, passphrase: PASS });
    assert.match(notBackup.errors.join(' '), /bad header|too short/);
  } finally {
    db.close();
    await rm(src, { recursive: true, force: true });
  }
});

test('a sealed archive whose entry does not match its manifest is reported as a checksum mismatch', async () => {
  const dir = await makeTempDir();
  try {
    const now = new Date().toISOString();
    const manifest = {
      format: 'hsms-backup',
      formatVersion: 1,
      appVersion: 'test',
      schemaVersion: 1,
      createdAt: now,
      reason: 'crafted',
      auditHead: null,
      entries: [{ path: 'config/society.json', size: 8, sha256: sha256Hex(Buffer.from('original')) }],
    };
    const tar = Buffer.concat([
      tarEntry('config/society.json', Buffer.from('tampered'), 0),
      tarEntry('manifest.json', Buffer.from(JSON.stringify(manifest)), 0),
      tarEnd(),
    ]);
    const file = join(dir, 'crafted.hsmsbak');
    await writeFile(file, sealRaw(tar, PASS));
    const result = await verifyBackup({ file, passphrase: PASS, scratchDir: dir });
    assert.equal(result.ok, false);
    assert.ok(result.errors.includes('Checksum mismatch: config/society.json'), result.errors.join('; '));
    assert.ok(result.errors.includes('Database snapshot is missing'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('archives with unsafe paths or unlisted entries are refused', async () => {
  const dir = await makeTempDir();
  try {
    const manifest = { format: 'hsms-backup', formatVersion: 1, entries: [] };
    const tar = Buffer.concat([
      tarEntry('../../etc/evil.conf', Buffer.from('x'), 0),
      tarEntry('manifest.json', Buffer.from(JSON.stringify(manifest)), 0),
      tarEnd(),
    ]);
    const file = join(dir, 'unsafe.hsmsbak');
    await writeFile(file, sealRaw(tar, PASS));
    const result = await verifyBackup({ file, passphrase: PASS, scratchDir: dir });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.startsWith('Unsafe path')), result.errors.join('; '));
    assert.ok(result.errors.some((e) => e.startsWith('Unlisted entry')), result.errors.join('; '));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a short passphrase is refused before anything is written', async () => {
  const dir = await makeTempDir();
  const { db, vaultDir, configDir } = await liveSociety(dir);
  try {
    await assert.rejects(
      createBackup({ db, vaultDir, configDir, backupDir: join(dir, 'b'), passphrase: 'short' }),
      /at least 12 characters/,
    );
    assert.equal(existsSync(join(dir, 'b')), false);
  } finally {
    db.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('mirror copy is written and matches the primary byte-for-byte', async () => {
  const dir = await makeTempDir();
  const { db, vaultDir, configDir } = await liveSociety(dir);
  try {
    const out = await createBackup({ db, vaultDir, configDir, backupDir: join(dir, 'b'), mirrorDir: join(dir, 'mirror'), passphrase: PASS });
    assert.ok(out.mirror && existsSync(out.mirror));
    assert.ok((await readFile(out.mirror)).equals(await readFile(out.file)));
  } finally {
    db.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('restore refuses a backup that fails verification and leaves the live database untouched', async () => {
  const src = await makeTempDir();
  const { db, vaultDir, configDir, vaultKey } = await liveSociety(src);
  const dst = await makeTempDir();
  try {
    const out = await createBackup({ db, vaultDir, configDir, backupDir: join(src, 'b'), passphrase: PASS });
    const dbPath = join(dst, 'hsms.db');
    await writeFile(dbPath, 'LIVE DATA THAT MUST SURVIVE');
    await assert.rejects(
      restoreWithLock({ file: out.file, passphrase: 'wrong wrong wrong', masterKey: vaultKey, dataDir: dst, vaultDir: join(dst, 'vault'), dbPath, configDir: join(dst, 'config') }),
      /failed verification/,
    );
    assert.equal(await readFile(dbPath, 'utf8'), 'LIVE DATA THAT MUST SURVIVE');
    assert.equal((await readdir(dst)).filter((n) => n.startsWith('.restore-')).length, 0, 'no staging folder left behind');
  } finally {
    db.close();
    await rm(src, { recursive: true, force: true });
    await rm(dst, { recursive: true, force: true });
  }
});


test('restore refuses a mismatched or missing master key before changing live database, vault or config', async () => {
  const src = await makeTempDir();
  const { db, vaultDir, configDir, vaultKey } = await liveSociety(src);
  const dst = await makeTempDir();
  try {
    const out = await createBackup({ db, vaultDir, configDir, backupDir: join(src, 'b'), passphrase: PASS });
    const dbPath = join(dst, 'hsms.db');
    const liveDbBytes = Buffer.from('LIVE DATABASE MUST SURVIVE');
    const liveVaultBytes = Buffer.from('LIVE VAULT MUST SURVIVE');
    const liveConfigBytes = Buffer.from('LIVE CONFIG MUST SURVIVE');
    await writeFile(dbPath, liveDbBytes);
    await mkdir(join(dst, 'vault'), { recursive: true });
    await writeFile(join(dst, 'vault', 'live.bin'), liveVaultBytes);
    await mkdir(join(dst, 'config'), { recursive: true });
    await writeFile(join(dst, 'config', 'live.json'), liveConfigBytes);

    await assert.rejects(
      restoreWithLock({
        file: out.file, passphrase: PASS, masterKey: randomBytes(32), dataDir: dst,
        vaultDir: join(dst, 'vault'), dbPath, configDir: join(dst, 'config'),
      }),
      /does not match this backup/,
    );
    assert.deepEqual(await readFile(dbPath), liveDbBytes);
    assert.deepEqual(await readFile(join(dst, 'vault', 'live.bin')), liveVaultBytes);
    assert.deepEqual(await readFile(join(dst, 'config', 'live.json')), liveConfigBytes);

    await assert.rejects(
      restoreWithLock({
        file: out.file, passphrase: PASS, dataDir: dst,
        vaultDir: join(dst, 'vault'), dbPath, configDir: join(dst, 'config'),
      }),
      /HSMS_MASTER_KEY is required/,
    );
    assert.deepEqual(await readFile(dbPath), liveDbBytes);
  } finally {
    db.close();
    await rm(src, { recursive: true, force: true });
    await rm(dst, { recursive: true, force: true });
  }
});

test('restore over a live database first writes a verified pre-restore backup', async () => {
  const src = await makeTempDir();
  const { db, vaultDir, configDir, vaultKey } = await liveSociety(src);
  const dst = await makeTempDir();
  try {
    const out = await createBackup({ db, vaultDir, configDir, backupDir: join(src, 'b'), passphrase: PASS });
    const dbPath = join(dst, 'hsms.db');
    openTestDb(dst).close();
    const restored = await restoreWithLock({
      file: out.file,
      passphrase: PASS,
      masterKey: vaultKey,
      dataDir: dst,
      vaultDir: join(dst, 'vault'),
      dbPath,
      configDir: join(dst, 'config'),
      safetyBackupDir: join(dst, 'safety'),
    });
    assert.ok(restored.preRestoreBackup, 'a safety copy of the old live data exists');
    const safety = await verifyBackup({ file: restored.preRestoreBackup, passphrase: PASS });
    assert.equal(safety.ok, true, safety.errors.join('; '));
    assert.equal(safety.manifest.reason, 'pre-restore');
  } finally {
    db.close();
    await rm(src, { recursive: true, force: true });
    await rm(dst, { recursive: true, force: true });
  }
});

test('retention keeps the newest backup per recent day and the first per month; protected files survive', async () => {
  const dir = await makeTempDir();
  try {
    const names = [
      'hsms-20261219T020000Z-scheduled-aaaaaa.hsmsbak',
      'hsms-20261219T110000Z-manual-bbbbbb.hsmsbak',
      'hsms-20261218T020000Z-scheduled-cccccc.hsmsbak',
      'hsms-20261217T020000Z-scheduled-dddddd.hsmsbak',
      'hsms-20261120T020000Z-scheduled-eeeeee.hsmsbak',
      'hsms-20261105T020000Z-scheduled-ffffff.hsmsbak',
      'hsms-20260301T020000Z-scheduled-000001.hsmsbak',
    ];
    for (const n of names) await writeFile(join(dir, n), 'placeholder');
    const protectedFile = join(dir, 'hsms-20260301T020000Z-scheduled-000001.hsmsbak');

    const listed = await listBackups(dir);
    assert.deepEqual(listed.map((b) => b.name), [...names].sort().reverse(), 'newest first');

    const result = await applyRetention({ backupDir: dir, keepDaily: 3, keepMonthly: 12, protect: [protectedFile] });
    assert.deepEqual(
      result.deleted.map((p) => basename(p)).sort(),
      ['hsms-20261105T020000Z-scheduled-ffffff.hsmsbak', 'hsms-20261219T020000Z-scheduled-aaaaaa.hsmsbak'],
    );
    assert.ok(result.kept.includes(protectedFile));
    assert.equal((await readdir(dir)).length, names.length - 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
