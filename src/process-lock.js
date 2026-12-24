import { chmodSync, lstatSync, mkdirSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const activeLocks = new WeakMap();

function isContention(err) {
  return /database is locked|database is busy|SQLITE_BUSY|SQLITE_LOCKED/i.test(String(err?.message || ''));
}

/**
 * Holds an exclusive SQLite file lock for the lifetime of a server or restore operation.
 * The coordination database is permanent: release the SQLite transaction/connection, never
 * unlink or replace the file. The data directory must be a local filesystem with reliable
 * SQLite advisory/file locking; this is not a distributed multi-host lock.
 *
 * @param {string} dataDir Stable, environment-derived society data directory.
 * @returns {{ path: string, release: () => void }}
 */
export function acquireProcessLock(dataDir, configDir) {
  if (typeof configDir !== 'string' || !configDir) throw new Error('A stable society config directory is required when acquiring the process lock.');
  mkdirSync(resolve(dataDir), { recursive: true, mode: 0o700 });
  const canonicalDir = realpathSync(resolve(dataDir));
  // Do not chmod an existing society data directory: changing its permissions can break
  // mounted-volume access or other explicitly configured backup/operations processes.
  const path = join(canonicalDir, '.hsms-process-lock.sqlite');

  try {
    const existing = lstatSync(path);
    if (existing.isSymbolicLink() || !existing.isFile()) {
      throw new Error('The society process-lock path is not a regular file; refusing to continue.');
    }
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }

  let db;
  try {
    db = new DatabaseSync(path);
    chmodSync(path, 0o600);
    db.exec('PRAGMA busy_timeout = 0');
    const mode = db.prepare('PRAGMA journal_mode').get()?.journal_mode;
    if (String(mode).toLowerCase() !== 'delete') {
      throw new Error('The society process-lock database must use SQLite DELETE journal mode.');
    }
    db.exec('BEGIN EXCLUSIVE');
  } catch (err) {
    try { db?.close(); } catch {}
    if (isContention(err)) {
      throw new Error('Another server or restore operation already owns this society. Wait for it to finish, then retry.');
    }
    throw err;
  }

  let released = false;
  const handle = {
    path,
    release() {
      if (released) return;
      let rollbackError = null;
      let closeError = null;
      try {
        db.exec('ROLLBACK');
      } catch (err) {
        rollbackError = err;
      }
      try {
        db.close();
      } catch (err) {
        closeError = err;
      }
      // A successful rollback ends the exclusive transaction; a successful close also
      // guarantees SQLite has released it. If both fail, retain ownership state so a caller
      // can retry release rather than falsely treating this handle as safely released.
      if (!rollbackError || !closeError) {
        released = true;
        activeLocks.delete(handle);
      }
      if (rollbackError && closeError) {
        throw new AggregateError([rollbackError, closeError], 'Could not safely release the society process lock.');
      }
      if (rollbackError) throw rollbackError;
      if (closeError) throw closeError;
    },
  };
  activeLocks.set(handle, { path, configPath: resolve(configDir) });
  return handle;
}

/** Ensure a caller holds a live lock for this exact society data directory. */
export function assertProcessLock(processLock, dataDir, configDir) {
  const expectedPath = join(realpathSync(resolve(dataDir)), '.hsms-process-lock.sqlite');
  const ownership = processLock && activeLocks.get(processLock);
  if (!ownership || ownership.path !== expectedPath || typeof configDir !== 'string' || ownership.configPath !== resolve(configDir)) {
    throw new Error('An active society process lock is required before restoring live data.');
  }
}

/** Return the canonical society directories bound to an active process lock. */
export function getProcessLockScope(processLock) {
  const ownership = processLock && activeLocks.get(processLock);
  if (!ownership) {
    throw new Error('An active society process lock is required before restoring live data.');
  }
  return { dataDir: dirname(ownership.path), configDir: ownership.configPath };
}
