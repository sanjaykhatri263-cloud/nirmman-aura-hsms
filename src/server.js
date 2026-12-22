#!/usr/bin/env node
/**
 * Starts the society server: one process per society database.
 * A lock file stops a second copy from starting against the same data. It is removed on a clean
 * shutdown, and a lock left by a dead process is replaced.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createApp } from './app.js';
import { APP_VERSION, loadConfig, requireMasterKey } from './config.js';
import { startScheduler } from './scheduler.js';

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

function acquireLock(path) {
  let existing = 0;
  try {
    existing = Number(readFileSync(path, 'utf8').trim());
  } catch {
    existing = 0;
  }
  if (existing && existing !== process.pid && isAlive(existing)) {
    throw new Error(`Another copy of the server is already running (process ${existing}). Stop it first.`);
  }
  writeFileSync(path, `${process.pid}\n`, { mode: 0o600 });
}

function releaseLock(path) {
  try {
    if (readFileSync(path, 'utf8').trim() === String(process.pid)) rmSync(path, { force: true });
  } catch {
    // The lock is already gone.
  }
}

function main() {
  const config = loadConfig();
  // Checked before anything is written to disk, so a missing key changes nothing.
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

  mkdirSync(config.dataDir, { recursive: true, mode: 0o700 });
  acquireLock(config.lockPath);
  let app;
  try {
    app = createApp(config);
  } catch (err) {
    releaseLock(config.lockPath);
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
  const shutdown = (signal) => {
    if (closing) return;
    closing = true;
    console.log(`${signal} received. Stopping.`);
    scheduler.stop();
    const finish = (code) => {
      try {
        app.close();
      } catch {
        // The database may already be closed.
      }
      releaseLock(config.lockPath);
      process.exit(code);
    };
    server.close(() => finish(0));
    server.closeIdleConnections();
    setTimeout(() => finish(1), 10_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

try {
  main();
} catch (err) {
  console.error(`Cannot start: ${err.message}`);
  process.exit(1);
}
