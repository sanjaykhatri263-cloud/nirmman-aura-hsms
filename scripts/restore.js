#!/usr/bin/env node
/**
 * Restores a backup over the live data while holding the same exclusive process lock as the
 * server. The lock is acquired before mutable society configuration or live database state
 * is inspected, and is released on every normal/error exit path.
 *
 *   npm run restore -- <backup-file> --yes
 */
import { resolve } from 'node:path';
import { restoreBackup } from '../src/backup.js';
import { APP_VERSION, loadConfig, resolveConfigPaths } from '../src/config.js';
import { acquireProcessLock, getProcessLockScope } from '../src/process-lock.js';
import { recoverPendingRestoreTransactions } from '../src/restore-transaction.js';

async function main() {
  const file = process.argv[2];
  if (!file || file.startsWith('--') || !process.argv.includes('--yes')) {
    throw new Error('Usage: npm run restore -- <backup-file> --yes');
  }

  // Derive only the stable data path before taking the shared server/restore exclusion.
  const bootstrap = resolveConfigPaths();
  const processLock = acquireProcessLock(bootstrap.dataDir, bootstrap.configDir);
  try {
    // Recover any unambiguous pending restore transaction before reading mutable config or SQLite.
    const recovery = await recoverPendingRestoreTransactions({ processLock });
    if (recovery.recovered) {
      console.log(`Recovered previous restore transaction ${recovery.transactionId} to ${recovery.phase}.`);
    }

    const lockedScope = getProcessLockScope(processLock);\n    const config = loadConfig({ ...process.env, HSMS_DATA_DIR: lockedScope.dataDir, HSMS_CONFIG_DIR: lockedScope.configDir });
    if (!config.backupPassphrase) throw new Error('BACKUP_PASSPHRASE is not set, so the backup cannot be opened.');

    const result = await restoreBackup({
      file: resolve(file),
      passphrase: config.backupPassphrase,
      masterKey: config.masterKey,
      dataDir: config.dataDir,
      vaultDir: config.vaultDir,
      dbPath: config.dbPath,
      processLock,
      configDir: config.configDir,
      safetyBackupDir: config.backupDir,
      appVersion: APP_VERSION,
    });
    console.log(`Restored ${result.vaultFiles} vault files and ${result.configFiles} config files.`);
    if (result.preRestoreBackup) console.log(`The data from before the restore was saved as: ${result.preRestoreBackup}`);

    console.log('Restore complete. Start the server again.');
  } finally {
    processLock.release();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
