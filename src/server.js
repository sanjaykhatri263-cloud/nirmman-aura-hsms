#!/usr/bin/env node
/**
 * Starts one society server while holding an OS-released SQLite process lock.
 * The lock is acquired from stable environment-derived paths before mutable society config
 * is read, and remains held until the application database has closed.
 */
import { createServer } from 'node:http';
import { createApp } from './app.js';
import { APP_VERSION, loadConfig, requireMasterKey, resolveConfigPaths } from './config.js';
import { acquireProcessLock, getProcessLockScope } from './process-lock.js';
import { recoverPendingRestoreTransactions } from './restore-transaction.js';
import { startScheduler } from './scheduler.js';

async function main() {
  // This bootstrap reads only environment variables/defaults, never society.json or rules.json.
  const bootstrap = resolveConfigPaths();
  const processLock = acquireProcessLock(bootstrap.dataDir, bootstrap.configDir);
  let config;
  let app;
  try {
    // Recover any unambiguous pending restore transaction before reading mutable config or SQLite.
    const recovery = await recoverPendingRestoreTransactions({ processLock });
    if (recovery.recovered) {
      console.log(`Recovered restore transaction ${recovery.transactionId} to ${recovery.phase}.`);
    }

    const lockedScope = getProcessLockScope(processLock);\n    config = loadConfig({ ...process.env, HSMS_DATA_DIR: lockedScope.dataDir, HSMS_CONFIG_DIR: lockedScope.configDir });
    // Checked before application directories or database are opened.
    requireMasterKey(config);

    if (config.production) {
      if (config.notify.provider === 'console') {
        throw new Error(
          'NOTIFY_PROVIDER is "console" in production. Login codes would be written to the log. Set NOTIFY_PROVIDER to resend or webhook.',
        );
      }
      if (config.notify.dryRun) console.warn('NOTIFY_DRY_RUN is on: reminders and notices are logged, not sent.');
      if (!config.cookieSecure) console.warn('HSMS_PUBLIC_URL does not use https, so session cookies are not marked Secure.');
    }
    if (!config.backupPassphrase) console.warn('BACKUP_PASSPHRASE is not set. Backups will not run until it is.');

    app = createApp(config);
  } catch (err) {
    try { app?.close(); } catch {}
    processLock.release();
    throw err;
  }

  const server = createServer(app.handler);
  // Uploads can be 15 MB, so allow a slow connection time to send them.
  server.requestTimeout = 120_000;
  server.headersTimeout = 30_000;
  server.keepAliveTimeout = 5_000;

  server.listen(config.port, config.host, () => {
    console.log(`Nirmman HSMS ${APP_VERSION} is listening on ${config.host}:${config.port}`);
  });

  const scheduler = startScheduler(app.c);

  let closing = false;
  let finished = false;
  const shutdown = (signal) => {
    if (closing) return;
    closing = true;
    console.log(`${signal} received. Stopping.`);
    scheduler.stop();
    const finish = (code) => {
      if (finished) return;
      finished = true;
      try {
        app.close();
      } catch {
        // The database may already be closed.
      }
      processLock.release();
      process.exit(code);
    };
    server.close(() => finish(0));
    server.closeIdleConnections();
    setTimeout(() => finish(1), 10_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error(`Cannot start: ${err.message}`);
  process.exit(1);
});
