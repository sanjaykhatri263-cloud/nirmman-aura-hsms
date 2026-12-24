import { chmodSync, lstatSync, mkdirSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const activeLocks = new WeakMap();

function isContention(err) {
  return /database is locked|database is busy|SQLITE_BUSY|SQLITE_LOCKED/i.test(String(err?.message || ''));
}

function inspectConfigDirectory(configDir, { create = false } = {}) {
  if (typeof configDir !== 'string' || !configDir) {
    throw new Error('A stable society config directory is required when acquiring the process lock.');
  }
  const inputPath = resolve(configDir);
  if (create) mkdirSync(inputPath, { recursive: true, mode: 0o700 });
  const inputInfo = lstatSync(inputPath);
  if (inputInfo.isSymbolicLink() || !inputInfo.isDirectory()) {
    throw new Error('The society config path must be a real directory, not a symbolic link.');
  }
  const canonicalPath = realpathSync(inputPath);
  const canonicalInfo = lstatSync(canonicalPath);
  if (canonicalInfo.isSymbolicLink() || !canonicalInfo.isDirectory()
    || canonicalInfo.dev !== inputInfo.dev || canonicalInfo.ino !== inputInfo.ino) {
    throw new Error('The society config directory changed while it was being validated.');
  }
  return { inputPath, canonicalPath, dev: canonicalInfo.dev, ino: canonicalInfo.ino };
}

function assertConfigDirectoryIdentity(ownership) {
  let current;
  try {
    current = inspectConfigDirectory(ownership.configInputPath);
  } catch (error) {
    throw new Error(`The locked society config directory is no longer safe: ${error.message}`, { cause: error });
  }
  if (current.canonicalPath !== ownership.configPath
    || current.dev !== ownership.configDev || current.ino !== ownership.configIno) {
    throw new Error('The locked society config directory was replaced after process-lock acquisition; refusing filesystem operations.');
  }
}

function assertDataDirectoryIdentity(ownership) {
  let currentPath;
  let currentInfo;
  try {
    currentPath = realpathSync(ownership.dataInputPath);
    currentInfo = lstatSync(currentPath);
  } catch (error) {
    throw new Error(`The locked society data directory is no longer safe: ${error.message}`, { cause: error });
  }
  if (currentInfo.isSymbolicLink() || !currentInfo.isDirectory()
    || currentPath !== ownership.dataPath
    || currentInfo.dev !== ownership.dataDev || currentInfo.ino !== ownership.dataIno) {
    throw new Error('The locked society data directory was replaced after process-lock acquisition; refusing filesystem operations.');
  }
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
  mkdirSync(resolve(dataDir), { recursive: true, mode: 0o700 });
  const dataInputPath = resolve(dataDir);
  const canonicalDir = realpathSync(dataInputPath);
  const dataInfo = lstatSync(canonicalDir);
  if (dataInfo.isSymbolicLink() || !dataInfo.isDirectory()) {
    throw new Error('The society data path must resolve to a real directory.');
  }
  // Pin the physical config directory as well as its canonical path. Creating a missing
  // directory preserves bootstrap ordering while ensuring subsequent reads use this identity.
  const configIdentity = inspectConfigDirectory(configDir, { create: true });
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
    // Ensure the directory identity did not change between initial resolution and
    // acquisition of the SQLite lock connection.
    assertDataDirectoryIdentity({
      dataInputPath,
      dataPath: canonicalDir,
      dataDev: dataInfo.dev,
      dataIno: dataInfo.ino,
    });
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
  activeLocks.set(handle, {
    path,
    dataInputPath,
    dataPath: canonicalDir,
    dataDev: dataInfo.dev,
    dataIno: dataInfo.ino,
    configInputPath: configIdentity.inputPath,
    configPath: configIdentity.canonicalPath,
    configDev: configIdentity.dev,
    configIno: configIdentity.ino,
  });
  return handle;
}

/** Ensure the active lock still refers to the same physical data and config directories. */
export function assertProcessLock(processLock, dataDir, configDir) {
  const ownership = processLock && activeLocks.get(processLock);
  if (!ownership) throw new Error('An active society process lock is required before restoring live data.');
  assertDataDirectoryIdentity(ownership);
  const requestedDataPath = realpathSync(resolve(dataDir));
  const expectedPath = join(requestedDataPath, '.hsms-process-lock.sqlite');
  if (ownership.path !== expectedPath || requestedDataPath !== ownership.dataPath
    || typeof configDir !== 'string' || !configDir) {
    throw new Error('An active society process lock is required before restoring live data.');
  }
  assertConfigDirectoryIdentity(ownership);
  let requested;
  try {
    requested = inspectConfigDirectory(configDir);
  } catch {
    throw new Error('An active society process lock is required before restoring live data.');
  }
  if (requested.canonicalPath !== ownership.configPath
    || requested.dev !== ownership.configDev || requested.ino !== ownership.configIno) {
    throw new Error('The requested config directory does not match the directory bound to the active process lock.');
  }
}

/** Return the canonical society directories bound to an active process lock. */
export function getProcessLockScope(processLock) {
  const ownership = processLock && activeLocks.get(processLock);
  if (!ownership) throw new Error('An active society process lock is required before restoring live data.');
  assertDataDirectoryIdentity(ownership);
  assertConfigDirectoryIdentity(ownership);
  return { dataDir: ownership.dataPath, configDir: ownership.configPath };
}
