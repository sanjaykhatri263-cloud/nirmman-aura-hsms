#!/usr/bin/env node
/**
 * Restores a backup over the live data: the database, the vault and the config files.
 * The current data is saved first as a 'pre-restore' backup in the backups folder.
 *
 *   npm run restore -- <backup-file> --yes
 *
 * Stop the server first. The restore refuses to run while the server is running. Use the same
 * HSMS_MASTER_KEY that was in use when the backup was made, or the stored documents cannot be opened.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { restoreBackup } from '../src/backup.js';
import { APP_VERSION, loadConfig } from '../src/config.js';
import { keyFingerprint } from '../src/crypto.js';
import { getMeta, openDatabase } from '../src/db.js';

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

async function main() {
  const file = process.argv[2];
  if (!file || file.startsWith('--') || !process.argv.includes('--yes')) {
    throw new Error('Usage: npm run restore -- <backup-file> --yes');
  }
  const config = loadConfig();
  if (!config.backupPassphrase) throw new Error('BACKUP_PASSPHRASE is not set, so the backup cannot be opened.');
  if (existsSync(config.lockPath)) {
    const pid = Number(readFileSync(config.lockPath, 'utf8').trim());
    if (pid && isAlive(pid)) throw new Error(`The server is running (process ${pid}). Stop it before restoring.`);
  }

  const result = await restoreBackup({
    file: resolve(file),
    passphrase: config.backupPassphrase,
    dataDir: config.dataDir,
    vaultDir: config.vaultDir,
    dbPath: config.dbPath,
    configDir: config.configDir,
    safetyBackupDir: config.backupDir,
    appVersion: APP_VERSION,
  });
  console.log(`Restored ${result.vaultFiles} vault files and ${result.configFiles} config files.`);
  if (result.preRestoreBackup) console.log(`The data from before the restore was saved as: ${result.preRestoreBackup}`);

  if (config.masterKey) {
    const db = openDatabase(config.dbPath);
    try {
      const stored = getMeta(db, 'key_fingerprint');
      if (stored && stored !== keyFingerprint(config.masterKey)) {
        console.warn(
          'WARNING: this backup was made with a different HSMS_MASTER_KEY. Set the original key before starting the server, or the stored documents cannot be opened.',
        );
      }
    } finally {
      db.close();
    }
  }
  console.log('Restore complete. Start the server again.');
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
