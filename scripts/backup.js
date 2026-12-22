#!/usr/bin/env node
/**
 * Backup tool.
 *   npm run backup                      make an encrypted backup now (checked after writing)
 *   npm run backup:list                 list stored backups, newest first
 *   npm run backup:verify -- <file>     open a backup and check every entry and the database
 *
 * Backups need BACKUP_PASSPHRASE. The server makes the same backup every night at 02:00 IST.
 */
import { basename } from 'node:path';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { checkStoredBackup, listStoredBackups, makeBackup } from '../src/ops.js';

async function main() {
  const [command = 'create', file] = process.argv.slice(2);
  const app = createApp(loadConfig());
  try {
    if (command === 'create') {
      const result = await makeBackup(app.c, { reason: 'manual' });
      console.log(`Backup written and checked: ${result.name} (${result.bytes} bytes).`);
    } else if (command === 'list') {
      const rows = await listStoredBackups(app.c);
      if (rows.length === 0) console.log('No backups yet.');
      for (const row of rows) console.log(`${row.modified}  ${String(row.bytes).padStart(12)}  ${row.name}`);
    } else if (command === 'verify') {
      if (!file) throw new Error('Give the backup file name: npm run backup:verify -- <file>');
      const name = basename(file);
      const result = await checkStoredBackup(app.c, name);
      if (result.ok) {
        console.log(`Backup verified: ${name}.`);
      } else {
        console.error(`Backup FAILED verification: ${result.errors.join('; ')}`);
        process.exitCode = 1;
      }
    } else {
      throw new Error('Use one of: create, list, verify <file>');
    }
  } finally {
    app.close();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
